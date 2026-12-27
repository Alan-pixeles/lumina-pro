import { opcionesValidas } from '../assets/memoria.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Problema } from './db.js';
import { configuracionPreview } from './preview.js';
import { verificar } from './pases.js';

const COOKIE = 'lumina_cuenta_v42';
const DURACION = 7 * 86400;
const hash = valor => createHash('sha256').update(valor).digest('hex');
const doc = (db, id) => db.collection('saldos_v4').doc(id);
const denegar = () => new Problema(401, 'La sesión cambió. Vuelve a abrir Lumina.', 'cuenta_sesion');
const invalido = () => new Problema(400, 'Revisa los datos de la conversación.', 'formato');
const conflicto = () => new Problema(409, 'Hay cambios en otro dispositivo. Actualiza antes de continuar.', 'conflicto');
const grande = () => new Problema(413, 'El historial supera los 800 KB de la prueba. Descarga una copia y reduce el historial.', 'espacio');

export function configWeb(env=process.env) {
  const { projectId, apiKey } = configuracionPreview(env);
  if (env.LUMINA_GOOGLE_HABILITADO !== '1') throw new Problema(503,
    'El acceso con Google aún está en preparación. Puedes seguir como invitado.', 'google_pendiente');
  return { projectId, apiKey, authDomain:projectId+'.firebaseapp.com' };
}

export function identidad(datos, ahora=Date.now()) {
  if (!datos?.uid || datos.email_verified !== true || datos.firebase?.sign_in_provider !== 'google.com' ||
      !Number.isFinite(datos.auth_time) || Math.abs(ahora/1000 - datos.auth_time) > 300) throw denegar();
  return { propietario:hash(datos.uid), nombre:String(datos.name || 'Cuenta de Google').slice(0,80) };
}

export async function validarGoogle(token) {
  const {projectId} = configWeb();
  if (typeof token !== 'string' || token.length > 8192 || !token) throw denegar();
  const [{initializeApp, getApps}, {getAuth}] = await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth')]);
  const nombre='lumina-verificar-42';
  const app=getApps().find(a=>a.name===nombre) || initializeApp({projectId},nombre);
  try { return identidad(await getAuth(app).verifyIdToken(token)); }
  catch { throw denegar(); }
}

function referencia(db, req) {
  const valor=(req.headers.cookie || '').split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
  return /^[0-9a-f]{64}$/.test(valor||'') ? doc(db,'sesion42_'+hash(valor)) : null;
}

function escribirCookie(res, valor) {
  res.setHeader('Set-Cookie', COOKIE+'='+valor+'; Path=/; Max-Age='+(valor ? DURACION : 0)+'; Secure; HttpOnly; SameSite=Lax');
}

// El identificador público impide que una pestaña desactualizada actúe sobre otra cuenta.
// Solo la cookie opaca autentica y en la base se guarda únicamente su hash.
export async function sesionCuenta(db,req,inicio=false) {
  const ref=referencia(db,req);
  const marca=req.headers['x-lumina-cuenta'] || '';
  if (!ref) {
    if (marca) throw denegar();
    return null;
  }
  const s=(await ref.get()).data();
  if (!s || s.hasta<=Date.now() || (!inicio && s.id!==marca) || (marca && marca!==s.id)) throw denegar();
  const datos=await paseCuenta(db,s);
  if ((s.generacion||0)!==(datos.generacion43||0)) throw denegar();
  return {...s,datosSaldo:datos};
}

export async function salir(db,req,res) {
  const ref=referencia(db,req);
  if (ref) await db.runTransaction(async t=>{
    const s=(await t.get(ref)).data();
    if (s && s.hasta>Date.now() && req.headers['x-lumina-cuenta']!==s.id) {
      const saldo=(await t.get(doc(db,s.saldoId))).data();
      if ((s.generacion||0)===(saldo?.generacion43||0)) throw denegar();
    }
    if (s) t.set(ref,{hasta:0});
  });
  escribirCookie(res,'');
}

function cadena(v,max) {
  if (typeof v!=='string' || v.length>max) throw invalido();
  return v;
}

