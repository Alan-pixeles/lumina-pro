// Creación nativa y descarga en 1 clic de archivos PDF, Word (.docx) y Excel (.xlsx).
// Detecta automáticamente cuando el usuario pide crear un archivo y muestra una tarjeta
// descargable directa dentro del chat, además del estudio guiado "Crear archivo".

import { abrir, boton, el, icono, modal, toast } from './ui.js';

export const FORMATOS_ARCHIVO = {
  pdf: {
    ext: 'pdf',
    nombre: 'PDF',
    etiqueta: 'Documento PDF',
    desc: 'Listo para leer, enviar o imprimir',
    icono: 'FileText',
    clase: 'pdf',
  },
  docx: {
    ext: 'docx',
    nombre: 'Word',
    etiqueta: 'Documento Word (.docx)',
    desc: 'Editable en Word o Google Docs',
    icono: 'PencilLine',
    clase: 'docx',
  },
  xlsx: {
    ext: 'xlsx',
    nombre: 'Excel',
    etiqueta: 'Hoja Excel (.xlsx)',
    desc: 'Tablas y números listos en celdas',
    icono: 'FileSpreadsheet',
    clase: 'xlsx',
  },
};

const PRESETS_DOCUMENTO = [
  {
    titulo: 'Guía de estudio',
    formato: 'pdf',
    icono: 'GraduationCap',
    ejemplo: 'Guía de estudio completa sobre la fotosíntesis para bachillerato, con resumen claro, puntos clave y 5 preguntas de repaso con respuestas',
  },
  {
    titulo: 'Currículum (CV)',
    formato: 'docx',
    icono: 'PencilLine',
    ejemplo: 'Currículum profesional moderno para puesto de atención al cliente y ventas, con perfil, experiencia, habilidades y formación',
  },
  {
    titulo: 'Cotización',
    formato: 'pdf',
    icono: 'Calculator',
    ejemplo: 'Cotización profesional para diseño de página web y manejo de redes sociales por 1 mes, con tabla de conceptos, precios en USD y condiciones',
  },
  {
    titulo: 'Control de gastos',
    formato: 'xlsx',
    icono: 'FileSpreadsheet',
    ejemplo: 'Tabla de control de ingresos y gastos mensuales para un negocio pequeño con columnas de fecha, categoría, descripción, tipo y monto en USD',
  },
  {
    titulo: 'Informe ejecutivo',
    formato: 'docx',
    icono: 'ClipboardList',
    ejemplo: 'Informe mensual de resultados de ventas con resumen ejecutivo, logros principales, tabla comparativa y próximos pasos',
  },
  {
    titulo: 'Carta formal',
    formato: 'pdf',
    icono: 'Mail',
    ejemplo: 'Carta formal de solicitud de permiso laboral o constancia de trabajo con formato limpio listo para firmar',
  },
];

// Detecta si la conversación pidió crear un archivo descargable y cuál es el formato principal.
export function detectarFormatoArchivo(pregunta = '', respuesta = '') {
  const q = String(pregunta || '');
  const r = String(respuesta || '');
  if (!r.trim()) return null;

  const pideArchivo =
    /\b(pdf|word|docx|excel|xlsx|hoja de c[aá]lculo|planilla|curr[ií]culum|cv|cotizaci[oó]n|presupuesto|factura|contrato|informe|reporte|ensayo|carta formal|gu[ií]a de estudio|descargable|crea(?:me)? un archivo|genera(?:me)? un archivo|hazme un (?:pdf|word|excel|documento|archivo))\b/i.test(q);

  const tieneTabla = /^\|.+\|\s*\n\|[\s:-]+\|/m.test(r);
  const tieneEstructura = /^#{1,3} +/m.test(r) && r.length >= 260;

  if (/\b(excel|xlsx|hoja de c[aá]lculo|planilla)\b/i.test(q)) return 'xlsx';
  if (/\b(word|docx|curr[ií]culum|cv|carta|ensayo|contrato)\b/i.test(q)) return 'docx';
  if (/\b(pdf|cotizaci[oó]n|factura|gu[ií]a de estudio|presupuesto|informe|reporte|documento|archivo)\b/i.test(q)) {
    return tieneTabla && /\b(presupuesto|inventario|gastos|tabla)\b/i.test(q) && !/\bpdf\b/i.test(q) ? 'xlsx' : 'pdf';
  }
  if (pideArchivo) return tieneTabla ? 'xlsx' : 'pdf';
  if (tieneTabla && tieneEstructura) return 'xlsx';
  return null;
}

