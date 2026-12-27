import { fechaLocal, planes } from './planes.js';

const DIA=86400000;
export const horasAviso=72;
export function vencePronto(expiraEn,ahora=Date.now()) {
  return expiraEn>ahora && expiraEn-ahora<=horasAviso*3600000;
}
export function plazo(expiraEn,ahora=Date.now()) {
  const horas=(expiraEn-ahora)/3600000;
  if(horas<=0)return 'Vencido';
  if(horas<1)return 'Vence en menos de 1 hora';
  const n=Math.ceil(horas);
  return 'Vence en '+n+(n===1?' hora':' horas');
}

export function periodos(hoy) {
  // Fechas civiles de El Salvador. UTC aquí solo sirve para hacer aritmética de calendario.
  const ms=Date.parse(hoy+'T00:00:00Z');
  const lunes=ms-((new Date(ms).getUTCDay()+6)%7)*DIA;
  const mes=hoy.slice(0,7)+'-01';
  const anterior=new Date(Date.parse(mes+'T00:00:00Z')-DIA).toISOString().slice(0,7);
  return {hoy,semana:new Date(lunes).toISOString().slice(0,10),mes,desde:anterior+'-01'};
}
export function balance(ventas,gastos,hoy) {
  const inicios=periodos(hoy);
  const resultado={};
  const pagos=ventas.map(v=>({fecha:fechaLocal(v.creadoEn),centavos:Math.round(v.monto*100)}));
  for(const k of ['hoy','semana','mes']) {
    const incluye=f=>f>=inicios[k] && f<=hoy;
    const seleccion=pagos.filter(v=>incluye(v.fecha));
    const ingresos=seleccion.reduce((s,v)=>s+v.centavos,0);
    const costos=Object.entries(gastos).filter(([f])=>incluye(f));
    const gasto=costos.reduce((s,[,v])=>s+v.centavos,0);
    resultado[k]={ingresos,gasto,neto:ingresos-gasto,ventas:seleccion.length,dias:costos.length};
  }
  return resultado;
}

// Las renovaciones de un ID y plan comparten un contador y extienden el plazo.
export const grupoPase=v=>v.deviceId+'_'+v.tipo;
export function cartera(ventas,ahora) {
  const vigentes=new Map(),compromisos=new Map(),pendientes=[];
  for(const v of ventas) {
    if(!planes[v.tipo]?.diarias || v.pausado || (v.expiraEn && v.expiraEn<=ahora))continue;
    const k=grupoPase(v);
    compromisos.set(k,planes[v.tipo].diarias);
    if(!v.expiraEn)pendientes.push(v);
    else if((vigentes.get(k)?.expiraEn||0)<v.expiraEn)vigentes.set(k,v);
  }
  const proximos=[...vigentes.values()].filter(v=>vencePronto(v.expiraEn,ahora)).sort((a,b)=>a.expiraEn-b.expiraEn);
  return {vigentes,pendientes,proximos,compromisos};
}
export function capacidad(datos,cartera,parcial,gratisManual=null) {
  const dias=datos.dias.filter(d=>d.intentos>0||d.consultas>0);
  const sumar=fn=>dias.reduce((s,d)=>s+fn(d),0);
  const intentos=sumar(d=>d.intentos), consultas=sumar(d=>d.consultas);
  const factor=consultas?Math.max(1,intentos/consultas):1;
  const promedio=Math.ceil(sumar(d=>d.planes?.gratis||0)/Math.max(1,dias.length));
  const gratis=gratisManual??promedio;
  const limite=datos.limites.dia;
  const quedan=Math.max(0,limite-datos.dias.at(-1).intentos);
  const carga=[...cartera.compromisos.values()].reduce((s,n)=>s+n,0);
  const total=Math.floor(limite/factor);
  const margen=total-gratis-carga;
  const motivo=parcial?'Faltan ventas anteriores para calcular la capacidad.':
    intentos&&!consultas?'Aún no hay respuestas completas para estimar el consumo.':'';
  return {limite,quedan,gratis,promedio,carga,total,factor,motivo,margen:motivo?null:margen,
    semanal:motivo?null:Math.floor(Math.max(0,margen)/planes.semanal.diarias),
    mensual:motivo?null:Math.floor(Math.max(0,margen)/planes.mensual.diarias),historico:!!consultas};
}