function chatSeguro(c) {
  if (!c?.id || !Array.isArray(c.mensajes) || !c.mensajes.length || c.mensajes.length>4000) throw invalido();
  const actualizadoEn=Number.isSafeInteger(c.actualizadoEn) ? c.actualizadoEn : Date.now();
  return { id:cadena(c.id,120), titulo:cadena(c.titulo,240), rol:cadena(c.rol??'general',64),
    model:cadena(c.model??'',80), actualizadoEn, creadoEn:Number.isSafeInteger(c.creadoEn)?c.creadoEn:actualizadoEn,
    mensajes:c.mensajes.map(m=>{
      if (!['user','model'].includes(m?.role)) throw invalido();
      const parte={ role:m.role, texto:cadena(m.texto,500000) };
      if (m.role==='user' && m.adjuntoNombre) parte.adjuntoNombre=cadena(m.adjuntoNombre,220);
      if (m.role==='model' && m.plan===true) parte.plan=true;
      if (m.role==='model' && m.respuestas===true) parte.respuestas=true;
      if (m.role==='model' && m.modelo) parte.modelo=cadena(m.modelo,100);
      if (m.role==='model' && m.imagen && typeof m.imagen==='object') {
        parte.imagen={
          id:cadena(m.imagen.id,80),
          prompt:cadena(m.imagen.prompt,800),
          estilo:cadena(m.imagen.estilo||'libre',24)
        };
      }
      return parte;
    }) };
}

function empaquetar(datos) {
  const contenido=JSON.stringify(datos);
  if (Buffer.byteLength(contenido)>800000) throw grande();
  return contenido;
}
const nube=(db,propietario)=>doc(db,'nube42_'+propietario);

export async function entrar(db,req,res,usuario,invitado,body) {
  if (referencia(db,req)) throw denegar();
  const { nombre }=usuario;
  const perfil=doc(db,'perfil42_'+usuario.propietario);
  const secreto=randomBytes(32).toString('hex');
  const estado={nombre,privada:!!usuario.privada,id:randomUUID(),hasta:Date.now()+DURACION*1000};
  const resultado=await db.runTransaction(async t=>{
    const previo=(await t.get(perfil)).data();
    const propietario=previo?.origen || usuario.propietario;
    if (previo?.retirado) throw new Problema(401,'El código ya no está activo. Usa tu código nuevo.','codigo');
    const nuevo=!previo;
    if (nuevo && usuario.privada && body.accion!=='vincular') throw new Problema(401,'El código privado no corresponde a una cuenta.','codigo');
    if (nuevo && body.accion!=='vincular') return { confirmar:true, nombre };
    if (!nuevo && body.accion==='vincular') throw conflicto();
    const saldoId=previo?.saldoId || invitado;
    if (!saldoId) throw denegar();
    const ref=doc(db,saldoId);
    const saldo=(await t.get(ref)).data();
    if (!saldo || (nuevo ? !!saldo.propietario : saldo.propietario!==propietario)) throw denegar();
    if (usuario.privada && !nuevo && (saldo.acceso43||saldo.propietario)!==usuario.propietario) throw denegar();
    if (nuevo) {
      if (saldo.deviceId!==body.deviceId || saldo.reserva?.hasta>Date.now() || body.enlace!==saldo.enlace) throw conflicto();
      const pase=body.clave ? await verificar(db,saldo.deviceId,body.clave) : null;
      if (!Array.isArray(body.chats) || body.chats.length>50) throw invalido();
      const chats=body.chats.map(c=>({...chatSeguro(c),revision:randomUUID()}));
      if (new Set(chats.map(c=>c.id)).size!==chats.length) throw invalido();
      const contenido=empaquetar({chats,memoria:cadena(body.memoria,700),opciones:opcionesValidas(body.opciones),revMemoria:randomUUID()});
      t.create(nube(db,propietario),{contenido});
      t.create(perfil,{saldoId,creadoEn:Date.now()});
      t.update(ref,{propietario,claveCuenta:pase?.clave || null});
    }
    t.create(doc(db,'sesion42_'+hash(secreto)),{...estado,propietario,saldoId,generacion:saldo.generacion43||0});
    return { ok:true, nuevo };
  });
  if (resultado.ok) escribirCookie(res,secreto);
  return resultado;
}

export async function datosCuenta(db,sesion,cambio) {
  if (!sesion) throw denegar();
  const ref=nube(db,sesion.propietario);
  if (!cambio) return JSON.parse((await ref.get()).data().contenido);
  return db.runTransaction(async t=>{
    const datos=JSON.parse((await t.get(ref)).data().contenido);
    if (cambio.tipo==='memoria') {
      const texto=cadena(cambio.memoria,700);
      const opciones=opcionesValidas(cambio.opciones??datos.opciones);
      if (datos.revMemoria!==cambio.revision && (datos.memoria!==texto ||
          JSON.stringify(opciones)!==JSON.stringify(opcionesValidas(datos.opciones)))) throw conflicto();
      datos.memoria=texto;
      datos.opciones=opciones;
      datos.revMemoria=randomUUID();
    } else {
      const id=cadena(cambio.id,120);
      const existe=datos.chats.find(c=>c.id===id);
      if ((existe?.revision || null)!==cambio.revision) {
        if (cambio.tipo==='borrar' && !existe) return datos;
        if (cambio.tipo==='chat' && existe?.revision===cambio.operacion) return datos;
        throw conflicto();
      }
      datos.chats=datos.chats.filter(c=>c.id!==id);
      if (cambio.tipo==='chat') {
        const chat=chatSeguro(cambio.chat);
        if (chat.id!==id || !/^[a-f0-9-]{36}$/.test(cambio.operacion || '')) throw invalido();
        datos.chats.unshift({...chat,revision:cadena(cambio.operacion,36)});
        datos.chats=datos.chats.slice(0,50);
      } else if (cambio.tipo!=='borrar') throw invalido();
    }
    t.set(ref,{contenido:empaquetar(datos)});
    return datos;
  });
}

