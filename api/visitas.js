import {
  aplicarCabecerasSeguridad,
  esClientIdValido,
  esDeviceIdValido,
  leerBody,
  obtenerDb,
  obtenerFieldValue,
  tokenAdminValido,
} from '../lib/servidor.js';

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

export default async function handler(req, res) {
  aplicarCabecerasSeguridad(res, { corsAdmin: true, metodos: 'GET, POST, OPTIONS' });

  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const db = obtenerDb();

    if (req.method === 'POST') return await registrarVisita(req, res, db);
    if (req.method === 'GET') return await resumenVisitas(req, res, db);

    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ error: 'Método no permitido' });
  } catch (error) {
    console.error('Error en visitas:', error);
    return res.status(500).json({ error: 'Servicio de visitas no disponible' });
  }
}

async function registrarVisita(req, res, db) {
  const body = leerBody(req);
  if (!body) {
    return res.status(400).json({ error: 'Solicitud inválida' });
  }

  const fecha = fechaDias(0);
  const clientId = String(body.clientId || '').trim();
  const deviceId = String(body.deviceId || '').trim();

  // Usa clientId (sin colisiones) si viene del frontend nuevo, o deviceId como respaldo
  const visitanteId = esClientIdValido(clientId)
    ? `c_${clientId}`
    : esDeviceIdValido(deviceId)
      ? deviceId
      : null;

  const FieldValue = obtenerFieldValue();
  const diaRef = db.collection('visitas_diarias').doc(fecha);
  const visitanteRef = visitanteId
    ? db.collection('visitas_visitantes').doc(`${fecha}_${visitanteId}`)
    : null;

  await db.runTransaction(async (t) => {
    let esNuevo = false;

    if (visitanteRef) {
      const snap = await t.get(visitanteRef);
      esNuevo = !snap.exists;
      if (esNuevo) {
        t.set(visitanteRef, {
          fecha,
          deviceId: esDeviceIdValido(deviceId) ? deviceId : null,
          clientId: esClientIdValido(clientId) ? clientId : null,
          creadoEn: Date.now(),
        });
      }
    }

    t.set(
      diaRef,
      {
        fecha,
        visitas: FieldValue.increment(1),
        unicos: FieldValue.increment(esNuevo ? 1 : 0),
      },
      { merge: true }
    );
  });

  return res.status(200).json({ ok: true });
}

async function resumenVisitas(req, res, db) {
  let autorizado = false;
  try {
    autorizado = tokenAdminValido(req.headers['x-admin-token']);
  } catch (err) {
    console.error('Error de configuración ADMIN_TOKEN:', err);
    return res.status(500).json({ error: 'Servicio no disponible' });
  }

  if (!autorizado) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  const snap = await db.collection('visitas_diarias').get();
  const mapa = {};
  const total = { visitas: 0, unicos: 0 };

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