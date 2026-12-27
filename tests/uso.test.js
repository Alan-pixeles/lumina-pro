import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { memoria } from './dobles.js';
import { LITE, FLASH, PRO, RESPALDO, modeloActual, fechaLocal } from '../assets/planes.js';
import { informe, registrarIntento, limites, medir } from '../lib/uso.js';
import { finalizar, reservar, sincronizar, idSesion } from '../lib/saldo.js';
import { preparar, generar } from '../lib/motor.js';
import { condensar } from '../lib/contexto.js';
import handler, { autorizado } from '../api/uso.js';

process.env.GEMINI_API_KEY = randomUUID();
process.env.LICENCIA_SECRET = randomUUID();
process.env.LUMINA_SOLICITUDES_MINUTO = '6';
process.env.LUMINA_TOKENS_MINUTO = '60000';
process.env.LUMINA_SOLICITUDES_DIA = '100';
process.env.LUMINA_RESERVA_PORCENTAJE = '20';
const inicio = Date.parse('2026-12-21T05:30:00Z');
const fecha = fechaLocal(inicio);
const datos = (text, model = LITE) => ({ history:[{ role:'user', text }], rol:'general', model });
const crear = async (db, ip) => {
  const req = {headers:{'x-forwarded-for':ip}};
  const res = {setHeader(k,v) { req.headers.cookie=v.split(';')[0]; }};
  await sincronizar(db,req,res,{miId:'1234'},inicio);
  return idSesion(req);
};
const operacion = (tipo='gratis',huella=randomUUID()) => ({tipo,huella,fecha,operacion:randomUUID()});

test('El servidor decide el modelo, el adjunto y la longitud con el plan verificado', async () => {
  for (const [tipo,tope] of [['gratis',2400],['semanal',4096],['mensual',8192]]) {
    const corto = await preparar(datos('Hola'),tipo);
    const largo = await preparar(datos('Explícame paso a paso cómo construir un sitio'),tipo);
    assert.equal(largo.generationConfig.maxOutputTokens,tope);
    assert(corto.generationConfig.maxOutputTokens < tope);
  }
  await assert.rejects(preparar({...datos('Hola','gemini-3.5-flash'),tipo:'mensual'}),{codigo:'modelo_plan'});
  await assert.rejects(preparar({...datos('Hola'),archivo:{nombre:'foto.jpeg',data:Buffer.alloc(500001).toString('base64')}}),{codigo:'archivo_plan'});
});

test('Los extractos limitan el historial conservando el objetivo y la pregunta', () => {
  const historial = Array.from({length:24},(_,i)=>({role:i%2?'model':'user',text:'Turno '+i+' '+'.'.repeat(800)}));
  historial.push({role:'user',text:'Actual'});
  const salida = condensar(historial,5000);
  assert.match(salida[0].text,/Turno 0 /);
  assert.match(salida.at(-2).text,/Turno 23 /);
  assert.equal(salida.at(-1).text, 'Actual');
  assert(salida.slice(0,-1).reduce((s,t)=>s+t.text.length,0)<=5000);
  assert(salida.every((v,i)=>v.role === (i%2?'model':'user')));
  assert.equal(historial[0].text.length,808);
});

test('Los pases comparten el cupo entre navegadores y se renuevan a medianoche salvadoreña', async()=>{
  assert.equal(fecha,'2026-12-20');
  for(const [tipo,limite] of [['semanal',30],['mensual',60]]) {
    const db=memoria(), id=await crear(db,'local'), otro=await crear(db,'segunda');
    const r=await reservar(db,id,'1234',tipo,inicio);
    await assert.rejects(reservar(db,otro,'1234',tipo,inicio),{status:409});
    const fallo=await finalizar(db,r,false);
    assert.equal(fallo.uso.restantes,limite);
    for(let i=1;i<=limite;i++) {
      const op=await reservar(db,i%2?id:otro,'1234',tipo,inicio);
      const {saldo,uso}=await finalizar(db,op,true);
      assert.equal(saldo,5);
      assert.equal(uso.restantes,limite-i);
    }
    await assert.rejects(reservar(db,otro,'1234',tipo,inicio),{codigo:'cupo_diario'});
    const siguiente=await reservar(db,id,'1234',tipo,inicio+1800000);
    assert.equal((await finalizar(db,siguiente,true)).uso.restantes,limite-1);
  }
});

