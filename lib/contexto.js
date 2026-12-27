import {esRespuesta} from '../assets/respuestas.js';
import { Problema } from './db.js';
import { LITE, planes } from '../assets/planes.js';

export function validarPlan(body, tipo) {
  if (tipo === 'gratis' && body.model !== LITE) {
    throw new Problema(403, 'Usa Lumina Lite o activa un pase para elegir otro modelo.', 'modelo_plan');
  }
  if (body.archivo && (typeof body.archivo.data !== 'string' ||
      Buffer.byteLength(body.archivo.data, 'base64') > planes[tipo].archivo)) {
    throw new Problema(413, tipo === 'gratis' ? 'El plan gratuito admite archivos de hasta 500 KB.' :
      'El tamaño máximo es de 3 MB.', 'archivo_plan');
  }
}

export function salidaAdaptada(body, tipo) {
  const pregunta = body.history.at(-1).text.trim();
  const max = planes[tipo].salida;
  if(esRespuesta(body))return Math.min(max,640);
  if(body.modo==='plan' && body.rol==='general' && !body.temaWeb)return Math.min(max,800);
  if (body.archivo || body.temaWeb || ['software','redactor','traductor'].includes(body.rol) ||
      /documento|tabla|excel|word|pdf|informe|presupuesto|plantilla|plan de|compar[ae]/i.test(pregunta) ||
      /\b(html|css|js|javascript|typescript|ts|python|java|php|sql|react|vue|svelte|rust|golang|kotlin|swift|dart|bash|c\+\+|c#|p[aá]gina|web|app|juego|script|funci[oó]n|componente|animaci[oó]n|formulario|algoritmo)\b/i.test(pregunta) ||
      pregunta.length > 240 || /expl[ií]ca|paso a paso|detall|complet|programa|escrib|desarroll|contin[úu]a|c[oó]digo|crea|analiza|genera|ensayo/i.test(pregunta)) return max;
  if (/^(hola|gracias|buen[ao]s? (d[ií]as|tardes|noches)|ad[ií]os)[.!¡ ]*$/i.test(pregunta) ||
      /^(responde solo|en una frase|cu[aá]nto es|[\d .+*/=-]+$)/i.test(pregunta)) return Math.min(max, 320);
  return Math.min(max, pregunta.length <= 90 ? 640 : 1200);
}

// Resumen extractivo local. Conserva el objetivo inicial, fragmentos anteriores
// y los últimos intercambios completos, sin generar otra petición a Gemini.
export function condensar(history, presupuesto) {
  const anterior = history.slice(0, -1);
  const actual = history.at(-1);
  const total = anterior.reduce((n, m) => n + m.text.length, 0);
  if (total <= presupuesto && anterior.length <= 12) return history;
  const fragmento = (texto, n) => texto.length <= n ? texto :
    texto.slice(0, Math.floor(n / 2)) + ' … ' + texto.slice(-Math.floor(n / 2) + 3);
  const recientes = [];
  // Con un solo intercambio no hay turnos antiguos que resumir.
  let disponible = anterior.length===2 ? presupuesto : presupuesto - 1250;
  for (let i = anterior.length - 2; i >= 0 && recientes.length < 10; i -= 2) {
    const [u, m] = anterior.slice(i, i+2);
    const coste = u.text.length + m.text.length;
    if (coste > disponible) {
      if (!recientes.length) {
        // Ceder al turno largo los caracteres que no necesita el corto.
        const usuario=Math.min(u.text.length,Math.max(Math.floor(disponible/3),disponible-m.text.length));
        recientes.unshift({role:'user', text:fragmento(u.text,usuario)},
          {role:'model', text:fragmento(m.text,disponible-usuario)});
      }
      break;
    }
    recientes.unshift(u, m);
    disponible -= coste;
  }
  const resto = anterior.slice(0, anterior.length - recientes.length);
  if (!resto.length) return [...recientes, actual];
  const objetivo = fragmento(resto[0].text, 350);
  // Primero los intercambios que coinciden con la pregunta. Si hay empate,
  // gana la corrección más reciente. Restaurar el orden antes de resumir.
  const palabras=t=>new Set(t.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
    .match(/[\p{L}\d]{4,}|\d{2,}/gu)||[]);
  const claves=palabras(actual.text);
  for(const relleno of ['como','para','este','esta','dame','sobre','puedes','quiero','ahora','tiene','desde','anterior'])claves.delete(relleno);
  const pares=[];
  for(let i=0;i<resto.length;i+=2){
    const p=palabras(resto[i].text+' '+resto[i+1].text);
    let puntos=0;
    for(const clave of claves)if(p.has(clave))puntos++;
    pares.push({i,puntos});
  }
  const seleccion=pares.sort((a,b)=>b.puntos-a.puntos||b.i-a.i).slice(0,2).sort((a,b)=>a.i-b.i)
    .flatMap(({i})=>resto.slice(i,i+2).map(m=>
      (m.role==='user'?'Usuario · ':'Lumina · ')+fragmento(m.text,175)));
  const resumen = ['[Extractos de la conversación anterior]', 'Inicio · ' + objetivo, ...seleccion].join('\n');
  const salida = [...recientes, actual];
  salida[0] = { ...salida[0], text: resumen + '\n[Fin de extractos]\n' + salida[0].text };
  return salida;
}

export function estimarEntrada(payload) {
  const piezas = [payload.systemInstruction, ...(payload.contents || [])];
  return piezas.reduce((suma, item) => suma + (item?.parts || []).reduce((n, parte) =>
    n + (parte.text ? Math.ceil(Buffer.byteLength(parte.text) / 3) + 5 : 0), 0), 0);
}

// En preguntas breves se priorizan objetivo y turnos recientes. Los trabajos largos,
// archivos, seguimiento técnico y peticiones de detalle mantienen el presupuesto completo.
export function economizar(body,tipo) {
  const nivel=planes[tipo];
  const salida=salidaAdaptada(body,tipo);
  const normal={contexto:nivel.contexto,salida};
  if (esRespuesta(body) || (body.modo==='plan' && body.rol==='general' && !body.temaWeb))return normal;
  if (!body.ahorro || salida===nivel.salida || body.archivo ||
      /anterior|arriba|recuerda|retoma|historial|todo lo|mencion|corrige|últim|resum|contin[uú]|detalle/i.test(body.history.at(-1).text)) return normal;
  return {contexto:Math.min(nivel.contexto,body.history.at(-1).text.length<100?3200:4800),
    salida: Math.min(salida,salida<=320?192:salida<=640?480:900)};
}

// Con el ahorro manual ya activo todavía queda un pequeño margen para
// respuestas simples. Se excluyen las mismas tareas extensas y de seguimiento.
export function salidaBajoPresion(body,tipo){
  const normal=salidaAdaptada(body,tipo);
  const ahorro=economizar({...body,ahorro:true},tipo).salida;
  if(ahorro===normal)return normal;
  return Math.floor(ahorro*.85);
}
