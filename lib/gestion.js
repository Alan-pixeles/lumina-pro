import { timingSafeEqual, createHash } from 'node:crypto';
import { Problema } from './db.js';
import { emitir, controlPase } from './pases.js';
import { DURACION_DIAS, NOMBRES } from './licencias.js';
import { leerGastos, guardarGasto } from './gastos.js';
import { planes, fechaLocal } from '../assets/planes.js';

export function coincide(valor,secreto) {
  if (typeof secreto!=='string' || typeof valor!=='string') return false;
  const s=secreto.trim(), v=valor.trim();
  if (s.length<24 || !v) return false;
  const a=Buffer.from(v), b=Buffer.from(s);
  return a.length===b.length && timingSafeEqual(a,b);
}
export function administrador(valor,env=process.env) {
  const claveAdmin=(env.LUMINA_ADMIN_TOKEN||'').trim() || (env.ADMIN_TOKEN||'').trim();
  return coincide(valor,claveAdmin) && !coincide(valor,env.LUMINA_STATS_TOKEN);
}

const saldos=(db,id)=>db.collection('saldos_v4').doc(id);
const uuid=v=>typeof v==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
const incorrecto=()=>new Problema(400,'Revisa los datos de la operación.');
const falta=()=>new Problema(404,'No se encontró el registro. Actualiza el panel.');
const cambio=()=>new Problema(409,'El registro cambió. Actualiza el panel antes de continuar.');
const buscar=(db,id)=>saldos(db,'directorio43_'+id);
const recientes=db=>saldos(db,'recientes43');
const refPublica=id=>createHash('sha256').update('soporte43:'+id).digest('hex').slice(0,12).toUpperCase();

// Índice privado por ID y una lista acotada para la pantalla inicial. No requiere
// permiso para enumerar la colección donde también residen sesiones y chats.
export async function anotar(db,t,ref,deviceId) {
  const codigo=refPublica(ref.id);
  const indice=buscar(db,deviceId);
  const lista=recientes(db);
  const [a,b]=await Promise.all([t.get(indice),t.get(lista)]);
  const posiciones=a.data()?.posiciones||{};
  if (posiciones[codigo] && posiciones[codigo]!==ref.id) throw cambio();
  const ids=[ref.id,...(b.data()?.ids||[]).filter(id=>id!==ref.id)].slice(0,120);
  t.set(indice,{posiciones:{...posiciones,[codigo]:ref.id}});
  t.set(lista,{ids});
  return codigo;
}
export async function indexar(db,id,datos) {
  if (datos.ref43) return datos.ref43;
  return db.runTransaction(async t=>{
    const ref=saldos(db,id);
    const actual=(await t.get(ref)).data();
    if (!actual || actual.deviceId!==datos.deviceId) throw falta();
    if (actual.ref43) return actual.ref43;
    const ref43=await anotar(db,t,ref,actual.deviceId);
    t.update(ref,{ref43});
    return ref43;
  });
}
function ficha(d) {
  return {deviceId:d.deviceId,referencia:d.ref43,cuenta:!!d.propietario,creadoEn:d.creadoEn,
    saldo:d.saldo,consultas:d.consultas||0,pausado:!!d.pausa43,revision:d.revision43||0};
}
export async function usuarios(db,{deviceId='',pagina=0}) {
  if (typeof deviceId!=='string' || (deviceId && !/^\d{4}$/.test(deviceId)) ||
      !Number.isSafeInteger(pagina) || pagina<0 || pagina>1000) throw incorrecto();
  const ids=deviceId ? Object.values((await buscar(db,deviceId).get()).data()?.posiciones||{}) :
    ((await recientes(db).get()).data()?.ids||[]);
  const inicio=pagina*12;
  const entradas=await Promise.all(ids.slice(inicio,inicio+12).map(id=>saldos(db,id).get()));
  const usuarios=entradas.flatMap(d=>d.exists && d.data().ref43===refPublica(d.id)?[ficha(d.data())]:[]);
  return {usuarios,pagina,mas:inicio+12<ids.length};
}

export async function ajustar(db,{deviceId,referencia,operacion,revision,accion,cantidad,pausado}) {
  if (!/^\d{4}$/.test(deviceId) || typeof deviceId!=='string' || !/^[A-F0-9]{12}$/.test(referencia) ||
      typeof referencia!=='string' || !uuid(operacion) || !Number.isSafeInteger(revision) ||
      !(accion==='creditos' && [1,5].includes(cantidad) || accion==='acceso' && typeof pausado==='boolean')) throw incorrecto();
  const registro=saldos(db,'ajuste43_'+operacion);
  return db.runTransaction(async t=>{
    const id=(await t.get(buscar(db,deviceId))).data()?.posiciones?.[referencia];
    if (!id || refPublica(id)!==referencia) throw falta();
    const ref=saldos(db,id);
    const [usuario,previo]=await Promise.all([t.get(ref),t.get(registro)]);
    const actual=usuario.data();
    if (actual?.deviceId!==deviceId || actual.ref43!==referencia) throw falta();
    const valor=accion==='acceso'?pausado:cantidad;
    if (previo.exists) {
      const d=previo.data();
      if (d.referencia!==referencia || d.accion!==accion || d.valor!==valor) throw cambio();
      return ficha(actual);
    }
    if ((actual.revision43||0)!==revision) throw cambio();
    const datos=accion==='acceso'?{pausa43:pausado}:{saldo:actual.saldo+cantidad};
    if (datos.saldo>1000) throw new Problema(409,'Este saldo supera el máximo de ajuste manual.');
    datos.revision43=revision+1;
    t.create(registro,{referencia,accion,valor,fecha:Date.now(),revision});
    t.update(ref,datos);
    return ficha({...actual,...datos});
  });
}

