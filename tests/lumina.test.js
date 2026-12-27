import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { memoria } from './dobles.js';
import { emitir, activar, verificar } from '../lib/pases.js';
import { claveDe } from '../lib/licencias.js';
import { sincronizar, red, idSesion, reservar, finalizar } from '../lib/saldo.js';
import { generar, preparar, eventos } from '../lib/motor.js';
import { partesArchivo } from '../lib/documentos.js';

const JSZip = createRequire(import.meta.url)('jszip');
const dia = 86400000;
process.env.LICENCIA_SECRET = randomUUID();
process.env.GEMINI_API_KEY = randomUUID();
process.env.LUMINA_ALTAS_POR_RED = '5';

for (const [tipo, dias] of [['semanal',7],['mensual',30]]) {
  test(tipo + ' · nueva venta, reingreso, renovación adelantada y tras vencer', async () => {
    const db = memoria();
    const venta = () => emitir(db,'1234',tipo,{cliente:'Prueba'});
    const a = await venta(), b = await venta(), c = await venta();
    assert.notEqual(a.clave, b.clave);
    const primera = await activar(db,'1234',a.clave.toLowerCase().replaceAll('-',''),0);
    assert.equal(primera.expiraEn,dias*dia);
    assert.equal((await verificar(db,'1234',a.clave,dia)).expiraEn,primera.expiraEn);
    await assert.rejects(verificar(db,'1235',a.clave,dia),{codigo:'pase_invalido'});
    const renovaciones = await Promise.all([1,2].map(()=>activar(db,'1234',b.clave,dia)));
    for (const x of renovaciones) assert.equal(x.expiraEn,2*dias*dia);
    const crm = await db.collection('crm_ventas').doc(b.id).get();
    assert.equal(crm.data().expiraEn,2*dias*dia);
    await assert.rejects(activar(db,'1234',b.clave,65*dia), {codigo:'pase_vencido'});
    assert.equal((await activar(db,'1234',c.clave,65*dia)).expiraEn,(65+dias)*dia);
  });
}
test('Pase anterior sin guiones y transición al nuevo formato',async()=>{
  const db = memoria();
  const clave = claveDe('semanal','1234').replaceAll('-','');
  await activar(db,'1234',clave,0);
  assert.equal((await verificar(db,'1234',clave,dia)).expiraEn,7*dia);
  const b = await emitir(db,'1234','semanal');
  assert.equal((await activar(db,'1234',b.clave,dia)).expiraEn,14*dia);
});

async function abrir(db, ip, deviceId='1221', saldoAnterior) {
  const req = {headers:{'x-forwarded-for':ip}};
  const res = {setHeader(k,v) { if(k==='Set-Cookie') req.headers.cookie=v.split(';')[0]; }};
  const estado = await sincronizar(db,req,res,{miId:deviceId,saldoAnterior});
  return { ...estado, id:idSesion(req), huella:red(req), sync:()=>sincronizar(db,req,res,{miId:deviceId,saldoAnterior:100}) };
}

test('Saldo autoritativo, doble envío, fallo, consulta pagada y agotamiento', async()=>{
  const db=memoria(), yo=await abrir(db,'red1');
  const pedir = (vip=false) => reservar(db,yo.id,yo.deviceId,vip ? 'mensual' : 'gratis');
  const [a,b] = await Promise.allSettled([pedir(),pedir()]);
  assert.equal(b.reason.status,409);
  assert.equal((await finalizar(db,a.value,false)).saldo,5);
  assert.equal((await finalizar(db,await pedir(true),true)).saldo,5);
  for (let i=4;i>=0;i--) assert.equal((await finalizar(db,await pedir(),true)).saldo,i);
  await assert.rejects(pedir(),{status:402});
  assert.equal((await yo.sync()).saldo,0);
  await assert.rejects(reservar(db,null,'1221','gratis'),{status:401});
});

