import {vozValida} from './voz.js';
// Solo se agregan a la consulta las preferencias aprobadas y la especialidad activa.
export const especialidades=['general','profesor','software','negocios','traductor','redactor','seguridad','salud'];
export const estilos={breve:'Responde de forma breve.',pasos:'Organiza la respuesta en pasos.',ejemplos:'Incluye ejemplos prácticos.',simple:'Usa lenguaje sencillo.'};
export const maxRecuerdos=5, largoRecuerdo=120;
const normalizar=texto=>texto.trim().replace(/\s+/g,' ').toLocaleLowerCase('es');
export function opcionesValidas(valor) {
  const porRol={};
  for(const rol of especialidades) {
    const nota=valor?.porRol?.[rol];
    if (typeof nota==='string' && nota.trim()) porRol[rol]=nota.trim().slice(0,350);
  }
  const salida={...vozValida(valor),porRol,pausada:valor?.pausada===true,ahorro:valor?.ahorro!==false};
  if(typeof valor?.estilo==='string'&&Object.hasOwn(estilos,valor.estilo))salida.estilo=valor.estilo;
  const notas=new Map();
  if(Array.isArray(valor?.recuerdos))for(const entrada of valor.recuerdos.slice(0,maxRecuerdos)) {
    if(typeof entrada!=='string'||!entrada.trim())continue;
    const texto=entrada.trim().replace(/\s+/g,' ').slice(0,largoRecuerdo);
    notas.set(normalizar(texto),texto);
  }
  if(notas.size)salida.recuerdos=[...notas.values()];
  return salida;
}
export function recordar(memoria,opciones,rol) {
  if (opciones.pausada) return '';
  const estilo=opciones.estilo && Object.hasOwn(estilos,opciones.estilo)?estilos[opciones.estilo]:'';
  const textos=[estilo,memoria,...(opciones.recuerdos||[]),opciones.porRol[rol]].filter(Boolean);
  return [...new Set(textos)].join('\n');
}
export function sugerir(texto,memoria,opciones,rol) {
  if(opciones.pausada)return '';
  const directo=/^(?:recuerda que|ten en cuenta que|mi preferencia es|guarda en (?:tu )?memoria que)\s+(.{3,300})$/i.exec(texto)?.[1];
  const nota=directo||(/^(?:prefiero |ll[aá]mame |me gusta que |quiero que siempre ).{2,100}$/i.test(texto)?texto:'');
  if(!nota || /(?:contrase[ñn]a|clave|token|tarjeta|c[oó]digo privado|api key|@|\d{7})/i.test(nota))return '';
  return normalizar(recordar(memoria,opciones,rol)).includes(normalizar(nota))?'':nota.trim();
}
