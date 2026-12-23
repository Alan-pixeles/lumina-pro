import { Problema } from './db.js';
import { planes, fechaLocal, LITE, FLASH, PRO, RESPALDO } from '../assets/planes.js';

const numero = (valor, defecto, max) => {
  const n = Number(valor);
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : defecto;
};

export function limites(env = process.env) {
  return {
    dia: numero(env.LUMINA_SOLICITUDES_DIA, 100, 100000),
    web: env.LUMINA_BUSQUEDAS_DIA==='0'?0:numero(env.LUMINA_BUSQUEDAS_DIA,20,1000),
    minuto: numero(env.LUMINA_SOLICITUDES_MINUTO, 6, 500),
    entrada: numero(env.LUMINA_TOKENS_MINUTO, 60000, 5000000),
    reserva: numero(env.LUMINA_RESERVA_PORCENTAJE, 20, 90)
  };
}

// Margen frente al nivel gratuito observado. Se contabiliza cada motor
// por separado con el reinicio del proveedor, además del límite local.
const modelos = {
  [LITE]: { id:'lite', nombre:'Lumina Lite', minuto:12, dia:400 },
  [RESPALDO]: { id:'aux', nombre:'Lite de respaldo', minuto:12, dia:400 },
  [FLASH]: { id:'flash', nombre:'Lumina Flash', minuto:4, dia:16 },
  [PRO]: { id:'pro', nombre:'Lumina Pro', minuto:4, dia:16 }
};
const fechaPacifico = ms => new Intl.DateTimeFormat('en-CA', {timeZone:'America/Los_Angeles'}).format(ms);
const usoMotores = (datos, fecha) => datos?.pacifico === fecha ? datos.motores : {};

export function usoDiario(datos, fecha) {
  return datos?.fecha === fecha ? datos : { fecha, consultas: 0, tokens: 0, estimaciones: 0 };
}

// El ID visible no autoriza lecturas de otro saldo. Solo se accede a este
// contador después de verificar un pase para el mismo dispositivo y plan.
export function contadorPase(db, deviceId, tipo) {
  return db.collection('vigencias_v4').doc('uso41_' + deviceId + '_' + tipo);
}

export function resumen(uso, tipo) {
  const limite = planes[tipo].diarias;
  return { tipo, fecha: uso.fecha, usadas: uso.consultas, limite,
    restantes: limite ? Math.max(0, limite - uso.consultas) : null };
}

export function medir(meta, entrada, caracteres) {
  const real = Number.isSafeInteger(meta?.totalTokenCount) && meta.totalTokenCount > 0;
  const total = real ? meta.totalTokenCount : entrada + Math.ceil(caracteres / 3);
  const prompt = Number.isSafeInteger(meta?.promptTokenCount) ? meta.promptTokenCount : entrada;
  return { tokens: total, entrada: Math.max(0, Math.min(total, prompt)),
    estimaciones: Number(!real || !Number.isSafeInteger(meta?.promptTokenCount)) };
}

const vacio = () => ({ intentos: 0, consultas: 0, fallos: 0, tokens: 0, entrada: 0, estimaciones: 0 });
const diario = (db, fecha) => db.collection('visitas_diarias').doc(fecha);
const recientes = (lista, ahora) => (lista || []).filter(v => v.ms > ahora - 60000);
const saturada = mensaje => new Problema(429, mensaje, 'capacidad');

// Un intento de búsqueda se registra aunque no haya resultados, sin
// consumir ni una solicitud del modelo ni un crédito si la búsqueda falla.
export async function autorizarWeb(db,{fecha,huella,tipo},ahora=Date.now()){
  const pagina=diario(db,fecha),red=db.collection('altas_v4').doc('web45_'+huella);
  const tope=limites();
  await db.runTransaction(async t=>{
    const [dia,origen]=await Promise.all([t.get(pagina),t.get(red)]);
    const stats=dia.data()?.uso41||vacio();
    const disponibles=tipo==='gratis'?Math.max(1,Math.floor(tope.dia*(100-tope.reserva)/100)):tope.dia;
    if(stats.intentos>=disponibles)throw saturada('Se agotó la capacidad de hoy. Conservas tu saldo.');
    if((stats.web||0)>=tope.web)throw saturada('Se agotaron las búsquedas de hoy. Quita la búsqueda para conversar. Conservas tu saldo.');
    if(ahora-(origen.data()?.ms??-Infinity)<6000)throw saturada('Espera unos segundos antes de volver a buscar.');
    t.set(red,{ms:ahora});
    t.set(pagina,{fecha,uso41:{...stats,web:(stats.web||0)+1}},{merge:true});
  });
}

