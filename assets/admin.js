import {actualizarConsumo} from './metricas.js';
import { iniciar,cargar,limpiar } from './gestion.js';
import { planes } from './planes.js';

const $ = id => document.getElementById(id);
const numero = n => n.toLocaleString('es-SV');
const formato = (fecha, opciones) => new Intl.DateTimeFormat('es-SV', {
  ...opciones, timeZone:'America/El_Salvador'
}).format(fecha);
const nodo = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};

let datos, clave = '', campo = 'consultas', pendiente;
let vista='overview',actividad=Date.now(),generacion=0;
const limitesTiempo=10*60*1000;
function revisarTiempo() {
  if(clave && Date.now()-actividad>limitesTiempo) {
    salir();$('error').textContent='Sesión cerrada por inactividad.';
    return false;
  }
  return true;
}
for(const evento of ['pointerdown','keydown','scroll'])window.addEventListener(evento,()=>{
  if(revisarTiempo()) actividad=Date.now();
},{passive:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)revisarTiempo();});
setInterval(revisarTiempo,15000);
setInterval(()=>{if(revisarTiempo() && clave && !document.hidden && !$('action').open)actualizar(clave);},60000);
iniciar(async body=>{
  if(!revisarTiempo() || !clave || !datos?.gestion)throw new Error('Acceso restringido.');
  const ep=generacion;
  let r,d;
  try {
    r=await fetch('/api/gestion',{method:'POST',headers:{'Content-Type':'application/json','x-lumina-admin':clave},
      body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(18000)});
    d=await r.json();
  } catch {throw new Error('No se confirmó la operación. Comprueba tu conexión y vuelve a intentarlo.');}
  if(ep!==generacion) throw new Error('Sesión finalizada.');
  if(!r.ok) {
    if(r.status===401)salir();
    throw new Error(d.error||'No se pudo completar la operación.');
  }
  return d;
});
const titulos={overview:'Consumo de IA',sales:'Ventas y pases',people:'Usuarios'};
function mostrar(v,recargar=true) {
  if(!datos?.gestion && v!=='overview')return;
  vista=v;
  $('pageTitle').textContent=titulos[v];$('noticeAdmin').textContent='';
  for(const k of Object.keys(titulos))$(k).hidden=k!==vista;
  for(const boton of $('sections').children)boton.setAttribute('aria-pressed',String(boton.dataset.view===v));
  if(vista!=='overview' && recargar)cargar(vista);
}
for(const boton of $('sections').children)boton.onclick=()=>mostrar(boton.dataset.view);
function grafica() {
  const activos=campo==='activos';
  const dias = activos?datos.actividad:datos.dias;
  const max = Math.max(1, ...dias.map(d => d[campo]));
  const total = dias.reduce((n, d) => n + d[campo], 0);
  $('byCount').setAttribute('aria-pressed', String(campo === 'consultas'));
  $('byTokens').setAttribute('aria-pressed', String(campo === 'tokens'));
  $('byActive').setAttribute('aria-pressed',String(activos));
  $('chart').replaceChildren(...dias.map((d,i) => {
    const columna = document.createElement('div');
    const fecha = new Date(d.fecha + 'T12:00:00Z');
    const etiqueta = i === 6 ? 'Hoy' : formato(fecha, {weekday:'short'}).replace('.', '');
    const valor = d[campo];
    const corto = valor==null?'—':new Intl.NumberFormat('es-SV',{notation:'compact',maximumFractionDigits:1}).format(valor);
    const barra = document.createElement('i');
    barra.style.height = Math.max(2, Math.round(110 * valor / max)) + 'px';
    columna.title = d.fecha + ' · ' + (valor==null?'Sin medición':numero(valor) + ' ' + campo+(d.parcial?' · Día parcial':''));
    if(valor==null)barra.style.visibility='hidden';
    columna.setAttribute('aria-label', columna.title);
    columna.append(nodo('b', corto), barra, nodo('span', etiqueta));
    return columna;
  }));
  $('legend').textContent = activos?'Perfiles únicos por día. La raya indica días sin medición.':numero(total) + ' ' + campo + ' en los últimos 7 días';
}

