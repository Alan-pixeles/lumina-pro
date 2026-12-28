import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { memoria } from './dobles.js';
import { extraerGeo, registrarGeo, informeGeo } from '../lib/geo.js';
import { gestionar } from '../lib/gestion.js';
import { activar, verificar } from '../lib/pases.js';

process.env.LICENCIA_SECRET = process.env.LICENCIA_SECRET || randomUUID();
process.env.IP_SECRET = process.env.IP_SECRET || randomUUID();

test('Geo en tiempo real extrae país/ciudad de Vercel, mide en línea y separa imágenes y heartbeats', async () => {
  const db = memoria();
  const t0 = Date.now();

  assert.deepEqual(
    extraerGeo({ headers: { 'x-vercel-ip-country': 'sv', 'x-vercel-ip-city': 'San%20Salvador' } }),
    { pais: 'SV', ciudad: 'San Salvador', region: '' }
  );
  assert.deepEqual(extraerGeo({ headers: {} }), { pais: 'XX', ciudad: '', region: '' });

  await registrarGeo(db, { headers: { 'x-vercel-ip-country': 'SV', 'x-vercel-ip-city': 'San%20Salvador' } }, 'ses_sv_1', { accion: 'visita', ahora: t0 });
  await registrarGeo(db, { headers: { 'x-vercel-ip-country': 'MX', 'x-vercel-ip-city': 'Monterrey' } }, 'ses_mx_1', { accion: 'visita', ahora: t0 + 1000 });
  // Heartbeat actualiza presencia sin inflar visitas ni recientes
  await registrarGeo(db, { headers: { 'x-vercel-ip-country': 'SV', 'x-vercel-ip-city': 'San%20Salvador' } }, 'ses_sv_1', { accion: 'activo', heartbeat: true, ahora: t0 + 2000 });
  // Evento de imagen incrementa imagenesHoy sin inflar visitas
  await registrarGeo(db, { headers: { 'x-vercel-ip-country': 'SV', 'x-vercel-ip-city': 'San%20Salvador' } }, 'ses_sv_1', { accion: 'imagen', ahora: t0 + 3000 });

  const rep = await informeGeo(db, t0 + 4000);
  assert.equal(rep.enLinea, 2);
  assert.equal(rep.totalPaises, 2);
  assert.equal(rep.visitasGeoHoy, 2);
  assert.equal(rep.visitasGeoTotal, 2);
  assert.equal(rep.imagenesHoy, 1);
  assert.equal(rep.recientes.length, 3);
  assert.equal(rep.recientes[0].accion, 'imagen');
  assert.equal(rep.recientes[0].ciudad, 'San Salvador');

  // Tras 6 minutos sin actividad, enLinea vuelve a 0 pero el histórico se conserva
  const despues = await informeGeo(db, t0 + 6 * 60 * 1000);
  assert.equal(despues.enLinea, 0);
  assert.equal(despues.totalPaises, 2);
  assert.equal(despues.visitasGeoTotal, 2);
});

test('Eliminar una clave desde el panel admin revoca pases sin activar y pases ya activos', async () => {
  const db = memoria();

  // Caso 1: clave sin activar eliminada -> nunca puede activarse
  const sinActivar = await gestionar(db, {
    accion: 'registrar',
    operacion: randomUUID(),
    deviceId: '4512',
    cliente: 'Cliente Prueba 1',
    tipo: 'semanal',
    metodo: 'Efectivo',
  });
  await gestionar(db, { accion: 'eliminar', id: sinActivar.venta.id });
  const lista1 = await gestionar(db, { accion: 'ventas' });
  assert.equal(lista1.ventas.length, 0);
  await assert.rejects(activar(db, '4512', sinActivar.clave), { codigo: 'pase_pausado' });

  // Caso 2: clave ya activa eliminada -> deja de verificar inmediatamente y sale de ventas
  const activa = await gestionar(db, {
    accion: 'registrar',
    operacion: randomUUID(),
    deviceId: '7788',
    cliente: 'Cliente Prueba 2',
    tipo: 'mensual',
    metodo: 'Transferencia',
  });
  await activar(db, '7788', activa.clave);
  assert.equal((await verificar(db, '7788', activa.clave)).tipo, 'mensual');
  await gestionar(db, { accion: 'eliminar', id: activa.venta.id });
  const lista2 = await gestionar(db, { accion: 'ventas' });
  assert.equal(lista2.ventas.length, 0);
  await assert.rejects(verificar(db, '7788', activa.clave), { codigo: 'pase_invalido' });
});

