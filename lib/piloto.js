import { createHash, randomBytes } from 'node:crypto';
import { bodyOf, database, fallo, Problema } from './db.js';
import { piloto, soloPiloto } from './edicion.js';

const cookie='__Host-lumina_piloto45';
const registro=db=>db.collection('altas_v4').doc('piloto_'+piloto.id);
const denegado=()=>new Problema(403,'Abre tu invitación en el navegador donde entraste a la prueba.','invitacion');
const caducado=()=>new Problema(410,'La prueba de Lumina Pro 4.5 terminó.','fin_piloto');
const datos=snap=>{
  if(!snap.exists)return [];
  const lista=snap.data()?.cupos;
  if(!Array.isArray(lista)||!lista.every(h=>/^[a-f0-9]{64}$/.test(h)))throw new Problema(503,'No se pudo comprobar el cupo.');
  return lista;
};
function identificador(req) {
  const partes=(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookie+'='));
  const token=partes.length===1?partes[0].slice(cookie.length+1):'';
  return /^[a-f0-9]{64}$/.test(token)?
    createHash('sha256').update(piloto.id+':'+token).digest('hex'):null;
}
function vigente(ahora){
  if(ahora>=piloto.hasta)throw caducado();
}
export async function ocupacion(db) {
  return datos(await registro(db).get()).length;
}

// Las visitas, previsualizaciones y recargas nunca modifican el registro.
// Un POST explícito inscribe al navegador bajo una transacción de Firestore.
export async function inscribir(db,id,reloj=Date.now){
  if(!id)throw denegado();
  const ref=registro(db);
  return db.runTransaction(async t=>{
    const cupos=datos(await t.get(ref));
    vigente(reloj());
    if(cupos.includes(id))return 'admitido';
    if(cupos.length>=piloto.limite)return 'completo';
    t.set(ref,{cupos:[...cupos,id],hasta:piloto.hasta});
    return 'admitido';
  });
}

export async function comprobar(req,obtener=database,reloj=Date.now){
  vigente(reloj());
  const id=identificador(req);
  if(!id)throw denegado();
  const db=await obtener();
  const cupos=datos(await registro(db).get());
  vigente(reloj());
  if(!cupos.includes(id))throw denegado();
}

export async function recibirInvitacion(req,res,obtener=database,reloj=Date.now) {
  const ahora=reloj();
  vigente(ahora);
  const id=identificador(req);
  if(req.method==='GET'){
    const db=await obtener();
    const cupos=datos(await registro(db).get());
    vigente(reloj());
    if(id && cupos.includes(id))return 'admitido';
    if(cupos.length>=piloto.limite)return 'completo';
    if(!id){
      const duracion=Math.max(1,Math.floor((piloto.hasta-ahora)/1000));
      res.setHeader('Set-Cookie',cookie+'='+randomBytes(32).toString('hex')+
        '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+duracion);
    }
    return 'disponible';
  }
  if(req.method!=='POST')throw new Problema(405,'Método no permitido.');
  if(req.headers.origin!=='https://'+req.headers.host ||
    (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin') ||
    !/^application\/json(?:;|$)/i.test(req.headers['content-type']||'') ||
    bodyOf(req).accion!=='entrar')throw denegado();
  if(!id)throw new Problema(403,'Permite las cookies y vuelve a abrir el enlace en tu navegador.','cookies');
  return inscribir(await obtener(),id,reloj);
}

// No hay excepciones por ID visible, red, pase, cuenta ni cabeceras del cliente.
export function proteger(handler,privado=false,habilitado=soloPiloto){
  if(!habilitado)return handler;
  return async function protegido(req,res) {
    res.setHeader('Cache-Control','private, no-store');
    if(privado)return res.status(404).json({error:'No disponible en la prueba.'});
    try{await comprobar(req);}
    catch(error){return fallo(res,error);}
    return handler(req,res);
  };
}
