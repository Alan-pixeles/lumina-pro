import { proteger, ocupacion } from '../lib/piloto.js';
import { esPrueba,piloto } from '../lib/edicion.js';
import { administrador, coincide } from '../lib/gestion.js';
import { database, fallo } from '../lib/db.js';
import { informe } from '../lib/uso.js';
import { informeGeo } from '../lib/geo.js';

export function autorizado(valor, secreto = process.env.LUMINA_STATS_TOKEN) {
  return coincide(valor,secreto);
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error:'Método no permitido.' });
  const gestion=administrador(req.headers['x-lumina-stats']);
  if (!gestion && !autorizado(req.headers['x-lumina-stats'])) {
    return res.status(401).json({ error:'Verifica la clave de acceso al panel.' });
  }
  try {
    const db=await database();
    const [reporte, geo] = await Promise.all([
      informe(db),
      informeGeo(db).catch(() => null),
    ]);
    if(gestion&&esPrueba()) {
      reporte.piloto={usados:await ocupacion(db).catch(()=>null),limite:piloto.limite,hasta:piloto.hasta};
    }
    return res.status(200).json({...reporte,geo,gestion,pruebas:process.env.VERCEL_ENV!=='production'});
  } catch (err) { return fallo(res, err); }
}

export default proteger(handler,true);
