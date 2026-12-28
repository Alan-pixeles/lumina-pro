import {actualizarConsumo} from './metricas.js';
import { iniciar,cargar,limpiar,abrirNuevaVenta } from './gestion.js';
import { planes } from './planes.js';

const $ = id => document.getElementById(id);
const numero = n => Number(n||0).toLocaleString('es-SV');
const formato = (fecha, opciones) => new Intl.DateTimeFormat('es-SV', {
  ...opciones, timeZone:'America/El_Salvador'
}).format(fecha);
const nodo = (tag, text='', cls='') => {
  const el = document.createElement(tag);
  el.textContent = text;
  if(cls) el.className = cls;
  return el;
};

// Tema claro / oscuro sincronizado con la preferencia local
function aplicarTema(light) {
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = light ? '#f8faff' : '#090c14';
  const btn = $('themeAdmin');
  if (btn) {
    const use = btn.querySelector('use');
    if (use) use.setAttribute('href', '/assets/icons.svg#' + (light ? 'Moon' : 'Sun'));
  }
  try { localStorage.setItem('lumina_tema', light ? 'light' : 'dark'); } catch {}
}
aplicarTema((()=>{try{return localStorage.getItem('lumina_tema')==='light';}catch{return false;}})());
$('themeAdmin').onclick = () => aplicarTema(document.documentElement.dataset.theme !== 'light');

// Instalación PWA independiente para Lumina Admin
const esAppInstalada = () =>
  matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let eventoInstalar = null;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
$('installAdmin').hidden = esAppInstalada();
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  eventoInstalar = e;
  if (!esAppInstalada()) $('installAdmin').hidden = false;
});
window.addEventListener('appinstalled', () => {
  eventoInstalar = null;
  $('installAdmin').hidden = true;
  if ($('noticeAdmin')) $('noticeAdmin').textContent = 'Lumina Pro Admin instalada como aplicación.';
});
$('installAdmin').onclick = async () => {
  if (eventoInstalar) {
    const ev = eventoInstalar;
    eventoInstalar = null;
    await ev.prompt();
    return;
  }
  const panel = $('panel'), dialogo = $('action');
  panel.replaceChildren();
  $('actionTitle').textContent = 'Instalar Lumina Admin como app';
  $('actionError').textContent = '';
  const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  panel.append(
    nodo('p', esIOS
      ? 'En Safari toca el botón Compartir (cuadro con flecha hacia arriba) y elige «Añadir a pantalla de inicio».'
      : 'En Chrome (Android o PC), abre el menú de tres puntos (⋮) y selecciona «Instalar aplicación» o «Añadir a pantalla de inicio».'),
    nodo('small', 'Se instalará con el icono dorado de Lumina Admin separado de la app de usuarios para que abras tu centro de control en 1 toque.'),
    (()=>{const b=nodo('button','Entendido','primary');b.type='button';b.onclick=()=>dialogo.close();return b;})()
  );
  if (!dialogo.open) dialogo.showModal();
};

// Utilidades de países y banderas en español para todo el mundo
const nombresPais = typeof Intl.DisplayNames === 'function'
  ? new Intl.DisplayNames(['es'], { type: 'region' })
  : null;