// Cada llamada de generación, incluidos los respaldos, consume una plaza.
// La reserva temporal se comparte entre instancias y los intentos no se
// devuelven ante un fallo del proveedor. El crédito del usuario se maneja aparte.
export async function registrarIntento(db, { tipo, huella, operacion, fecha, adaptable }, entrada, ahora = Date.now(), modelo = LITE) {
  const motor = modelos[modelo];
  const pacifico = fechaPacifico(ahora);
  const tope = limites();
  const libre = tipo === 'gratis';
  const capacidad = n => libre ? Math.max(1, Math.floor(n * (100 - tope.reserva) / 100)) : n;
  const pagina = diario(db, fecha);
  const ventana = db.collection('altas_v4').doc('trafico41');
  const red = db.collection('altas_v4').doc('ritmo41_' + huella);
  return db.runTransaction(async t => {
    const [dia, global, origen] = await Promise.all([pagina, ventana, red].map(ref => t.get(ref)));
    const stats = dia.data()?.uso41 || vacio();
    const ultimos = recientes(global.data()?.lista, ahora);
    const locales = recientes(origen.data()?.lista, ahora);
    const nueva = !locales.some(x => x.id === operacion);
    if (nueva && (locales.length >= 5 || ahora - (locales.at(-1)?.ms ?? -Infinity) < 3000)) {
      throw new Problema(429, 'Hay varias consultas desde tu red. Espera un momento y vuelve a intentarlo.', 'ritmo');
    }
    if (stats.intentos >= capacidad(tope.dia)) {
      throw saturada('Se agotó la capacidad de hoy para este plan. Vuelve mañana. Conservas tus créditos.');
    }
    if (ultimos.length >= capacidad(tope.minuto) ||
        ultimos.reduce((n, x) => n + x.entrada, entrada) > capacidad(tope.entrada)) {
      throw saturada('Hay mucha actividad. Espera un minuto o reduce el tamaño de tu consulta.');
    }
    const motores = usoMotores(global.data(), pacifico);
    const usados = motores[motor.id] || 0;
    if (usados >= motor.dia || ultimos.filter(v => v.motor === motor.id).length >= motor.minuto) {
      throw new Problema(429, 'Este modelo agotó su cupo. Intenta más tarde.', 'tope_modelo');
    }
    if (nueva) t.set(red, { lista: [...locales, { ms: ahora, id: operacion }] });
    const reducir=!!adaptable && (stats.intentos+1>=capacidad(tope.dia)*.75 ||
      ultimos.reduce((n,v)=>n+v.entrada,entrada)>=capacidad(tope.entrada)*.75);
    t.set(ventana, {
      desde45:global.data()?.desde45||fecha,
      desde48:global.data()?.desde48||fecha,
      pacifico, motores: { ...motores, [motor.id]: usados + 1 },
      lista: [...ultimos, { ms: ahora, entrada, id: operacion, motor: motor.id }]
    });
    t.set(pagina, { fecha, uso41: { ...stats, intentos: stats.intentos + 1,
      optimizadas:(stats.optimizadas||0)+Number(reducir) } }, { merge: true });
    return reducir;
  });
}

const funciones=['responder','plan','web','archivo','chat'];

// Preparar las escrituras por separado permite terminar todas las lecturas
// (incluidas las de invitaciones) antes de modificar un solo documento.
export async function cierreUso(db, t, reserva, datos, exito, consumo) {
  const { tipo, fecha, pase, operacion, intentos } = reserva;
  const cuenta = pase ? (await t.get(pase)).data() : datos;
  if (pase && cuenta?.reserva?.operacion !== operacion) {
    throw new Problema(409, 'La consulta del pase ya se cerró.');
  }
  const uso = usoDiario(cuenta?.uso41, fecha);
  const { tokens = 0, entrada = 0, estimaciones = 0 } = consumo || {};
  const uso41 = { fecha, consultas: uso.consultas + Number(exito),
    tokens: uso.tokens + tokens, estimaciones: uso.estimaciones + estimaciones };
  const escrituras = [];
  if (pase) escrituras.push(() => t.update(pase, { uso41, reserva: null }));
  if (intentos) {
    const pagina = diario(db, fecha);
    const stats = (await t.get(pagina)).data().uso41;
    const porPlan = { ...stats.porPlan, [tipo]: (stats.porPlan?.[tipo] || 0) + Number(exito) };
    const porFuncion={...stats.porFuncion};
    const funcion=funciones.includes(reserva.funcion)?reserva.funcion:'chat';
    if(exito)porFuncion[funcion]=(porFuncion[funcion]||0)+1;
    // La fecha ya es la del día civil en El Salvador. Una vez por perfil al volver.
    const ayer=new Date(Date.parse(fecha+'T12:00:00Z')-86400000).toISOString().slice(0,10);
    const contadores = {
      ...stats,porPlan,porFuncion,
      regresan:(stats.regresan||0)+Number(exito && datos.fechaActiva45===ayer),
      activos:(stats.activos||0)+Number(exito && datos.fechaActiva45!==fecha),
      nuevos:(stats.nuevos||0)+Number(exito && !datos.consultas),
      consultas: stats.consultas + Number(exito), fallos: stats.fallos + Number(!exito),
      tokens: stats.tokens + tokens, entrada: stats.entrada + entrada, estimaciones: stats.estimaciones + estimaciones
    };
    escrituras.push(() => t.update(pagina, { uso41: contadores }));
    if (entrada && entrada !== reserva.entrada) {
      const ref = db.collection('altas_v4').doc('trafico41');
      const lista = [...((await t.get(ref)).data()?.lista || [])];
      const ultimo = lista.findLastIndex(v => v.id === operacion);
      if (ultimo !== -1) {
        lista[ultimo] = { ...lista[ultimo], entrada };
        escrituras.push(() => t.update(ref, { lista }));
      }
    }
  }
  return { uso41, aplicar: () => escrituras.forEach(fn => fn()) };
}