test('administrador tolera espacios accidentales en Vercel y respalda con ADMIN_TOKEN si falta LUMINA_ADMIN_TOKEN', async () => {
  const { administrador, coincide } = await import('../lib/gestion.js');
  const clave = 'ClaveSuperSegura_LuminaAdmin_2026_OK';
  assert.equal(coincide(clave, `  ${clave}\n`), true);
  assert.equal(administrador(clave, { LUMINA_ADMIN_TOKEN: ` ${clave} ` }), true);
  assert.equal(administrador(clave, { ADMIN_TOKEN: clave }), true);
  assert.equal(administrador(clave, { LUMINA_ADMIN_TOKEN: clave, LUMINA_STATS_TOKEN: clave }), false);
  assert.equal(administrador('corta', { LUMINA_ADMIN_TOKEN: 'corta' }), false);
});


test('reiniciar borra registros del panel y conserva cuentas de usuario', async () => {
  const db = memoria();
  const { gestionar } = await import('../lib/gestion.js');
  await db.runTransaction(async t => {
    t.set(db.collection('crm_ventas').doc('v1'), { cliente: 'Prueba', clave: 'LP7-TEST-1234', creadoEn: 1 });
    t.set(db.collection('visitas_diarias').doc('2026-12-27'), { uso41: { consultas: 5 } });
    t.set(db.collection('geo_v4').doc('online_1'), { pais: 'SV', vistoEn: 1 });
    t.set(db.collection('altas_v4').doc('trafico41'), { lista: [] });
    t.set(db.collection('saldos_v4').doc('gastos44_2026-12'), { monto: 5 });
    t.set(db.collection('saldos_v4').doc('usuario_real'), { creditos: 5 });
  });
  await assert.rejects(() => gestionar(db, { accion: 'reiniciar', confirmar: 'NO' }), { status: 400 });
  const res = await gestionar(db, { accion: 'reiniciar', confirmar: 'REINICIAR' });
  assert.equal(res.reiniciado, true);
  assert.equal(res.borrados, 5);
  assert.equal((await db.collection('crm_ventas').doc('v1').get()).exists, false);
  assert.equal((await db.collection('visitas_diarias').doc('2026-12-27').get()).exists, false);
  assert.equal((await db.collection('geo_v4').doc('online_1').get()).exists, false);
  assert.equal((await db.collection('altas_v4').doc('trafico41').get()).exists, false);
  assert.equal((await db.collection('saldos_v4').doc('gastos44_2026-12').get()).exists, false);
  assert.equal((await db.collection('saldos_v4').doc('usuario_real').get()).exists, true);
});

test('limpiar_usuarios vacia la vista de usuarios sin tocar claves ni ventas', async () => {
  const db = memoria();
  const { gestionar, usuarios } = await import('../lib/gestion.js');
  await db.runTransaction(async t => {
    t.set(db.collection('saldos_v4').doc('recientes43'), { ids: ['u1'] });
    t.set(db.collection('saldos_v4').doc('directorio43_1234'), { posiciones: { ABCDEF123456: 'u1' } });
    t.set(db.collection('crm_ventas').doc('v_keep'), { cliente: 'Cliente Real', clave: 'LP30-KEEP-9999', creadoEn: 1 });
    t.set(db.collection('emisiones_v4').doc('LP30-KEEP-9999'), { tipo: 'mensual' });
  });
  await assert.rejects(() => gestionar(db, { accion: 'limpiar_usuarios', confirmar: 'NO' }), { status: 400 });
  const res = await gestionar(db, { accion: 'limpiar_usuarios', confirmar: 'LIMPIAR' });
  assert.equal(res.limpiados, true);
  assert.equal(res.borrados, 2);
  const lista = await usuarios(db, { deviceId: '', pagina: 0 });
  assert.equal(lista.usuarios.length, 0);
  assert.equal((await db.collection('crm_ventas').doc('v_keep').get()).exists, true);
  assert.equal((await db.collection('emisiones_v4').doc('LP30-KEEP-9999').get()).exists, true);
});
