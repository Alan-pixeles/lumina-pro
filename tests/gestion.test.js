import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { memoria } from './dobles.js';
import handler from '../api/gestion.js';
import { administrador, gestionar, indexar } from '../lib/gestion.js';
import { activar, verificar } from '../lib/pases.js';
import { reservar, finalizar, idSesion, sincronizar } from '../lib/saldo.js';
import { alertas, limites, informe, registrarIntento } from '../lib/uso.js';
import { protegerCuenta, entrar, sesionCuenta, identidadPrivada, datosCuenta } from '../lib/cuentas.js';
import { preparar } from '../lib/motor.js';
import { LITE, fechaLocal } from '../assets/planes.js';
import { opcionesValidas, recordar } from '../assets/memoria.js';

process.env.LICENCIA_SECRET=randomUUID();
process.env.IP_SECRET=randomUUID();
const perfil=async(db,miId='1234')=>{
  const req={headers:{'x-forwarded-for':randomUUID()}};
  const res={setHeader(k,v){req.headers.cookie=v.split(';')[0];}};
  const estado=await sincronizar(db,req,res,{miId});
  return {req,res,id:idSesion(req),estado};
};
const venta=()=>({accion:'registrar',tipo:'mensual',metodo:'Efectivo',cliente:'Prueba',deviceId:'1234',operacion:randomUUID()});

test('La clave de estadísticas y las llamadas de otros sitios nunca permiten gestionar', async()=>{
  const admin=process.env.LUMINA_ADMIN_TOKEN=randomUUID(),lectura=process.env.LUMINA_STATS_TOKEN=randomUUID();
  assert(administrador(admin));
  assert(!administrador(lectura));
  assert(!administrador(admin,{LUMINA_STATS_TOKEN:admin,LUMINA_ADMIN_TOKEN:admin}));
  for(const [clave,origen,status] of [[lectura,'same-origin',401],[admin,'cross-site',403],['','same-origin',401]]) {
    const res={setHeader(){},status(n){this.code=n;return this;},json(d){this.data=d;}};
    await handler({method:'POST',headers:{'x-lumina-admin':clave,'content-type':'application/json','sec-fetch-site':origen},body:venta()},res);
    assert.equal(res.code,status);
    assert(!JSON.stringify(res.data).includes(admin));
  }
});

test('Una venta repetida no duplica la emisión, el servidor fija el importe y la lista oculta las claves',async()=>{
  const db=memoria(),body={...venta(),monto:0.05};
  const [a,b]=await Promise.all([gestionar(db,body),gestionar(db,body)]);
  assert.equal(a.clave,b.clave);assert.equal(a.venta.monto,2.5);
  const lista=await gestionar(db,{accion:'ventas'});
  assert.equal(lista.ventas.length,1);assert(!JSON.stringify(lista).includes(a.clave));
  assert.equal((await gestionar(db,{accion:'clave',id:a.venta.id})).clave,a.clave);
  await assert.rejects(gestionar(db,{...body,deviceId:'5555'}),{status:409});
  for (const invalido of [{tipo:'gratis'},{metodo:'otro'},{operacion:'algo'},{deviceId:'12'},{cliente:'x'.repeat(85)}]) {
    await assert.rejects(gestionar(db,{...body,...invalido}),{status:400});
  }
  await assert.rejects(gestionar(db,{accion:'clave',id:'../otro'}),{status:400});
});

test('Pausar bloquea la activación y el uso. Reanudar respeta el vencimiento y renovar suma los días',async()=>{
  const db=memoria(),body=venta(),r=await gestionar(db,body);
  const cambiar=pausado=>gestionar(db,{accion:'pase',id:r.venta.id,pausado});
  await cambiar(true);
  await assert.rejects(activar(db,'1234',r.clave),{codigo:'pase_pausado'});
  await cambiar(false);
  const a=await activar(db,'1234',r.clave);
  await cambiar(true);
  await assert.rejects(verificar(db,'1234',r.clave),{codigo:'pase_pausado'});
  await assert.rejects(gestionar(db,{accion:'clave',id:r.venta.id}),{status:409});
  await cambiar(false);
  assert.equal((await verificar(db,'1234',r.clave)).expiraEn,a.expiraEn);
  const b=await gestionar(db,venta());
  assert.equal((await activar(db,'1234',b.clave)).expiraEn,a.expiraEn+30*86400000);
  const c=await gestionar(db,{...venta(),tipo:'semanal'});
  assert.equal(c.venta.monto,1);
});

test('Dos ID iguales quedan separados. Los créditos manuales se aplican una sola vez sin perder consultas en curso',async()=>{
  const db=memoria(),a=await perfil(db),b=await perfil(db);
  const {usuarios}=await gestionar(db,{accion:'usuarios',deviceId:'1234'});
  assert.equal(usuarios.length,2);
  assert(!JSON.stringify(usuarios).includes(a.id));assert(!JSON.stringify(usuarios).includes(a.estado.enlace));
  const u=usuarios.find(x=>x.referencia===a.estado.referencia);
  const ajuste={...u,accion:'creditos',cantidad:5,operacion:randomUUID()};
  const op=await reservar(db,a.id,'1234','gratis');
  for(let i=0;i<2;i++)assert.equal((await gestionar(db,ajuste)).usuario.saldo,10);
  assert.equal((await finalizar(db,op,true)).saldo,9);
  await assert.rejects(gestionar(db,{...ajuste,cantidad:1,operacion:randomUUID()}),{status:409});
  await assert.rejects(gestionar(db,{...ajuste,cantidad:999}),{status:400});
  await assert.rejects(gestionar(db,{...ajuste,deviceId:'0000'}),{status:404});
  const pausa={...u,accion:'acceso',revision:1,pausado:true,operacion:randomUUID()};
  await gestionar(db,pausa);
  await assert.rejects(reservar(db,a.id,'1234','mensual'),{codigo:'perfil_pausado'});
  assert.equal((await sincronizar(db,b.req,b.res,{})).saldo,5);
  await gestionar(db,{...pausa,revision:2,pausado:false,operacion:randomUUID()});
  assert.equal((await sincronizar(db,a.req,a.res,{})).saldo,9);
});

