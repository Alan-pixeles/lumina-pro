import { bodyOf, database, fallo } from '../lib/db.js';
import { activar } from '../lib/pases.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const { deviceId, clave } = bodyOf(req);
    return res.status(200).json(await activar(await database(), String(deviceId || '').trim(), clave));
  } catch (err) { return fallo(res, err); }
}