function pintarProducto(producto){
  $('product').hidden=!producto;
  if(!producto)return;
  const nombres={responder:'¿Qué respondo?',plan:'De notas a plan',web:'Búsqueda web',archivo:'Adjuntos',chat:'Chat'};
  const filas=Object.entries(nombres).map(([id,nombre])=>[nombre,producto.porFuncion[id]||0]).sort((a,b)=>b[1]-a[1]);
  const total=filas.reduce((n,[,cantidad])=>n+cantidad,0);
  $('productCount').textContent=total?numero(total)+(total===1?' consulta':' consultas'):'Sin respuestas aún';
  $('breakdown').replaceChildren();
  if(total)for(const [nombre,cantidad] of filas){
    const barra=nodo('progress','');
    barra.max=total;barra.value=cantidad;barra.setAttribute('aria-label',nombre+' · '+cantidad+' de '+total);
    $('breakdown').append(nodo('span',nombre),barra,nodo('b',numero(cantidad)));
  }
  $('period48').textContent=producto.regresan===null?'La medición comienza con la primera consulta de la versión 4.8.':
    'Consultas con respuesta desde el '+producto.desde.split('-').reverse().join('/')+
    ' · Hasta 7 días. Cada consulta cuenta en una sola categoría. El primer día puede estar incompleto.';
  $('returning').hidden=producto.regresan===null;
  $('retained').textContent=numero(producto.regresan||0);
}
function pintar() {
  pintarProducto(datos.producto);
  const { dias, limites } = datos;
  const hoy = dias.at(-1);
  const p=datos.piloto;
  $('pilotCount').hidden=!p;
  $('pilotCount').textContent=p?'Prueba privada · '+(p.usados==null?'Sin datos':p.usados+' de '+p.limite+' cupos ocupados')+
    (Date.now()<p.hasta?' · Hasta el '+formato(p.hasta,{dateStyle:'medium',timeStyle:'short'}):' · Finalizada'):'';
  const [ayer,actual]=datos.actividad.slice(-2);
  $('active').textContent=numero(actual.activos);
  $('first').textContent=numero(actual.nuevos);
  const cambio=actual.activos-ayer.activos;
  $('growth').textContent=ayer.activos==null||ayer.parcial?'Sin base':ayer.activos===0?
    (cambio?'+'+numero(cambio)+' perfiles':'Sin cambio'):
    new Intl.NumberFormat('es-SV',{style:'percent',signDisplay:'exceptZero',maximumFractionDigits:1}).format(cambio/ayer.activos);
  $('audienceNote').textContent='Cada perfil cuenta una vez al recibir una respuesta. Los nuevos recibieron su primera respuesta. '+
    (actual.parcial?'Hoy se mide desde la actualización.':'Hoy está en curso. La comparación usa el día anterior completo.');
  $('smart').textContent='Búsquedas web de hoy · '+numero(actual.web)+' / '+numero(limites.web)+
    '. Solicitudes con ahorro automático · '+numero(actual.optimizadas)+'.';
  $('openSales').hidden=$('sections').hidden=!datos.gestion;
  if(datos.gestion)actualizarConsumo(datos);
  $('scope').textContent=(datos.pruebas?'Pruebas · ':'')+(datos.gestion?'Administración':'Solo lectura');
  $('minute').textContent=datos.minuto?'Últimos 60 segundos · '+numero(datos.minuto.solicitudes)+' solicitudes y '+numero(datos.minuto.entrada)+' tokens de entrada.':'';
  $('alerts').replaceChildren(...(datos.alertas||[]).map(a=>{
    const p=nodo('p',a.nombre);p.className=a.nivel;
    p.append(nodo('b',numero(a.usado)+' / '+numero(a.max)+(a.nivel==='agotado'?' · Límite alcanzado':'')));
    return p;
  }));
  $('budget').style.setProperty('--color',hoy.intentos/limites.dia>=.95?'var(--danger)':hoy.intentos/limites.dia>=.8?'var(--gold)':'var(--mint)');
  $('stamp').textContent = 'El Salvador · ' + formato(Date.now(), {dateStyle:'medium', timeStyle:'short'});
  $('count').textContent = numero(hoy.consultas);
  $('failed').textContent = numero(hoy.fallos) + ' sin completar';
  $('tokens').textContent = numero(hoy.tokens);
  $('input').textContent = numero(hoy.entrada) + ' de entrada';
  $('attempts').textContent = numero(hoy.intentos) + ' / ' + numero(limites.dia);
  $('budget').max = limites.dia;
  $('budget').value = hoy.intentos;
  $('plansToday').replaceChildren(...Object.entries(planes).map(([k,p]) => {
    const fila = document.createElement('div');
    const barra = document.createElement('progress');
    barra.max = Math.max(1, hoy.consultas);
    barra.value = hoy.planes[k];
    barra.setAttribute('aria-label', p.nombre);
    fila.append(nodo('span',p.nombre), nodo('b',numero(hoy.planes[k])), barra);
    return fila;
  }));
  $('engines').replaceChildren(...datos.motores.map(({nombre,dia,usados}) => {
    const fila = document.createElement('div');
    const barra = document.createElement('progress');
    barra.max = dia;
    barra.value = usados;
    barra.setAttribute('aria-label', nombre);
    fila.append(nodo('span',nombre),nodo('b',usados+' / '+dia),barra);
    return fila;
  }));
  $('limits').textContent = 'Hasta ' + numero(limites.minuto) + ' solicitudes y ' +
    numero(limites.entrada) + ' tokens de entrada por minuto. Se reserva el ' +
    limites.reserva + '% de la capacidad para pases activos.';
  const n = dias.reduce((t,d) => t + d.estimaciones,0);
  $('estimate').textContent = 'Los totales incluyen el uso informado por Gemini y ' + numero(n) +
    ' estimaciones en los últimos 7 días. Una interrupción sin datos de uso puede dejar tokens sin registrar.';
  grafica();
}

