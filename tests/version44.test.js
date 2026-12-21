import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {memoria} from './dobles.js';
import {cartera,capacidad,vencePronto,plazo,periodos,balance} from '../assets/negocio.js';
import {fechaLocal,LITE} from '../assets/planes.js';
import {gestionar} from '../lib/gestion.js';
import {guardarGasto,leerGastos} from '../lib/gastos.js';
import {opcionesValidas,recordar,sugerir} from '../assets/memoria.js';
import {preparar} from '../lib/motor.js';
import {sincronizar,idSesion,red,reservar,finalizar} from '../lib/saldo.js';
import handler from '../api/referidos.js';

process.env.IP_SECRET=randomUUID();
process.env.LICENCIA_SECRET=randomUUID();
process.env.LUMINA_ALTAS_POR_RED='5';
const ahora=Date.parse('2027-01-01T09:30:00Z');
const hora=3600000;
const venta=(tipo='semanal',deviceId='1000',fin=16)=>({tipo,deviceId,expiraEn:fin===null?null:ahora+fin*hora});

test('Los periodos de El Salvador cuentan la semana desde el lunes aunque empiece el año anterior',()=>{
  const hoy=fechaLocal(ahora);
  assert.deepEqual(periodos(hoy),{hoy:'2027-01-01',semana:'2026-12-28',mes:'2027-01-01',desde:'2026-12-01'});
  const pago=(creadoEn,monto)=>({creadoEn:Date.parse(creadoEn+'Z'),monto});
  const ventas=[pago('2026-12-28T05:59:59',1),pago('2026-12-28T06:00:00',2.5),
    pago('2027-01-01T05:59:59',1),pago('2027-01-01T06:00:00',2.5)];
  const b=balance(ventas,{'2026-12-31':{centavos:25},'2027-01-01':{centavos:300}},hoy);
  assert.deepEqual(b.hoy,{ingresos:250,gasto:300,neto:-50,ventas:1,dias:1});
  assert.equal(b.semana.neto,275);assert.equal(b.semana.ventas,3);
  assert.deepEqual(b.mes,b.hoy);
  assert.equal(periodos('2026-12-27').semana,'2026-12-21');
  assert.equal(periodos('2026-12-28').semana,'2026-12-28');
});

test('Los gastos diarios se sustituyen en centavos y una pestaña antigua no pisa una edición concurrente',async()=>{
  const db=memoria(),hoy=fechaLocal(ahora);
  const a={fecha:'2026-12-31',centavos:150,revision:0};
  const guardar=c=>guardarGasto(db,c,ahora);
  await Promise.all([guardar(a),guardar(a)]);
  await guardar({...a,fecha:hoy,centavos:18});
  await guardar({...a,centavos:75,revision:1});
  await assert.rejects(guardar({...a,centavos:0}),{status:409});
  const gastos=await leerGastos(db,hoy);
  assert.equal(gastos[hoy].centavos,18);
  assert.deepEqual(gastos[a.fecha],{centavos:75,revision:2});
  await guardar({...a,centavos:0,revision:2});
  assert.equal((await leerGastos(db,hoy))[a.fecha].centavos,0);
});

test('Los gastos descartan días futuros, fechas imposibles e importes mal formados',async()=>{
  const db=memoria();
  for(const c of [{fecha:'2027-01-02'},{fecha:'2026-11-30'},{fecha:'2026-12-32'},{fecha:'2026-12-00'},
    {fecha:'2026/12/20'},{centavos:-1},{centavos:1.5},{centavos:'150'},{centavos:1e9},{revision:-1}]) {
    await assert.rejects(guardarGasto(db,{fecha:'2026-12-31',centavos:150,revision:0,...c},ahora),{status:400});
  }
  const {hoy}=await gestionar(db,{accion:'ventas'});
  await gestionar(db,{accion:'gasto',fecha:hoy,centavos:299,revision:0});
  assert.equal((await gestionar(db,{accion:'ventas'})).gastos[hoy].centavos,299);
});

test('Cada plan reserva un cupo por ID y solo avisa del último vencimiento activo',()=>{
  const a=venta(),b=venta('semanal','1000',120),c=venta('mensual','1000',42);
  const p=venta('semanal','1001',null);
  const datos=cartera([a,b,c,p,venta('semanal','1000',null),venta('mensual','1002',-1),
    {...venta('semanal','1003'),pausado:true}],ahora);
  assert.equal(datos.vigentes.size,2);
  assert.equal(datos.compromisos.size,3);
  assert.deepEqual(datos.proximos,[c]);
  assert.equal(datos.pendientes.length,2);
  assert.deepEqual(cartera([b,a],ahora).proximos,[]);
});
test('Los avisos cubren hasta 72 horas y excluyen pases vencidos',()=>{
  assert.equal(vencePronto(ahora+72*hora,ahora),true);
  assert.equal(vencePronto(ahora+72*hora+1,ahora),false);
  assert.equal(vencePronto(ahora,ahora),false);
  assert.equal(plazo(ahora+90500,ahora),'Vence en menos de 1 hora');
  assert.equal(plazo(ahora+hora,ahora),'Vence en 1 hora');
});