export function nombreArchivoSugerido(texto = '') {
  const limpio = String(texto || '').split('\n\n### Fuentes consultadas\n')[0];
  const titulo = limpio.match(/^#{1,4} +(.+)/m)?.[1]?.replace(/[*_`]/g, '').trim();
  return (titulo || 'Documento Lumina Pro').slice(0, 62);
}

function contarPalabras(texto = '') {
  return String(texto || '').match(/[\p{L}\p{N}]+(?:[.,'-][\p{L}\p{N}]+)*/gu)?.length || 0;
}

async function ejecutarDescargaDirecta(texto, nombre, ext) {
  try {
    const { descargar } = await import('./documentos.js');
    descargar(texto, nombre, ext);
    toast(`Descargando ${nombre}.${ext}`);
  } catch {
    toast('No se pudo crear el archivo. Prueba con otro formato o revisa tu conexión.');
  }
}

// Construye una tarjeta nativa de archivo listo para descargar en 1 clic dentro de la respuesta.
export function crearTarjetaArchivo(texto, formatoPrincipal, onEditar) {
  const info = FORMATOS_ARCHIVO[formatoPrincipal] || FORMATOS_ARCHIVO.pdf;
  const nombre = nombreArchivoSugerido(texto);
  const palabras = contarPalabras(texto);
  const tieneTabla = /^\|.+\|\s*\n\|[\s:-]+\|/m.test(texto);

  const card = el('div', '', `doc-card doc-${info.clase}`);

  const top = el('div', '', 'doc-card-top');
  const iconoBox = el('div', '', 'doc-card-icon');
  iconoBox.append(icono(info.icono), el('span', info.ext.toUpperCase()));

  const meta = el('div', '', 'doc-card-meta');
  const titulo = el('strong', `${nombre}.${info.ext}`);
  const detalle = el(
    'small',
    `${info.etiqueta} listo · ${palabras} palabras${tieneTabla ? ' · Incluye tabla' : ''} · Creado por Lumina Pro`
  );
  meta.append(titulo, detalle);

  const btnPrincipal = boton(
    `Descargar ${info.nombre}`,
    () => ejecutarDescargaDirecta(texto, nombre, info.ext),
    'Download',
    'doc-card-dl primary'
  );

  top.append(iconoBox, meta, btnPrincipal);

  const extras = el('div', '', 'doc-card-extras');
  extras.append(el('span', 'También disponible en:', 'doc-card-hint'));
  for (const key of ['pdf', 'docx', 'xlsx']) {
    if (key === info.ext) continue;
    const f = FORMATOS_ARCHIVO[key];
    extras.append(
      boton(
        `${f.nombre} (.${f.ext})`,
        () => ejecutarDescargaDirecta(texto, nombre, f.ext),
        f.icono,
        `doc-alt-btn ${f.clase}`
      )
    );
  }
  if (onEditar) {
    extras.append(boton('Editar antes', onEditar, 'PencilLine', 'doc-alt-btn'));
  }

  card.append(top, extras);
  return card;
}

// Estudio guiado "Crear archivo" para generar PDF, Word o Excel directo desde un modal limpio.
export function abrirEstudioArchivos({ valorInicial = '', formatoInicial = 'pdf', alCrear }) {
  const destino = abrir('Crear documento listo para descargar');
  destino.append(
    el('p', 'Elige el formato y describe lo que necesitas. Lumina redacta el contenido y crea tu archivo listo para bajar en 1 clic.')
  );

  let formatoSel = FORMATOS_ARCHIVO[formatoInicial] ? formatoInicial : 'pdf';
  const selector = el('div', '', 'doc-format-grid');
  selector.setAttribute('role', 'group');
  selector.setAttribute('aria-label', 'Formato del archivo');

  const botonesFormato = [];
  function elegirFormato(ext) {
    formatoSel = FORMATOS_ARCHIVO[ext] ? ext : 'pdf';
    for (const [k, btn] of botonesFormato) {
      btn.setAttribute('aria-pressed', String(k === formatoSel));
    }
    actualizarBoton();
  }

  for (const f of Object.values(FORMATOS_ARCHIVO)) {
    const b = boton('', () => elegirFormato(f.ext), null, `doc-format-btn ${f.clase}`);
    const art = el('i', '', 'art');
    art.append(icono(f.icono));
    const txt = el('span');
    txt.append(el('b', `${f.nombre} · .${f.ext}`), el('small', f.desc));
    b.append(art, txt);
    b.setAttribute('aria-pressed', String(f.ext === formatoSel));
    botonesFormato.push([f.ext, b]);
    selector.append(b);
  }

  const label = el('label', '¿Qué debe incluir tu archivo?');
  const entrada = el('textarea');
  entrada.rows = 3;
  entrada.maxLength = 4000;
  entrada.value = valorInicial || '';
  entrada.placeholder = 'Ej. Cotización para remodelación de cocina con tabla de materiales y mano de obra…';
  label.append(entrada);

  const presetsWrap = el('div', '', 'img-examples');
  for (const p of PRESETS_DOCUMENTO) {
    presetsWrap.append(
      boton(p.titulo, () => {
        entrada.value = p.ejemplo;
        elegirFormato(p.formato);
        entrada.focus();
      }, p.icono, 'img-chip')
    );
  }

  const crearBtn = boton('Crear archivo PDF', () => {
    const texto = entrada.value.trim();
    if (texto.length < 4) {
      entrada.focus();
      return toast('Describe brevemente el contenido de tu archivo.');
    }
    const f = FORMATOS_ARCHIVO[formatoSel];
    const instruccion =
      `Crea un archivo ${f.etiqueta} completo, profesional y listo para descargar sobre lo siguiente:\n` +
      `${texto}\n` +
      (formatoSel === 'xlsx'
        ? 'Organiza los datos en una tabla Markdown clara con encabezados precisos y cifras limpias.'
        : 'Usa un título principal (#), subtítulos claros (##), contenido bien redactado y tablas si aportan valor.');
    modal.close();
    alCrear(instruccion, formatoSel);
  }, 'FileText', 'primary');

  function actualizarBoton() {
    const f = FORMATOS_ARCHIVO[formatoSel];
    crearBtn.disabled = entrada.value.trim().length < 4;
    crearBtn.replaceChildren(icono(f.icono), `Crear archivo ${f.nombre} (.${f.ext})`);
  }

  entrada.oninput = actualizarBoton;
  entrada.onkeydown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !crearBtn.disabled) {
      e.preventDefault();
      crearBtn.click();
    }
  };
  actualizarBoton();

  destino.append(
    selector,
    label,
    presetsWrap,
    crearBtn,
    el('small', 'Tu archivo se genera en tu dispositivo sin costo adicional al terminar la respuesta.')
  );
  entrada.focus();
}