async function actualizar(token) {
  if (!token || pendiente) return;
  const control = pendiente = new AbortController();
  const enviar = $('login').querySelector('button');
  $('error').textContent = '';
  enviar.disabled = $('refresh').disabled = true;
  try {
    const res = await fetch('/api/uso', { headers:{'x-lumina-stats':token},
      signal:AbortSignal.any([control.signal,AbortSignal.timeout(16000)]), redirect:'error', cache:'no-store' });
    const json = await res.json();
    if (control.signal.aborted) return;
    if (!res.ok) {
      if (res.status === 401) salir();
      $('error').textContent = json.error || 'No se pudieron leer los datos.';
      return;
    }
    const inicio=!clave;
    if(datos?.gestion && !json.gestion)limpiar();
    datos = json;
    pintar();
    clave = token;
    if(inicio || !json.gestion)mostrar('overview',false);
    if(inicio)actividad=Date.now();
    $('token').value = '';
    $('gate').hidden = true;
    $('dashboard').hidden = $('logout').hidden = false;
  } catch {
    if (!control.signal.aborted) $('error').textContent = 'No se pudo actualizar el panel. Revisa tu conexión.';
  } finally {
    pendiente = null;
    enviar.disabled = $('refresh').disabled = false;
  }
}

function salir() {
  pendiente?.abort();
  generacion++;limpiar();vista='overview';
  clave = $('token').value = '';
  datos = undefined;
  $('dashboard').hidden = $('logout').hidden = true;
  $('gate').hidden = false;
  $('error').textContent = '';
}
$('login').onsubmit = e => { e.preventDefault(); actualizar($('token').value.trim()); };
$('refresh').onclick = async () => {await actualizar(clave);if(clave && vista!=='overview')mostrar(vista);};
$('logout').onclick = salir;
$('openSales').onclick=()=>{mostrar('sales');window.scrollTo(0,0);};
$('byCount').onclick = () => { campo='consultas'; grafica(); };
$('byTokens').onclick = () => { campo='tokens'; grafica(); };
$('byActive').onclick = () => { campo='activos'; grafica(); };
window.addEventListener('pagehide', salir);
