// Generador de imágenes con IA (Cloudflare Workers AI · FLUX.1 schnell)
// Integrado con el sistema de diálogos, temas claro/oscuro, cuotas y chat de Lumina Pro 4.8.

import { abrir, boton, el, icono, modal } from './ui.js';

export const ESTILOS_IMAGEN = [
  {
    id: 'libre',
    nombre: 'Libre',
    desc: 'Sin filtro fijo',
    icono: 'Sparkles',
    ejemploTitulo: 'Bosque mágico',
    ejemplo: 'Un bosque bioluminiscente con luciérnagas azules bajo un cielo estrellado',
  },
  {
    id: 'realista',
    nombre: 'Realista',
    desc: 'Fotografía 8K nítida',
    icono: 'Camera',
    ejemploTitulo: 'Volcán al atardecer',
    ejemplo: 'Paisaje realista de un volcán en El Salvador al atardecer con nubes doradas y lago cristalino',
  },
  {
    id: 'cine',
    nombre: 'Cine',
    desc: 'Escena de película',
    icono: 'Clapperboard',
    ejemploTitulo: 'Gato astronauta',
    ejemplo: 'Un gato astronauta flotando en el espacio con reflejos neón en su casco',
  },
  {
    id: 'anime',
    nombre: 'Anime',
    desc: 'Ilustración vibrante',
    icono: 'Palette',
    ejemploTitulo: 'Ciudad anime',
    ejemplo: 'Atardecer estilo anime sobre una ciudad luminosa con cielo rosado y nubes dramáticas',
  },
  {
    id: '3d',
    nombre: '3D',
    desc: 'Render estilo Pixar',
    icono: 'Box',
    ejemploTitulo: 'Robot barista',
    ejemplo: 'Un pequeño robot amigable preparando café en una cafetería acogedora en miniatura',
  },
  {
    id: 'logo',
    nombre: 'Logo',
    desc: 'Vector minimalista',
    icono: 'PenTool',
    ejemploTitulo: 'Logo cafetería',
    ejemplo: 'Logo minimalista moderno de una cafetería salvadoreña con un grano de café y montañas',
  },
];

const ESTILO_POR_ID = Object.fromEntries(ESTILOS_IMAGEN.map((s) => [s.id, s]));
const EJEMPLOS_RAPIDOS = ['cine', 'logo', 'realista'].map((id) => ESTILO_POR_ID[id]);

const imagenesEnSesion = new Map();
let estiloActual = 'libre';

export function obtenerImagenSesion(id) {
  return imagenesEnSesion.get(id) || null;
}

function crearMiniaturaEstilo(estilo, conCheck = false) {
  const thumb = el('div', '', `img-style-art style-${estilo.id}`);
  const badge = el('span', '', 'img-style-badge');
  badge.append(icono(estilo.icono));
  thumb.append(badge);
  if (conCheck) {
    const check = el('span', '', 'img-style-check');
    check.append(icono('Check'));
    thumb.append(check);
  }
  return thumb;
}

export function descargarImagen(dataUrl, nombre = 'lumina-imagen') {
  const limpio = String(nombre || 'lumina-imagen')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42) || 'lumina-imagen';
  const a = el('a');
  a.href = dataUrl;
  a.download = `${limpio}.jpg`;
  document.body.append(a);
  a.click();
  a.remove();
}

export function ampliarImagen(dataUrl, descripcion = '') {
  const destino = abrir('Vista previa de imagen', true);
  const marco = el('div', '', 'img-lightbox');
  const img = el('img');
  img.src = dataUrl;
  img.alt = descripcion || 'Imagen generada con Lumina Pro';
  const pie = el('div', '', 'row');
  pie.append(
    boton('Descargar JPG', () => descargarImagen(dataUrl, descripcion), 'Download', 'primary'),
    boton('Cerrar', () => modal.close(), 'X')
  );
  marco.append(img);
  if (descripcion) marco.append(el('p', descripcion, 'img-caption'));
  destino.append(marco, pie);
}

