import { proteger } from '../lib/piloto.js';
import { bodyOf, database, fallo } from '../lib/db.js';
import { sesionCuenta, recordarPase } from '../lib/cuentas.js';
import { activar } from '../lib/pases.js';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const { deviceId, clave } = bodyOf(req);
    const db = await database();
    const s = await sesionCuenta(db,req);
    const id = s ? s.datosSaldo.deviceId : String(deviceId || '').trim();
    if (s && deviceId!==id) return res.status(409).json({error:'Actualiza tu sesión.'});
    const plan = await activar(db,id,clave);
    if (s) {
      await recordarPase(db,s,plan);
      delete plan.clave;
    }
    return res.status(200).json(plan);
  } catch (err) { return fallo(res, err); }
}

export default proteger(handler);
