import { DURACION_DIAS, claveDe } from '../lib/licencias.js';
import {
  aplicarCabecerasSeguridad,
  esDeviceIdValido,
  leerBody,
  tokenAdminValido,
} from '../lib/servidor.js';

export default async function handler(req, res) {
  aplicarCabecerasSeguridad(res, { corsAdmin: true, metodos: 'POST, OPTIONS' });

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  // 1. Verificar que quien llama es el administrador.
  let autorizado;
  try {
    autorizado = tokenAdminValido(req.headers['x-admin-token']);
  } catch (err) {
    console.error('Error de configuración de ADMIN_TOKEN:', err);
    return res.status(500).json({ ok: false, error: 'Servicio no disponible' });
  }

  if (!autorizado) {
    return res.status(401).json({ ok: false, error: 'No autorizado' });
  }

  // 2. Leer y validar los datos del cliente.
  const body = leerBody(req);
  if (!body) {
    return res.status(400).json({ ok: false, error: 'Solicitud inválida' });
  }

  const deviceId = String(body.deviceId || '').trim();
  const tipo = String(body.tipo || '').trim();

  if (!esDeviceIdValido(deviceId)) {
    return res.status(400).json({ ok: false, error: 'El deviceId debe tener entre 4 y 8 dígitos' });
  }

  if (!Object.prototype.hasOwnProperty.call(DURACION_DIAS, tipo)) {
    return res.status(400).json({ ok: false, error: 'El tipo debe ser "semanal" o "mensual"' });
  }

  // 3. Generar la clave única v2 (renovable).
  try {
    const clave = claveDe(tipo, deviceId);

    return res.status(200).json({
      ok: true,
      clave,
      tipo,
      dias: DURACION_DIAS[tipo],
    });
  } catch (err) {
    console.error('Error generando clave:', err);
    return res.status(500).json({ ok: false, error: 'Servicio no disponible' });
  }
}