function banderaPais(codigo) {
  if (!/^[A-Z]{2}$/.test(codigo) || codigo === 'XX') return '🌐';
  return String.fromCodePoint(...[...codigo].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
}

function nombrePais(codigo) {
  if (!/^[A-Z]{2}$/.test(codigo) || codigo === 'XX') return 'Ubicación sin determinar';
  try { return nombresPais?.of(codigo) || codigo; } catch { return codigo; }
}

function haceCuanto(ms) {
  const seg = Math.max(1, Math.round((Date.now() - Number(ms || Date.now())) / 1000));
  if (seg < 60) return `Hace ${seg} s`;
  const min = Math.floor(seg / 60);
  if (min < 60) return `Hace ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `Hace ${h} h` : formato(ms, { dateStyle:'short', timeStyle:'short' });
}

const etiquetaAccion = {
  visita: 'Abrió Lumina Pro',
  imagen: 'Creó imagen FLUX',
  chat: 'Envió consulta IA',
  archivo: 'Creó documento',
  activo: 'En sesión activa'
};

let datos, clave = '', campo = 'consultas', pendiente;
let vista = 'overview', actividad = Date.now(), generacion = 0;
let modoGeo = 'hoy', enVivo = true;
const limitesTiempo = 10 * 60 * 1000;

function revisarTiempo() {
  if (clave && Date.now() - actividad > limitesTiempo) {
    salir(); $('error').textContent = 'Sesión cerrada por inactividad.';
    return false;
  }
  return true;
}
for (const evento of ['pointerdown', 'keydown', 'scroll']) window.addEventListener(evento, () => {
  if (revisarTiempo()) actividad = Date.now();
}, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) revisarTiempo(); });
setInterval(revisarTiempo, 15000);
// Auto-actualización en tiempo real cada 20 segundos cuando En vivo está activo
setInterval(() => {
  if (enVivo && revisarTiempo() && clave && !document.hidden && !$('action').open) {
    actualizar(clave, true);
  }
}, 20000);

$('liveToggle').onclick = () => {
  enVivo = !enVivo;
  $('liveToggle').setAttribute('aria-pressed', String(enVivo));
  $('liveLabel').textContent = enVivo ? 'En vivo' : 'Pausado';
  if (enVivo && clave) actualizar(clave, true);
};

async function accionGestion(body) {
  if (!revisarTiempo() || !clave || !datos?.gestion) throw new Error('Acceso restringido.');
  const ep = generacion;
  let r, d;
  try {
    r = await fetch('/api/gestion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-lumina-admin': clave },
      body: JSON.stringify(body),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(25000)
    });
    d = await r.json();
  } catch { throw new Error('No se confirmó la operación. Comprueba tu conexión y vuelve a intentarlo.'); }
  if (ep !== generacion) throw new Error('Sesión finalizada.');
  if (!r.ok) {
    if (r.status === 401) salir();
    throw new Error(d.error || 'No se pudo completar la operación.');
  }
  return d;
}
iniciar(accionGestion);

const titulos = {
  overview: 'Centro de control',
  world: 'Países en tiempo real',
  sales: 'Claves, pases y finanzas',
  people: 'Usuarios y créditos'
};

function mostrar(v, recargar = true) {
  if (!datos?.gestion && (v === 'sales' || v === 'people')) return;
  vista = v;
  $('pageTitle').textContent = titulos[v];
  $('noticeAdmin').textContent = '';
  for (const k of Object.keys(titulos)) $(k).hidden = k !== vista;
  for (const boton of $('sections').children) {
    boton.setAttribute('aria-pressed', String(boton.dataset.view === v));
  }
  if ((vista === 'sales' || vista === 'people') && recargar) cargar(vista);
}
for (const boton of $('sections').children) boton.onclick = () => mostrar(boton.dataset.view);

function pintarListaPaises(destino, lista, mapaOnline, limite = null, filtroTexto = '') {
  destino.replaceChildren();
  const q = filtroTexto.trim().toLocaleLowerCase();
  const filtrada = lista.filter(x => !q || nombrePais(x.pais).toLocaleLowerCase().includes(q) || x.pais.toLowerCase().includes(q));
  const items = limite ? filtrada.slice(0, limite) : filtrada;
  if (!items.length) {
    destino.append(nodo('p', q ? 'Ningún país coincide con la búsqueda.' : 'Aún no hay accesos geolocalizados. Se registrarán automáticamente en cuanto entren usuarios.', 'empty'));
    return;
  }
  const total = filtrada.reduce((s, x) => s + x.total, 0) || 1;
  const max = Math.max(1, items[0].total);
  for (const item of items) {
    const fila = nodo('div', '', 'geo-row');
    const head = nodo('div', '', 'geo-row-head');
    const izq = nodo('span', '', 'geo-name');
    izq.append(nodo('i', banderaPais(item.pais), 'geo-flag'), nodo('b', nombrePais(item.pais)));
    const online = mapaOnline.get(item.pais) || 0;
    if (online > 0) {
      izq.append(nodo('em', online + ' en línea', 'geo-online-badge'));
    }
    const pct = Math.round((item.total / total) * 100);
    const der = nodo('span', numero(item.total) + ' (' + pct + '%)', 'geo-val');
    head.append(izq, der);
    const barra = nodo('progress', '');
    barra.max = max;
    barra.value = item.total;
    barra.setAttribute('aria-label', nombrePais(item.pais) + ': ' + item.total);
    fila.append(head, barra);
    destino.append(fila);
  }
}

function pintarFeed(destino, recientes, limite = 7) {
  destino.replaceChildren();
  const items = (recientes || []).slice(0, limite);
  if (!items.length) {
    destino.append(nodo('p', 'Esperando actividad en tiempo real…', 'empty'));
    return;
  }
  for (const ev of items) {
    const row = nodo('div', '', 'feed-row');
    const flag = nodo('span', banderaPais(ev.pais), 'geo-flag');
    const info = nodo('div', '', 'feed-info');
    const lugar = (ev.ciudad ? ev.ciudad + ', ' : '') + nombrePais(ev.pais);
    info.append(
      nodo('strong', lugar),
      nodo('small', etiquetaAccion[ev.accion] || 'Actividad en Lumina Pro')
    );
    const hora = nodo('time', haceCuanto(ev.en));
    row.append(flag, info, hora);
    destino.append(row);
  }
}

function pintarGeo() {
  const g = datos?.geo || {
    enLinea: 0, enLineaPorPais: [], paisesHoy: [], paisesTotal: [],
    totalPaises: 0, visitasGeoHoy: 0, visitasGeoTotal: 0, imagenesHoy: 0, recientes: []
  };
  const mapaOnline = new Map((g.enLineaPorPais || []).map(x => [x.pais, x.total]));
  const lista = modoGeo === 'hoy' ? (g.paisesHoy || []) : (g.paisesTotal || []);

  // KPIs en Resumen
  $('onlineNow').textContent = numero(g.enLinea);
  const topOnline = g.enLineaPorPais?.[0];
  $('onlineMeta').textContent = topOnline
    ? 'Liderando: ' + banderaPais(topOnline.pais) + ' ' + nombrePais(topOnline.pais) + ' (' + topOnline.total + ')'
    : 'Últimos 5 minutos en tiempo real';
  $('worldCount').textContent = numero(g.totalPaises);
  const paisesHoyReales = (g.paisesHoy || []).filter(x => x.pais !== 'XX').length;
  $('worldMeta').textContent = paisesHoyReales
    ? paisesHoyReales + (paisesHoyReales === 1 ? ' país activo hoy' : ' países activos hoy')
    : 'Listo para tráfico global';
  $('imagesToday').textContent = numero(g.imagenesHoy || 0);

  // Botones de conmutación Hoy / Histórico
  $('geoTodayBtn').setAttribute('aria-pressed', String(modoGeo === 'hoy'));
  $('geoTotalBtn').setAttribute('aria-pressed', String(modoGeo === 'total'));
  $('worldModeToday').setAttribute('aria-pressed', String(modoGeo === 'hoy'));
  $('worldModeAll').setAttribute('aria-pressed', String(modoGeo === 'total'));

  // Resumen compacto en Overview
  pintarListaPaises($('geoBars'), lista, mapaOnline, 6);
  pintarFeed($('geoFeed'), g.recientes, 6);

  // Pestaña dedicada Mundo
  $('worldOnline').textContent = numero(g.enLinea);
  $('worldCountriesToday').textContent = numero(paisesHoyReales);
  $('worldVisitsToday').textContent = numero(g.visitasGeoHoy) + ' accesos geolocalizados hoy';
  $('worldCountriesTotal').textContent = numero(g.totalPaises);
  $('worldVisitsTotal').textContent = numero(g.visitasGeoTotal) + ' accesos históricos';
  pintarListaPaises($('worldTable'), lista, mapaOnline, null, $('findCountry').value || '');
  pintarFeed($('worldFeed'), g.recientes, 24);
}

function exportarGeoCsv() {
  const g = datos?.geo;
  if (!g) return;
  const lista = modoGeo === 'hoy' ? (g.paisesHoy || []) : (g.paisesTotal || []);
  if (!lista.length) return;
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const filas = [['Código', 'País', modoGeo === 'hoy' ? 'Visitas hoy' : 'Visitas totales']];
  for (const x of lista) filas.push([x.pais, nombrePais(x.pais), x.total]);
  const csv = '\uFEFF' + filas.map(r => r.map(esc).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'lumina-pro-paises-' + modoGeo + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function grafica() {
  const activos = campo === 'activos';
  const dias = activos ? datos.actividad : datos.dias;
  const max = Math.max(1, ...dias.map(d => d[campo]));
  const total = dias.reduce((n, d) => n + d[campo], 0);
  $('byCount').setAttribute('aria-pressed', String(campo === 'consultas'));
  $('byTokens').setAttribute('aria-pressed', String(campo === 'tokens'));
  $('byActive').setAttribute('aria-pressed', String(activos));
  $('chart').replaceChildren(...dias.map((d, i) => {
    const columna = document.createElement('div');
    const fecha = new Date(d.fecha + 'T12:00:00Z');
    const etiqueta = i === 6 ? 'Hoy' : formato(fecha, { weekday: 'short' }).replace('.', '');
    const valor = d[campo];
    const corto = valor == null ? '—' : new Intl.NumberFormat('es-SV', { notation: 'compact', maximumFractionDigits: 1 }).format(valor);
    const barra = document.createElement('i');
    barra.style.height = Math.max(2, Math.round(110 * valor / max)) + 'px';
    columna.title = d.fecha + ' · ' + (valor == null ? 'Sin medición' : numero(valor) + ' ' + campo + (d.parcial ? ' · Día parcial' : ''));
    if (valor == null) barra.style.visibility = 'hidden';
    columna.setAttribute('aria-label', columna.title);
    columna.append(nodo('b', corto), barra, nodo('span', etiqueta));
    return columna;
  }));
  $('legend').textContent = activos
    ? 'Perfiles únicos por día. La raya indica días sin medición.'
    : numero(total) + ' ' + campo + ' en los últimos 7 días';
}

function pintarProducto(producto) {
  $('product').hidden = !producto;
  if (!producto) return;
  const nombres = { responder: '¿Qué respondo?', plan: 'De notas a plan', web: 'Búsqueda web', archivo: 'Adjuntos', chat: 'Chat' };
  const filas = Object.entries(nombres).map(([id, nombre]) => [nombre, producto.porFuncion[id] || 0]).sort((a, b) => b[1] - a[1]);
  const total = filas.reduce((n, [, cantidad]) => n + cantidad, 0);
  $('productCount').textContent = total ? numero(total) + (total === 1 ? ' consulta' : ' consultas') : 'Sin respuestas aún';
  $('breakdown').replaceChildren();
  if (total) for (const [nombre, cantidad] of filas) {
    const barra = nodo('progress', '');
    barra.max = total; barra.value = cantidad;
    barra.setAttribute('aria-label', nombre + ' · ' + cantidad + ' de ' + total);
    $('breakdown').append(nodo('span', nombre), barra, nodo('b', numero(cantidad)));
  }
  $('period48').textContent = producto.regresan === null
    ? 'La medición comienza con la primera consulta registrada.'
    : 'Consultas con respuesta desde el ' + producto.desde.split('-').reverse().join('/') + ' · Hasta 7 días.';
  $('returning').hidden = producto.regresan === null;
  $('retained').textContent = numero(producto.regresan || 0);
}

function pintar() {
  pintarGeo();
  pintarProducto(datos.producto);
  const { dias, limites } = datos;
  const hoy = dias.at(-1);
  const p = datos.piloto;
  $('pilotCount').hidden = !p;
  $('pilotCount').textContent = p ? 'Prueba privada · ' + (p.usados == null ? 'Sin datos' : p.usados + ' de ' + p.limite + ' cupos ocupados') +
    (Date.now() < p.hasta ? ' · Hasta el ' + formato(p.hasta, { dateStyle: 'medium', timeStyle: 'short' }) : ' · Finalizada') : '';
  const [ayer, actual] = datos.actividad.slice(-2);
  $('active').textContent = numero(actual.activos);
  $('first').textContent = numero(actual.nuevos);
  const cambio = actual.activos - ayer.activos;
  $('growth').textContent = ayer.activos == null || ayer.parcial ? 'Sin base' : ayer.activos === 0
    ? (cambio ? '+' + numero(cambio) + ' perfiles' : 'Sin cambio')
    : new Intl.NumberFormat('es-SV', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1 }).format(cambio / ayer.activos);
  $('audienceNote').textContent = 'Cada perfil cuenta una vez al recibir respuesta. ' +
    (actual.parcial ? 'Hoy se mide desde la actualización.' : 'Comparación frente al día anterior completo.');
  $('smart').textContent = 'Búsquedas web de hoy · ' + numero(actual.web) + ' / ' + numero(limites.web) +
    '. Solicitudes con ahorro automático · ' + numero(actual.optimizadas) + '.';

  $('sections').hidden = false;
  for (const btn of $('sections').children) {
    const soloAdmin = btn.dataset.view === 'sales' || btn.dataset.view === 'people';
    btn.hidden = soloAdmin && !datos.gestion;
  }
  $('openSales').hidden = $('quickSell').hidden = $('resetPanel').hidden = !datos.gestion;
  if (datos.gestion) actualizarConsumo(datos);
  $('scope').textContent = (datos.pruebas ? 'Vista previa · ' : 'Producción · ') + (datos.gestion ? 'Control total' : 'Solo lectura');
  $('minute').textContent = datos.minuto
    ? 'Últimos 60 segundos · ' + numero(datos.minuto.solicitudes) + ' solicitudes y ' + numero(datos.minuto.entrada) + ' tokens de entrada.'
    : '';
  $('alerts').replaceChildren(...(datos.alertas || []).map(a => {
    const p = nodo('p', a.nombre); p.className = a.nivel;
    p.append(nodo('b', numero(a.usado) + ' / ' + numero(a.max) + (a.nivel === 'agotado' ? ' · Límite alcanzado' : '')));
    return p;
  }));
  $('budget').style.setProperty('--color', hoy.intentos / limites.dia >= .95 ? 'var(--danger)' : hoy.intentos / limites.dia >= .8 ? 'var(--gold)' : 'var(--mint)');
  $('stamp').textContent = 'El Salvador · Actualizado ' + formato(Date.now(), { dateStyle: 'medium', timeStyle: 'medium' });
  $('count').textContent = numero(hoy.consultas);
  $('failed').textContent = numero(hoy.fallos) + ' sin completar';
  $('tokens').textContent = numero(hoy.tokens);
  $('input').textContent = numero(hoy.entrada) + ' de entrada';
  $('attempts').textContent = numero(hoy.intentos) + ' / ' + numero(limites.dia);
  $('budget').max = limites.dia;
  $('budget').value = hoy.intentos;
  $('plansToday').replaceChildren(...Object.entries(planes).map(([k, p]) => {
    const fila = document.createElement('div');
    const barra = document.createElement('progress');
    barra.max = Math.max(1, hoy.consultas);
    barra.value = hoy.planes[k];
    barra.setAttribute('aria-label', p.nombre);
    fila.append(nodo('span', p.nombre), nodo('b', numero(hoy.planes[k])), barra);
    return fila;
  }));
  $('engines').replaceChildren(...datos.motores.map(({ nombre, dia, usados }) => {
    const fila = document.createElement('div');
    const barra = document.createElement('progress');
    barra.max = dia;
    barra.value = usados;
    barra.setAttribute('aria-label', nombre);
    fila.append(nodo('span', nombre), nodo('b', usados + ' / ' + dia), barra);
    return fila;
  }));
  $('limits').textContent = 'Hasta ' + numero(limites.minuto) + ' solicitudes y ' +
    numero(limites.entrada) + ' tokens de entrada por minuto. Se reserva el ' +
    limites.reserva + '% de la capacidad para pases activos.';
  const n = dias.reduce((t, d) => t + d.estimaciones, 0);
  $('estimate').textContent = 'Los totales incluyen el uso informado por Gemini y ' + numero(n) +
    ' estimaciones en los últimos 7 días.';
  grafica();
}

async function actualizar(token, silencioso = false) {
  if (!token || pendiente) return;
  const control = pendiente = new AbortController();
  const enviar = $('login').querySelector('button');
  if (!silencioso) $('error').textContent = '';
  enviar.disabled = $('refresh').disabled = true;
  try {
    const res = await fetch('/api/uso', {
      headers: { 'x-lumina-stats': token },
      signal: AbortSignal.any([control.signal, AbortSignal.timeout(16000)]),
      redirect: 'error',
      cache: 'no-store'
    });
    const json = await res.json();
    if (control.signal.aborted) return;
    if (!res.ok) {
      if (res.status === 401) salir();
      if (!silencioso) $('error').textContent = json.error || 'No se pudieron leer los datos.';
      return;
    }
    const inicio = !clave;
    if (datos?.gestion && !json.gestion) limpiar();
    datos = json;
    pintar();
    clave = token;
    if (inicio || (!json.gestion && (vista === 'sales' || vista === 'people'))) mostrar('overview', false);
    if (inicio) actividad = Date.now();
    $('token').value = '';
    $('gate').hidden = true;
    $('dashboard').hidden = $('logout').hidden = $('liveToggle').hidden = false;
  } catch (err) {
    if (!control.signal.aborted && !silencioso) {
      $('error').textContent = err?.name === 'TypeError' || err?.name === 'AbortError'
        ? 'No se pudo conectar con el servidor. Revisa tu conexión.'
        : 'Error al cargar el panel: ' + (err?.message || 'intenta recargar la página.');
    }
  } finally {
    pendiente = null;
    enviar.disabled = $('refresh').disabled = false;
  }
}

function salir() {
  pendiente?.abort();
  generacion++; limpiar(); vista = 'overview';
  clave = $('token').value = '';
  datos = undefined;
  $('dashboard').hidden = $('logout').hidden = $('liveToggle').hidden = true;
  $('gate').hidden = false;
  $('error').textContent = '';
}

$('toggleToken').onclick = () => {
  const input = $('token');
  const visible = input.type === 'text';
  input.type = visible ? 'password' : 'text';
  $('toggleToken').textContent = visible ? 'Mostrar' : 'Ocultar';
  $('toggleToken').setAttribute('aria-pressed', String(!visible));
};
$('login').onsubmit = e => { e.preventDefault(); actualizar($('token').value.trim()); };
$('refresh').onclick = async () => { await actualizar(clave); if (clave && (vista === 'sales' || vista === 'people')) mostrar(vista); };
$('logout').onclick = salir;
$('openSales').onclick = () => { mostrar('sales'); window.scrollTo(0, 0); };
$('openWorld').onclick = () => { mostrar('world', false); window.scrollTo(0, 0); };
$('quickSell').onclick = async () => {
  if (!datos?.gestion) return;
  mostrar('sales');
  abrirNuevaVenta();
};
$('resetPanel').onclick = async () => {
  if (!datos?.gestion) return;
  const respuesta = window.prompt(
    'Esto borrará todas las claves/ventas, visitas, países en vivo, métricas de uso y gastos de API para empezar desde cero (las cuentas de usuario no se borran).\n\nEscribe REINICIAR en mayúsculas para confirmar:'
  );
  if (respuesta !== 'REINICIAR') return;
  const btn = $('resetPanel');
  btn.disabled = true;
  try {
    const res = await accionGestion({ accion: 'reiniciar', confirmar: 'REINICIAR' });
    limpiar();
    await actualizar(clave);
    mostrar('overview', false);
    $('stamp').textContent = `Panel reiniciado desde cero (${res.borrados || 0} registros eliminados).`;
  } catch (e) {
    $('error').textContent = e.message || 'No se pudo reiniciar el panel.';
  } finally {
    btn.disabled = false;
  }
};
$('geoTodayBtn').onclick = $('worldModeToday').onclick = () => { modoGeo = 'hoy'; pintarGeo(); };
$('geoTotalBtn').onclick = $('worldModeAll').onclick = () => { modoGeo = 'total'; pintarGeo(); };
$('findCountry').oninput = () => pintarGeo();
$('exportGeoCsv').onclick = exportarGeoCsv;
$('byCount').onclick = () => { campo = 'consultas'; grafica(); };
$('byTokens').onclick = () => { campo = 'tokens'; grafica(); };
$('byActive').onclick = () => { campo = 'activos'; grafica(); };
window.addEventListener('pagehide', salir);
