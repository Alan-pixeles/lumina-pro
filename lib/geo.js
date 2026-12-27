import { createHash } from 'node:crypto';
import { fechaLocal } from '../assets/planes.js';

const VENTANA_EN_LINEA_MS = 5 * 60 * 1000;
const MAX_SESIONES_VIVO = 350;
const MAX_RECIENTES = 24;
const ACCIONES_VALIDAS = new Set(['visita', 'chat', 'imagen', 'archivo', 'activo']);

function limpiarTexto(valor, max = 42) {
  if (typeof valor !== 'string' || !valor.trim()) return '';
  let texto = valor.trim();
  try {
    texto = decodeURIComponent(texto);
  } catch {
    // Conservar cadena original si no es porcentaje válido
  }
  return texto.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
}

// Extrae país y ciudad desde las cabeceras automáticas de Vercel / Cloudflare (sin guardar IP).
export function extraerGeo(req) {
  const headers = req?.headers || {};
  const crudo = String(
    headers['x-vercel-ip-country'] ||
    headers['cf-ipcountry'] ||
    ''
  ).trim().toUpperCase();
  const pais = /^[A-Z]{2}$/.test(crudo) && crudo !== 'T1' ? crudo : 'XX';
  const ciudad = limpiarTexto(String(headers['x-vercel-ip-city'] || ''), 42);
  const region = limpiarTexto(String(headers['x-vercel-ip-country-region'] || ''), 12);
  return { pais, ciudad, region };
}

function huellaSesion(id) {
  return createHash('sha256').update('lumina-geo-v4:' + String(id || 'anon')).digest('hex').slice(0, 12);
}

function ordenarPaises(mapa = {}) {
  return Object.entries(mapa)
    .filter(([codigo, total]) => /^[A-Z]{2}$/.test(codigo) && Number(total) > 0)
    .map(([pais, total]) => ({ pais, total: Number(total) }))
    .sort((a, b) => b.total - a.total || a.pais.localeCompare(b.pais));
}

export async function registrarGeo(db, req, sesionId, opciones = {}) {
  const { accion = 'visita', heartbeat = false, ahora = Date.now() } = opciones;
  const tipo = ACCIONES_VALIDAS.has(accion) ? accion : 'visita';
  const { pais, ciudad } = extraerGeo(req);
  const fecha = fechaLocal(ahora);
  const llave = huellaSesion(sesionId);

  const col = db.collection('geo_v4');
  const refVivo = col.doc('vivo');
  const refDia = col.doc('dia_' + fecha);
  const refResumen = col.doc('resumen');

  await db.runTransaction(async (t) => {
    const [snapVivo, snapDia, snapResumen] = await Promise.all([
      t.get(refVivo),
      t.get(refDia),
      t.get(refResumen),
    ]);

    const vivo = snapVivo.data() || {};
    const sesionesPrev = vivo.sesiones && typeof vivo.sesiones === 'object' ? vivo.sesiones : {};
    const sesiones = {};
    const entradas = Object.entries(sesionesPrev)
      .filter(([, s]) => s && Number(s.vistoEn) > ahora - VENTANA_EN_LINEA_MS)
      .sort((a, b) => Number(b[1].vistoEn) - Number(a[1].vistoEn))
      .slice(0, MAX_SESIONES_VIVO - 1);
    for (const [k, v] of entradas) sesiones[k] = v;
    sesiones[llave] = { pais, ciudad, vistoEn: ahora, accion: tipo };

    const recientesPrev = Array.isArray(vivo.recientes) ? vivo.recientes : [];
    const recientes = heartbeat
      ? recientesPrev.slice(0, MAX_RECIENTES)
      : [{ pais, ciudad, en: ahora, accion: tipo }, ...recientesPrev].slice(0, MAX_RECIENTES);

    t.set(refVivo, { sesiones, recientes, actualizadoEn: ahora });

    if (!heartbeat) {
      const dia = snapDia.data() || { fecha, paises: {}, total: 0, imagenes: 0 };
      const paisesDia = { ...(dia.paises || {}) };
      if (tipo === 'imagen') {
        t.set(refDia, {
          fecha,
          paises: paisesDia,
          total: Number(dia.total || 0),
          imagenes: Number(dia.imagenes || 0) + 1,
          actualizadoEn: ahora,
        });
      } else {
        paisesDia[pais] = Number(paisesDia[pais] || 0) + 1;
        t.set(refDia, {
          fecha,
          paises: paisesDia,
          total: Number(dia.total || 0) + 1,
          imagenes: Number(dia.imagenes || 0),
          actualizadoEn: ahora,
        });

        const res = snapResumen.data() || { paises: {}, total: 0 };
        const paisesTot = { ...(res.paises || {}) };
        paisesTot[pais] = Number(paisesTot[pais] || 0) + 1;
        t.set(refResumen, {
          paises: paisesTot,
          total: Number(res.total || 0) + 1,
          actualizadoEn: ahora,
        });
      }
    }
  });

  return { pais, ciudad };
}

export async function informeGeo(db, ahora = Date.now()) {
  const fecha = fechaLocal(ahora);
  const col = db.collection('geo_v4');
  const [snapVivo, snapDia, snapResumen] = await Promise.all([
    col.doc('vivo').get(),
    col.doc('dia_' + fecha).get(),
    col.doc('resumen').get(),
  ]);

  const vivo = snapVivo.data() || {};
  const sesiones = vivo.sesiones && typeof vivo.sesiones === 'object' ? vivo.sesiones : {};
  const activas = Object.values(sesiones).filter(
    (s) => s && Number(s.vistoEn) > ahora - VENTANA_EN_LINEA_MS
  );

  const onlineMap = {};
  for (const s of activas) {
    const p = /^[A-Z]{2}$/.test(s.pais) ? s.pais : 'XX';
    onlineMap[p] = (onlineMap[p] || 0) + 1;
  }

  const dia = snapDia.data() || {};
  const resumen = snapResumen.data() || {};
  const paisesHoy = ordenarPaises(dia.paises || {});
  const paisesTotal = ordenarPaises(resumen.paises || {});
  const totalPaisesReales = paisesTotal.filter((x) => x.pais !== 'XX').length;

  return {
    enLinea: activas.length,
    enLineaPorPais: ordenarPaises(onlineMap),
    paisesHoy,
    paisesTotal,
    totalPaises: totalPaisesReales || (paisesTotal.length ? 1 : 0),
    visitasGeoHoy: Number(dia.total || 0),
    visitasGeoTotal: Number(resumen.total || 0),
    imagenesHoy: Number(dia.imagenes || 0),
    recientes: Array.isArray(vivo.recientes) ? vivo.recientes.slice(0, MAX_RECIENTES) : [],
    actualizadoEn: Number(vivo.actualizadoEn || ahora),
  };
}
