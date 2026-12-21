import { administrador, coincide } from '../lib/gestion.js';
import { database, fallo } from '../lib/db.js';
import { informe } from '../lib/uso.js';

export function autorizado(valor, secreto = process.env.LUMINA_STATS_TOKEN) {
  return coincide(valor,secreto);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error:'Método no permitido.' });
  const gestion=administrador(req.headers['x-lumina-stats']);
  if (!gestion && !autorizado(req.headers['x-lumina-stats'])) {
    return res.status(401).json({ error:'Verifica la clave de acceso al panel.' });
  }
  try {
    return res.status(200).json({...await informe(await database()),gestion,pruebas:process.env.VERCEL_ENV!=='production'});
  } catch (err) { return fallo(res, err); }
}
