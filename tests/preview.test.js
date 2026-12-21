import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { database } from '../lib/db.js';
import { adaptarFirestore, configuracionPreview } from '../lib/preview.js';
import { activar, emitir, verificar } from '../lib/pases.js';
import { claveDe } from '../lib/licencias.js';
import { sincronizar, idSesion, reservar, finalizar } from '../lib/saldo.js';
import { memoria } from './dobles.js';

process.env.LICENCIA_SECRET = randomUUID();

test('La conexión de prueba exige entorno, rama, proyecto y credenciales propios', async () => {
  const config = { projectId: 'lumina-pro-4-pruebas', apiKey: randomUUID(), uid: randomUUID() };
  const env = {
    VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'lumina-pro-4.0',
    FIREBASE_PREVIEW_CONFIG: JSON.stringify(config),
    FIREBASE_PREVIEW_AUTH: JSON.stringify({ email: 'prueba@example.invalid', password: randomUUID() })
  };
  assert.equal(configuracionPreview(env).uid, config.uid);
  for (const cambio of [
    { VERCEL_ENV: 'production' }, { VERCEL_GIT_COMMIT_REF: 'otra' },
    { FIREBASE_PREVIEW_AUTH: '' }, { FIREBASE_PREVIEW_CONFIG: '{}' },
    { FIREBASE_PREVIEW_CONFIG: JSON.stringify({ ...config, projectId: 'otro' }) }
  ]) assert.throws(() => configuracionPreview({ ...env, ...cambio }), { codigo: 'firebase_preview' });
  Object.assign(process.env, env, { FIREBASE_PREVIEW_AUTH: '', FIREBASE_SERVICE_ACCOUNT: 'inaccesible' });
  await assert.rejects(database(), { codigo: 'firebase_preview' });
});

function simulador() {
  const almacen = memoria();
  const lite = doc => ({ ...doc, exists: () => doc.exists });
  const sdk = {
    collection(db, nombre) {
      assert.match(nombre, /^preview_v4_/);
      return db.collection(nombre);
    },
    doc: (col, id) => col.doc(id),
    getDoc: async ref => lite(await ref.get()),
    query: (q, aplicar) => aplicar(q),
    where: (...args) => q => q.where(...args),
    orderBy: (...args) => q => q.orderBy(...args),
    limit: n => q => q.limit(n),
    getDocs: async q => ({ docs: (await q.get()).docs.map(lite) }),
    runTransaction: (db, fn) => db.runTransaction(tx => fn({
      ...tx, get: async ref => lite(await tx.get(ref))
    }))
  };
  return adaptarFirestore(sdk, almacen);
}

test('Lite admite activación, reingreso y venta anterior sin duplicar vigencia', async () => {
  const db = simulador();
  const anterior = claveDe('semanal', '1234');
  const ref = db.collection('crm_ventas').doc();
  await db.runTransaction(t => t.create(ref, { clave: anterior }));
  const inicio = await activar(db, '1234', anterior, 10);
  assert.equal((await ref.get()).data().expiraEn, inicio.expiraEn);
  const { clave } = await emitir(db, '1234', 'semanal', { cliente: 'Prueba' });
  await assert.rejects(activar(db, '4321', clave, 20), { codigo: 'pase_invalido' });
  const fin = inicio.expiraEn + 7 * 86400000;
  for (const hora of [30, 40]) assert.equal((await activar(db, '1234', clave, hora)).expiraEn, fin);
  assert.equal((await verificar(db, '1234', clave, 50)).expiraEn, fin);
});

test('Lite protege las altas exclusivas y revierte el resto de la transacción', async () => {
  const db = simulador();
  const ref = db.collection('saldos_v4').doc('primero');
  const otro = db.collection('saldos_v4').doc('segundo');
  await db.runTransaction(t => t.create(ref, { saldo: 5 }));
  await assert.rejects(db.runTransaction(t => {
    t.set(otro, { saldo: 4 });
    t.create(ref, { saldo: 0 });
  }), /existente/);
  assert.equal((await ref.get()).data().saldo, 5);
  assert.equal((await otro.get()).exists, false);
});

test('Lite sincroniza la sesión y solo cobra al completar una respuesta sin pase', async () => {
  const db = simulador(), req = { headers: { 'x-forwarded-for': 'prueba' } };
  const res = { setHeader: (k, v) => { req.headers.cookie = v.split(';')[0]; } };
  const abrir = () => sincronizar(db, req, res, { miId: '1234' });
  assert.equal((await abrir()).saldo, 5);
  for (const [pase, exito, saldo] of [[false, false, 5], [true, true, 5], [false, true, 4]]) {
    const reserva = await reservar(db, idSesion(req), '1234', pase ? 'mensual' : 'gratis');
    assert.equal((await finalizar(db, reserva, exito)).saldo, saldo);
    assert.equal((await abrir()).saldo, saldo);
  }
});

