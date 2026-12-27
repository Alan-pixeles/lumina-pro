import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { crearDocumento, filas } from '../assets/documentos.js';
import { escuchar, detenerLectura, fragmentos } from '../assets/lectura.js';
import { fechaLocal, LITE } from '../assets/planes.js';
import { partesArchivo } from '../lib/documentos.js';
import { validarTema, buscar } from '../lib/busqueda.js';
import { preparar, generar } from '../lib/motor.js';
import { economizar, condensar, salidaBajoPresion } from '../lib/contexto.js';
import { autorizarWeb, informe, registrarIntento } from '../lib/uso.js';
import { finalizar, reservar } from '../lib/saldo.js';
import { memoria } from './dobles.js';

const JSZip=createRequire(import.meta.url)('jszip');
const muestra='# Ventas en café y té\nAño 2026 & <datos>\n| Día | USD |\n|:---|---:|\n| Lunes | 12.5 |\n| =2+3 | 001 |';
const bytes=async blob=>Buffer.from(await blob.arrayBuffer());
const inicio=Date.parse('2026-12-21T05:30:00Z');
const fecha=fechaLocal(inicio);
const orden={tipo:'gratis',fecha,huella:'prueba'};
const mensaje=text=>({model:LITE,rol:'general',history:[{role:'user',text}]});

test('Word y Excel vuelven a abrirse como adjuntos con títulos, tildes y tablas',async()=>{
  for(const ext of ['docx','xlsx']){
    const b=await bytes(crearDocumento(muestra,ext));
    const zip=await JSZip.loadAsync(b,{checkCRC32:true});
    const [p]=await partesArchivo({nombre:'Lumina.'+ext,data:b.toString('base64')});
    assert.match(p.text,/Ventas en café y té/);assert.match(p.text,/Año 2026 & <datos>/);
    assert.match(p.text,/Lunes/);assert.match(p.text,/12\.5/);
    if(ext==='docx')assert.match(await zip.file('word/document.xml').async('string'),/<w:tbl>/);
    else {
      const xml=await zip.file('xl/worksheets/sheet1.xml').async('string');
      assert.match(xml,/<v>12.5<\/v>/);
      assert.match(xml,/>001<\/t>/);assert.match(xml,/>=2\+3<\/t>/);assert(!xml.includes('<f>'));
    }
  }
});

test('PDF con varias páginas y tabla de posiciones, sin cortar los caracteres españoles',async()=>{
  const pdf=(await bytes(crearDocumento(muestra+'\n'+('¡Buenos días! ¿Qué tal?\n'.repeat(150)),'pdf'))).toString('latin1');
  assert(pdf.startsWith('%PDF-1.4'));assert.match(pdf,/\/Count [4-9]/);
  assert(pdf.includes(Buffer.from('¡Buenos días! ¿Qué tal?','latin1').toString('hex')));
  const indice=Number(pdf.split('startxref\n')[1].split('\n')[0]);
  assert.equal(pdf.slice(indice,indice+4),'xref');
  const registros=pdf.slice(indice).split('\n').filter(s=>s.endsWith(' n '));
  registros.forEach((fila,i)=>assert(pdf.slice(Number(fila.slice(0,10))).startsWith((i+1)+' 0 obj')));
});

test('Los textos exportados conservan código, enlaces y barras escapadas',()=>{
  const datos=filas('~~~\n[Visitar](https://example.org)\n|A|B|\n|---|---|\n|A\\|B|2|\n\x60\x60\x60js\n a < b\n\x60\x60\x60');
  assert.equal(datos[1].valores[0],'Visitar (https://example.org)');
  assert.deepEqual(datos[3].valores,['A|B','2']);assert.equal(datos[4].tipo,'codigo');
});

