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
function grafica() {
  const dias = datos.dias;
  const max = Math.max(1, ...dias.map(d => d[campo]));
  const total = dias.reduce((n, d) => n + d[campo], 0);
  $('byCount').setAttribute('aria-pressed', String(campo === 'consultas'));
  $('byTokens').setAttribute('aria-pressed', String(campo === 'tokens'));
  $('chart').replaceChildren(...dias.map((d,i) => {
    const columna = document.createElement('div');
    const fecha = new Date(d.fecha + 'T12:00:00Z');
    const etiqueta = i === 6 ? 'Hoy' : formato(fecha, {weekday:'short'}).replace('.', '');
    const valor = d[campo];
    const corto = new Intl.NumberFormat('es-SV',{notation:'compact',maximumFractionDigits:1}).format(valor);
    const barra = document.createElement('i');
    barra.style.height = Math.max(2, Math.round(110 * valor / max)) + 'px';
    columna.title = d.fecha + ' · ' + numero(valor) + ' ' + campo;
    columna.setAttribute('aria-label', columna.title);
    columna.append(nodo('b', corto), barra, nodo('span', etiqueta));
    return columna;
  }));
  $('legend').textContent = numero(total) + ' ' + campo + ' en los últimos 7 días';
}

function pintar() {
  const { dias, limites } = datos;
  const hoy = dias.at(-1);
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
    datos = json;
    pintar();
    clave = token;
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
  clave = $('token').value = '';
  datos = undefined;
  $('dashboard').hidden = $('logout').hidden = true;
  $('gate').hidden = false;
  $('error').textContent = '';
}
$('login').onsubmit = e => { e.preventDefault(); actualizar($('token').value.trim()); };
$('refresh').onclick = () => actualizar(clave);
$('logout').onclick = salir;
$('byCount').onclick = () => { campo='consultas'; grafica(); };
$('byTokens').onclick = () => { campo='tokens'; grafica(); };
window.addEventListener('pagehide', salir);