export function mostrarTarjetaImagen(destino, { id, imageUrl, prompt, estilo }, onRegenerar) {
  destino.replaceChildren();
  destino.className = 'answer img-answer';
  const src = imageUrl || (id ? obtenerImagenSesion(id) : null);
  const infoEstilo = ESTILO_POR_ID[estilo] || ESTILO_POR_ID.libre;

  if (!src) {
    const aviso = el('div', '', 'img-expired');
    aviso.append(
      icono(infoEstilo.icono),
      el('p', 'Esta imagen se creó en otra sesión. Puedes generar una nueva versión con la misma idea.')
    );
    destino.append(aviso);
    if (onRegenerar) {
      const fila = el('div', '', 'row answer-tools');
      fila.append(boton('Crear de nuevo', () => onRegenerar(prompt, estilo), 'RotateCw', 'primary'));
      destino.after(fila);
    }
    return;
  }

  const tarjeta = el('figure', '', 'img-card');
  const botonZoom = boton('', () => ampliarImagen(src, prompt), null, 'img-preview-btn');
  botonZoom.setAttribute('aria-label', 'Ampliar imagen generada');
  const img = el('img');
  img.src = src;
  img.alt = prompt || 'Imagen creada con Lumina Pro';
  img.loading = 'lazy';
  botonZoom.append(img);
  const cap = el('figcaption');
  const tag = el('span', infoEstilo.nombre, `img-style-tag style-${infoEstilo.id}`);
  tag.prepend(icono(infoEstilo.icono));
  cap.append(tag, el('span', prompt || 'Imagen generada con FLUX'));
  tarjeta.append(botonZoom, cap);
  destino.append(tarjeta);

  const fila = el('div', '', 'row answer-tools img-tools');
  fila.append(
    boton('Descargar', () => descargarImagen(src, prompt), 'Download', 'primary'),
    boton('Ampliar', () => ampliarImagen(src, prompt), 'Maximize2'),
    boton('Otra versión', () => onRegenerar?.(prompt, estilo), 'RotateCw')
  );
  destino.after(fila);
}

export function abrirEstudioImagen({
  estadoInicial = '',
  consultarEstado,
  alGenerar,
  abrirPlanes,
}) {
  const destino = abrir('Crear imagen con IA · FLUX');

  const cuotaBox = el('div', '', 'img-quota');
  const cuotaIcon = icono('Sparkles');
  const cuotaTexto = el('span', 'Consultando tu cuota de imágenes…');
  cuotaBox.append(cuotaIcon, cuotaTexto);

  const label = el('label', 'Describe tu imagen en español');
  const entrada = el('textarea');
  entrada.rows = 3;
  entrada.maxLength = 800;
  entrada.value = estadoInicial || '';
  entrada.placeholder = 'Ej. Una cafetería acogedora en las montañas de El Salvador al amanecer, luz cálida…';
  label.append(entrada);

  const ejemplosWrap = el('div', '', 'img-examples');
  for (const st of EJEMPLOS_RAPIDOS) {
    ejemplosWrap.append(
      boton(st.ejemploTitulo, () => {
        entrada.value = st.ejemplo;
        seleccionarEstilo(st.id);
        actualizarEstadoBoton();
        entrada.focus();
      }, st.icono, 'img-chip')
    );
  }

  const labelEstilo = el('div', 'Elige un estilo visual', 'img-section-label');
  const estilosGrid = el('div', '', 'img-styles');
  estilosGrid.setAttribute('role', 'group');
  estilosGrid.setAttribute('aria-label', 'Estilo de la imagen');

  const botonesEstilo = [];
  function seleccionarEstilo(id) {
    estiloActual = ESTILO_POR_ID[id] ? id : 'libre';
    for (const [clave, btn] of botonesEstilo) {
      btn.setAttribute('aria-pressed', String(clave === estiloActual));
    }
  }

  for (const st of ESTILOS_IMAGEN) {
    const b = boton('', () => seleccionarEstilo(st.id), null, `img-style-btn style-${st.id}`);
    const body = el('div', '', 'img-style-meta');
    body.append(el('b', st.nombre), el('small', st.desc));
    b.append(crearMiniaturaEstilo(st, true), body);
    b.setAttribute('aria-pressed', String(st.id === estiloActual));
    botonesEstilo.push([st.id, b]);
    estilosGrid.append(b);
  }

  const avisoError = el('p', '', 'error');
  avisoError.setAttribute('role', 'alert');

  let sinCuota = false;
  const generarBtn = boton('Generar imagen', () => {
    if (sinCuota) {
      abrirPlanes();
      return;
    }
    const texto = entrada.value.trim();
    if (texto.length < 3) {
      avisoError.textContent = 'Escribe al menos 3 caracteres describiendo tu imagen.';
      entrada.focus();
      return;
    }
    modal.close();
    alGenerar(texto, estiloActual);
  }, 'WandSparkles', 'primary');

  function actualizarEstadoBoton() {
    avisoError.textContent = '';
    if (sinCuota) {
      generarBtn.disabled = false;
      generarBtn.replaceChildren(icono('Crown'), 'Ver planes para más imágenes');
      return;
    }
    generarBtn.disabled = entrada.value.trim().length < 3;
    generarBtn.replaceChildren(icono('WandSparkles'), 'Generar imagen');
  }

  entrada.oninput = actualizarEstadoBoton;
  entrada.onkeydown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!generarBtn.disabled) generarBtn.click();
    }
  };
  actualizarEstadoBoton();

  destino.append(
    cuotaBox,
    label,
    ejemplosWrap,
    labelEstilo,
    estilosGrid,
    avisoError,
    generarBtn,
    el('small', 'Lumina optimiza tu descripción automáticamente para FLUX.1. Gratis: 1 prueba · Semanal: 5/día · VIP: 10/día.')
  );
  entrada.focus();

  consultarEstado()
    .then((info) => {
      if (!cuotaBox.isConnected) return;
      if (!info) {
        cuotaTexto.textContent = '1 imagen gratis de prueba · Hasta 10/día con Pase VIP';
        return;
      }
      const n = Number(info.imagenesRestantes ?? 0);
      const limite = Number(info.limite ?? 1);
      if (n <= 0) {
        sinCuota = true;
        cuotaBox.classList.add('empty-quota');
        cuotaTexto.textContent =
          info.periodo === 'hoy'
            ? `Usaste tus ${limite} imágenes de hoy. Se renuevan a medianoche.`
            : 'Ya usaste tu imagen gratis de prueba. Adquiere un pase para generar hasta 10 al día.';
        actualizarEstadoBoton();
      } else if (info.periodo === 'hoy') {
        cuotaTexto.textContent = `Quedan ${n} de ${limite} imágenes hoy · ${info.plan === 'mensual' ? 'VIP' : 'Semanal'}`;
      } else {
        cuotaTexto.textContent = `Tienes ${n} imagen gratis de prueba disponible`;
      }
    })
    .catch((err) => {
      if (!cuotaBox.isConnected) return;
      if (err?.codigo === 'pase_vencido' || err?.codigo === 'pase_invalido') {
        cuotaBox.classList.add('empty-quota');
        cuotaTexto.textContent = err.message;
      } else {
        cuotaTexto.textContent = 'Listo para generar · FLUX.1';
      }
    });
}

