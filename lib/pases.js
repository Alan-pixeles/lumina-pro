import { randomBytes, createHash } from 'node:crypto';
import { DURACION_DIAS, NOMBRES, claveDe, validarClaveDetalle } from './licencias.js';
import { Problema } from './db.js';

export const controlPase=(db,clave)=>db.collection('vigencias_v4').doc('estado43_'+createHash('sha256').update(clave).digest('hex'));
function comprobarPausa(estado) {
  if (estado?.pausa43) throw new Problema(403,'Tu pase está en pausa. Contacta con soporte para reanudarlo.','pase_pausado');
}

const DIA = 86400000;
const invalido = () => new Problema(403, 'Verifica tu clave y el ID del dispositivo.', 'pase_invalido');
const vencido = () => new Problema(403, 'Tu pase venció. Activa una nueva clave.', 'pase_vencido');
const fecha = n => Number(n?.toMillis?.() ?? n) || 0;

// Una clave al azar por venta. La clave anterior sigue identificando su periodo original.
export async function emitir(db, deviceId, tipo, venta = null, operacion = null) {
  if (!/^\d{4}$/.test(deviceId) || !Object.hasOwn(DURACION_DIAS, tipo)) throw invalido();
  const sufijo = randomBytes(12).toString('hex').toUpperCase().match(/.{4}/g).join('-');
  const clave = `LP${DURACION_DIAS[tipo]}-${sufijo}`;
  const ventas=db.collection('crm_ventas');
  const ventaRef=venta ? (operacion?ventas.doc('v43_'+operacion):ventas.doc()) : null;
  const emision = db.collection('emisiones_v4').doc(clave);
  const creadoEn = Date.now();
  const datos = { clave, deviceId, tipo, creadoEn };
  return db.runTransaction(async t => {
    if (operacion) {
      const previa=(await t.get(ventaRef)).data();
      if (previa) {
        if (previa.deviceId!==deviceId || previa.tipo!==tipo || previa.cliente!==venta.cliente || previa.metodo!==venta.metodo || previa.pausa43) {
          throw new Problema(409,'La operación ya fue registrada. Revisa Ventas.');
        }
        return {...previa,id:ventaRef.id};
      }
    }
    t.create(emision, { ...datos, ventaId: ventaRef?.id || null });
    if (ventaRef) t.create(ventaRef, { ...venta, ...datos });
    return { ...venta, ...datos, id: ventaRef?.id };
  });
}

function identificar(deviceId, valor) {
  if (!/^\d{4}$/.test(deviceId) || typeof valor !== 'string' || valor.length > 100) throw invalido();
  const compacta = valor.toUpperCase().replace(/[-\s]/g, '');
  const v4 = /^LP(7|30)([0-9A-F]{24})$/.exec(compacta);
  if (v4) {
    const tipo = v4[1] === '7' ? 'semanal' : 'mensual';
    const clave = 'LP' + v4[1] + '-' + v4[2].match(/.{4}/g).join('-');
    return { tipo, clave, nueva: true };
  }
  const detalle = validarClaveDetalle(deviceId, valor);
  if (!detalle) throw invalido();
  return { tipo: detalle.tipo, clave: detalle.claveCanonica, nueva: false };
}

function comprobar(datos, deviceId, tipo, ahora) {
  if (!datos || datos.revocada === true || datos.deviceId !== deviceId || datos.tipo !== tipo) throw invalido();
  if (fecha(datos.expiraEn) <= ahora) throw vencido();
}

export async function verificar(db, deviceId, valor, ahora = Date.now()) {
  const { tipo, clave } = identificar(deviceId, valor);
  const [doc,estado] = await Promise.all([db.collection('licencias_activadas').doc(clave).get(),controlPase(db,clave).get()]);
  comprobar(doc.data(), deviceId, tipo, ahora);
  comprobarPausa(estado.data());
  return { tipo, clave, expiraEn: fecha(doc.data().expiraEn) };
}

export async function activar(db, deviceId, valor, ahora = Date.now()) {
  const { tipo, clave, nueva } = identificar(deviceId, valor);
  const licencias = db.collection('licencias_activadas');
  const licencia = licencias.doc(clave);
  const periodo = db.collection('vigencias_v4').doc(deviceId + '_' + tipo);
  const ventas = db.collection('crm_ventas');
  const expiraEn = await db.runTransaction(async t => {
    const actual = (await t.get(licencia)).data();
    comprobarPausa((await t.get(controlPase(db,clave))).data());
    if (actual) {
      comprobar(actual, deviceId, tipo, ahora);
      return fecha(actual.expiraEn);
    }

    let venta;
    let previo = 0;
    if (nueva) {
      const emitida = (await t.get(db.collection('emisiones_v4').doc(clave))).data();
      if (!emitida || emitida.deviceId !== deviceId || emitida.tipo !== tipo) throw invalido();
      if (emitida.ventaId) venta = await t.get(ventas.doc(emitida.ventaId));
      // Una suscripción previa de 3.5 debe conservar los días que todavía le queden.
      const anterior = (await t.get(licencias.doc(claveDe(tipo, deviceId)))).data();
      previo = fecha(anterior?.expiraEn);
    } else {
      // Compatibilidad con claves emitidas antes de actualizar.
      const resultado = await t.get(ventas.where('clave', '==', clave).limit(1));
      venta = resultado.docs[0];
    }
    const vigente = (await t.get(periodo)).data();
    const fin = Math.max(ahora, previo, fecha(vigente?.expiraEn)) + DURACION_DIAS[tipo] * DIA;
    const fechas = { activadaEn: ahora, expiraEn: fin };
    t.create(licencia, { clave, tipo, deviceId, ...fechas });
    t.set(periodo, { expiraEn: fin });
    if (venta?.exists && venta.data().clave === clave && !venta.data().expiraEn) t.update(venta.ref, fechas);
    return fin;
  });
  return { ok: true, tipo, nombre: NOMBRES[tipo], clave, expiraEn };
}
