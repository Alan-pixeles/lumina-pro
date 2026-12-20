import { randomBytes, createHash, createHmac } from 'node:crypto';
import { incidencia, Problema } from './db.js';

const COOKIE = 'lumina_sesion_v4';
const MAX_AMIGOS = 3;
const INICIALES = 5;
const token = () => randomBytes(32).toString('hex');
const hash = v => createHash('sha256').update(v).digest('hex');
const sinSesion = () => new Problema(401, 'Vuelve a abrir Lumina para actualizar tu sesión.', 'sesion');
const estado = ({ saldo, total, enlace, deviceId }) => ({ saldo, total, enlace, deviceId });

export function idSesion(req) {
  const cookie = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(COOKIE + '='));
  const valor = cookie?.slice(COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(valor || '') ? hash(valor) : null;
}

export function red(req) {
  const raw = req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress;
  const secreto = process.env.IP_SECRET || process.env.LICENCIA_SECRET;
  if (!secreto) throw incidencia('sesion_config');
  if (!raw) throw new Problema(503, 'No se pudo verificar la sesión.');
  return createHmac('sha256', secreto).update(String(raw).split(',')[0].trim()).digest('hex');
}

export async function sincronizar(db, req, res, body, ahora = Date.now()) {
  const id = idSesion(req);
  const cuentas = db.collection('saldos_v4');
  if (id) {
    const actual = (await cuentas.doc(id).get()).data();
    if (actual) return estado(actual);
  }
  const deviceId = String(body.miId || '');
  if (!/^\d{4}$/.test(deviceId)) throw new Problema(400, 'ID inválido.');
  const huella = red(req);
  const secreto = token();
  const cuenta = cuentas.doc(hash(secreto));
  const enlace = randomBytes(12).toString('hex');
  const links = db.collection('invitaciones_v4');
  const cupo = db.collection('altas_v4').doc(huella);
  const dia = Math.floor(ahora / 86400000);
  const nuevo = await db.runTransaction(async t => {
    const uso = (await t.get(cupo)).data();
    const altas = uso?.dia === dia ? uso.altas : 0;
    const limite = Number(process.env.LUMINA_ALTAS_POR_RED || 5);
    // Si muchos navegadores comparten red, los pases de pago siguen funcionando.
    let saldo = altas < limite ? INICIALES : 0;
    let total = 0;
    const alias = links.doc(deviceId);
    const previo = (await t.get(alias)).exists;
    if (!previo && Number.isInteger(body.saldoAnterior) && body.saldoAnterior >= 0) {
      // Importación única de 3.5 limitada por los regalos ya verificados en Firestore.
      const antes = (await t.get(db.collection('ref_contadores').doc(deviceId))).data();
      total = Math.max(0, Math.min(MAX_AMIGOS, Number(antes?.total) || 0));
      const usados = Math.min(total, Math.max(0, Number(antes?.reclamados) || 0));
      saldo = Math.min(body.saldoAnterior, saldo + 2 * usados) + 2 * (total - usados);
    }
    const datos = { deviceId, enlace, saldo, huella, total, consultas: 0, creadoEn: ahora };
    t.set(cupo, { dia, altas: altas + 1 });
    t.create(cuenta, datos);
    t.create(links.doc(enlace), { cuenta: cuenta.id });
    if (!previo) t.create(alias, { cuenta: cuenta.id });
    return estado(datos);
  });
  const seguro = process.env.VERCEL || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', COOKIE + '=' + secreto + '; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax' + seguro);
  return nuevo;
}

// La reserva exclusiva expira incluso si se apaga la función. Solo se cobra al confirmar.
export async function reservar(db, id, deviceId, pagado, ahora = Date.now()) {
  if (!id) throw sinSesion();
  const ref = db.collection('saldos_v4').doc(id);
  const operacion = token();
  await db.runTransaction(async t => {
    const datos = (await t.get(ref)).data();
    if (!datos || datos.deviceId !== deviceId) throw sinSesion();
    if (datos.reserva?.hasta > ahora) throw new Problema(409, 'Hay una respuesta en curso. Espera un momento.');
    if (!pagado && !(datos.saldo > 0)) throw new Problema(402, 'Se terminaron tus créditos.', 'sin_creditos');
    t.update(ref, { reserva: { operacion, hasta: ahora + 90000, coste: pagado ? 0 : 1 } });
  });
  return { ref, operacion };
}

async function premiar(db, t, cuenta, datos, invitacion, huella) {
  if (datos.consultas || typeof invitacion !== 'string' || !/^(?:[a-f0-9]{24}|\d{4})$/.test(invitacion || '')) return;
  const link = (await t.get(db.collection('invitaciones_v4').doc(invitacion))).data();
  if (!link || link.cuenta === cuenta.id) return;
  const amigo = db.collection('saldos_v4').doc(link.cuenta);
  const redUsada = db.collection('redes_referidos_v4').doc(huella);
  const remitente = (await t.get(amigo)).data();
  if (!remitente || remitente.huella === huella || remitente.huella === datos.huella ||
      remitente.total >= MAX_AMIGOS || (await t.get(redUsada)).exists) return;
  t.create(redUsada, { registradoEn: Date.now() });
  t.update(amigo, { saldo: remitente.saldo + 2, total: remitente.total + 1 });
}

export async function finalizar(db, { ref, operacion }, exito, invitacion, huella) {
  return db.runTransaction(async t => {
    const datos = (await t.get(ref)).data();
    if (datos?.reserva?.operacion !== operacion) throw new Problema(409, 'Esta consulta ya se cerró.');
    if (exito) await premiar(db, t, ref, datos, invitacion, huella);
    const saldo = datos.saldo - (exito ? datos.reserva.coste : 0);
    t.update(ref, { saldo, consultas: datos.consultas + Number(exito), reserva: null });
    return saldo;
  });
}