export async function informe(db, ahora = Date.now()) {
  const dias = await Promise.all(Array.from({ length: 7 }, async (_, i) => {
    const fecha = fechaLocal(ahora - (6 - i) * 86400000);
    const stats = (await diario(db, fecha).get()).data()?.uso41 || vacio();
    const { consultas, intentos, fallos, tokens, entrada, estimaciones } = stats;
    const planesHoy = Object.fromEntries(Object.keys(planes).map(k => [k, stats.porPlan?.[k] || 0]));
    return { fecha, consultas, intentos, fallos, tokens, entrada, estimaciones, planes: planesHoy,
      porFuncion:stats.porFuncion,regresan:stats.regresan||0,
      actividad:{fecha,activos:stats.activos||0,nuevos:stats.nuevos||0,web:stats.web||0,optimizadas:stats.optimizadas||0} };
  }));
  const trafico = await db.collection('altas_v4').doc('trafico41').get();
  const usados = usoMotores(trafico.data(), fechaPacifico(ahora));
  const motores = Object.values(modelos).map(({id,nombre,dia}) => ({nombre,dia,usados:usados[id] || 0}));
  const ventana=recientes(trafico.data()?.lista,ahora);
  const minuto={solicitudes:ventana.length,entrada:ventana.reduce((s,x)=>s+x.entrada,0)};
  const caps=limites();
  const desde=trafico.data()?.desde45;
  const actividad=dias.map(({actividad:a})=>({
    ...a,parcial:a.fecha===desde,
    ...(desde && a.fecha<desde && {activos:null,nuevos:null})
  }));
  if(!desde)for(const a of actividad.slice(0,-1)){a.activos=null;a.nuevos=null;}
  const desde48=trafico.data()?.desde48;
  const producto={
    desde:desde48 && desde48>dias[0].fecha?desde48:dias[0].fecha,
    regresan:desde48?dias.at(-1).regresan:null,
    porFuncion:Object.fromEntries(funciones.map(k=>[k,dias.reduce((n,d)=>n+(d.porFuncion?.[k]||0),0)]))
  };
  return { dias:dias.map(({actividad,porFuncion,regresan,...d})=>d), actividad, producto, limites:caps, motores, minuto, alertas:alertas(dias.at(-1),caps,motores,minuto) };
}

// Presupuestos propios de este despliegue, independientes de otros clientes de la API.
export function alertas(hoy,caps,motores,minuto) {
  const avisos=[];
  function revisar(nombre,usado,max) {
    if (usado<0.8*max) return;
    const nivel=usado>=max?'agotado':usado>=0.95*max?'critico':'aviso';
    avisos.push({nombre,usado,max,nivel});
  }
  const gratis=Math.max(1,Math.floor(caps.dia*(100-caps.reserva)/100));
  if (hoy.intentos>=gratis && hoy.intentos<caps.dia) {
    avisos.push({nombre:'Solo quedan solicitudes para pases',usado:hoy.intentos,max:caps.dia,
      nivel:hoy.intentos>=0.95*caps.dia?'critico':'aviso'});
  } else revisar('Solicitudes de hoy',hoy.intentos,caps.dia);
  revisar('Solicitudes en 60 segundos',minuto.solicitudes,caps.minuto);
  revisar('Tokens de entrada en 60 segundos',minuto.entrada,caps.entrada);
  for(const motor of motores) revisar(motor.nombre+' hoy',motor.usados,motor.dia);
  return avisos;
}
