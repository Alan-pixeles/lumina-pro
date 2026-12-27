// api/activar.js
// Valida la clave del cliente y registra la activación en Firestore.
// Cada clave tiene un único periodo: si se activa de nuevo (otro navegador
// o tras borrar datos), recibe la misma fecha de vencimiento.
// Las claves v2 incluyen nonce único, por lo que un cliente puede renovar
// el mismo plan cuantas veces quiera en el mismo dispositivo.

import { DURACION_DIAS, NOMBRES, validarClaveDetalle } from '../lib/licencias.js';
import {
  aplicarCabecerasSeguridad,
  convertirAMilisegundos,
  esDeviceIdValido,
  huellaDeRed,
  leerBody,
  obtenerDb,
} from '../lib/servidor.js';

const DIA_MS = 86400000;
const COLECCION_LICENCIAS = 'licencias_activadas';
const COLECCION_VENTAS = 'crm_ventas';
const COLECCION_INTENTOS = 'activacion_intentos';
const VENTANA_INTENTOS_MS = 15 * 60 * 1000; // 15 minutos
const MAX_INTENTOS_FALLIDOS = 15;

async function verificarBloqueoIntentos(db, huella) {
  const ref = db.collection(COLECCION_INTENTOS).doc(huella);
  const snap = await ref.get();
  if (!snap.exists) return false;
  const datos = snap.data() || {};
  const inicio = convertirAMilisegundos(datos.inicioEn);
  if (!inicio || Date.now() - inicio >= VENTANA_INTENTOS_MS) return false;
  return Number(datos.fallos || 0) >= MAX_INTENTOS_FALLIDOS;
}

async function registrarIntentoFallido(db, huella) {
  const ref = db.collection(COLECCION_INTENTOS).doc(huella);
  const ahora = Date.now();
  await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const datos = snap.exists ? snap.data() || {} : {};
    const inicio = convertirAMilisegundos(datos.inicioEn);
    const enVentana = inicio && ahora - inicio < VENTANA_INTENTOS_MS;
    t.set(
      ref,
      {
        inicioEn: enVentana ? inicio : ahora,
        fallos: (enVentana ? Number(datos.fallos || 0) : 0) + 1,
        actualizadoEn: ahora,
      },
      { merge: true }
    );
  });
}

export default async function handler(req, res) {
  aplicarCabecerasSeguridad(res);

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  const body = leerBody(req);
  if (!body) {
    return res.status(400).json({ ok: false, error: 'Solicitud inválida' });
  }

  const deviceId = String(body.deviceId || '').trim();
  const clave = String(body.clave || '').trim();
  if (!esDeviceIdValido(deviceId) || !clave) {
    return res.status(400).json({ ok: false, error: 'Datos incompletos' });
  }

  try {
    const db = obtenerDb();
    const huella = huellaDeRed(req);

    if (await verificarBloqueoIntentos(db, huella)) {
      return res.status(429).json({
        ok: false,
        error: 'Demasiados intentos fallidos. Espera unos minutos antes de volver a intentar.',
      });
    }

    const detalle = validarClaveDetalle(deviceId, clave);
    if (!detalle) {
      await registrarIntentoFallido(db, huella);
      return res.status(401).json({ ok: false, error: 'Clave incorrecta para este dispositivo.' });
    }

    const { tipo, claveCanonica } = detalle;
    const licenciaRef = db.collection(COLECCION_LICENCIAS).doc(claveCanonica);

    // La primera activación fija el periodo; las siguientes reutilizan esas fechas
    const licencia = await db.runTransaction(async (t) => {
      const snap = await t.get(licenciaRef);
      if (snap.exists) {
        const datos = snap.data() || {};
        return {
          activadaEn: datos.activadaEn,
          expiraEn: datos.expiraEn,
          revocada: datos.revocada === true,
        };
      }
      const ahora = Date.now();
      const nueva = {
        clave: claveCanonica,
        deviceId,
        tipo,
        version: detalle.version,
        activadaEn: ahora,
        expiraEn: ahora + DURACION_DIAS[tipo] * DIA_MS,
        revocada: false,
      };
      t.set(licenciaRef, nueva);
      return {
        activadaEn: nueva.activadaEn,
        expiraEn: nueva.expiraEn,
        revocada: false,
      };
    });

    if (licencia.revocada) {
      return res.status(403).json({ ok: false, error: 'Esta clave fue revocada.' });
    }

    if (convertirAMilisegundos(licencia.expiraEn) <= Date.now()) {
      return res.status(403).json({ ok: false, error: 'Esta clave ya venció.' });
    }

    // Reflejar la activación en la venta del CRM (si la venta existe y aún no tiene fecha)
    const ventas = await db
      .collection(COLECCION_VENTAS)
      .where('clave', '==', claveCanonica)
      .limit(1)
      .get();
    if (!ventas.empty) {
      const doc = ventas.docs[0];
      if (!doc.data().expiraEn) {
        await doc.ref.update({
          activadaEn: licencia.activadaEn,
          expiraEn: licencia.expiraEn,
        });
      }
    }

    return res.status(200).json({
      ok: true,
      tipo,
      nombre: NOMBRES[tipo],
      clave: claveCanonica,
      expiraEn: licencia.expiraEn,
    });
  } catch (err) {
    console.error('activar error:', err);
    return res.status(500).json({ ok: false, error: 'Servicio de activación no disponible' });
  }
}