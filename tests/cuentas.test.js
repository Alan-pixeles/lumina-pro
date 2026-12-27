import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { memoria } from './dobles.js';
import { sincronizar, idSesion, reservar, finalizar } from '../lib/saldo.js';
import { activar, emitir, verificar } from '../lib/pases.js';
import { asociarGoogle, identidadPrivada, configWeb, datosCuenta, entrar, identidad, paseCuenta, recordarPase, salir, sesionCuenta } from '../lib/cuentas.js';
import handler from '../api/cuenta.js';

process.env.IP_SECRET=randomUUID();
process.env.LICENCIA_SECRET=randomUUID();
const usuario=identidad({uid:randomUUID(),email_verified:true,auth_time:Date.now()/1000,firebase:{sign_in_provider:'google.com'},name:'Prueba'});
const respuesta=()=>({setHeader(k,v){this[k]=v;},status(n){this.statusCode=n;return this;},json(data){this.data=data;}});
const navegador=(cookie='',id='')=>({headers:{cookie,'x-lumina-cuenta':id,'x-forwarded-for':'127.0.0.1'}});
const galleta=res=>res['Set-Cookie'].split(';')[0];
const chat={id:randomUUID(),titulo:'Ejemplo',mensajes:[{role:'user',texto:'Hola',archivo:'omitido'},{role:'model',texto:'¿Cómo estás?'}]};
async function preparar(db,deviceId='1001') {
  const res=respuesta();
  const saldo=await sincronizar(db,navegador(),res,{miId:deviceId});
  const req=navegador(galleta(res));
  return {req,id:idSesion(req),body:{accion:'vincular',deviceId,enlace:saldo.enlace,memoria:'Explica con ejemplos',chats:[chat]}};
}

test('Google solo admite correo verificado, proveedor correcto e inicio reciente',()=>{
  const base={uid:'abc',email_verified:true,auth_time:Date.now()/1000,firebase:{sign_in_provider:'google.com'}};
  for(const parcial of [{email_verified:false},{firebase:{sign_in_provider:'password'}},{auth_time:0},{uid:''}]) {
    assert.throws(()=>identidad({...base,...parcial}),{status:401});
  }
  const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'lumina-pro-4.0',
    FIREBASE_PREVIEW_AUTH:JSON.stringify({email:'privado',password:randomUUID()}),
    FIREBASE_PREVIEW_CONFIG:JSON.stringify({apiKey:'publica',projectId:'lumina-pro-4-pruebas',uid:randomUUID()})};
  assert.throws(()=>configWeb(env),{codigo:'google_pendiente'});
  env.LUMINA_GOOGLE_HABILITADO='1';
  assert.deepEqual(Object.keys(configWeb(env)),['projectId','apiKey','authDomain']);
  assert.throws(()=>configWeb({...env,VERCEL_ENV:'production'}));
});

test('La API de cuenta rechaza formularios y solicitudes desde otros sitios antes de abrir la base',async()=>{
  for(const cambio of [{origin:'https://otro.com'},{'content-type':'text/plain'},{'sec-fetch-site':'cross-site'}]){
    const res=respuesta();
    await handler({method:'POST',body:{accion:'leer'},headers:{host:'lumina.test',origin:'https://lumina.test','content-type':'application/json',...cambio}},res);
    assert.equal(res.statusCode,403);
  }
});

