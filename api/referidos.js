import { bodyOf, database, fallo, Problema } from '../lib/db.js';
import { sincronizar } from '../lib/saldo.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const body = bodyOf(req);
    if (body.action !== 'sincronizar') throw new Problema(400, 'El regalo se registra con la primera respuesta.');
    return res.status(200).json(await sincronizar(await database(), req, res, body));
  } catch (err) { return fallo(res, err); }
}