const ventaRef=(db,id)=>{
  if(typeof id!=='string'||!/^[\w-]{1,100}$/.test(id))throw incorrecto();
  return db.collection('crm_ventas').doc(id);
};
const ms=v=>Number(v?.toMillis?.()??v)||null;
export function resumenVenta(id,v) {
  return {id,deviceId:v.deviceId,cliente:v.cliente||'Sin nombre',tipo:v.tipo,monto:v.monto,metodo:v.metodo,
    creadoEn:ms(v.creadoEn),activadaEn:ms(v.activadaEn),expiraEn:ms(v.expiraEn),pausado:!!v.pausa43};
}
export async function registrar(db,{deviceId,tipo,metodo,cliente='',operacion}) {
  if (!uuid(operacion) || typeof deviceId!=='string' || !/^\d{4}$/.test(deviceId) ||
    !Object.hasOwn(DURACION_DIAS,tipo) || typeof tipo!=='string' || typeof cliente!=='string' || cliente.length>80 ||
    !['PayPal','Binance USDT','Tarjeta','Transferencia','Efectivo'].includes(metodo)) throw incorrecto();
  const venta=await emitir(db,deviceId,tipo,{cliente:cliente.trim()||'Sin nombre',metodo,plan:NOMBRES[tipo],
    dias:DURACION_DIAS[tipo],monto:planes[tipo].precio,activadaEn:null,expiraEn:null},operacion);
  return {venta:resumenVenta(venta.id,venta),clave:venta.clave};
}
export async function gestionar(db,body) {
  switch(body.accion) {
    case 'usuarios': return usuarios(db,body);
    case 'acceso':
    case 'creditos': return {usuario:await ajustar(db,body)};
    case 'registrar': return registrar(db,body);
    case 'gasto': return guardarGasto(db,body);
    case 'ventas': {
      const ahora=Date.now(),hoy=fechaLocal(ahora);
      const [snap,gastos]=await Promise.all([
        db.collection('crm_ventas').orderBy('creadoEn','desc').limit(501).get(),leerGastos(db,hoy)
      ]);
      return {ahora,hoy,gastos,ventas:snap.docs.slice(0,500).map(d=>resumenVenta(d.id,d.data())),parcial:snap.docs.length>500};
    }
    case 'clave': {
      const d=(await ventaRef(db,body.id).get()).data();
      if(!d?.clave) throw falta();
      if(d.pausa43 || (d.expiraEn && ms(d.expiraEn)<=Date.now())) throw cambio();
      return {clave:d.clave};
    }
    case 'pase': {
      if (typeof body.pausado!=='boolean') throw incorrecto();
      const ref=ventaRef(db,body.id);
      return db.runTransaction(async t=>{
        const d=(await t.get(ref)).data();
        if(!d?.clave)throw falta();
        if (d.expiraEn && ms(d.expiraEn)<=Date.now()) throw cambio();
        const pausa43=body.pausado;
        t.set(controlPase(db,d.clave),{pausa43,fecha:Date.now()});
        t.update(ref,{pausa43});
        return {venta:resumenVenta(ref.id,{...d,pausa43})};
      });
    }
    case 'eliminar': {
      const ref=ventaRef(db,body.id);
      return db.runTransaction(async t=>{
        const d=(await t.get(ref)).data();
        if(!d) throw falta();
        const clave=typeof d.clave==='string' ? d.clave : '';
        const licRef=clave ? db.collection('licencias_activadas').doc(clave) : null;
        const emiRef=clave ? db.collection('emisiones_v4').doc(clave) : null;
        const [licSnap,emiSnap]=clave ? await Promise.all([t.get(licRef),t.get(emiRef)]) : [null,null];
        if (clave) {
          t.set(controlPase(db,clave),{pausa43:true,revocada:true,fecha:Date.now()});
        }
        if (licSnap?.exists) t.update(licRef,{revocada:true,revocadaEn:Date.now()});
        if (emiSnap?.exists) t.delete(emiRef);
        t.delete(ref);
        return {eliminado:ref.id};
      });
    }
    case 'reiniciar': {
      if (body.confirmar !== 'REINICIAR') throw incorrecto();
      const borrarCol = async (nombre, filtro) => {
        let total = 0;
        const col = db.collection(nombre);
        while (true) {
          const snap = await (filtro ? col.get() : (col.limit ? col.limit(200).get() : col.get()));
          const docs = filtro ? snap.docs.filter(filtro) : snap.docs;
          if (!docs.length) break;
          await Promise.all(docs.map(d => d.ref.delete()));
          total += docs.length;
          if (filtro || snap.docs.length < 200) break;
        }
        return total;
      };
      const cols = [
        'crm_ventas', 'emisiones_v4', 'licencias_activadas', 'vigencias_v4',
        'visitas_diarias', 'visitas_visitantes', 'geo_v4', 'img_cuotas_pase'
      ];
      let borrados = 0;
      for (const nombre of cols) borrados += await borrarCol(nombre);
      borrados += await borrarCol('saldos_v4', d => d.id.startsWith('gastos44_'));
      const traficoRef = db.collection('altas_v4').doc('trafico41');
      if ((await traficoRef.get()).exists) {
        await traficoRef.delete();
        borrados += 1;
      }
      return { reiniciado: true, borrados };
    }
    case 'limpiar_usuarios': {
      if (body.confirmar !== 'LIMPIAR') throw incorrecto();
      const snap = await db.collection('saldos_v4').get();
      const docs = snap.docs.filter(d => d.id === 'recientes43' || d.id.startsWith('directorio43_'));
      await Promise.all(docs.map(d => d.ref.delete()));
      return { limpiados: true, borrados: docs.length };
    }
    default: throw incorrecto();
  }
}
