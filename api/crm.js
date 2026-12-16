// api/crm.js
// Registro de ventas del vendedor (Lumina Pro CRM).
// Solo responde con la cabecera x-admin-token (ADMIN_TOKEN).
// Acciones (POST, body JSON): registrar | consultar | eliminar

const crypto = require('crypto');
const admin = require('firebase-admin');
const { claveDe, DURACION_DIAS, NOMBRES } = require('../lib/licencias');

// Precios fijados en el servidor: el panel no puede cambiarlos
const PRECIOS = { semanal: 1.0, mensual: 2.5 };
const METODOS = ['PayPal', 'Binance USDT', 'Tarjeta', 'Transferencia', 'Efectivo'];
const COLECCION = 'crm_ventas';
const LIMITE_CONSULTA = 500;
const ID_DISPOSITIVO = /^\d{4}$/;
const ID_DOCUMENTO = /^[A-Za-z0-9_-]{1,100}$/;

function obtenerDb() {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
    });
  }
  return admin.firestore();
}

function tokenValido(recibido) {
  const esperado = process.env.ADMIN_TOKEN || '';
  if (esperado.length < 24) {
    throw new Error('ADMIN_TOKEN no configurado o demasiado corto');
  }
  if (typeof recibido !== 'string') return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

async function registrarVenta(db, body, res) {
  const deviceId = String(body.deviceId || '').trim();
  const cliente = String(body.cliente || '').trim().slice(0, 80) || 'Cliente sin nombre';
  const tipo = String(body.tipo || '');
  const metodo = String(body.metodo || '');

  if (!ID_DISPOSITIVO.test(deviceId)) {
    return res.status(400).json({ ok: false, error: 'El ID debe tener 4 dígitos.' });
  }
  if (!Object.prototype.hasOwnProperty.call(PRECIOS, tipo)) {
    return res.status(400).json({ ok: false, error: 'Plan inválido.' });
  }
  if (!METODOS.includes(metodo)) {
    return res.status(400).json({ ok: false, error: 'Método de pago inválido.' });
  }

  const clave = claveDe(tipo, deviceId);
  const venta = {
    clave,
    deviceId,
    cliente,
    tipo,
    plan: NOMBRES[tipo],
    dias: DURACION_DIAS[tipo],
    monto: PRECIOS[tipo],
    metodo,
    creadoEn: Date.now(),
    activadaEn: null,
    expiraEn: null,
  };

  const ref = await db.collection(COLECCION).add(venta);
  return res.status(200).json({ ok: true, venta: { id: ref.id, ...venta } });
}

async function consultarVentas(db, res) {
  const snap = await db
    .collection(COLECCION)
    .orderBy('creadoEn', 'desc')
    .limit(LIMITE_CONSULTA)
    .get();
  const ventas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return res.status(200).json({ ok: true, ventas });
}

async function eliminarVenta(db, body, res) {
  const id = String(body.id || '');
  if (!ID_DOCUMENTO.test(id)) {
    return res.status(400).json({ ok: false, error: 'ID de venta inválido.' });
  }
  const ref = db.collection(COLECCION).doc(id);
  const doc = await ref.get();
  if (!doc.exists) {
    return res.status(404).json({ ok: false, error: 'Venta no encontrada.' });
  }
  await ref.delete();
  return res.status(200).json({ ok: true });
}

module.exports = async function handler(req, res) {
  // Cabeceras CORS: permiten que el panel llame a la API desde el celular.
  // Sin el token, la API no responde nada útil.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-token');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  try {
    if (!tokenValido(req.headers['x-admin-token'])) {
      return res.status(401).json({ ok: false, error: 'No autorizado' });
    }

    const body = leerBody(req);
    if (!body) {
      return res.status(400).json({ ok: false, error: 'Solicitud inválida' });
    }

    const db = obtenerDb();

    switch (body.accion) {
      case 'registrar':
        return await registrarVenta(db, body, res);
      case 'consultar':
        return await consultarVentas(db, res);
      case 'eliminar':
        return await eliminarVenta(db, body, res);
      default:
        return res.status(400).json({ ok: false, error: 'Acción inválida' });
    }
  } catch (err) {
    console.error('crm error:', err);
    return res.status(500).json({ ok: false, error: 'Servicio de ventas no disponible' });
  }
};