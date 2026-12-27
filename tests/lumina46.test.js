import test from 'node:test';
import assert from 'node:assert/strict';
import { plantillas, componer } from '../assets/plantillas.js';
import { LITE, planes } from '../assets/planes.js';
import { preparar } from '../lib/motor.js';
import { condensar } from '../lib/contexto.js';

test('Las tres plantillas producen mensajes revisables con los detalles elegidos',async()=>{
  assert.equal(plantillas.length,3);
  for(const guia of plantillas){
    for(const opcion of guia.opciones){
      const mensaje=componer(guia,'  '+guia.ejemplo+'  ',opcion,'  Para mi equipo.  ');
      assert(mensaje.includes(guia.ejemplo));
      assert(mensaje.toLowerCase().includes(opcion.toLowerCase()));
      assert(mensaje.endsWith('Para mi equipo.'));
      const p=await preparar({rol:'general',model:LITE,history:[{role:'user',text:mensaje}]});
      assert.equal(p.contents.length,1);
      assert.equal(p.contents[0].parts.at(-1).text,mensaje);
      assert(p.generationConfig.maxOutputTokens<=planes.gratis.salida);
    }
  }
});

test('Las plantillas no sustituyen entradas vacías por los datos del ejemplo',()=>{
  for(const guia of plantillas){
    assert.equal(componer(guia,'  ',guia.opciones[0]),'');
    assert.equal(componer(guia,'Tema','otro formato'),'');
    const texto=componer(guia,'Mi propio tema',guia.opciones[0]);
    assert(!texto.includes(guia.ejemplo));
    assert(!texto.includes('undefined'));
  }
});

test('Cada plantilla solicita un resultado acorde a su objetivo',()=>{
  const [estudio,venta,tabla]=plantillas;
  assert.match(componer(estudio,'Luz','Intermedio'),/preguntas.*respuestas al final/);
  assert.match(componer(venta,'Curso','WhatsApp'),/WhatsApp.*\n[\s\S]+No inventes precios/);
  assert.match(componer(tabla,'A y B','Costo'),/tabla comparativa[\s\S]+marca los datos que faltan/);
});

const par=(u,m)=>[{role:'user',text:u},{role:'model',text:m}];
const pedido={role:'user',text:'Cambia el segundo ejemplo y conserva el resto.'};

test('Una pregunta breve deja más espacio para revisar la última respuesta larga',()=>{
  const hist=[...par('Dame ejemplos','A'.repeat(5000)+' Final corregido.'),pedido];
  const res=condensar(hist,3200);
  assert.deepEqual(res[0],hist[0]);
  assert(res[1].text.length>3100);
  assert(res[1].text.endsWith('Final corregido.'));
  assert(res[0].text.length+res[1].text.length<=3200);
  assert.deepEqual(res.at(-1),pedido);
  assert(hist[1].text.length>5000);
});

test('Un documento largo aprovecha el espacio libre sin perder las correcciones recientes',()=>{
  const hist=[...par('Inicio del proyecto','Primer esquema'),...par('B'.repeat(8300)+' Precio corregido $35','Entendido'),pedido];
  const res=condensar(hist,5000);
  assert.match(res[0].text,/Inicio del proyecto/);
  assert(res[0].text.length>3600);
  assert(res[0].text.endsWith('Precio corregido $35'));
  assert.deepEqual(res.slice(1),hist.slice(-2));
  assert(res[0].text.length+res[1].text.length<=5000);
});