test('El adaptador de prueba sincroniza la cuenta y conserva el pase sin renovar la vigencia',async()=>{
  const { identidadPrivada, entrar, sesionCuenta, datosCuenta, paseCuenta }=await import('../lib/cuentas.js');
  const { randomBytes }=await import('node:crypto');
  const db=simulador(),req={headers:{'x-forwarded-for':'prueba'}};
  const res={setHeader:(_,v)=>{req.headers.cookie=v.split(';')[0];}};
  const saldo=await sincronizar(db,req,res,{miId:'3456'});
  const pase=await emitir(db,saldo.deviceId,'semanal');
  const original=await activar(db,saldo.deviceId,pase.clave);
  const usuario=identidadPrivada(randomBytes(24).toString('hex'));
  await entrar(db,req,res,usuario,idSesion(req),{accion:'vincular',chats:[],memoria:'',deviceId:saldo.deviceId,enlace:saldo.enlace,clave:pase.clave});
  const s=await sesionCuenta(db,req,true);
  const cuenta=await paseCuenta(db,s);
  assert.equal((await verificar(db,cuenta.deviceId,cuenta.claveCuenta)).expiraEn,original.expiraEn);
  const inicial=await datosCuenta(db,s);
  const opciones={porRol:{software:'Probar primero'},pausada:true,ahorro:false,estilo:'pasos',recuerdos:['Usa ejemplos locales']};
  await datosCuenta(db,s,{tipo:'memoria',revision:inicial.revMemoria,memoria:'Nuevo valor',opciones});
  const guardado=await datosCuenta(db,s);
  assert.equal(guardado.memoria,'Nuevo valor');
  assert.deepEqual(guardado.opciones,opciones);
  await assert.rejects(datosCuenta(db,s,{tipo:'memoria',revision:inicial.revMemoria,memoria:'Nuevo valor',opciones:{}}),{codigo:'conflicto'});
  assert.deepEqual((await datosCuenta(db,s)).opciones,opciones);
});

test('Lite conserva la referencia, aplica créditos una vez y controla las ventas y la pausa', async()=>{
  const {gestionar}=await import('../lib/gestion.js');
  const db=simulador(),req={headers:{'x-forwarded-for':'prueba'}};
  const res={setHeader:(_,v)=>{req.headers.cookie=v.split(';')[0];}};
  const {deviceId,referencia}=await sincronizar(db,req,res,{miId:'0193'});
  const {usuarios}=await gestionar(db,{accion:'usuarios',deviceId});
  assert.equal(usuarios[0].referencia,referencia);
  const ajuste={accion:'creditos',cantidad:1,revision:0,deviceId,referencia,operacion:randomUUID()};
  for(let i=0;i<2;i++)assert.equal((await gestionar(db,ajuste)).usuario.saldo,6);
  const venta={accion:'registrar',tipo:'semanal',metodo:'Transferencia',deviceId,operacion:randomUUID()};
  const {clave,venta:{id}}=await gestionar(db,venta);
  assert.equal((await gestionar(db,venta)).clave,clave);
  const permiso=pausado=>gestionar(db,{accion:'pase',id,pausado});
  await permiso(true);
  await assert.rejects(activar(db,deviceId,clave),{codigo:'pase_pausado'});
  await permiso(false);
  const plan=await activar(db,deviceId,clave);
  const {ventas}=await gestionar(db,{accion:'ventas'});
  assert.equal(ventas.length,1);
  assert.equal(ventas[0].expiraEn,plan.expiraEn);
  assert(!JSON.stringify(ventas).includes(clave));
  assert.equal((await sincronizar(db,req,res,{})).saldo,6);
});

test('Lite vuelve a abrir perfiles antiguos e impide una nueva bienvenida tras perder la cookie',async()=>{
  const db=simulador(),instalacion=randomUUID();
  const req={headers:{'x-forwarded-for':'anterior'}},res={setHeader:(_,v)=>{req.headers.cookie=v.split(';')[0];}};
  const primero=await sincronizar(db,req,res,{miId:'1245'});
  const registrado=await sincronizar(db,req,res,{instalacion});
  assert.equal(registrado.saldo,5);
  assert.equal(registrado.referencia,primero.referencia);
  const otro=await sincronizar(db,{headers:{'x-forwarded-for':'nueva'}},res,{instalacion,miId:'1245'});
  assert.equal(otro.saldo,0);
  assert.notEqual(otro.referencia,primero.referencia);
});
test('Lite lee y corrige gastos en ventas sin emitir claves',async()=>{
  const db=simulador(),{gestionar}=await import('../lib/gestion.js');
  const leer=()=>gestionar(db,{accion:'ventas'});
  const {hoy}=await leer();
  await gestionar(db,{accion:'gasto',fecha:hoy,centavos:80,revision:0});
  await gestionar(db,{accion:'gasto',fecha:hoy,centavos:180,revision:1});
  const {ventas,gastos}=await leer();
  assert.deepEqual(gastos[hoy],{centavos:180,revision:2});
  assert.equal(ventas.length,0);
});
