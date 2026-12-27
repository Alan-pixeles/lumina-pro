import { proteger } from '../lib/piloto.js';
import { administrador, gestionar } from '../lib/gestion.js';
import { bodyOf,database,fallo } from '../lib/db.js';

async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if (req.method!=='POST') return res.status(405).json({error:'Método no permitido.'});
  if (!administrador(req.headers['x-lumina-admin'])) return res.status(401).json({error:'Se necesita la clave de administración.'});
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'') ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin')) {
    return res.status(403).json({error:'Abre el panel en Lumina.'});
  }
  try {
    const body=bodyOf(req);
    return res.status(200).json(await gestionar(await database(),body));
  } catch(e) {return fallo(res,e);}
}

export default proteger(handler,true);
