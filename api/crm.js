// api/crm.js
// Registro de ventas del vendedor (Lumina Pro CRM).
// Solo responde con la cabecera x-admin-token (ADMIN_TOKEN).
// Acciones (POST, body JSON): registrar | consultar | eliminar | revocar

import { DURACION_DIAS, NOMBRES, claveDe } from '../lib/licencias.js';
import {
  aplicarCabecerasSeguridad,
  esDeviceIdValido,
  leerBody,
  obtenerDb,
  tokenAdminValido,
} from '../lib/servidor.js';

// Precios fijados en el servidor: el panel no puede cambiarlos
const PRECIOS = { semanal: 1.0, mensual: 2.5 };
const METODOS = ['PayPal', 'Binance USDT', 'Tarjeta', 'Transferencia', 'Efectivo'];
const COLECCION = 'crm_ventas';
const COLECCION_LICENCIAS = 'licencias_activadas';
const LIMITE_CONSULTA = 500;
const ID_DOCUMENTO = /^[A-Za-z0-9_-]{1,100}$/;
const CLAVE_FORMATO = /^LP(7|30)-[A-Z0-9-]{8,16}$/;

async function registrarVenta(db, body, res) {
  const deviceId = String(body.deviceId || '').trim();
  const cliente = String(body.cliente || '').trim().slice(0, 80) || 'Cliente sin nombre';
  const tipo = String(body.tipo || '');
  const metodo = String(body.metodo || '');

  if (!esDeviceIdValido(deviceId)) {
    return res.status(400).json({ ok: false, error: 'El ID debe tener entre 4 y 8 dígitos.' });
  }
  if (!Object.prototype.hasOwnProperty.call(PRECIOS, tipo)) {
    return res.status(400).json({ ok: false, error: 'Plan inválido.' });
  }
  if (!METODOS.includes(metodo)) {
    return res.status(400).json({ ok: false, error: 'Método de pago inválido.' });
  }

  // Genera una clave v2 única (renovable incluso para el mismo dispositivo y plan)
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

async function revocarLicencia(db, body, res) {
  const clave = String(body.clave || '').trim().toUpperCase();
  if (!CLAVE_FORMATO.test(clave)) {
    return res.status(400).json({ ok: false, error: 'Formato de clave inválido.' });
  }
  await db
    .collection(COLECCION_LICENCIAS)
    .doc(clave)
    .set({ clave, revocada: true, revocadaEn: Date.now() }, { merge: true });
  return res.status(200).json({ ok: true, clave, revocada: true });
}

export default async function handler(req, res) {
  // Cabeceras CORS: permiten que el panel llame a la API desde el celular.
  // Sin el token, la API no responde nada útil.
  aplicarCabecerasSeguridad(res, { corsAdmin: true, metodos: 'POST, OPTIONS' });

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  try {
    if (!tokenAdminValido(req.headers['x-admin-token'])) {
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
      case 'revocar':
        return await revocarLicencia(db, body, res);
      default:
        return res.status(400).json({ ok: false, error: 'Acción inválida' });
    }
  } catch (err) {
    console.error('crm error:', err);
    return res.status(500).json({ ok: false, error: 'Servicio de ventas no disponible' });
  }
}