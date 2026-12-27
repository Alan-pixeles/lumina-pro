import { LITE, FLASH, PRO } from './planes.js';

export const modelos = {
  [LITE]: ['Lumina Lite','Zap','Respuestas breves para el día a día'],
  [FLASH]: ['Lumina Flash','Layers','Equilibrio entre rapidez y detalle'],
  [PRO]: ['Lumina Pro','Brain','Para problemas de varios pasos']
};

export const proximosModelos = [
  ['Lumina Ultra', 'Sparkles', 'Razonamiento profundo y análisis de próxima generación']
];

export const roles = {
  general: ['Asistente general','Sparkles','Ideas, preguntas y tareas diarias','¿En qué puedo','ayudarte?',[
    ['Lightbulb','Dame ideas','Explora nuevas posibilidades','Dame cinco ideas originales para '],
    ['ListChecks','Organiza mi día','Prioriza lo más importante','Ayúdame a organizar mi día con estas tareas y horarios: '],
    ['FileSpreadsheet','Crea un documento','Descárgalo en PDF, Word o Excel','Prepara un documento con título y una tabla sobre ']
  ]],
  profesor: ['Tutor académico','GraduationCap','Conceptos, ejercicios y guías de estudio','¿Qué quieres','aprender hoy?',[
    ['BookOpen','Explícame un tema','Con ejemplos paso a paso','Explícame paso a paso, con un ejemplo sencillo, el siguiente tema: '],
    ['Calculator','Resuelve un ejercicio','Entiende cada operación','Ayúdame a resolver este ejercicio y explica cada paso: '],
    ['ClipboardList','Ponme a prueba','Crea un examen de práctica','Hazme cinco preguntas, una por una, y evalúa mis respuestas sobre ']
  ]],
  software: ['Ingeniero de software','Code2','Código, aplicaciones y depuración','¿Qué vamos a','construir?',[
    ['Laptop','Crea una web','Prueba el resultado aquí','Crea una página web adaptable en un solo archivo HTML con esta idea: '],
    ['Bug','Corrige un error','Revisa el código y las pruebas','Analiza el error y propón una corrección con una prueba para este código: '],
    ['Braces','Explícame el código','Entiende cada función','Explica cómo funciona este código y qué podría simplificar: ']
  ]],
  negocios: ['Estratega de negocios','ChartNoAxesCombined','Costos, ventas y oportunidades','¿Qué negocio','quieres impulsar?',[
    ['Target','Valida mi idea','Conoce a tus primeros clientes','Ayúdame a validar esta idea de negocio con clientes reales: '],
    ['Calculator','Calcula mis costos','Compara precio y margen','Calcula el punto de equilibrio con estos costos y precios: '],
    ['Megaphone','Aumenta las ventas','Prepara un plan de acción','Diseña un plan de ventas de 30 días para ']
  ]],
  traductor: ['Traductor lingüístico','Languages','Traducción adaptada al contexto','¿Qué quieres','traducir?',[
    ['Languages','Traduce un texto','Conserva su significado','Traduce al inglés con un tono natural: '],
    ['Mail','Adapta un correo','Usa un tono profesional','Adapta este correo al español profesional para Latinoamérica: '],
    ['Globe','Compara expresiones','Aprende cuándo usarlas','Compara el significado y el uso de estas expresiones: ']
  ]],
  redactor: ['Redactor creativo','Feather','Historias, publicaciones y mensajes','¿Qué quieres','escribir hoy?',[
    ['PencilLine','Mejora un texto','Mantén tu estilo personal','Mejora la claridad de este texto sin cambiar mi estilo: '],
    ['Megaphone','Crea una publicación','Conecta con tu audiencia','Escribe una publicación para redes sociales sobre '],
    ['Play','Escribe un guion','Dale ritmo a tu video','Escribe un guion de 30 segundos para un video sobre ']
  ]],
  seguridad: ['Ciberseguridad','ShieldCheck','Protección de datos y cuentas','¿Qué necesitas','proteger?',[
    ['LockKeyhole','Protege tus cuentas','Revisa los ajustes esenciales','Dame una lista de medidas para proteger mis cuentas de '],
    ['Mail','Reconoce un fraude','Identifica señales de alerta','Ayúdame a detectar señales de fraude en este mensaje sin datos personales: '],
    ['Smartphone','Cuida tu celular','Mejora la privacidad','Guíame para revisar la privacidad de mi teléfono ']
  ]],
  salud: ['Asistente de salud','Leaf','Orientación informativa, no reemplaza al médico','¿Qué quieres','consultar?',[
    ['Info','Entiende un síntoma','Qué puede significar y cuándo consultar','Explícame de forma general qué puede significar este síntoma y cuándo conviene ir al médico: '],
    ['ClipboardList','Conoce un medicamento','Para qué sirve y qué precauciones tiene','Dame información general sobre este medicamento: para qué se usa, precauciones y cuándo consultar a un profesional: '],
    ['Leaf','Hábitos saludables','Alimentación, sueño y descanso','Dame consejos prácticos y realistas de bienestar sobre ']
  ]]
};

// Mantiene los 12 intercambios más recientes que caben y, si se recorta, el primero.
export function contexto(mensajes, pregunta) {
  const turnos = mensajes.map(m => ({
    role:m.role, text:((m.adjuntoNombre ? '[Adjunto: '+m.adjuntoNombre+']\n' : '') + (m.texto || '')).trim()
  }));
  const par = i => [turnos[i],turnos[i+1]];
  const coste = p => p[0].text.length+p[1].text.length;
  let faltan = 90000 - pregunta.length, previos = [];
  for(let i=turnos.length-2;i>=0 && previos.length<24;i-=2) {
    const p=par(i);
    if (p[0].role!=='user'||p[1].role!=='model'||!p[0].text||!p[1].text) continue;
    if (coste(p)>faltan) break;
    previos.unshift(...p);
    faltan-=coste(p);
  }
  if (turnos.length>=2 && previos.length<turnos.length && previos.length>=4 &&
      turnos[0].role==='user' && turnos[1].role==='model' && turnos[0].text && turnos[1].text &&
      !previos.includes(turnos[0]) && coste(par(0))<=faltan+coste(previos)) {
    previos.splice(0,2,...par(0));
  }
  return [...previos,{role:'user',text:pregunta}];
}

export async function recibir(response, progreso) {
  if (!response.ok) {
    const info = await response.json().catch(()=>({}));
    const mensaje = response.status === 413 ? 'El archivo o el mensaje es demasiado grande.' : 'No se pudo procesar tu consulta.';
    throw Object.assign(new Error(info.error || mensaje),{ codigo:info.codigo });
  }
  if (!response.body) throw new Error('No se recibió la respuesta.');
  const reader=response.body.getReader(), decoder=new TextDecoder();
  let resto='', texto='';
  while(true) {
    const {done,value} = await reader.read();
    resto+=decoder.decode(value,{stream:!done});
    const lineas=resto.split('\n');
    resto=done?'':lineas.pop();
    for(const linea of lineas) {
      if(!linea.trim()) continue;
      const ev=JSON.parse(linea);
      if (ev.error) throw new Error(ev.error);
      if (ev.texto) { texto+=ev.texto; progreso(texto,ev.modelo); }
      if (ev.fin && texto.trim()) return {...ev,texto};
    }
    if(done) throw new Error('La conexión se interrumpió. Intenta de nuevo.');
  }
}
