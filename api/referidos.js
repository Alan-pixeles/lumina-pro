import { bodyOf, database, fallo, Problema } from '../lib/db.js';
import { contadorPase, usoDiario, resumen } from '../lib/uso.js';
import { fechaLocal } from '../assets/planes.js';
import { verificar } from '../lib/pases.js';
import { sincronizar } from '../lib/saldo.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const body = bodyOf(req);
    if (body.action !== 'sincronizar') throw new Problema(400, 'El regalo se registra con la primera respuesta.');
    const db = await database();
    const estado = await sincronizar(db, req, res, body);
    if (body.clave) {
      try {
        const { tipo } = await verificar(db, estado.deviceId, body.clave);
        const doc = await contadorPase(db, estado.deviceId, tipo).get();
        estado.uso = resumen(usoDiario(doc.data()?.uso41, fechaLocal(Date.now())), tipo);
      } catch (error) {
        if (!['pase_invalido', 'pase_vencido'].includes(error.codigo)) throw error;
        estado.paseInvalido = true;
      }
    }
    return res.status(200).json(estado);
  } catch (err) { return fallo(res, err); }
}