test('Los perfiles de versiones anteriores se incorporan al regresar sin cambiar el saldo',async()=>{
  const db=memoria(),ref=db.collection('saldos_v4').doc(randomUUID());
  const dato={saldo:3,deviceId:'1122',creadoEn:Date.now(),consultas:2};
  await db.runTransaction(t=>t.create(ref,dato));
  const a=await indexar(db,ref.id,dato),b=await indexar(db,ref.id,dato);
  assert.equal(a,b);
  const {usuarios}=await gestionar(db,{accion:'usuarios'});
  assert.equal(usuarios.length,1);assert.equal(usuarios[0].saldo,3);
});

test('El cambio de código revoca otras sesiones, conserva el contenido y elimina el acceso anterior',async()=>{
  const db=memoria(),p=await perfil(db),codigo=()=>randomBytes(24).toString('hex');
  const actual=codigo(),nuevo=codigo();
  const abrir=async(c,alta=false)=>{
    const req=alta?p.req:{headers:{}},res={setHeader(k,v){req.headers.cookie=v.split(';')[0];}};
    await entrar(db,req,res,identidadPrivada(c),alta?p.id:null,alta?{accion:'vincular',deviceId:'1234',enlace:p.estado.enlace,chats:[],memoria:'Ejemplo'}:{accion:'recuperar'});
    const s=await sesionCuenta(db,req,true);req.headers['x-lumina-cuenta']=s.id;
    return {req,s};
  };
  const a=await abrir(actual,true),b=await abrir(actual);
  await assert.rejects(protegerCuenta(db,a.req,a.s,codigo(),nuevo),{status:403});
  await protegerCuenta(db,a.req,a.s,actual,nuevo);
  await assert.rejects(sesionCuenta(db,b.req),{status:401});
  await assert.rejects(abrir(actual),{status:401});
  const s=await sesionCuenta(db,a.req);
  assert.equal((await datosCuenta(db,s)).memoria,'Ejemplo');
  const c=await abrir(nuevo);assert.equal(c.s.saldoId,p.id);
  await protegerCuenta(db,a.req,s,nuevo,null);
  await assert.rejects(sesionCuenta(db,c.req),{status:401});
  assert.equal((await abrir(nuevo)).s.datosSaldo.saldo,5);
});

test('Las alertas distinguen consumo normal, reserva, tope del modelo y ventana de 60 segundos',async()=>{
  const caps=limites({}),minuto={solicitudes:0,entrada:0};
  assert.deepEqual(alertas({intentos:79},caps,[],minuto),[]);
  const reserva=alertas({intentos:80},caps,[],minuto);
  assert.equal(reserva.length,1);
  assert.match(reserva[0].nombre,/pases/);
  assert.equal(reserva[0].nivel,'aviso');
  assert.equal(alertas({intentos:95},caps,[],minuto)[0].nivel,'critico');
  const lista=alertas({intentos:100},caps,[{nombre:'Lite',usados:9,dia:10}],{solicitudes:6,entrada:59000});
  assert.deepEqual(lista.map(x=>x.nivel),['agotado','agotado','critico','aviso']);
  const db=memoria(),ahora=Date.now();
  await registrarIntento(db,{tipo:'mensual',huella:randomUUID(),operacion:randomUUID(),fecha:fechaLocal(ahora)},52000,ahora);
  assert.equal((await informe(db,ahora)).alertas.length,1);
  assert.equal((await informe(db,ahora+60001)).alertas.length,0);
});

test('Se comparten solo las notas de la especialidad activa y se puede pausar la memoria',async()=>{
  const opciones=opcionesValidas({porRol:{software:'Usa JS',negocios:'En USD',invalido:'ignorar'}});
  assert.equal(recordar('Español',opciones,'software'),'Español\nUsa JS');
  assert.equal(recordar('Español',{...opciones,pausada:true},'software'),'');
  assert(!('invalido' in opciones.porRol));
  assert.equal(recordar('Usa JS',opciones,'software'),'Usa JS');
});

test('El ahorro reduce contexto y salida de preguntas breves sin recortar una petición detallada',async()=>{
  const history=Array.from({length:20},(_,i)=>({role:i%2?'model':'user',text:'Turno '+i+' '+'.'.repeat(800)}));
  history.push({role:'user',text:'¿Qué sugieres?'});
  const body={history,model:LITE,rol:'general'};
  const original=await preparar(body,'mensual');
  const corto=await preparar({...body,ahorro:true},'mensual');
  assert(corto.generationConfig.maxOutputTokens<original.generationConfig.maxOutputTokens);
  assert(JSON.stringify(corto).length<JSON.stringify(original).length);
  assert.match(corto.contents[0].parts[0].text,/Turno 0/);
  assert.equal(corto.contents.at(-1).parts[0].text,history.at(-1).text);
  history.at(-1).text='Explica paso a paso y con detalle';
  assert.deepEqual(await preparar({...body,ahorro:true},'mensual'),await preparar(body,'mensual'));
});