export function registrarImagenEnSesion(id, imageUrl) {
  if (!id || !imageUrl) return;
  imagenesEnSesion.set(id, imageUrl);
  if (imagenesEnSesion.size > 20) {
    const primera = imagenesEnSesion.keys().next().value;
    if (primera) imagenesEnSesion.delete(primera);
  }
}

export function pintarCargandoImagen(content, descripcion) {
  content.replaceChildren();
  content.className = 'answer img-loading';
  const caja = el('div', '', 'img-skeleton');
  const badge = el('div', '', 'img-skeleton-label');
  badge.append(icono('WandSparkles'), el('span', 'Creando tu imagen con FLUX.1…'));
  caja.append(badge, el('small', descripcion.slice(0, 110)));
  content.append(caja);
}

export function mostrarEjemplosEstilos(alProbar) {
  const destino = abrir('Estilos de Lumina Imagen · FLUX');
  destino.append(el('p', 'Toca cualquier tarjeta para abrir el estudio con ese estilo visual listo y un ejemplo editable.'));

  const galeria = el('div', '', 'img-showcase');
  for (const st of ESTILOS_IMAGEN) {
    const card = boton('', () => {
      modal.close();
      estiloActual = st.id;
      alProbar(st.ejemplo);
    }, null, `img-showcase-card style-${st.id}`);

    const info = el('div', '', 'img-showcase-body');
    const head = el('div', '', 'img-showcase-head');
    head.append(el('b', st.nombre), el('span', st.desc, 'img-showcase-pill'));
    info.append(head, el('small', st.ejemplo));

    card.append(crearMiniaturaEstilo(st, false), info, icono('ArrowUpRight'));
    galeria.append(card);
  }

  destino.append(
    galeria,
    el('small', 'Gratis: 1 imagen de prueba · Pase Semanal: 5/día · Pase Mensual VIP: 10/día.'),
    boton('Abrir estudio de imágenes', () => {
      modal.close();
      alProbar('');
    }, 'WandSparkles', 'primary')
  );
}