test('La lectura usa fragmentos, se detiene y descarta eventos tardíos',()=>{
  const voz=[],estados=[],errores=[];
  const muestra='Ejemplo de lectura en español. '.repeat(18)+'\n\n### Fuentes consultadas\n[Enlace](https://example.org)';
  const partes=fragmentos(muestra);
  assert(partes.length>=3&&partes.every(s=>s.length<=180&&!s.includes('https')));
  const vozLocal={lang:'es-MX',localService:true};
  globalThis.window={SpeechSynthesisUtterance:class{constructor(s){this.text=s;}},
    speechSynthesis:{speak:f=>voz.push(f),cancel(){},getVoices:()=>[{lang:'en-US'},vozLocal]}};
  try{
    const pintar=v=>estados.push(v);
    escuchar(muestra,pintar,e=>errores.push(e));
    assert.equal(voz[0].voice,vozLocal);
    voz[0].onend();assert.equal(voz[1].text,partes[1]);
    escuchar(muestra,pintar,e=>errores.push(e));voz[1].onend();
    assert.deepEqual(estados,[true,false]);assert.equal(voz.length,2);
    window.speechSynthesis=null;
    escuchar(muestra,pintar,e=>errores.push(e));assert.equal(errores.length,1);
  }finally{detenerLectura();delete globalThis.window;}
});

test('La búsqueda solo admite temas públicos y pasa a Gemini el turno actual sin memoria',async()=>{
  assert.equal(validarTema('  Energía solar '),'Energía solar');
  for(const t of ['persona@example.org','https://example.org',{},'LP30-TEST-DEMO','x'.repeat(101)])
    assert.throws(()=>validarTema(t),{codigo:'tema'});
  assert.throws(()=>validarTema('Energía',{}),{codigo:'tema'});
  const body={...mensaje('Compara sus ventajas'),temaWeb:'Energía',memoria:'privado'};
  body.history.unshift({role:'user',text:'privado'},{role:'model',text:'otro mensaje'});
  const p=await preparar(body);
  assert.equal(p.contents.length,1);assert(!JSON.stringify(p).includes('privado'));
  assert.match(p.systemInstruction.parts[0].text,/evidencia/);
});

test('Las fuentes se numeran sin abrir enlaces externos ni interpretar HTML',async()=>{
  const urls=[];
  const f=await buscar('Energía solar',new AbortController().signal,async(url,opciones)=>{
    urls.push(new URL(url).hostname);assert.equal(opciones.redirect,'error');
    if(url.includes('wikipedia'))return Response.json({query:{pages:[{title:'Sol (estrella)',extract:'<b>Sol</b> es una estrella.'}]}});
    const noticia={url:'https://example.org/sol(tema)',title:'<b>Nueva planta</b>',seendate:'20261220T120000Z'};
    return Response.json({articles:[noticia,noticia,{...noticia,url:'javascript:alert(1)'},{...noticia,url:'https://127.0.0.1/'}]});
  });
  assert.deepEqual(urls.sort(),['api.gdeltproject.org','es.wikipedia.org']);
  assert.match(f.enlaces,/1. Nueva planta/);assert.match(f.enlaces,/2. Sol \(estrella\)/);
  assert.match(f.enlaces,/sol%28tema%29/);assert.match(f.texto,/2026-12-20/);
  assert.doesNotMatch(f.enlaces+f.texto,/<b>|javascript:|127\.0/);
});

test('Una fuente caída permite usar la otra. Sin resultados se liberan los créditos',async()=>{
  const signal=new AbortController().signal;
  const f=await buscar('Agua',signal,async url=>{
    if(url.includes('gdelt'))throw Error('sin servicio');
    return Response.json({query:{pages:[{title:'Agua',extract:'Agua potable'}]}});
  });
  assert.match(f.enlaces,/Wikipedia/);
  const db=memoria();await crear(db,'a');
  const r=await reservar(db,'a','1234','gratis',inicio);
  await autorizarWeb(db,orden,inicio);
  await assert.rejects(buscar('Agua',signal,async()=>Response.json({})),{codigo:'sin_fuentes'});
  assert.equal((await finalizar(db,r,false)).saldo,5);
  const datos=await informe(db,inicio);
  assert.equal(datos.dias.at(-1).intentos,0);assert.equal(datos.actividad.at(-1).web,1);
});