test('Vincular requiere confirmación y conserva saldo, pase y memoria entre dos dispositivos',async()=>{
  const db=memoria(), {req,id,body}=await preparar(db);
  const res=respuesta();
  const antes=await entrar(db,req,res,usuario,id,{accion:'google'});
  assert.equal(antes.confirmar,true);
  assert.equal(res['Set-Cookie'],undefined);
  const reserva=await reservar(db,id,body.deviceId,'gratis');
  await assert.rejects(entrar(db,req,res,usuario,id,body),{codigo:'conflicto'});
  await finalizar(db,reserva,true);
  const {clave}=await emitir(db,body.deviceId,'mensual');
  await assert.rejects(entrar(db,req,res,usuario,id,{...body,clave}),{codigo:'pase_invalido'});
  const pase=await activar(db,body.deviceId,clave);
  await entrar(db,req,res,usuario,id,{...body,clave,saldo:999,rol:'admin'});
  assert.match(res['Set-Cookie'],/Secure; HttpOnly; SameSite=Lax/);
  const original=navegador(galleta(res));
  const s=await sesionCuenta(db,original,true);
  await assert.rejects(sesionCuenta(db,original),{status:401});
  original.headers['x-lumina-cuenta']=s.id;
  assert.equal((await sesionCuenta(db,original)).saldoId,id);
  await assert.rejects(reservar(db,id,body.deviceId,'gratis'),{status:401});
  const nuevo=await sincronizar(db,req,respuesta(),{miId:'4567'});
  assert.equal(nuevo.saldo,0);
  const otro=await preparar(db,'7654');
  const res2=respuesta();
  const resultado=await entrar(db,otro.req,res2,usuario,otro.id,{accion:'google',chats:[]});
  assert.equal(resultado.nuevo,false);
  const s2=await sesionCuenta(db,navegador(galleta(res2)),true);
  assert.notEqual(s.id,s2.id);
  const saldo=await paseCuenta(db,s2);
  assert.equal(saldo.saldo,4);
  assert.equal(saldo.deviceId,body.deviceId);
  assert.equal((await verificar(db,saldo.deviceId,saldo.claveCuenta)).expiraEn,pase.expiraEn);
  const data=await datosCuenta(db,s2);
  assert.equal(data.memoria,body.memoria);
  assert.equal(data.chats[0].mensajes[0].archivo,undefined);
  const r=await reservar(db,s2.saldoId,saldo.deviceId,'mensual',Date.now(),s2.propietario);
  assert.equal((await finalizar(db,r,true)).saldo,4);
  const semanal=await emitir(db,saldo.deviceId,'semanal');
  await recordarPase(db,s2,await activar(db,saldo.deviceId,semanal.clave));
  assert.equal((await paseCuenta(db,s)).claveCuenta,semanal.clave);
  await salir(db,original,respuesta());
  await assert.rejects(sesionCuenta(db,original),{status:401});
  assert.equal((await sesionCuenta(db,navegador(galleta(res2),s2.id))).id,s2.id);
  assert.equal((await sincronizar(db,otro.req,respuesta(),{})).saldo,5);
});

test('El mismo ID numérico en dos navegadores no concede acceso a la cuenta ajena',async()=>{
  const db=memoria(),a=await preparar(db),b=await preparar(db);
  const res=respuesta();
  await assert.rejects(entrar(db,b.req,res,usuario,b.id,a.body),{codigo:'conflicto'});
  await entrar(db,a.req,res,usuario,a.id,a.body);
  await assert.rejects(entrar(db,a.req,res,{...usuario,propietario:'otra'},a.id,a.body),{status:401});
  await assert.rejects(entrar(db,b.req,res,usuario,b.id,b.body),{codigo:'conflicto'});
  await assert.rejects(datosCuenta(db,null),{status:401});
  await assert.rejects(sesionCuenta(db,navegador('','ajena')),{status:401});
  assert.equal((await sincronizar(db,b.req,respuesta(),{})).saldo,5);
});

test('Los cambios se aplican por conversación y una edición antigua no sobrescribe ni revive un chat',async()=>{
  const db=memoria(),a=await preparar(db),res=respuesta();
  await entrar(db,a.req,res,usuario,a.id,a.body);
  const s=await sesionCuenta(db,navegador(galleta(res)),true);
  const inicio=await datosCuenta(db,s);
  const agregar={tipo:'chat',id:'otro',chat:{...chat,id:'otro'},revision:null,operacion:randomUUID()};
  await datosCuenta(db,s,agregar);
  await datosCuenta(db,s,agregar);
  const actualizado=await datosCuenta(db,s,{tipo:'memoria',memoria:'',revision:inicio.revMemoria});
  assert.equal(actualizado.chats.length,2);
  assert.equal(actualizado.memoria,'');
  await assert.rejects(datosCuenta(db,s,{tipo:'memoria',memoria:'otra',revision:inicio.revMemoria}),{codigo:'conflicto'});
  await datosCuenta(db,s,{tipo:'borrar',id:chat.id,revision:inicio.chats[0].revision});
  await assert.rejects(datosCuenta(db,s,{tipo:'chat',id:chat.id,chat,revision:inicio.chats[0].revision,operacion:randomUUID()}),{codigo:'conflicto'});
  assert.equal((await datosCuenta(db,s)).chats.length,1);
});

test('La importación demasiado grande falla de forma atómica sin consumir el saldo',async()=>{
  const db=memoria(),a=await preparar(db);
  const grande={...chat,mensajes:[{role:'user',texto:'ó'.repeat(410000)}]};
  await assert.rejects(entrar(db,a.req,respuesta(),usuario,a.id,{...a.body,chats:[grande]}),{codigo:'espacio'});
  assert.equal((await sincronizar(db,a.req,respuesta(),{})).saldo,5);
  assert.equal((await entrar(db,a.req,respuesta(),usuario,a.id,a.body)).nuevo,true);
});

