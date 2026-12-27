import { proteger } from '../lib/piloto.js';
import { bodyOf, database, fallo, Problema } from '../lib/db.js';
import { indexar } from '../lib/gestion.js';
import { contadorPase, usoDiario, resumen } from '../lib/uso.js';
import { fechaLocal } from '../assets/planes.js';
import { verificar } from '../lib/pases.js';
import { sesionCuenta } from '../lib/cuentas.js';
import { NOMBRES } from '../lib/licencias.js';
import { sincronizar, estado as resumenSaldo } from '../lib/saldo.js';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin') {
      throw new Problema(403,'Abre Lumina en su propia pestaña.');
    }
    const body = bodyOf(req);
    if (body.action !== 'sincronizar') throw new Problema(400, 'El regalo se registra con la primera respuesta.');
    const db = await database();
    const s = await sesionCuenta(db,req,body.inicio===true);
    const registrado = s ? s.datosSaldo : null;
    const estado = s ? resumenSaldo(registrado, Date.now()) : await sincronizar(db, req, res, body);
    if (s) estado.referencia=await indexar(db,s.saldoId,registrado);
    if (s) estado.cuenta = { id:s.id, nombre:s.nombre,privada:!!s.privada,
      puedeAsociar:!!s.privada && !registrado.googleVinculado && process.env.LUMINA_GOOGLE_HABILITADO==='1' };
    const clave = s ? registrado.claveCuenta : body.clave;
    if (clave) {
      try {
        const { tipo, expiraEn } = await verificar(db, estado.deviceId, clave);
        if (s) estado.plan = { tipo, expiraEn, nombre:NOMBRES[tipo] };
        const doc = await contadorPase(db, estado.deviceId, tipo).get();
        estado.uso = resumen(usoDiario(doc.data()?.uso41, fechaLocal(Date.now())), tipo);
      } catch (error) {
        if (error.codigo==='pase_pausado') return res.status(200).json({...estado,pasePausado:true});
        if (!['pase_invalido', 'pase_vencido'].includes(error.codigo)) throw error;
        estado.paseInvalido = true;
        if(error.codigo==='pase_vencido')estado.paseVencido=true;
      }
    }
    return res.status(200).json(estado);
  } catch (err) { return fallo(res, err); }
}

export default proteger(handler);
