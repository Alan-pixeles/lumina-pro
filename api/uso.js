import { timingSafeEqual } from 'node:crypto';
import { database, fallo } from '../lib/db.js';
import { informe } from '../lib/uso.js';

export function autorizado(valor, secreto = process.env.LUMINA_STATS_TOKEN) {
  if (typeof secreto !== 'string' || secreto.length < 24 || typeof valor !== 'string') return false;
  const a = Buffer.from(valor), b = Buffer.from(secreto);
  return a.length === b.length && timingSafeEqual(a,b);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error:'Método no permitido.' });
  if (!autorizado(req.headers['x-lumina-stats'])) {
    return res.status(401).json({ error:'Verifica la clave del panel de estadísticas.' });
  }
  try {
    return res.status(200).json(await informe(await database()));
  } catch (err) { return fallo(res, err); }
}