test('Una interrupción no bloquea el saldo indefinidamente',async()=>{
  const db=memoria(), yo=await abrir(db,'red1','8901',2);
  const a=await reservar(db,yo.id,yo.deviceId,'gratis',1);
  const b=await reservar(db,yo.id,yo.deviceId,'gratis',92000);
  await assert.rejects(finalizar(db,a,true),{status:409});
  assert.equal((await finalizar(db,b,true)).saldo,1);
});

test('Referidos tras la primera respuesta, red única y tope de tres',async()=>{
  const db=memoria(), yo=await abrir(db,'red1');
  for(const ip of ['red1','red2','red2','red3','red4','red5']) {
    const amigo = await abrir(db,ip,'7952');
    for(const ok of [false,true,true]) {
      const r=await reservar(db,amigo.id,amigo.deviceId,'gratis');
      await finalizar(db,r,ok,yo.enlace,amigo.huella);
    }
  }
  const estado=await yo.sync();
  assert.deepEqual([estado.saldo,estado.total],[11,3]);
});

test('El PDF se envía con sus bytes originales',async()=>{
  const data = Buffer.from('%PDF-1.4\ncontenido').toString('base64');
  const parts = await partesArchivo({nombre:'informe.pdf',data});
  assert.deepEqual(parts[1].inlineData,{mimeType:'application/pdf',data});
  await assert.rejects(partesArchivo({nombre:'informe.docx',data}), {status:422});
});

test('DOCX y XLSX conservan texto, nombres de hojas y celdas',async()=>{
  const w=new JSZip(), x=new JSZip();
  w.file('word/document.xml','<w:document><w:p><w:r><w:t>Informe &amp; resumen</w:t></w:r></w:p></w:document>');
  x.file('xl/workbook.xml','<workbook><sheet name="Ventas" r:id="rId1"/></workbook>');
  x.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>');
  x.file('xl/sharedStrings.xml','<sst><si><t>Cliente</t></si></sst>');
  x.file('xl/worksheets/sheet1.xml','<sheetData><row><c r="A1" t="s"><v>0</v></c><c r="D1"><f>2*4</f><v>8</v></c></row></sheetData>');
  const leer = async (zip,nombre)=> (await partesArchivo({nombre,data:await zip.generateAsync({type:'base64',compression:'DEFLATE'})}))[0].text;
  assert.match(await leer(w,'ejemplo.docx'),/Informe & resumen/);
  assert.match(await leer(x,'ejemplo.xlsx'),/Hoja Ventas\s+A1: Cliente\s+D1: 8 \(=2\*4\)/);
});

test('Lectura de eventos partidos incluso a mitad de un acento',async()=>{
  const bytes=Buffer.from('data: {"x":"á"}\r\n\r\ndata: {"x":"é"}');
  const lista=[];
  for await(const e of eventos([...bytes].map(b=>Buffer.from([b])))) lista.push(e.x);
  assert.deepEqual(lista,['á','é']);
});

test('Respaldo antes del primer fragmento, sin duplicar ni mostrar razonamiento', async()=>{
  const model='gemini-2.5-flash';
  const payload=await preparar({rol:'profesor',model, history:[{role:'user',text:'hola'}]}, 'semanal');
  const partes=[];
  let llamadas=0;
  const stream='data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"privado"},{"text":"¡Hola"}]}}]}\n\ndata: {"candidates":[{"content":{"parts":[{"text":"!"}]},"finishReason":"STOP"}]}\n\n';
  await generar(payload,model,t=>partes.push(t),new AbortController().signal,async()=>++llamadas===1 ? new Response('',{status:404}) : new Response(stream));
  assert.deepEqual(partes,['¡Hola','!']);
  llamadas=0;
  await assert.rejects(generar(payload,model,()=>{},new AbortController().signal,async()=>{llamadas++;return new Response(stream.split('\n\n')[0]);}),{status:502});
  assert.equal(llamadas,1);
});
