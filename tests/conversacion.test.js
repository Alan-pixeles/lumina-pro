import test from 'node:test';
import assert from 'node:assert/strict';
import { contexto, recibir, roles, modelos } from '../assets/conversacion.js';
import { preparar } from '../lib/motor.js';

test('El historial largo conserva la primera pregunta y los turnos más recientes', () => {
  const mensajes = Array.from({length:60},(_,i)=>({role:i%2?'model':'user',texto:String(i)}));
  const turnos = contexto(mensajes,'Siguiente');
  assert.equal(turnos.length,25);
  assert.equal(turnos[0].text,'0');
  assert.equal(turnos.at(-2).text,'59');
  assert.equal(turnos.at(-1).text,'Siguiente');
  assert.deepEqual(mensajes[0],{role:'user',texto:'0'});
});

test('Cada modelo acepta las siete especialidades y la memoria opcional',async()=>{
  for (const [rol,perfil] of Object.entries(roles)) {
    assert.equal(perfil[5].length,3);
    for (const model of Object.keys(modelos)) {
      const contenido=await preparar({history:contexto([],'Mensaje'),rol,model,memoria:'Prefiero ejemplos cortos'}, 'semanal');
      assert.match(contenido.contents[0].parts[0].text,/ejemplos cortos/);
      assert.equal(contenido.contents[0].parts.at(-1).text,'Mensaje');
    }
  }
});

test('El navegador procesa mensajes parciales, exige confirmación y propaga el saldo',async()=>{
  const parcial = '{"texto":"Buenos"}\n{"texto":" días"}\n';
  const vistas=[];
  const r=await recibir(new Response(parcial+'{"fin":true,"saldo":4}\n'),x=>vistas.push(x));
  assert.deepEqual(vistas,['Buenos','Buenos días']);
  assert.equal(r.saldo,4);
  await assert.rejects(recibir(new Response(parcial),()=>{}),/interrumpió/);
  await assert.rejects(recibir(Response.json({codigo:'sin_creditos'},{status:402}),()=>{}),{codigo:'sin_creditos'});
});

test('Archivos y documentos se conservan durante el chat sin duplicar sus bytes en el historial',async()=>{
  const history=contexto([{role:'user',adjuntoNombre:'informe.pdf',texto:'Resume'},{role:'model',texto:'Resumen'}],'¿Qué falta?');
  const archivo={nombre:'informe.pdf',data:Buffer.from('%PDF-1.7\n').toString('base64')};
  const {contents}=await preparar({history,archivo,model:'gemini-2.5-flash',rol:'general'}, 'mensual');
  assert.match(contents[0].parts[0].text,/informe.pdf/);
  assert.equal(contents.flatMap(c=>c.parts).filter(p=>p.inlineData).length,1);
  assert.equal(contents.at(-1).parts.at(-1).text,'¿Qué falta?');
});
