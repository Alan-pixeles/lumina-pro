// Generador de imágenes con IA (Cloudflare Workers AI · FLUX.1 schnell)
// Integrado con el sistema de diálogos, temas claro/oscuro, cuotas y chat de Lumina Pro 4.8.

import { abrir, boton, el, icono, modal } from './ui.js';

export const ESTILOS_IMAGEN = [
  {
    id: 'libre',
    nombre: 'Libre',
    desc: 'Arte sin filtro fijo',
    icono: 'Sparkles',
    preview: '/assets/estilos/libre.jpg',
    ejemploTitulo: 'Bosque mágico',
    ejemplo: 'Un bosque bioluminiscente con luciérnagas azules bajo un cielo estrellado',
  },
  {
    id: 'realista',
    nombre: 'Realista',
    desc: 'Fotografía 8K nítida',
    icono: 'Camera',
    preview: '/assets/estilos/realista.jpg',
    ejemploTitulo: 'Volcán al atardecer',
    ejemplo: 'Paisaje realista de un volcán en El Salvador al atardecer con nubes doradas y lago cristalino',
  },
  {
    id: 'cine',
    nombre: 'Cine',
    desc: 'Escena de película',
    icono: 'Clapperboard',
    preview: '/assets/estilos/cine.jpg',
    ejemploTitulo: 'Calle futurista',
    ejemplo: 'Calle futurista de noche bajo la lluvia con reflejos neón turquesa y naranja estilo película',
  },
  {
    id: 'anime',
    nombre: 'Anime',
    desc: 'Ilustración vibrante',
    icono: 'Palette',
    preview: '/assets/estilos/anime.jpg',
    ejemploTitulo: 'Ciudad anime',
    ejemplo: 'Atardecer estilo anime sobre una ciudad luminosa con cielo rosado y faroles cálidos',
  },
  {
    id: '3d',
    nombre: '3D',
    desc: 'Render estilo Pixar',
    icono: 'Box',
    preview: '/assets/estilos/3d.jpg',
    ejemploTitulo: 'Robot 3D',
    ejemplo: 'Un pequeño robot amigable sosteniendo una esfera luminosa azul en un taller acogedor',
  },
  {
    id: 'logo',
    nombre: 'Logo',
    desc: 'Vector minimalista',
    icono: 'PenTool',
    preview: '/assets/estilos/logo.jpg',
    ejemploTitulo: 'Logo moderno',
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

export function describirCuotaImagen(info, planActivo) {
  if (!info) {
    const limite = planActivo?.tipo === 'mensual' ? 10 : planActivo?.tipo === 'semanal' ? 5 : 1;
    return {
      etiquetaPlan: planActivo?.tipo === 'mensual' ? 'Pase Mensual VIP · 30 días' : planActivo?.tipo === 'semanal' ? 'Pase Semanal · 7 días' : 'Plan Gratis · Prueba',
      restantes: null,
      limite,
      corto: planActivo ? `${limite}/día` : '1 prueba',
      detalle: planActivo ? `Hasta ${limite} imágenes IA al día · Se renueva a medianoche` : '1 imagen IA de prueba gratis',
    };
  }
  const n = Math.max(0, Number(info.imagenesRestantes ?? 0));
  const limite = Math.max(1, Number(info.limite ?? 1));
  const tipo = info.plan || planActivo?.tipo || 'gratis';
  const esMensual = tipo === 'mensual';
  const esSemanal = tipo === 'semanal';
  const etiquetaPlan = esMensual
    ? 'Pase Mensual VIP · 30 días'
    : esSemanal
      ? 'Pase Semanal · 7 días'
      : 'Plan Gratis · Prueba';

  if (info.periodo === 'hoy') {
    return {
      etiquetaPlan,
      restantes: n,
      limite,
      corto: `${n}/${limite} hoy`,
      detalle:
        n > 0
          ? `Puedes generar ${n} ${n === 1 ? 'imagen más' : 'imágenes más'} hoy · Se renueva a medianoche en El Salvador`
          : `Usaste tus ${limite} imágenes de hoy · Tu contador se reinicia a medianoche`,
    };
  }
  return {
    etiquetaPlan,
    restantes: n,
    limite,
    corto: `${n}/${limite} prueba`,
    detalle:
      n > 0
        ? 'Tienes 1 imagen gratis de prueba · Con pase obtienes 5/día (7 días) o 10/día (30 días)'
        : 'Ya usaste tu prueba gratis · Activa Pase Semanal (5/día) o VIP (10/día)',
  };
}

function crearMiniaturaEstilo(estilo, conCheck = false) {
  const thumb = el('div', '', `img-style-art style-${estilo.id}`);
  const img = el('img');
  img.src = estilo.preview;
  img.alt = `Referencia visual estilo ${estilo.nombre}`;
  img.loading = 'lazy';
  img.decoding = 'async';
  const badge = el('span', '', 'img-style-badge');
  badge.append(icono(estilo.icono));
  thumb.append(img, badge);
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
  cuotaInicial = null,
  planActivo = null,
  consultarEstado,
  alGenerar,
  abrirPlanes,
}) {
  const destino = abrir('Crear imagen con IA · FLUX');

  // Contador visual de imágenes según el plan activo
  const cuotaCard = el('div', '', 'img-quota-card');
  const cuotaTop = el('div', '', 'img-quota-top');
  const cuotaPlan = el('span', '', 'img-quota-plan');
  const cuotaNum = el('strong', '', 'img-quota-num');
  cuotaTop.append(cuotaPlan, cuotaNum);
  const cuotaBarra = el('progress');
  cuotaBarra.setAttribute('aria-label', 'Imágenes disponibles');
  const cuotaDetalle = el('small', 'Consultando tu contador de imágenes…');
  cuotaCard.append(cuotaTop, cuotaBarra, cuotaDetalle);

  let sinCuota = false;
  function pintarContador(info) {
    const res = describirCuotaImagen(info, planActivo);
    cuotaPlan.replaceChildren(icono(planActivo ? 'Crown' : 'Sparkles'), res.etiquetaPlan);
    cuotaNum.textContent = res.restantes === null ? res.corto : `${res.restantes} / ${res.limite}`;
    cuotaBarra.max = res.limite;
    cuotaBarra.value = res.restantes === null ? res.limite : res.restantes;
    cuotaDetalle.textContent = res.detalle;
    sinCuota = res.restantes !== null && res.restantes <= 0;
    cuotaCard.classList.toggle('empty-quota', sinCuota);
  }
  pintarContador(cuotaInicial);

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
    cuotaCard,
    label,
    ejemplosWrap,
    labelEstilo,
    estilosGrid,
    avisoError,
    generarBtn
  );
  entrada.focus();

  consultarEstado()
    .then((info) => {
      if (!cuotaCard.isConnected) return;
      if (info) pintarContador(info);
      actualizarEstadoBoton();
    })
    .catch((err) => {
      if (!cuotaCard.isConnected) return;
      if (err?.codigo === 'pase_vencido' || err?.codigo === 'pase_invalido') {
        cuotaCard.classList.add('empty-quota');
        cuotaDetalle.textContent = err.message;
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
  destino.append(el('p', 'Cada tarjeta muestra una referencia real del estilo. Toca cualquiera para probarla o editarla.'));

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
    el('small', 'Gratis: 1 imagen de prueba · Pase Semanal (7 días): 5/día · Pase Mensual VIP (30 días): 10/día.'),
    boton('Abrir estudio de imágenes', () => {
      modal.close();
      alProbar('');
    }, 'WandSparkles', 'primary')
  );
}
