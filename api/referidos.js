
import crypto from 'crypto';
import admin from 'firebase-admin';

const MAX_REFERIDOS = 3;
const ID_VALIDO = /^\d{4}$/;

function obtenerDb() {
  if (!admin.apps.length) {
    const cuenta = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    admin.initializeApp({ credential: admin.credential.cert(cuenta) });
  }
  return admin.firestore();
}

// Huella de la red: HMAC de la IP. No se guarda la IP real.
function huellaDeRed(req) {
  const xff = req.headers['x-forwarded-for'];
  const ip =
    (typeof xff === 'string' && xff.split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    'desconocida';
  return crypto.createHmac('sha256', process.env.IP_SECRET).update(ip).digest('hex');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'JSON inválido' });
    }
  }

  const { action, miId, refId } = body || {};
  const miIdTexto = String(miId || '');

  if (!ID_VALIDO.test(miIdTexto)) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  try {
    const db = obtenerDb();
    const FieldValue = admin.firestore.FieldValue;
    const huella = huellaDeRed(req);

    await db.collection('ref_dispositivos').doc(miIdTexto).set(
      { huella, actualizadoEn: FieldValue.serverTimestamp() },
      { merge: true }
    );

    if (action === 'sincronizar') {
      const contRef = db.collection('ref_contadores').doc(miIdTexto);

      const resultado = await db.runTransaction(async (t) => {
        const snap = await t.get(contRef);
        const datos = snap.exists ? snap.data() : {};
        const total = Math.min(datos.total || 0, MAX_REFERIDOS);
        const reclamados = datos.reclamados || 0;
        const nuevos = Math.max(total - reclamados, 0);

        if (nuevos > 0) {
          t.set(contRef, { reclamados: reclamados + nuevos }, { merge: true });
        }
        return { total, nuevos };
      });

      return res.status(200).json(resultado);
    }

    if (action === 'registrar') {
      const idInvitacion = String(refId || '');

      if (!ID_VALIDO.test(idInvitacion)) {
        return res.status(400).json({ error: 'ID de invitación inválido' });
      }
      if (idInvitacion === miIdTexto) {
        return res.status(200).json({ ok: false, motivo: 'autorreferido' });
      }

      const resultado = await db.runTransaction(async (t) => {
        const regRef = db.collection('ref_registros').doc(miIdTexto);
        const invitorRef = db.collection('ref_dispositivos').doc(idInvitacion);
        const contRef = db.collection('ref_contadores').doc(idInvitacion);
        const redRef = db.collection('ref_redes').doc(huella);

        // Todas las lecturas van antes de las escrituras.
        const regSnap = await t.get(regRef);
        const invitorSnap = await t.get(invitorRef);
        const contSnap = await t.get(contRef);
        const redSnap = await t.get(redRef);

        if (regSnap.exists) return { ok: false, motivo: 'ya_registrado' };
        if (!invitorSnap.exists) return { ok: false, motivo: 'referidor_desconocido' };
        if (invitorSnap.data().huella === huella) return { ok: false, motivo: 'misma_red' };
        if (redSnap.exists) return { ok: false, motivo: 'red_usada' };

        const total = contSnap.exists ? contSnap.data().total || 0 : 0;
        if (total >= MAX_REFERIDOS) return { ok: false, motivo: 'maximo' };

        t.set(regRef, {
          referidoPor: idInvitacion,
          creadoEn: FieldValue.serverTimestamp(),
        });
        t.set(redRef, {
          deviceId: miIdTexto,
          creadoEn: FieldValue.serverTimestamp(),
        });
        t.set(contRef, { total: total + 1 }, { merge: true });

        return { ok: true };
      });

      return res.status(200).json(resultado);
    }

    return res.status(400).json({ error: 'Acción inválida' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Servicio de referidos no disponible' });
  }
}