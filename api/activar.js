import { validarClave, DURACION_DIAS, NOMBRES } from '../lib/licencias.js';

const ID_VALIDO = /^\d{4}$/;

// Vercel puede entregar el cuerpo ya como objeto o como texto.
function leerBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return {};
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  let body;
  try {
    body = leerBody(req);
  } catch {
    return res.status(400).json({ ok: false, error: 'Solicitud inválida' });
  }

  const deviceId = String(body.deviceId || '').trim();
  const clave = String(body.clave || '').trim();

  if (!ID_VALIDO.test(deviceId) || !clave) {
    return res.status(400).json({ ok: false, error: 'Datos incompletos' });
  }

  try {
    const tipo = validarClave(deviceId, clave);

    if (!tipo) {
      return res.status(401).json({
        ok: false,
        error: 'Clave incorrecta para este dispositivo.'
      });
    }

    const expiraEn = Date.now() + DURACION_DIAS[tipo] * 86400000;

    return res.status(200).json({
      ok: true,
      tipo,
      nombre: NOMBRES[tipo],
      expiraEn
    });
  } catch (err) {
    console.error('Error en activación:', err);
    return res.status(500).json({
      ok: false,
      error: 'Servicio de activación no disponible'
    });
  }
}