test('El límite web se aplica en paralelo sin tocar los topes de Gemini',async()=>{
  const db=memoria();
  process.env.LUMINA_BUSQUEDAS_DIA='2';
  try{
    await autorizarWeb(db,orden,inicio);
    await assert.rejects(autorizarWeb(db,orden,inicio+2000),{codigo:'capacidad'});
    const resultados=await Promise.allSettled(['a','b'].map(huella=>autorizarWeb(db,{...orden,huella},inicio)));
    assert.equal(resultados.filter(r=>r.status==='fulfilled').length,1);
    process.env.LUMINA_BUSQUEDAS_DIA='0';
    await assert.rejects(autorizarWeb(memoria(),orden,inicio),{codigo:'capacidad'});
  }finally{delete process.env.LUMINA_BUSQUEDAS_DIA;}
});

async function crear(db,id){
  await db.runTransaction(t=>t.set(db.collection('saldos_v4').doc(id),{saldo:5,consultas:0,deviceId:'1234'}));
}
test('Los activos se cuentan por perfil y día en El Salvador, sin duplicar por pase ni por fallos',async()=>{
  const db=memoria();
  await crear(db,'a');await crear(db,'b');
  async function consulta(id,ms,ok,tipo='gratis'){
    const r=await reservar(db,id,'1234',tipo,ms);
    r.huella=id;r.intentos=1;r.entrada=100;
    await registrarIntento(db,r,100,ms);await finalizar(db,r,ok);
  }
  await consulta('a',inicio,true);await consulta('a',inicio+8000,true,'semanal');
  await consulta('b',inicio+15000,false);
  await consulta('a',inicio+3600000,true);
  await consulta('b',inicio+3610000,true);
  const {actividad}=await informe(db,inicio+3610000);
  assert.deepEqual(actividad.slice(-3).map(x=>[x.activos,x.nuevos]),[[null,null],[1,1],[2,1]]);
  assert.equal(actividad.at(-2).parcial,true);
});

test('El ahorro automático se activa al 75 % y protege trabajos extensos',async()=>{
  const db=memoria();
  const op={...orden,operacion:randomUUID(),adaptable:true};
  assert.equal(await registrarIntento(db,op,100,inicio),false);
  assert.equal(await registrarIntento(db,op,36000,inicio+60001),true);
  const body=mensaje('Qué es el hierro');
  const entrada=await preparar(body);
  const tope=salidaBajoPresion(body,'gratis');
  assert(tope<economizar({...body,ahorro:true},'gratis').salida);
  process.env.GEMINI_API_KEY=randomUUID();
  const r=await generar(entrada,LITE,()=>{},new AbortController().signal,async(url,opciones)=>{
    assert.equal(JSON.parse(opciones.body).generationConfig.maxOutputTokens,tope);
    return new Response('data: '+JSON.stringify({candidates:[{content:{parts:[{text:'Hola'}]},finishReason:'STOP'}]})+'\n');
  },{antes:()=>tope});
  assert(r.optimizada);assert.equal((await informe(db,inicio+60001)).actividad.at(-1).optimizadas,1);
  for(const s of ['Genera una tabla','Explica el caso','Crea un PDF','Excel de ventas']){
    assert.equal(salidaBajoPresion({...mensaje(s),ahorro:true},'mensual'),4000);
  }
});

test('Al condensar, se rescatan turnos relevantes aunque no sean recientes',()=>{
  const h=Array.from({length:22},(_,i)=>({role:i%2?'model':'user',text:'Tema '+i+' '+'.'.repeat(540)}));
  h[4].text='Mi presupuesto para paneles solares';h[5].text='Acordamos $680';
  h.push({role:'user',text:'¿Cuánto habíamos previsto para los paneles solares?'});
  const corto=condensar(h,3200);
  assert.match(corto[0].text,/\$680/);assert.match(corto.at(-2).text,/Tema 21/);
  assert(corto.slice(0,-1).reduce((n,m)=>n+m.text.length,0)<=3200);
});