test('La proyección distingue cuota restante de hoy, estimación diaria y escenarios alternativos',()=>{
  const datos={dias:[{intentos:0,consultas:0},{intentos:30,consultas:20,planes:{gratis:10}},
    {intentos:20,consultas:20,planes:{gratis:12}}],limites:{dia:100}};
  const conjunto=cartera([venta()],ahora);
  const c=capacidad(datos,conjunto,false);
  assert.equal(c.total,80);assert.equal(c.quedan,80);assert.equal(c.factor,1.25);
  assert.equal(c.gratis,11);assert.equal(c.margen,39);
  assert.equal(c.semanal,1);assert.equal(c.mensual,0);
  assert.equal(capacidad(datos,conjunto,false,51).margen,-1);
  const libres=capacidad(datos,cartera([],ahora),false,0);
  assert.equal(libres.semanal,2);assert.equal(libres.mensual,1);
  assert.equal(capacidad(datos,conjunto,true).semanal,null);
  assert.equal(capacidad({...datos,dias:[{intentos:8,consultas:0}]},conjunto,false).mensual,null);
  assert.equal(capacidad({...datos,dias:[{intentos:0,consultas:0}]},conjunto,false).historico,false);
});

test('Se guardan hasta cinco preferencias elegidas, con límites y sin mezclar especialidades',async()=>{
  const opciones=opcionesValidas({estilo:'pasos',recuerdos:['Me gusta leer','En dólares','  En  DÓLARES  ',null,'a'.repeat(300),'otra'],
    porRol:{software:'JavaScript',negocios:'Solo facturas'}});
  assert.equal(opciones.recuerdos.length,3);assert.equal(opciones.recuerdos[2].length,120);
  assert.equal(opcionesValidas({estilo:'__proto__'}).estilo,undefined);
  const detalle=recordar('Español',opciones,'software');
  assert.match(detalle,/Organiza la respuesta en pasos/);
  assert(!detalle.includes('facturas'));assert(detalle.includes('JavaScript'));
  assert.equal(recordar('Español',{...opciones,pausada:true},'software'),'');
  const largo=recordar('m'.repeat(700),opcionesValidas({estilo:'ejemplos',
    recuerdos:Array.from({length:5},(_,i)=>String(i).repeat(120)),porRol:{general:'z'.repeat(350)}}),'general');
  const salida=await preparar({model:LITE,rol:'general',memoria:largo,history:[{role:'user',text:'Prueba'}]});
  assert(salida.contents[0].parts[0].text.endsWith(largo));
});
test('Las sugerencias son optativas y omiten duplicados, datos privados frecuentes y memoria pausada',()=>{
  const opciones=opcionesValidas({recuerdos:['Ejemplos locales']});
  const nota=texto=>sugerir(texto,'',opciones,'general');
  assert.equal(nota('Prefiero respuestas cortas'),'Prefiero respuestas cortas');
  assert.equal(nota('Recuerda que me gusta leer'),'me gusta leer');
  for(const s of ['Recuerda que ejemplos locales','Recuerda que mi contraseña es un ejemplo','Recuerda que mi clave es privada','Hola'])assert.equal(nota(s),'');
  assert.equal(sugerir('Llámame Alan','',{...opciones,pausada:true},'general'),'');
  assert.equal(opciones.recuerdos.length,1);
});

async function alta(db,instalacion,ip='red',miId='1234',ms=ahora) {
  const req={headers:{'x-forwarded-for':ip}};
  const res={setHeader(_,valor){req.headers.cookie=valor.split(';')[0];}};
  const abrir=()=>sincronizar(db,req,res,{miId,instalacion},ms);
  const datos=await abrir();
  return {datos,abrir,id:idSesion(req),huella:red(req),req,res};
}

test('Dos altas simultáneas desde el mismo navegador solo reciben una bienvenida aunque cambie la red',async()=>{
  const db=memoria(),marca=randomUUID();
  const [a,b]=await Promise.all([alta(db,marca),alta(db,marca,'otra','3210')]);
  assert.equal(a.datos.saldo+b.datos.saldo,5);
  assert.equal((await a.abrir()).saldo,5);
  assert(!JSON.stringify(a.datos).includes(marca));
  assert.equal((await alta(db,randomUUID(),'red','3210')).datos.saldo,5);
  const pago=await reservar(db,b.id,b.datos.deviceId,'mensual',ahora);
  await finalizar(db,pago,true,a.datos.enlace,b.huella);
  assert.equal((await a.abrir()).total,0);
});
test('Las altas usan 24 horas móviles sin reiniciarse en medianoche ni descontar créditos existentes',async()=>{
  const db=memoria(),inicio=Date.parse('2026-12-31T23:59:00Z');
  const usuarios=[];
  for(let i=0;i<5;i++)usuarios.push(await alta(db,randomUUID(),'red',String(1120+i),inicio));
  assert.equal((await alta(db,randomUUID(),'red','2210',inicio+60001)).datos.saldo,0);
  assert.equal((await usuarios[0].abrir()).saldo,5);
  assert.equal((await alta(db,randomUUID(),'red','7654',inicio+24*hora)).datos.saldo,5);
});
test('Una sesión anterior se asocia sin perder el saldo y rechaza otra bienvenida con su marca',async()=>{
  const db=memoria(),p=await alta(db,undefined),instalacion=randomUUID();
  const q=await reservar(db,p.id,'1234','gratis',ahora);
  await finalizar(db,q,true);
  assert.equal((await sincronizar(db,p.req,p.res,{instalacion})).saldo,4);
  assert.equal((await alta(db,instalacion,'nueva')).datos.saldo,0);
  const res={setHeader(){},status(n){this.code=n;return this;},json(){}};
  await handler({method:'POST',headers:{'sec-fetch-site':'cross-site'}},res);
  assert.equal(res.code,403);
});