test('El código privado restaura una cuenta sin depender del navegador ni de la clave del pase',async()=>{
  const db=memoria(),a=await preparar(db),res=respuesta();
  const codigo=randomBytes(24).toString('hex');
  const propietario=identidadPrivada(codigo);
  assert.throws(()=>identidadPrivada('LP30-TEST'),{codigo:'codigo'});
  assert.throws(()=>identidadPrivada(a.body.deviceId),{codigo:'codigo'});
  assert.notEqual(propietario.propietario,codigo);
  await assert.rejects(entrar(db,navegador(),res,propietario,null,{accion:'recuperar'}),{codigo:'codigo'});
  await entrar(db,a.req,res,propietario,a.id,{...a.body,chats:[],memoria:'',codigo});
  const b=respuesta();
  const restaurado=identidadPrivada(codigo.toUpperCase().match(/.{8}/g).join('-'));
  await entrar(db,navegador(),b,restaurado,null,{accion:'recuperar'});
  const s=await sesionCuenta(db,navegador(galleta(b)),true);
  assert.equal(s.saldoId,a.id);
  assert.equal((await paseCuenta(db,s)).saldo,5);
  assert.equal((await datosCuenta(db,s)).chats.length,0);
  assert(!JSON.stringify([s,await datosCuenta(db,s),await paseCuenta(db,s)]).includes(codigo));
  await assert.rejects(entrar(db,navegador(),respuesta(),identidadPrivada(randomBytes(24).toString('hex')),null,{accion:'recuperar'}),{status:401});
});

test('Dos vinculaciones simultáneas no pueden quedarse con el mismo saldo',async()=>{
  const db=memoria(),a=await preparar(db);
  const resultados=await Promise.allSettled([usuario,identidadPrivada(randomBytes(24).toString('hex'))].map(u=>entrar(db,a.req,respuesta(),u,a.id,a.body)));
  assert.equal(resultados.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(resultados.filter(r=>r.reason?.status===401).length,1);
});

test('Añadir Google exige código y sesión, preserva el perfil y evita unir saldos diferentes',async()=>{
  const db=memoria(),a=await preparar(db),r=respuesta();
  const codigo=randomBytes(24).toString('hex');
  const propia=identidadPrivada(codigo);
  await entrar(db,a.req,r,propia,a.id,a.body);
  const s=await sesionCuenta(db,navegador(galleta(r)),true);
  await assert.rejects(asociarGoogle(db,null,usuario,codigo),{status:403});
  await assert.rejects(asociarGoogle(db,s,usuario,randomBytes(24).toString('hex')),{status:403});
  const otro={...usuario,propietario:randomUUID()};
  const b=await preparar(db,'6543');
  await entrar(db,b.req,respuesta(),otro,b.id,b.body);
  await assert.rejects(asociarGoogle(db,s,otro,codigo),{codigo:'asociacion'});
  await asociarGoogle(db,s,usuario,codigo);
  await asociarGoogle(db,s,usuario,codigo);
  await assert.rejects(asociarGoogle(db,s,{...usuario,propietario:randomUUID()},codigo),{codigo:'asociacion'});
  const restaurar=respuesta();
  await entrar(db,navegador(),restaurar,usuario,null,{accion:'google'});
  const google=await sesionCuenta(db,navegador(galleta(restaurar)),true);
  assert.equal(google.saldoId,s.saldoId);
  assert.equal(google.privada,false);
  assert.equal((await datosCuenta(db,google)).memoria,a.body.memoria);
  assert.equal((await paseCuenta(db,google)).deviceId,a.body.deviceId);
});

test('La cuenta conserva el tono y los planes sin aceptar marcas ajenas en el chat',async()=>{
  const db=memoria(),{req,id,body}=await preparar(db);
  const res=respuesta();
  const mensajes=[{role:'user',texto:'Mis notas',plan:true},{role:'model',texto:'## Tareas\n- [ ] Llamar',plan:true,avance:'extra'}];
  await entrar(db,req,res,usuario,id,{...body,chats:[{...chat,mensajes}],opciones:{tono:'natural',trato:'vos'}});
  const s=await sesionCuenta(db,navegador(galleta(res)),true);
  const datos=await datosCuenta(db,s);
  assert.equal(datos.opciones.trato,'vos');
  assert.equal(datos.opciones.tono,'natural');
  const [u,m]=datos.chats[0].mensajes;
  assert.equal(u.plan,undefined);
  assert.equal(m.plan,true);assert.equal(m.avance,undefined);
});