test('Prioridad, límite móvil compartido, límite diario y control de red', async()=>{
  const db=memoria();
  const red=operacion();
  await registrarIntento(db,red,20,inicio);
  await assert.rejects(registrarIntento(db,operacion('gratis',red.huella),50,inicio+1000),{codigo:'ritmo'});
  const libres = await Promise.allSettled(Array.from({length:5},()=>registrarIntento(db,operacion(),20,inicio)));
  assert.equal(libres.filter(r=>r.status==='fulfilled').length,3);
  await registrarIntento(db,operacion('semanal'),20,inicio);
  await registrarIntento(db,operacion('mensual'),20,inicio);
  await assert.rejects(registrarIntento(db,operacion('mensual'),20,inicio),{codigo:'capacidad'});
  await registrarIntento(db,operacion(),48000,inicio+60000);
  await assert.rejects(registrarIntento(db,operacion(),1,inicio+60000),{codigo:'capacidad'});
  await registrarIntento(db,operacion('mensual'),12000,inicio+60000);
  const otro=memoria();
  for(let n=0;n<80;n++)await registrarIntento(otro,operacion(),20,inicio+n*61000);
  await assert.rejects(registrarIntento(otro,operacion(),20,inicio+81*61000),{codigo:'capacidad'});
  await registrarIntento(otro,operacion('semanal'),20,inicio+81*61000);
  assert.equal(limites({LUMINA_SOLICITUDES_DIA:'-1'}).dia,100);
});

