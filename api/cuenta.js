import { proteger } from '../lib/piloto.js';
import { bodyOf, database, fallo, Problema } from '../lib/db.js';
import { idSesion } from '../lib/saldo.js';
import { protegerCuenta, asociarGoogle, identidadPrivada, configWeb, datosCuenta, entrar, salir, sesionCuenta, validarGoogle } from '../lib/cuentas.js';

async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if (req.method!=='POST') return res.status(405).json({error:'Método no permitido.'});
  try {
    // Exigir un POST JSON del mismo origen también al abrir o cerrar sesión.
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'') ||
        req.headers.origin!=='https://'+req.headers.host ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin')) {
      throw new Problema(403,'Abre Lumina en su propia pestaña.');
    }
    const body=bodyOf(req);
    if (body.accion==='config') {
      if (process.env.LUMINA_GOOGLE_HABILITADO!=='1') return res.status(200).json({pendiente:true});
      return res.status(200).json(configWeb());
    }
    if (['crearPrivada','ingresarPrivada'].includes(body.accion)) {
      if (process.env.VERCEL_ENV!=='preview' || process.env.VERCEL_GIT_COMMIT_REF!=='lumina-pro-4.0') {
        throw new Problema(403,'Esta función solo está disponible en la prueba.');
      }
      const usuario=identidadPrivada(body.codigo);
      const accion=body.accion==='crearPrivada'?'vincular':'recuperar';
      return res.status(200).json(await entrar(await database(),req,res,usuario,idSesion(req),{...body,accion}));
    }
    if (['google','vincular'].includes(body.accion)) {
      const usuario=await validarGoogle(body.token);
      return res.status(200).json(await entrar(await database(),req,res,usuario,idSesion(req),body));
    }
    const db=await database();
    if (body.accion==='proteger') {
      const s=await sesionCuenta(db,req);
      return res.status(200).json(await protegerCuenta(db,req,s,body.actual,body.nuevo));
    }
    if (body.accion==='asociarGoogle') {
      const s=await sesionCuenta(db,req);
      if (!s?.privada) throw new Problema(403,'Inicia sesión con tu código privado.');
      const google=await validarGoogle(body.token);
      return res.status(200).json(await asociarGoogle(db,s,google,body.codigo));
    }
    if (body.accion==='salir') {
      await salir(db,req,res);
      return res.status(200).json({ok:true});
    }
    if (!['leer','guardar'].includes(body.accion)) throw new Problema(400,'Acción desconocida.');
    const s=await sesionCuenta(db,req);
    return res.status(200).json(await datosCuenta(db,s,body.accion==='guardar'?body.cambio:null));
  } catch (err) {return fallo(res,err);}
}

export default proteger(handler);