export async function paseCuenta(db,s) {
  const datos=(await doc(db,s.saldoId).get()).data();
  if (!datos || datos.propietario!==s.propietario) throw denegar();
  return datos;
}

export async function recordarPase(db,s,plan) {
  await db.runTransaction(async t=>{
    const ref=doc(db,s.saldoId);
    if ((await t.get(ref)).data()?.propietario!==s.propietario) throw denegar();
    t.update(ref,{claveCuenta:plan.clave});
  });
}

// Acceso opcional para pruebas sin un proveedor externo. El navegador genera
// 192 bits al azar. La clave nunca se usa como ID de documento ni se devuelve.
export function identidadPrivada(codigo) {
  if (typeof codigo!=='string' || codigo.length>90) throw denegar();
  const limpio=codigo.toLowerCase().replace(/[\s-]/g,'');
  if (!/^[0-9a-f]{48}$/.test(limpio)) throw new Problema(400,'Revisa el código privado de tu cuenta.','codigo');
  return {propietario:hash('lumina-privada-v42:'+limpio),nombre:'Cuenta Lumina',privada:true};
}

// Conservar el saldo original al añadir Google a una cuenta de prueba.
// Exigir de nuevo ambos comprobantes. Nunca fusionar cuentas existentes.
export async function asociarGoogle(db,s,google,codigo) {
  if (!s?.privada || !google?.propietario || google.privada ||
      identidadPrivada(codigo).propietario!==(s.datosSaldo?.acceso43||s.propietario)) {
    throw new Problema(403,'Comprueba el código privado de esta cuenta.','codigo');
  }
  const destino=doc(db,'perfil42_'+google.propietario);
  const ref=doc(db,s.saldoId);
  return db.runTransaction(async t=>{
    const saldo=(await t.get(ref)).data();
    if (saldo?.propietario!==s.propietario || (saldo.generacion43||0)!==(s.generacion||0)) throw denegar();
    const previo=(await t.get(destino)).data();
    if (previo?.origen===s.propietario) return {ok:true};
    if (previo || saldo.googleVinculado) throw new Problema(409,
      'Una de estas cuentas ya está vinculada. Los datos se mantienen separados.','asociacion');
    t.create(destino,{saldoId:s.saldoId,origen:s.propietario,creadoEn:Date.now()});
    t.update(ref,{googleVinculado:true});
    return {ok:true};
  });
}

// Una nueva generación invalida las cookies anteriores incluso en otros equipos.
// El identificador interno del propietario nunca cambia al sustituir el código.
export async function protegerCuenta(db,req,s,actual,nuevo) {
  if(!s?.privada) throw denegar();
  const anterior=identidadPrivada(actual).propietario;
  const siguiente=nuevo==null?null:identidadPrivada(nuevo).propietario;
  const sesion=referencia(db,req);
  if(!sesion || siguiente===anterior) throw denegar();
  await db.runTransaction(async t=>{
    const ref=doc(db,s.saldoId);
    const saldo=(await t.get(ref)).data();
    const confirmada=(await t.get(sesion)).data();
    if (confirmada?.id!==s.id || confirmada.hasta<=Date.now() ||
        saldo?.propietario!==s.propietario || (saldo.generacion43||0)!==(s.generacion||0)) throw denegar();
    if ((saldo.acceso43||s.propietario)!==anterior) throw new Problema(403,'Revisa el código actual.','codigo');
    const generacion=(s.generacion||0)+1;
    if (siguiente) {
      const perfil=doc(db,'perfil42_'+siguiente);
      if ((await t.get(perfil)).exists) throw conflicto();
      t.create(perfil,{origen:s.propietario,saldoId:s.saldoId,creadoEn:Date.now()});
      t.set(doc(db,'perfil42_'+anterior),{retirado:true});
    }
    t.update(ref,{generacion43:generacion,acceso43:siguiente||anterior});
    t.update(sesion,{generacion});
  });
  return {ok:true};
}
