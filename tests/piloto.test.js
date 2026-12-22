import test from 'node:test';
import assert from 'node:assert/strict';
import { memoria } from './dobles.js';
import { comprobar, recibirInvitacion, ocupacion, proteger } from '../lib/piloto.js';
import { esPrueba, piloto } from '../lib/edicion.js';

const ahora=()=>piloto.hasta-600000;
const host='prueba.lumina.invalid';
const headers={host,origin:'https://'+host,'sec-fetch-site':'same-origin','content-type':'application/json'};
const navegador=bd=>{
  let cookie='',cabecera='';
  const res={setHeader(n,v){if(n==='Set-Cookie'){cabecera=v;cookie=v.split(';')[0];}}};
  const req=(method,extra={})=>({method,headers:{...headers,cookie,...extra},body:{accion:'entrar'}});
  return {
    consultar:()=>recibirInvitacion(req('GET'),res,()=>bd,ahora),
    entrar:(extra)=>recibirInvitacion(req('POST',extra),res,()=>bd,ahora),
    usar:(extra={},reloj=ahora)=>comprobar(req('POST',extra),()=>bd,reloj),
    cookie:()=>cookie, cabecera:()=>cabecera
  };
};

test('Abrir la invitación no reserva plazas, ni siquiera con varias vistas previas',async()=>{
  const db=memoria();
  const lista=Array.from({length:20},()=>navegador(db));
  for(const n of lista){
    assert.equal(await n.consultar(),'disponible');
    assert.match(n.cabecera(),/^__Host-lumina_piloto45=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/);
    await assert.rejects(n.usar(),{codigo:'invitacion'});
  }
  assert.equal(await ocupacion(db),0);
});

test('Cinco admitidos y un sexto bloqueado incluso con la misma IP y múltiples aperturas',async()=>{
  const db=memoria(),grupo=Array.from({length:6},()=>navegador(db));
  for(const navegador of grupo)await navegador.consultar();
  for(const n of grupo.slice(0,5)){
    assert.equal(await n.entrar({'x-forwarded-for':'10.0.0.1'}),'admitido');
    await n.usar({'x-forwarded-for':'10.0.0.2'});
    assert.equal(await n.entrar(),'admitido');
  }
  assert.equal(await grupo[5].entrar(),'completo');
  assert.equal(await grupo[5].consultar(),'completo');
  await assert.rejects(grupo[5].usar(),{status:403});
  const otro=navegador(db);
  assert.equal(await otro.consultar(),'completo');
  assert.equal(otro.cookie(),'');
  for(const n of grupo.slice(0,5))assert.equal(await n.consultar(),'admitido');
  const registro=(await db.collection('altas_v4').doc('piloto_'+piloto.id).get()).data();
  assert.equal(registro.cupos.length,5);
  assert.equal(new Set(registro.cupos).size,5);
  assert(!JSON.stringify(registro).includes(grupo[0].cookie().split('=')[1]));
});

test('Los envíos simultáneos de veinte navegadores mantienen el tope global y la idempotencia',async()=>{
  const db=memoria(),grupo=Array.from({length:20},()=>navegador(db));
  await Promise.all(grupo.map(n=>n.consultar()));
  const altas=await Promise.all(grupo.flatMap(n=>[n.entrar(),n.entrar()]));
  assert.equal(altas.filter(s=>s==='admitido').length,10);
  assert.equal(altas.filter(s=>s==='completo').length,30);
  const accesos=await Promise.allSettled(grupo.map(n=>n.usar()));
  assert.equal(accesos.filter(x=>x.status==='fulfilled').length,5);
  assert.equal(await ocupacion(db),5);
});

test('Un pase, una llamada directa o un origen ajeno no sustituyen la admisión',async()=>{
  const db=memoria(),n=navegador(db);
  await assert.rejects(n.entrar(),{codigo:'cookies'});
  await n.consultar();
  for(const e of [{origin:'https://otra.invalid'},{'sec-fetch-site':'cross-site'},{'content-type':'text/plain'}])
    await assert.rejects(n.entrar(e),{status:403});
  assert.equal(await ocupacion(db),0);
  await n.entrar();
  await assert.rejects(n.usar({cookie:n.cookie()+'; '+n.cookie()}),{status:403});
  await assert.rejects(n.usar({cookie:'lumina_sesion_v4='+'0'.repeat(64)}),{status:403});
  await assert.rejects(n.usar({cookie:n.cookie().replace(/=.+/,'='+'1'.repeat(64))}),{status:403});
  await assert.rejects(n.usar({},()=>piloto.hasta),{status:410});
  const r=await recibirInvitacion({method:'GET',headers:{cookie:n.cookie()}},{},()=>db,ahora);
  assert.equal(r,'admitido');
});

test('El vencimiento se revisa de nuevo al confirmar y un registro dañado impide nuevas altas',async()=>{
  const db=memoria(),n=navegador(db);await n.consultar();
  let primera=true;
  const reloj=()=>{if(primera){primera=false;return ahora();}return piloto.hasta;};
  await assert.rejects(recibirInvitacion({method:'POST',headers:{...headers,cookie:n.cookie()},body:{accion:'entrar'}},{},()=>db,reloj),{status:410});
  assert.equal(await ocupacion(db),0);
  const ref=db.collection('altas_v4').doc('piloto_'+piloto.id);
  await db.runTransaction(t=>t.set(ref,{cupos:'ilegible'}));
  await assert.rejects(n.entrar(),{status:503});
});

test('La edición privada bloquea rutas de administración y la normal conserva sus controles',async()=>{
  assert.equal(esPrueba({VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'lumina-pro-4.0'}),false);
  assert.equal(esPrueba({VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'lumina-pro-4.0'}),true);
  const handler=()=>{throw Error('No debe ejecutarse');};
  const res={setHeader(){},status(n){this.code=n;return this;},json(){}};
  await proteger(handler,true,true)({headers:{}},res);
  assert.equal(res.code,404);
  await proteger(handler,false,true)({headers:{}},res);
  assert([403,410].includes(res.code));
  assert.equal(proteger(handler,false,false),handler);
});
