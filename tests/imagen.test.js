import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { memoria } from './dobles.js';
import { crearHandler } from '../api/imagen.js';
import { validarClave, validarClaveDetalle } from '../lib/licencias.js';
import { activar, controlPase, emitir, verificar } from '../lib/pases.js';
import { sincronizar } from '../lib/saldo.js';
import {
  BIENVENIDA_POR_HORARIO,
  elegirSinRepetir,
  obtenerFranjaHoraria,
} from '../assets/bienvenida.js';

const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ADMIN = 'admin_token_super_seguro_1234567890';
const SECRET = 'licencia_secret_super_segura_1234567890';

process.env.LICENCIA_SECRET = SECRET;
process.env.IP_SECRET = 'ip_secret_super_seguro_1234567890';
process.env.ADMIN_TOKEN = ADMIN;

function generarClaveV2(tipo, deviceId, nonce = 'ABCD') {
  const prefijo = tipo === 'mensual' ? 'LP30' : 'LP7';
  const mac = crypto
    .createHmac('sha256', SECRET)
    .update(`${tipo}:${deviceId}:${nonce}`)
    .digest();
  let cuerpo = '';
  for (let i = 0; i < 8; i++) cuerpo += ALFABETO[mac[i] % ALFABETO.length];
  return `${prefijo}-${nonce}-${cuerpo.slice(0, 4)}-${cuerpo.slice(4)}`;
}

function respuestaMock() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(data) { this.body = data; return this; },
  };
}

async function abrirSesion(db, ip, deviceId = '4821', instalacion = crypto.randomUUID()) {
  const req = { headers: { 'x-forwarded-for': ip } };
  let cookie = '';
  const res = {
    setHeader(k, v) {
      if (k === 'Set-Cookie') cookie = v.split(';')[0];
    },
  };
  const estado = await sincronizar(db, req, res, { miId: deviceId, instalacion });
  return { ...estado, cookie, ip };
}

test('Compatibilidad con claves v2 renovables (LP7/LP30-NNNN-XXXX-XXXX) y revocación', async () => {
  const db = memoria();
  const claveV2 = generarClaveV2('mensual', '4821', 'K9M2');
  assert.equal(validarClave('4821', claveV2), 'mensual');
  assert.equal(validarClave('9999', claveV2), null);
  const detalle = validarClaveDetalle('4821', claveV2.toLowerCase().replaceAll('-', ''));
  assert.equal(detalle.version, 2);
  assert.equal(detalle.claveCanonica, claveV2);

  const act = await activar(db, '4821', claveV2, 1000);
  assert.equal(act.ok, true);
  assert.equal(act.tipo, 'mensual');
  assert.equal(act.clave, claveV2);

  const ver = await verificar(db, '4821', claveV2, 2000);
  assert.equal(ver.tipo, 'mensual');

  // Si fue revocada en Firestore, verificar debe rechazarla
  await db.runTransaction(async (t) => {
    t.set(db.collection('licencias_activadas').doc(claveV2), { revocada: true }, { merge: true });
  });
  await assert.rejects(verificar(db, '4821', claveV2, 2000), { codigo: 'pase_invalido' });
});

test('GET /api/imagen protege diagnóstico con ADMIN_TOKEN / LUMINA_ADMIN_TOKEN', async () => {
  const env = {
    ADMIN_TOKEN: ADMIN,
    LUMINA_ADMIN_TOKEN: 'lumina_admin_token_super_seguro_9999',
    CLOUDFLARE_ACCOUNT_ID: 'acc_test',
    CLOUDFLARE_API_TOKEN: 'tok_test',
  };
  const handler = crearHandler({ env });

  const r1 = respuestaMock();
  await handler({ method: 'GET', headers: {} }, r1);
  assert.equal(r1.statusCode, 401);

  const r2 = respuestaMock();
  await handler({ method: 'GET', headers: { 'x-admin-token': ADMIN } }, r2);
  assert.equal(r2.statusCode, 200);
  assert.equal(r2.body.configurado, true);
  assert.equal(r2.body.limites.semanalDiario, 5);
  assert.equal(r2.body.limites.mensualDiario, 10);

  const r3 = respuestaMock();
  await handler({ method: 'GET', headers: { 'x-lumina-admin': env.LUMINA_ADMIN_TOKEN } }, r3);
  assert.equal(r3.statusCode, 200);
});

