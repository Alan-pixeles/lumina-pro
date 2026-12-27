import {
  CREDITOS_INICIALES,
  CREDITOS_POR_REFERIDO,
  MAX_REFERIDOS,
  aplicarCabecerasSeguridad,
  esClientIdValido,
  esDeviceIdValido,
  huellaDeRed,
  leerBody,
  obtenerDb,
  obtenerFieldValue,
} from '../lib/servidor.js';

export default async function handler(req, res) {
  aplicarCabecerasSeguridad(res);

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const body = leerBody(req);
  if (!body) {
    return res.status(400).json({ error: 'JSON inválido' });
  }

  const { action, miId, refId, clientId } = body;
  const miIdTexto = String(miId || '').trim();
  const clientIdTexto = String(clientId || '').trim();
  const tieneClientId = esClientIdValido(clientIdTexto);

  if (!esDeviceIdValido(miIdTexto)) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  try {
    const db = obtenerDb();
    const FieldValue = obtenerFieldValue();
    const huella = huellaDeRed(req);

    const dispRef = db.collection('ref_dispositivos').doc(miIdTexto);
    const dispData = { huella, actualizadoEn: FieldValue.serverTimestamp() };
    if (tieneClientId) {
      // Solo enlaza clientId si aún no tenía dueño (evita secuestrar el deviceId de otro usuario)
      await db.runTransaction(async (t) => {
        const snap = await t.get(dispRef);
        const previo = snap.exists ? snap.data() || {} : {};
        if (!previo.clientId) {
          dispData.clientId = clientIdTexto;
        }
        t.set(dispRef, dispData, { merge: true });
      });
    } else {
      await dispRef.set(dispData, { merge: true });
    }

    if (action === 'sincronizar') {
      const contRef = db.collection('ref_contadores').doc(miIdTexto);
      const clienteKey = tieneClientId ? `c_${clientIdTexto}` : `d_${miIdTexto}`;
      const cuotaRef = db.collection('cuotas_gratis_clientes').doc(clienteKey);

      const resultado = await db.runTransaction(async (t) => {
        const [snap, cuotaSnap, dispSnap] = await Promise.all([
          t.get(contRef),
          t.get(cuotaRef),
          t.get(dispRef),
        ]);

        const datos = snap.exists ? snap.data() || {} : {};
        const datosDisp = dispSnap.exists ? dispSnap.data() || {} : {};
        const esPropietario = !datosDisp.clientId || !tieneClientId || datosDisp.clientId === clientIdTexto;

        const total = esPropietario ? Math.min(datos.total || 0, MAX_REFERIDOS) : 0;
        const reclamados = esPropietario ? datos.reclamados || 0 : 0;
        const nuevos = Math.max(total - reclamados, 0);

        if (esPropietario && nuevos > 0) {
          t.set(contRef, { reclamados: reclamados + nuevos }, { merge: true });
        }

        const usados = cuotaSnap.exists ? Number(cuotaSnap.data()?.usados || 0) : 0;
        const limite = CREDITOS_INICIALES + total * CREDITOS_POR_REFERIDO;
        const creditosRestantes = Math.max(0, limite - usados);

        return { total, nuevos, creditosRestantes };
      });

      return res.status(200).json(resultado);
    }

    if (action === 'registrar') {
      const idInvitacion = String(refId || '').trim();

      if (!esDeviceIdValido(idInvitacion)) {
        return res.status(400).json({ error: 'ID de invitación inválido' });
      }
      if (idInvitacion === miIdTexto) {
        return res.status(200).json({ ok: false, motivo: 'autorreferido' });
      }

      const regKey = tieneClientId ? `c_${clientIdTexto}` : miIdTexto;

      const resultado = await db.runTransaction(async (t) => {
        const regRef = db.collection('ref_registros').doc(regKey);
        const regLegacyRef = db.collection('ref_registros').doc(miIdTexto);
        const invitorRef = db.collection('ref_dispositivos').doc(idInvitacion);
        const contRef = db.collection('ref_contadores').doc(idInvitacion);
        const redRef = db.collection('ref_redes').doc(huella);

        // Todas las lecturas van antes de las escrituras.
        const [regSnap, regLegacySnap, invitorSnap, contSnap, redSnap] = await Promise.all([
          t.get(regRef),
          regKey === miIdTexto ? Promise.resolve(null) : t.get(regLegacyRef),
          t.get(invitorRef),
          t.get(contRef),
          t.get(redRef),
        ]);

        if (regSnap.exists || (regLegacySnap && regLegacySnap.exists)) {
          return { ok: false, motivo: 'ya_registrado' };
        }
        if (!invitorSnap.exists) return { ok: false, motivo: 'referidor_desconocido' };
        if (invitorSnap.data().huella === huella) return { ok: false, motivo: 'misma_red' };
        if (redSnap.exists) return { ok: false, motivo: 'red_usada' };

        const total = contSnap.exists ? contSnap.data().total || 0 : 0;
        if (total >= MAX_REFERIDOS) return { ok: false, motivo: 'maximo' };

        t.set(regRef, {
          referidoPor: idInvitacion,
          deviceId: miIdTexto,
          clientId: tieneClientId ? clientIdTexto : null,
          creadoEn: FieldValue.serverTimestamp(),
        });
        t.set(redRef, {
          deviceId: miIdTexto,
          clientId: tieneClientId ? clientIdTexto : null,
          creadoEn: FieldValue.serverTimestamp(),
        });
        t.set(contRef, { total: total + 1 }, { merge: true });

        return { ok: true };
      });

      return res.status(200).json(resultado);
    }

    return res.status(400).json({ error: 'Acción inválida' });
  } catch (e) {
    console.error('referidos error:', e);
    return res.status(500).json({ error: 'Servicio de referidos no disponible' });
  }
}