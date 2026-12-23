import test from 'node:test';
import assert from 'node:assert/strict';
import {opcionesValidas} from '../assets/memoria.js';
import {ejemploVoz,vozValida} from '../assets/voz.js';
import {separarPlan,textoPlan,planEjemplo,conAvance,guardarAvance,limpiarAvance,ultimoPendiente} from '../assets/tareas.js';
import {fragmentos} from '../assets/lectura.js';
import {LITE,planes} from '../assets/planes.js';
import {preparar} from '../lib/motor.js';
import {salidaBajoPresion} from '../lib/contexto.js';

const consulta=(extra={})=>({model:LITE,rol:'general',history:[{role:'user',text:'Debo preparar la reunión.'}],...extra});
const instrucciones=async body=>(await preparar(body)).systemInstruction.parts[0].text;
test('El tono y el trato solo aceptan códigos conocidos y conservan el resto de opciones',()=>{
  assert.deepEqual(vozValida({tono:'__proto__',trato:'constructor'}),{});
  assert.deepEqual(vozValida({tono:['directo'],trato:'usted'}),{trato:'usted'});
  const op=opcionesValidas({tono:'cercano',trato:'vos',estilo:'pasos',ahorro:false,recuerdos:['Soy docente']});
  assert.deepEqual(vozValida(op),{tono:'cercano',trato:'vos'});
  assert.equal(op.estilo,'pasos');
  assert.equal(op.ahorro,false);
  assert.deepEqual(op.recuerdos,['Soy docente']);
  assert.match(ejemploVoz('cercano','vos'),/podés/);
  assert.match(ejemploVoz('cercano','usted'),/puede /);
  assert.match(ejemploVoz('cercano','tu'),/puedes/);
});

test('Se adapta la conversación respetando la audiencia al redactar para terceros',async()=>{
  const texto=await instrucciones(consulta({voz:{tono:'cercano',trato:'vos'}}));
  assert.match(texto,/voseo centroamericano/);
  assert.match(texto,/calidez/);
  assert.match(texto,/destinatario/);
  const autoc=await instrucciones(consulta({voz:{tono:'valor ajeno',trato:'__proto__'}}));
  assert.doesNotMatch(autoc,/valor ajeno|__proto__/);
  const formal=await instrucciones(consulta({voz:{tono:'profesional',trato:'usted'}}));
  assert.match(formal,/usuario de usted/);
  assert.match(formal,/cortesía/);
});

test('Las búsquedas excluyen voz, historial, memoria y el formato de plan',async()=>{
  const body=consulta({voz:{tono:'cercano',trato:'vos'},memoria:'Dato privado',modo:'plan',temaWeb:'Tecnología'});
  const antes=await preparar(body);
  body.history.unshift({role:'user',text:'Secreto'},{role:'model',text:'- [x] Anterior'});
  const payload=await preparar(body);
  assert.deepEqual(payload,antes);
  assert.doesNotMatch(JSON.stringify(payload),/voseo|calidez|Secreto|privado|## Tareas/);
  assert.match(payload.systemInstruction.parts[0].text,/evidencia/);
});

test('El plan solo cambia la respuesta elegida y respeta el presupuesto de cada plan',async()=>{
  const body=consulta({modo:'plan',ahorro:true});
  for(const [tipo,nivel] of Object.entries(planes)){
    const p=await preparar(body,tipo);
    assert.equal(p.contents.length,1);
    assert.match(p.systemInstruction.parts[0].text,/## Tareas/);
    assert.match(p.systemInstruction.parts[0].text,/## Mensaje/);
    const max=p.generationConfig.maxOutputTokens;
    assert(max<=nivel.salida && max<=800);
    assert.equal(salidaBajoPresion(body,tipo),max);
  }
  assert.doesNotMatch(await instrucciones(consulta()),/## Tareas/);
  assert.doesNotMatch(await instrucciones(consulta({modo:'plan',rol:'traductor'})),/## Tareas/);
});

test('Las tareas tienen estado, lectura y mensaje independiente, sin ocultar texto inesperado',()=>{
  const plan=separarPlan(planEjemplo);
  assert.equal(plan.tareas.length,4);assert.equal(plan.tareas[0].lista,true);
  assert.match(plan.mensaje,/Hola, Ana/);
  plan.tareas[1].lista=true;
  const listo=textoPlan(plan);
  assert.deepEqual(separarPlan(listo),plan);
  assert.match(fragmentos(listo).join(' '),/Completado. Confirmar/);
  assert.match(fragmentos(listo).join(' '),/Pendiente. Conseguir/);
  assert.equal(separarPlan('## Tareas\n- [ ] Prueba\nOtro texto'),null);
  assert.equal(separarPlan('## Tareas\nSin una lista'),null);
  assert.equal(separarPlan('Dime para cuándo lo necesitas.'),null);
  const simple=separarPlan('**Tareas**\r\n1. Una tarea\r\n2. Otra');
  assert.equal(simple.tareas.length,2);assert.equal(simple.mensaje,'');
});

test('Retomar y las repreguntas usan las marcas de este navegador y mantienen intacto el original',async t=>{
  const memoria=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>memoria.get(k)??null, setItem:(k,v)=>memoria.set(k,v),removeItem:k=>memoria.delete(k)
  }});
  t.after(()=>delete globalThis.localStorage);
  const chat={id:'A',mensajes:[{role:'user',texto:'Mis notas'},{role:'model',plan:true,texto:planEjemplo}]};
  const otro={...chat,id:'B'};
  const plan=separarPlan(planEjemplo);
  plan.tareas[1].lista=true;
  assert(guardarAvance(chat.id,1,plan));
  assert.equal(ultimoPendiente([chat]).listas,2);
  assert.equal(ultimoPendiente([otro]).listas,1);
  assert(![...memoria.values()].join('').includes('Ana'));
  const previos=conAvance(chat);
  assert.match(previos[1].texto,/\[x\] Confirmar/);
  assert.equal(chat.mensajes[1].texto,planEjemplo);
  const body=consulta();
  body.history.unshift(...previos.map(m=>({role:m.role,text:m.texto})));
  assert.match(await instrucciones(body),/completadas/);
  plan.tareas.forEach(t=>t.lista=true);guardarAvance(chat.id,1,plan);
  assert.equal(ultimoPendiente([chat]),null);
  assert.equal(ultimoPendiente([chat,otro]).chat.id,'B');
  limpiarAvance('A');assert.equal(memoria.size,0);
});