test('POST /api/imagen controla cuota gratis (1 prueba, 2/red), reembolso ante fallo y sesión requerida', async () => {
  const db = memoria();
  const env = {
    CLOUDFLARE_ACCOUNT_ID: 'acc_123',
    CLOUDFLARE_API_TOKEN: 'tok_123',
    GEMINI_API_KEY: '',
  };

  let fallarCF = false;
  let ultimoPayloadCF = null;
  const mockFetch = async (_url, opts) => {
    ultimoPayloadCF = JSON.parse(opts.body);
    if (fallarCF) return new Response(JSON.stringify({ success: false }), { status: 500 });
    return new Response(JSON.stringify({ success: true, result: { image: 'ZmFrZV9qcGc=' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const handler = crearHandler({ obtenerDb: async () => db, solicitar: mockFetch, env });

  // Sin sesión -> 401
  const sinSesion = respuestaMock();
  await handler({ method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1' }, body: { deviceId: '4821', prompt: 'un gato' } }, sinSesion);
  assert.equal(sinSesion.statusCode, 401);

  const u1 = await abrirSesion(db, '10.0.0.1', '4821');

  // Estado inicial: 1 imagen de prueba
  const st1 = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': u1.ip, cookie: u1.cookie },
    body: { accion: 'estado', deviceId: u1.deviceId },
  }, st1);
  assert.equal(st1.statusCode, 200);
  assert.equal(st1.body.imagenesRestantes, 1);

  // Si Cloudflare falla, se devuelve la cuota automáticamente
  fallarCF = true;
  const errRes = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': u1.ip, cookie: u1.cookie },
    body: { deviceId: u1.deviceId, prompt: 'Un volcán al atardecer', estilo: 'realista' },
  }, errRes);
  assert.equal(errRes.statusCode, 502);

  const stPostErr = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': u1.ip, cookie: u1.cookie },
    body: { accion: 'estado', deviceId: u1.deviceId },
  }, stPostErr);
  assert.equal(stPostErr.body.imagenesRestantes, 1);

  // Generación exitosa consume la 1 prueba gratis
  fallarCF = false;
  const ok1 = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': u1.ip, cookie: u1.cookie },
    body: { deviceId: u1.deviceId, prompt: 'Un volcán al atardecer', estilo: 'cine' },
  }, ok1);
  assert.equal(ok1.statusCode, 200);
  assert.equal(ok1.body.ok, true);
  assert.deepEqual(Object.keys(ultimoPayloadCF).sort(), ['prompt', 'steps']);
  assert.equal(ok1.body.imageUrl, 'data:image/jpeg;base64,ZmFrZV9qcGc=');
  assert.equal(ok1.body.imagenesRestantes, 0);

  // Segunda generación del mismo usuario -> 402 sin_imagenes
  const ok2 = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': u1.ip, cookie: u1.cookie },
    body: { deviceId: u1.deviceId, prompt: 'Otro paisaje' },
  }, ok2);
  assert.equal(ok2.statusCode, 402);
  assert.equal(ok2.body.codigo, 'sin_imagenes');

  // Segundo navegador misma IP consume la 2da de red, y tercero queda bloqueado por red
  const u2 = await abrirSesion(db, '10.0.0.1', '4822');
  const rU2 = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': u2.ip, cookie: u2.cookie },
    body: { deviceId: u2.deviceId, prompt: 'Logo moderno' },
  }, rU2);
  assert.equal(rU2.statusCode, 200);

  const u3 = await abrirSesion(db, '10.0.0.1', '4823');
  const rU3 = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': u3.ip, cookie: u3.cookie },
    body: { deviceId: u3.deviceId, prompt: 'Logo moderno 2' },
  }, rU3);
  assert.equal(rU3.statusCode, 402);
  assert.equal(rU3.body.codigo, 'sin_imagenes');
});

test('POST /api/imagen respeta pases Semanal (5/día), Mensual VIP (10/día) y pausas', async () => {
  const db = memoria();
  let ahora = Date.parse('2026-12-27T18:00:00Z');
  const env = { CLOUDFLARE_ACCOUNT_ID: 'acc_123', CLOUDFLARE_API_TOKEN: 'tok_123' };
  const mockFetch = async () =>
    new Response(JSON.stringify({ success: true, result: { image: 'aW1n' } }), { status: 200 });
  const handler = crearHandler({ obtenerDb: async () => db, solicitar: mockFetch, reloj: () => ahora, env });

  const user = await abrirSesion(db, '10.0.0.9', '7744');
  const emision = await emitir(db, '7744', 'semanal');
  await activar(db, '7744', emision.clave, ahora);

  // Estado con pase semanal: 5 imágenes hoy
  const st = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': user.ip, cookie: user.cookie },
    body: { accion: 'estado', deviceId: '7744', clave: emision.clave },
  }, st);
  assert.equal(st.statusCode, 200);
  assert.equal(st.body.limite, 5);
  assert.equal(st.body.imagenesRestantes, 5);

  // 3 seguidas OK, 4ta dentro del mismo minuto -> 429 limite_velocidad
  for (let i = 0; i < 3; i++) {
    const res = respuestaMock();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': user.ip, cookie: user.cookie },
      body: { deviceId: '7744', clave: emision.clave, prompt: `Escena ${i}` },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.imagenesRestantes, 4 - i);
  }
  const rapida = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': user.ip, cookie: user.cookie },
    body: { deviceId: '7744', clave: emision.clave, prompt: 'Muy rápida' },
  }, rapida);
  assert.equal(rapida.statusCode, 429);
  assert.equal(rapida.body.codigo, 'limite_velocidad');

  // Pasa 61s: puede generar las 2 restantes, la 6ta del día da 429 limite_imagenes
  ahora += 61000;
  for (let i = 0; i < 2; i++) {
    const res = respuestaMock();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': user.ip, cookie: user.cookie },
      body: { deviceId: '7744', clave: emision.clave, prompt: `Escena extra ${i}` },
    }, res);
    assert.equal(res.statusCode, 200);
  }
  const tope = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': user.ip, cookie: user.cookie },
    body: { deviceId: '7744', clave: emision.clave, prompt: 'Sexta del día' },
  }, tope);
  assert.equal(tope.statusCode, 429);
  assert.equal(tope.body.codigo, 'limite_imagenes');

  // Si el pase se pausa -> 403 pase_pausado
  await db.runTransaction(async (t) => {
    t.set(controlPase(db, emision.clave), { pausa43: true });
  });
  const pausado = respuestaMock();
  await handler({
    method: 'POST',
    headers: { 'x-forwarded-for': user.ip, cookie: user.cookie },
    body: { accion: 'estado', deviceId: '7744', clave: emision.clave },
  }, pausado);
  assert.equal(pausado.statusCode, 403);
  assert.equal(pausado.body.codigo, 'pase_pausado');
});

