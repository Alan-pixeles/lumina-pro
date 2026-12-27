import { proteger } from '../lib/piloto.js';
import { database as obtenerDb, bodyOf } from '../lib/db.js';
import { sesionCuenta } from '../lib/cuentas.js';
import { administrador, coincide } from '../lib/gestion.js';
import { idSesion } from '../lib/saldo.js';
import { registrarGeo, informeGeo } from '../lib/geo.js';

const ZONA = 'America/El_Salvador';

// Fecha YYYY-MM-DD en zona de El Salvador, con desplazamiento de días hacia atrás
function fechaDias(atras = 0) {
  const d = new Date(Date.now() - atras * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-token, x-lumina-admin');

  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const db = await obtenerDb();

    if (req.method === 'POST') return await registrarVisita(req, res, db);
    if (req.method === 'GET') return await resumenVisitas(req, res, db);

    return res.status(405).json({ error: 'Método no permitido' });
  } catch (error) {
    console.error('Visitas', error.name);
    return res.status(500).json({ error: 'Servicio de visitas no disponible' });
  }
}

async function registrarVisita(req, res, db) {
  const s = await sesionCuenta(db, req);
  const deviceId = s?.saldoId || idSesion(req);
  if (!deviceId || !(await db.collection('saldos_v4').doc(deviceId).get()).exists) {
    return res.status(401).json({ error: 'Sesión requerida' });
  }

  let body = {};
  try { body = bodyOf(req); } catch { body = {}; }
  const heartbeat = body?.heartbeat === true;
  const accion = typeof body?.accion === 'string' ? body.accion : 'visita';

  if (!heartbeat) {
    const fecha = fechaDias(0);
    const diaRef = db.collection('visitas_diarias').doc(fecha);
    const visitanteRef = deviceId
      ? db.collection('visitas_visitantes').doc(`${fecha}_${deviceId}`)
      : null;

    await db.runTransaction(async (t) => {
      let esNuevo = false;

      if (visitanteRef) {
        const snap = await t.get(visitanteRef);
        esNuevo = !snap.exists;
        if (esNuevo) {
          t.set(visitanteRef, { fecha, deviceId, creadoEn: Date.now() });
        }
      }

      t.set(
        diaRef,
        {
          fecha,
          visitas: db.increment(1),
          unicos: db.increment(esNuevo ? 1 : 0),
        },
        { merge: true }
      );
    });
  }

  await registrarGeo(db, req, deviceId, { accion, heartbeat }).catch(() => {});

  return res.status(200).json({ ok: true });
}

async function resumenVisitas(req, res, db) {
  const token = req.headers['x-admin-token'] || req.headers['x-lumina-admin'];
  if (!coincide(token, process.env.ADMIN_TOKEN) && !administrador(token)) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  const [snap, geo] = await Promise.all([
    db.collection('visitas_diarias').get(),
    informeGeo(db).catch(() => null),
  ]);
  const mapa = {};
  let total = { visitas: 0, unicos: 0 };

  snap.docs.forEach((doc) => {
    const datos = doc.data();
    const visitas = datos.visitas || 0;
    const unicos = datos.unicos || 0;
    mapa[doc.id] = { fecha: doc.id, visitas, unicos };
    total.visitas += visitas;
    total.unicos += unicos;
  });

  // Serie continua de los últimos 30 días, incluidos los días sin visitas
  const serie = [];
  for (let i = 29; i >= 0; i--) {
    const f = fechaDias(i);
    serie.push(mapa[f] || { fecha: f, visitas: 0, unicos: 0 });
  }

  const sumar = (lista) =>
    lista.reduce(
      (acc, d) => ({ visitas: acc.visitas + d.visitas, unicos: acc.unicos + d.unicos }),
      { visitas: 0, unicos: 0 }
    );

  return res.status(200).json({
    ok: true,
    hoy: serie[29],
    semana: sumar(serie.slice(-7)),
    mes: sumar(serie),
    total,
    dias: serie,
    geo,
  });
}

export default proteger(handler);
