import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { activar } from '../lib/pases.js';
import { memoria } from './dobles.js';
import { generar } from '../lib/motor.js';
import { cuentaFirebase, fallo } from '../lib/db.js';
import activarRuta from '../api/activar.js';
import sincronizarRuta from '../api/referidos.js';
import consultarRuta from '../api/gemini.js';
import { EventEmitter } from 'node:events';

const id = '1234';
const datos = {project_id:'prueba',client_email:'test@example.invalid',private_key:'PRUEBA\\nSEGUNDA LINEA\\n'};

function respuesta() {
  return Object.assign(new EventEmitter(), {
    setHeader() {},
    status(n) { this.code = n; return this; },
    json(obj) { this.data = obj; return this; }
  });
}

test('Preview acepta la cuenta JSON simple y con un doble escape del panel', () => {
  for (const raw of [JSON.stringify(datos), JSON.stringify(JSON.stringify(datos)), "'"+JSON.stringify(datos)+"'"]) {
    const c = cuentaFirebase(raw);
    assert.deepEqual(c, {projectId:'prueba',clientEmail:datos.client_email,privateKey:'PRUEBA\nSEGUNDA LINEA\n'});
  }
  assert.throws(() => cuentaFirebase('{"private_key":"PRUEBA"}'),{ codigo:'firebase_formato' });
});

test('Activación, saldo y chat diferencian ausencia y formato de Firebase sin divulgar datos', async t => {
  process.env.VERCEL_ENV = 'preview';
  process.env.VERCEL_GIT_COMMIT_REF = 'otra';
  delete process.env.FIREBASE_PREVIEW_AUTH;
  delete process.env.FIREBASE_PREVIEW_CONFIG;
  const log = t.mock.method(console,'error',()=>{});
  const datosFicticios = randomUUID();
  const casos = [
    [activarRuta,{deviceId:id,clave:datosFicticios}],
    [sincronizarRuta,{action:'sincronizar',miId:id}],
    [consultarRuta,{deviceId:id,clave:datosFicticios}]
  ];
  for(const [raw,codigo] of [['','firebase_ausente'],[datosFicticios,'firebase_formato']]) {
    process.env.FIREBASE_SERVICE_ACCOUNT=raw;
    for (const [ruta,body] of casos) {
      const res=respuesta();
      await ruta({method:'POST',body,headers:{cookie:'lumina_sesion_v4='+'0'.repeat(64)}},res);
      assert.equal(res.code,503);
      assert.equal(res.data.codigo,codigo);
      assert.match(res.data.error,/FIREBASE_SERVICE_ACCOUNT/);
      assert(!JSON.stringify(res.data).includes(datosFicticios));
    }
  }
  assert(!JSON.stringify(log.mock.calls.map(c=>c.arguments)).includes(datosFicticios));
});

test('Los fallos de permisos y autenticación están separados y producción omite el detalle',t=>{
  t.mock.method(console,'error',()=>{});
  for (const entorno of ['production','preview']) {
    process.env.VERCEL_ENV=entorno;
    for(const [code,codigo] of [[7,'firebase_permisos'],[16,'firebase_credencial'],[14,'firebase_temporal']]){
      const res = respuesta();
      fallo(res,{code,message:datos.private_key});
      assert.equal(res.code,503);
      assert.equal(res.data.codigo,codigo);
      assert(!res.data.error.includes('PRUEBA'));
      if (entorno==='production') assert.doesNotMatch(res.data.error,/Firestore|Firebase/);
    }
  }
});

test('Una configuración de licencia ausente no activa el pase ni lo da por vencido',async()=>{
  process.env.LICENCIA_SECRET='';
  await assert.rejects(activar(memoria(),id,'LP30-TEST-TEST'),{status:503,codigo:'licencia_config'});
});

test('Los errores de Gemini no se confunden con los del pase ni con los de saldo',async()=>{
  const ejecutar = status => generar({},'gemini-2.5-flash',()=>{},new AbortController().signal,
    async()=>new Response('rechazado',{status}));
  process.env.GEMINI_API_KEY='';
  await assert.rejects(ejecutar(200),{codigo:'gemini_config'});
  process.env.GEMINI_API_KEY=randomUUID();
  for (const [status,codigo] of [[403,'gemini_acceso'],[404,'gemini_modelo'],[429,'gemini_limite']]) {
    await assert.rejects(ejecutar(status),{codigo});
  }
});
