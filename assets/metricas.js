import {planes} from './planes.js';
import {balance,capacidad,cartera,grupoPase,periodos} from './negocio.js';

const $=id=>document.getElementById(id);
const el=(tag,txt='',cls='')=>{const n=document.createElement(tag);n.textContent=txt;n.className=cls;return n;};
const usd=centavos=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(centavos/100);
let ventas,uso,actual,gratis=null;
export const horaVentas=()=>ventas?ventas.ahora+Math.max(0,Date.now()-ventas.recibido):Date.now();
export function borrarMetricas(){
  ventas=uso=actual=null;gratis=null;
  for(const id of ['numbers','partial','projection','left','method','passSummary'])$(id).replaceChildren();
  $('forecast').hidden=$('sell').disabled=$('expenses').disabled=true;
  $('forecast').querySelector('details').open=false;
  $('freeDaily').value='';
}
export function actualizarConsumo(informe) {
  uso=informe;
  if(ventas)pintarCapacidad();
}
function pintarCapacidad() {
  if(!uso || !ventas)return;
  actual=cartera(ventas.ventas,horaVentas());
  const c=capacidad(uso,actual,ventas.parcial,gratis);
  $('forecast').hidden=false;
  if(gratis==null)$('freeDaily').value=c.promedio;
  $('left').textContent='Hoy quedan '+c.quedan+' de '+c.limite+' llamadas';
  const p=$('projection');
  p.replaceChildren();
  const mensaje=c.motivo || (c.margen<0?'Faltarían '+(-c.margen)+' consultas al día si se usa todo el cupo.':
    c.semanal===0?'Sin margen para otro pase completo.':
    (c.semanal===1?'Cabría 1 pase semanal':'Cabrían '+c.semanal+' pases semanales')+(c.mensual?' o '+c.mensual+' VIP':'')+' más.');
  p.append(el('strong',mensaje,c.motivo||!c.semanal?'caution':'positive'));
  if(!c.motivo) {
    const barra=el('progress');barra.max=Math.max(1,c.total);barra.value=Math.min(c.total,c.carga+c.gratis);
    barra.setAttribute('aria-label','Consultas diarias previstas');
    if(c.margen<0)barra.style.setProperty('--color','var(--gold)');
    p.append(barra,el('small',(c.historico?'':'Sin historial · ')+c.carga+' de pases + '+c.gratis+' gratis · '+c.total+' consultas estimadas al día'));
  }
  $('method').textContent=(c.historico?
    'Promedio de los días con actividad de los últimos 7 días. '+c.factor.toFixed(2)+' llamadas por respuesta y '+c.promedio+' consultas gratis al día.':
    'Sin historial de uso. Se estima una llamada por consulta.')+
    ' Se calcula un día completo con el límite interno de '+c.limite+' llamadas y el cupo máximo de cada pase. Los escenarios de venta son alternativos.';
}
$('freeDaily').oninput=e=>{
  const n=e.target.valueAsNumber;
  if(Number.isSafeInteger(n)&&n>=0&&n<=100000) {gratis=n;pintarCapacidad();}
};
$('freeDaily').onchange=e=>{if(!e.target.value||!e.target.validity.valid){gratis=null;pintarCapacidad();}};
$('resetFree').onclick=()=>{gratis=null;pintarCapacidad();};
export function cargarMetricas(r,filtrar) {
  ventas={...r,recibido:Date.now()};
  $('expenses').disabled=$('sell').disabled=false;
  const totales=balance(r.ventas,r.gastos,r.hoy);
  const resumen=$('numbers');
  resumen.replaceChildren();
  for(const [k,titulo] of [['hoy','Hoy'],['semana','Esta semana'],['mes','Este mes']]) {
    const b=totales[k],fila=el('div');
    const nombre=el('b',titulo);
    nombre.append(el('small',b.ventas+(b.ventas===1?' venta':' ventas')));
    const cantidad=el('strong',usd(b.neto),b.neto<0?'negative':'positive');
    if(k==='hoy')cantidad.id='revenue';
    fila.append(nombre,cantidad,el('span',usd(b.ingresos)+' en ventas'),el('span',usd(b.gasto)+' en gastos'));
    resumen.append(fila);
  }
  $('partial').textContent=(r.parcial?'Datos parciales de las últimas 500 ventas. ':'')+
    (totales.mes.dias?'Ventas menos los gastos que registraste.':'Aún no registraste gastos este mes. Por ahora, el cálculo mensual solo incluye ventas.');
  pintarCapacidad();
  const lista=$('passSummary');lista.replaceChildren();
  for(const [n,nombre,filtro] of [[actual.vigentes.size,'vigentes','Activo'],[actual.pendientes.length,'sin activar','Sin activar'],[actual.proximos.length,'vencen en 72 h','Por vencer']]) {
    const leyenda=filtro==='Por vencer'?n+' por vencer · 72 h':n+' '+(n===1&&filtro==='Activo'?'vigente':nombre);
    const b=el('button',leyenda,filtro==='Por vencer'&&n?'urgent':'');
    b.type='button';b.onclick=()=>filtrar(filtro);lista.append(b);
  }
}
export function previsionVenta(deviceId,tipo) {
  if(!ventas||!uso)return 'Revisa la capacidad en Ventas antes de emitir un pase.';
  const grupo=grupoPase({deviceId,tipo});
  if(actual.compromisos.has(grupo))return 'Ese ID ya tiene este plan. La renovación conserva su cupo diario.';
  const c=capacidad(uso,actual,ventas.parcial,gratis);
  if(c.motivo)return c.motivo;
  return c.margen<planes[tipo].diarias?'El cupo diario estimado no alcanza para otro pase de este tipo. Revisa la capacidad antes de confirmar.':
    'Tras esta venta quedarían unas '+(c.margen-planes[tipo].diarias)+' consultas diarias de margen.';
}
export function editarGastos(panel,boton,ejecutar,pedir,terminar) {
  const registro=ventas;
  const input=(tipo,titulo)=>{
    const l=el('label',titulo),n=el('input');n.type=tipo;l.append(n);panel.append(l);return n;
  };
  const f=input('date','Día en El Salvador');
  f.min=periodos(registro.hoy).desde;f.max=f.value=registro.hoy;
  const monto=input('text','Gastos totales del día en USD');
  monto.inputMode='decimal';monto.maxLength=9;monto.placeholder='0.00';
  const info=el('small');
  f.onchange=()=>{
    const d=registro.gastos[f.value];
    monto.value=d?(d.centavos/100).toFixed(2):'';
    info.textContent=(d?'Registrado para ese día, '+usd(d.centavos)+'. ':'')+'El importe sustituye al total del día. Incluye comisiones y otros costos. Usa 0 para corregirlo.';
  };
  f.onchange();
  panel.append(info,boton('Guardar total del día',()=>ejecutar(async()=>{
    if(!f.value||!f.validity.valid||!/^\d{1,6}([.,]\d{1,2})?$/.test(monto.value.trim()))throw new Error('Elige un día válido e ingresa un importe con hasta dos decimales.');
    const centavos=Math.round(100*Number(monto.value.replace(',','.')));
    await pedir({accion:'gasto',fecha:f.value,centavos,revision:registro.gastos[f.value]?.revision||0});
    await terminar();
  }),'primary'));
}