test('Saludos dinámicos por franja horaria y rotación sin repetir', () => {
  assert.equal(obtenerFranjaHoraria(2), 'madrugada');
  assert.equal(obtenerFranjaHoraria(9), 'manana');
  assert.equal(obtenerFranjaHoraria(15), 'tarde');
  assert.equal(obtenerFranjaHoraria(22), 'noche');

  for (const franja of ['madrugada', 'manana', 'tarde', 'noche']) {
    const lista = BIENVENIDA_POR_HORARIO[franja];
    assert.ok(lista.length >= 5);
    const primera = lista[0].join('');
    for (let i = 0; i < 20; i++) {
      const elegida = elegirSinRepetir(lista, primera);
      assert.notEqual(elegida.join(''), primera);
    }
  }
});

test('Detección automática de archivos PDF/Word/Excel, plantillas diarias e indicaciones humanas', async () => {
  const { indicaciones } = await import('../lib/conversar.js');
  const { plantillas, plantillasExtra, atajosDiarios, componer } = await import('../assets/plantillas.js');

  // Validar que las 3 plantillas originales siguen intactas y las nuevas funcionan
  assert.equal(plantillas.length, 3);
  assert.equal(plantillasExtra.length, 3);
  assert.deepEqual(Object.keys(atajosDiarios).sort(), ['estudio', 'negocio', 'trabajo']);
  for (const g of plantillasExtra) {
    assert.ok(componer(g, g.ejemplo, g.opciones[0]).includes(g.ejemplo));
  }

  // Indicaciones humanas y creación nativa de archivos (sin filtrar PDF a modo responder)
  const docInst = indicaciones({ rol: 'general', history: [{ role: 'user', text: 'Créame un PDF de cotización' }] }, 'Créame un PDF de cotización').join(' ');
  assert.match(docInst, /NUNCA digas que no puedes crear archivos/);
  assert.match(docInst, /muletillas artificiales/);

  const respInst = indicaciones({ rol: 'general', modo: 'responder', history: [{ role: 'user', text: '{}' }] }, 'Haz un PDF').join(' ');
  assert.doesNotMatch(respInst, /PDF/);
});

test('Lenguajes de código (logos/extensiones) y presupuesto completo para código', async () => {
  const { infoLenguaje } = await import('../assets/codigo.js');
  const { salidaAdaptada } = await import('../lib/contexto.js');

  assert.equal(infoLenguaje('html').nombre, 'HTML5');
  assert.equal(infoLenguaje('py').nombre, 'Python');
  assert.equal(infoLenguaje('js').ext, 'js');
  assert.equal(infoLenguaje('c++').nombre, 'C++');
  assert.equal(infoLenguaje('sql').modo, 'sql');
  // Cualquier lenguaje nuevo o raro recibe etiqueta, color y extensión automática
  const raro = infoLenguaje('zig');
  assert.equal(raro.nombre, 'ZIG');
  assert.equal(raro.ext, 'zig');
  assert.ok(raro.color.startsWith('#'));

  // Peticiones de código siempre reciben el presupuesto completo del plan
  const reqCode = { rol: 'general', history: [{ role: 'user', text: 'Hazme una página html con animación css' }] };
  assert.equal(salidaAdaptada(reqCode, 'gratis'), 2400);
  assert.equal(salidaAdaptada(reqCode, 'semanal'), 4096);
  assert.equal(salidaAdaptada(reqCode, 'mensual'), 8192);
});
