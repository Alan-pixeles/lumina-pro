import admin from 'firebase-admin';

const ID_VALIDO = /^\d{4}$/;
const ZONA = 'America/El_Salvador';

let db;

function obtenerDb() {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
    });
  }
  if (!db) db = admin.firestore();
  return db;
}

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

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-token');

  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const db = obtenerDb();

    if (req.method === 'POST') return await registrarVisita(req, res, db);
    if (req.method === 'GET') return await resumenVisitas(req, res, db);

    return res.status(405).json({ error: 'Método no permitido' });
  } catch (error) {
    console.error('Error en visitas:', error);
    return res.status(500).json({ error: 'Servicio de visitas no disponible' });
  }
}

async function registrarVisita(req, res, db) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const fecha = fechaDias(0);
  const deviceId = typeof body.deviceId === 'string' && ID_VALIDO.test(body.deviceId)
    ? body.deviceId
    : null;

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
        visitas: admin.firestore.FieldValue.increment(1),
        unicos: admin.firestore.FieldValue.increment(esNuevo ? 1 : 0),
      },
      { merge: true }
    );
  });

  return res.status(200).json({ ok: true });
}

async function resumenVisitas(req, res, db) {
  const token = req.headers['x-admin-token'];
  if (!token || token !== process.env.ADMIN_TOKEN) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  const snap = await db.collection('visitas_diarias').get();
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
  });
}