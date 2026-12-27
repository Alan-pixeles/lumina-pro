import { proteger } from '../lib/piloto.js';
import { emitir } from '../lib/pases.js';
import { database } from '../lib/db.js';
import crypto from 'crypto';
import { DURACION_DIAS } from '../lib/licencias.js';

const ID_VALIDO = /^\d{4}$/;

// Vercel puede entregar el cuerpo ya como objeto o como texto.
function leerBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return {};
}

// Compara el token recibido con ADMIN_TOKEN sin revelar diferencias por tiempo.
function tokenValido(recibido) {
  const esperado = process.env.ADMIN_TOKEN || '';
  if (esperado.length < 24) {
    throw new Error('ADMIN_TOKEN no está configurado o es demasiado corto.');
  }

  const bufRecibido = Buffer.from(String(recibido || ''));
  const bufEsperado = Buffer.from(esperado);

  if (bufRecibido.length !== bufEsperado.length) return false;
  return crypto.timingSafeEqual(bufRecibido, bufEsperado);
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  // 1. Verificar que quien llama eres tú.
  let autorizado;
  try {
    autorizado = tokenValido(req.headers['x-admin-token']);
  } catch (err) {
    console.error('Error de configuración de ADMIN_TOKEN:', err);
    return res.status(500).json({ ok: false, error: 'Servicio no disponible' });
  }

  if (!autorizado) {
    return res.status(401).json({ ok: false, error: 'No autorizado' });
  }

  // 2. Leer y validar los datos del cliente.
  let body;
  try {
    body = leerBody(req);
  } catch {
    return res.status(400).json({ ok: false, error: 'Solicitud inválida' });
  }

  const deviceId = String(body.deviceId || '').trim();
  const tipo = String(body.tipo || '').trim();

  if (!ID_VALIDO.test(deviceId)) {
    return res.status(400).json({ ok: false, error: 'El deviceId debe tener 4 dígitos' });
  }

  if (!Object.prototype.hasOwnProperty.call(DURACION_DIAS, tipo)) {
    return res.status(400).json({ ok: false, error: 'El tipo debe ser "semanal" o "mensual"' });
  }

  // 3. Generar la clave.
  try {
    const { clave } = await emitir(await database(), deviceId, tipo);

    return res.status(200).json({
      ok: true,
      clave,
      tipo,
      dias: DURACION_DIAS[tipo]
    });
  } catch (err) {
    console.error('Emisión', err.name);
    return res.status(500).json({ ok: false, error: 'Servicio no disponible' });
  }
}

export default proteger(handler,true);
