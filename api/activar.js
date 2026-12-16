// api/activar.js
// Valida la clave del cliente y registra la activación en Firestore.
// Cada clave tiene un único periodo: si se activa de nuevo (otro navegador
// o tras borrar datos), recibe la misma fecha de vencimiento.

const admin = require('firebase-admin');
const { validarClave, claveDe, DURACION_DIAS, NOMBRES } = require('../lib/licencias');

const DIA_MS = 86400000;
const ID_DISPOSITIVO = /^\d{4}$/;
const COLECCION_LICENCIAS = 'licencias_activadas';
const COLECCION_VENTAS = 'crm_ventas';

function obtenerDb() {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
    });
  }
  return admin.firestore();
}

function leerBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (e) {
      return null;
    }
  }
  return body && typeof body === 'object' ? body : {};
}

module.exports = async function handler(req, res) {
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
  if (!ID_DISPOSITIVO.test(deviceId) || !clave) {
    return res.status(400).json({ ok: false, error: 'Datos incompletos' });
  }

  try {
    const tipo = validarClave(deviceId, clave);
    if (!tipo) {
      return res.status(401).json({ ok: false, error: 'Clave incorrecta para este dispositivo.' });
    }

    // Forma canónica de la clave (mayúsculas y con guiones), usada como ID de documento
    const claveCanonica = claveDe(tipo, deviceId);
    const db = obtenerDb();
    const licenciaRef = db.collection(COLECCION_LICENCIAS).doc(claveCanonica);

    // La primera activación fija el periodo; las siguientes reutilizan esas fechas
    const licencia = await db.runTransaction(async (t) => {
      const snap = await t.get(licenciaRef);
      if (snap.exists) {
        const datos = snap.data();
        return { activadaEn: datos.activadaEn, expiraEn: datos.expiraEn };
      }
      const ahora = Date.now();
      const nueva = {
        clave: claveCanonica,
        deviceId,
        tipo,
        activadaEn: ahora,
        expiraEn: ahora + DURACION_DIAS[tipo] * DIA_MS,
      };
      t.set(licenciaRef, nueva);
      return { activadaEn: nueva.activadaEn, expiraEn: nueva.expiraEn };
    });

    if (licencia.expiraEn <= Date.now()) {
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
      expiraEn: licencia.expiraEn,
    });
  } catch (err) {
    console.error('activar error:', err);
    return res.status(500).json({ ok: false, error: 'Servicio de activación no disponible' });
  }
};