test('Una medición por respuesta, sin sumar los acumulados de cada fragmento',async()=>{
  const payload=await preparar(datos('Hola'));
  const eventos=[
    {candidates:[{content:{parts:[{text:'Ho'}]}}],usageMetadata:{promptTokenCount:10,totalTokenCount:11}},
    {candidates:[{content:{parts:[{text:'la'}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:10,totalTokenCount:13}}
  ];
  const stream=eventos.map(ev=>'data: '+JSON.stringify(ev)+'\n\n').join('');
  const consumos=[];
  await generar(payload,LITE,()=>{},new AbortController().signal,async()=>new Response(stream),{consumo:c=>consumos.push(c)});
  assert.deepEqual(consumos,[{entrada:10,tokens:13,estimaciones:0}]);
  assert.deepEqual(medir(null,10,6),{entrada:10,tokens:12,estimaciones:1});
});

test('Un 429 no dispara respaldos y nunca se genera un PDF que exceda el límite',async()=>{
  const signal=new AbortController().signal;
  let peticiones=0;
  await assert.rejects(generar(await preparar(datos('Hola')),LITE,()=>{},signal,async()=>{
    peticiones++;return new Response('',{status:429});
  }),{codigo:'gemini_limite'});
  assert.equal(peticiones,1);
  const pdf=await preparar({...datos('Resume'),archivo:{nombre:'a.pdf',data:Buffer.from('%PDF-1.4').toString('base64')}});
  const urls=[];
  await assert.rejects(generar(pdf,LITE,()=>{},signal,async url=>{
    urls.push(url);return Response.json({totalTokens:7000});
  }),{codigo:'entrada_plan'});
  assert.equal(urls.length,1);
  assert.match(urls[0],/:countTokens$/);
});

test('Estadísticas agregadas, cierre una sola vez, devolución y visitas intactas',async()=>{
  const db=memoria(),id=await crear(db,'prueba');
  const visita=db.collection('visitas_diarias').doc(fecha);
  await db.runTransaction(t=>t.set(visita,{fecha,visitas:2}));
  for(const ok of [true,false]){
    const r=await reservar(db,id,'1234','gratis',inicio);
    r.huella='prueba';r.intentos=1;r.entrada=10;
    await registrarIntento(db,r,10,inicio+(ok?0:6000));
    const {saldo}=await finalizar(db,r,ok,null,null,{entrada:11,tokens:15,estimaciones:0});
    assert.equal(saldo,4);
    await assert.rejects(finalizar(db,r,true),{status:409});
  }
  const {dias}=await informe(db,inicio);
  assert.equal(dias.length,7);
  assert.deepEqual(dias.at(-1),{fecha,consultas:1,intentos:2,fallos:1,tokens:30,entrada:22,
    estimaciones:0,planes:{gratis:1,semanal:0,mensual:0}});
  assert.equal((await visita.get()).data().visitas,2);
  assert.equal((await db.collection('saldos_v4').doc(id).get()).data().tokens41,30);
  assert(!JSON.stringify(dias).includes(id));
});

test('Las métricas requieren su propia credencial de solo lectura',async()=>{
  const secreto=randomUUID();
  assert(autorizado(secreto,secreto));
  assert(!autorizado('',''));
  assert(!autorizado(randomUUID(),secreto));
  const res={setHeader(){},status(n){this.n=n;return this;},json(){}};
  await handler({method:'GET',headers:{}},res);
  assert.equal(res.n,401);
  await handler({method:'POST',headers:{}},res);
  assert.equal(res.n,405);
});

test('Un modelo con su cupo agotado pasa a Lite antes de enviar al proveedor',async()=>{
  const db = memoria();
  const ahora = Date.parse('2026-12-21T07:00:00Z');
  for (let n=0;n<16;n++) {
    const hora = ahora + 61000*n;
    await registrarIntento(db, {...operacion('semanal'),fecha:fechaLocal(hora)}, 25, hora, PRO);
  }
  const consulta = {...operacion('mensual'), fecha:fechaLocal(ahora)};
  const tiempo = ahora + 61000*17;
  await assert.rejects(registrarIntento(db,consulta,20,tiempo,PRO),{codigo:'tope_modelo'});
  const urls=[];
  const r=await generar(await preparar(datos('hola',PRO),'mensual'),PRO,()=>{},new AbortController().signal,async url=>{
    urls.push(url);
    return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Listo"}]},"finishReason":"STOP"}]}\n');
  },{tipo:'mensual',antes:(n,m)=>registrarIntento(db,consulta,n,tiempo,m)});
  assert.equal(urls.length,1);
  assert(urls[0].includes(LITE));
  assert.equal(r.modelo,LITE);
  const {motores}=await informe(db,tiempo);
  assert.equal(motores.find(m=>m.nombre==='Lumina Pro').usados,16);
  assert.equal(motores.find(m=>m.nombre==='Lumina Lite').usados,1);
  const medianoche = Date.parse('2026-12-21T08:00:01Z');
  assert.equal(fechaLocal(ahora),fechaLocal(medianoche));
  await registrarIntento(db,consulta,20,medianoche,PRO);
  assert.equal((await informe(db,medianoche)).motores.find(m=>m.nombre==='Lumina Pro').usados,1);
});

test('Las preferencias de la 4.0 se conservan y Flash tiene su propia ventana de 60 segundos',async()=>{
  assert.equal(modeloActual('gemini-2.5-flash'),FLASH);
  assert.equal(modeloActual('gemini-3.5-flash'),PRO);
  const db=memoria();
  for (let n=0;n<4;n++) await registrarIntento(db,operacion('mensual'),30,inicio,FLASH);
  await assert.rejects(registrarIntento(db,operacion('semanal'),30,inicio,FLASH),{codigo:'tope_modelo'});
  await registrarIntento(db,operacion('semanal'),30,inicio,PRO);
  await registrarIntento(db,operacion('semanal'),30,inicio,RESPALDO);
  await registrarIntento(db,operacion('semanal'),30,inicio+60000,FLASH);
});

test('El tiempo de espera anterior al texto activa Lite, sin reintentar errores de la base',async()=>{
  for (const [modelo,nivel] of [[FLASH,'MINIMAL'],[PRO,'LOW']]) {
    const body=await preparar(datos('Responde solo 4',modelo),'semanal');
    const signal=new AbortController().signal;
    const intentos=[];
    const resultado=await generar(body,modelo,()=>{},signal,async (url,opciones)=>{
      const config=JSON.parse(opciones.body).generationConfig;
      intentos.push(url);
      if(intentos.length===1) {
        assert.equal(config.thinkingConfig.thinkingLevel,nivel);
        throw new DOMException('Tiempo agotado','AbortError');
      }
      assert(!config.thinkingConfig);
      return new Response('data: {"candidates":[{"content":{"parts":[{"text":"4"}]},"finishReason":"STOP"}]}\n');
    });
    assert.equal(resultado.modelo,LITE);
    assert.equal(intentos.length,2);
    let permisos=0;
    await assert.rejects(generar(body,modelo,()=>{},signal,async()=>assert.fail(),{
      antes:async()=>{permisos++;throw new Error('Error de base');}
    }),/Error de base/);
    assert.equal(permisos,1);
  }
});

test('Los motores de pago usan su propia configuración y admiten una respuesta directa',async()=>{
  for(const [model,nivel] of [[FLASH,'LOW'],[PRO,'MEDIUM']]){
    const payload=await preparar(datos('Desarrolla una aplicación',model),'mensual');
    let llamada;
    const res=await generar(payload,model,()=>{},new AbortController().signal,async(url,opts)=>{
      llamada={url,config:JSON.parse(opts.body).generationConfig};
      return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Ejemplo"}]},"finishReason":"STOP"}]}\n');
    });
    assert.equal(res.modelo,model);
    assert(llamada.url.includes(model));
    assert.deepEqual(llamada.config,{maxOutputTokens:8192,thinkingConfig:{thinkingLevel:nivel}});
  }
});
