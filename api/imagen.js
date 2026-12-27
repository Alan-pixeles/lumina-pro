// api/imagen.js
// Generación de imágenes con IA mediante Cloudflare Workers AI (FLUX.1 [schnell]).
// Integrado nativamente con las sesiones, cuentas, pases y seguridad de Lumina Pro 4.8.
// Control estricto de cuotas en servidor (Firestore):
// - Gratis (sin pase): 1 imagen de prueba total por instalación/sesión (y máx. 2 por red cada 7 días)
// - Pase Semanal: 5 imágenes por día
// - Pase Mensual VIP: 10 imágenes por día

import { LITE, fechaLocal } from '../assets/planes.js';
import { sesionCuenta } from '../lib/cuentas.js';
import { Problema, bodyOf, database, fallo } from '../lib/db.js';
import { administrador, coincide } from '../lib/gestion.js';
import { verificar } from '../lib/pases.js';
import { proteger } from '../lib/piloto.js';
import { idSesion, red } from '../lib/saldo.js';
import { registrarGeo } from '../lib/geo.js';

export const MODELO_FLUX = '@cf/black-forest-labs/flux-1-schnell';
const TIMEOUT_CLOUDFLARE = 35000;
const TIMEOUT_TRADUCCION = 5000;
const MAX_PROMPT_CHARS = 800;

export const LIMITE_GRATIS_CLIENTE = 1;
export const LIMITE_GRATIS_RED_SEMANA = 2;
const VENTANA_SEMANA_MS = 7 * 86400000;
export const LIMITES_DIARIOS_PASE = { semanal: 5, mensual: 10 };
const VENTANA_MINUTO_MS = 60000;
const MAX_POR_MINUTO = 3;

export const ESTILOS = {
  libre: '',
  realista: 'photorealistic, ultra detailed, natural lighting, sharp focus, 8k photography',
  cine: 'cinematic film still, dramatic lighting, rich colors, depth of field, movie scene',
  anime: 'high quality anime illustration, clean lineart, vibrant colors, studio anime art style',
  '3d': '3D render, Pixar style, soft studio lighting, smooth textures, octane render',
  logo: 'minimalist modern vector logo design, clean geometric shapes, centered composition, flat background, high contrast',
};

const ms = (v) => Number(v?.toMillis?.() ?? v) || 0;

function obtenerCredencialesCloudflare(env = process.env) {
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = String(env.CLOUDFLARE_API_TOKEN || '').trim();
  return { accountId, apiToken };
}

function obtenerPrimeraClaveGemini(env = process.env) {
  return (env.GEMINI_API_KEY || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)[0] || '';
}

async function fetchConTimeout(solicitar, url, opciones, limiteMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limiteMs);
  try {
    return await solicitar(url, { ...opciones, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Traduce/enriquece brevemente el prompt del usuario al inglés para mejores resultados en FLUX.
// Envía la clave por cabecera x-goog-api-key (nunca en la URL) y respalda al instante si falla.
export async function mejorarPromptParaFlux(promptUsuario, estiloKey, solicitar = fetch, env = process.env) {
  const sufijoEstilo = ESTILOS[estiloKey] || '';
  const respaldo = sufijoEstilo ? `${promptUsuario}, ${sufijoEstilo}` : promptUsuario;
  const geminiKey = obtenerPrimeraClaveGemini(env);
  if (!geminiKey) return respaldo;

  try {
    const instruccion =
      'Convert the user image description into a concise, vivid English prompt optimized for FLUX image generation (max 70 words). Return ONLY the final English prompt without quotes, labels, or explanations.';
    const textoEntrada = sufijoEstilo
      ? `Description: ${promptUsuario}\nRequested style: ${sufijoEstilo}`
      : `Description: ${promptUsuario}`;

    const r = await fetchConTimeout(
      solicitar,
      `https://generativelanguage.googleapis.com/v1beta/models/${LITE}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instruccion }] },
          contents: [{ role: 'user', parts: [{ text: textoEntrada }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 160 },
        }),
      },
      TIMEOUT_TRADUCCION
    );
    if (!r.ok) return respaldo;
    const data = await r.json().catch(() => ({}));
    const partes = data?.candidates?.[0]?.content?.parts || [];
    const texto = partes
      .filter((p) => p && !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim()
      .replace(/^["']|["']$/g, '');
    return texto && texto.length >= 6 ? texto.slice(0, 1200) : respaldo;
  } catch {
    return respaldo;
  }
}

// Resuelve sesión verificada (cuenta o invitado), comprueba pausa y valida pase si aplica.
export async function resolverContextoImagen(db, req, body, ahora = Date.now()) {
  const deviceId = String(body.deviceId || '').trim();
  if (!/^\d{4}$/.test(deviceId)) {
    throw new Problema(401, 'Actualiza la sesión e inténtalo de nuevo.', 'sesion');
  }
  const s = await sesionCuenta(db, req);
  const saldoId = s?.saldoId || idSesion(req);
  if (!saldoId) {
    throw new Problema(401, 'Vuelve a abrir Lumina para actualizar tu sesión.', 'sesion');
  }
  const datosSaldo = s
    ? s.datosSaldo
    : (await db.collection('saldos_v4').doc(saldoId).get()).data();
  if (!datosSaldo || datosSaldo.deviceId !== deviceId || (datosSaldo.propietario || null) !== (s?.propietario || null)) {
    throw new Problema(401, 'Vuelve a abrir Lumina para actualizar tu sesión.', 'sesion');
  }
  if (datosSaldo.pausa43) {
    throw new Problema(403, 'Las consultas de este perfil están en pausa. Contacta con soporte.', 'perfil_pausado');
  }

  const clave = s ? datosSaldo.claveCuenta : (typeof body.clave === 'string' ? body.clave.trim() : '');
  let plan = null;
  if (clave) {
    plan = await verificar(db, deviceId, clave, ahora).catch((err) => {
      if (s && err.codigo === 'pase_vencido' && !body.conPase) return null;
      throw err;
    });
  }
  if (s && body.conPase && !plan) {
    throw new Problema(409, 'Actualiza tu pase antes de continuar.', 'sesion');
  }

  const huella = red(req);
  const clienteKey = datosSaldo.marca44 ? `m_${datosSaldo.marca44}` : `s_${saldoId}`;
  return { deviceId, saldoId, clienteKey, huella, plan };
}

// Consulta cuántas imágenes le quedan al usuario sin consumir ninguna.
export async function consultarEstadoImagenes(db, { clienteKey, huella, plan }, ahora = Date.now()) {
  const hoy = fechaLocal(ahora);

  if (plan) {
    const limite = LIMITES_DIARIOS_PASE[plan.tipo] || 5;
    const snap = await db.collection('img_cuotas_pase').doc(`${plan.clave}_${hoy}`).get();
    const usadas = snap.exists ? Number(snap.data()?.usadas || 0) : 0;
    return {
      ok: true,
      imagenesRestantes: Math.max(0, limite - usadas),
      limite,
      periodo: 'hoy',
      plan: plan.tipo,
    };
  }

  const [clienteSnap, redSnap] = await Promise.all([
    db.collection('img_cuotas_gratis_clientes').doc(clienteKey).get(),
    db.collection('img_cuotas_gratis_redes').doc(huella).get(),
  ]);

  const usadasCliente = clienteSnap.exists ? Number(clienteSnap.data()?.usadas || 0) : 0;
  const datosRed = redSnap.exists ? redSnap.data() || {} : {};
  const inicioRed = ms(datosRed.semInicio);
  const enSemana = inicioRed && ahora - inicioRed < VENTANA_SEMANA_MS;
  const usadasRed = enSemana ? Number(datosRed.semConteo || 0) : 0;

  return {
    ok: true,
    imagenesRestantes: Math.min(
      Math.max(0, LIMITE_GRATIS_CLIENTE - usadasCliente),
      Math.max(0, LIMITE_GRATIS_RED_SEMANA - usadasRed)
    ),
    limite: LIMITE_GRATIS_CLIENTE,
    periodo: 'prueba',
    plan: 'gratis',
  };
}

// Reserva 1 imagen en Firestore de forma transaccional antes de llamar a Cloudflare.
export async function reservarCuotaImagen(db, { deviceId, clienteKey, huella, plan }, ahora = Date.now()) {
  const hoy = fechaLocal(ahora);

  if (plan) {
    const limite = LIMITES_DIARIOS_PASE[plan.tipo] || 5;
    const docId = `${plan.clave}_${hoy}`;
    const cuotaRef = db.collection('img_cuotas_pase').doc(docId);

    return db.runTransaction(async (t) => {
      const snap = await t.get(cuotaRef);
      const datos = snap.exists ? snap.data() || {} : {};
      const usadas = Number(datos.usadas || 0);

      if (usadas >= limite) {
        return {
          ok: false,
          status: 429,
          codigo: 'limite_imagenes',
          imagenesRestantes: 0,
          limite,
          periodo: 'hoy',
          error: `Alcanzaste tu límite diario de ${limite} imágenes. Se renueva a medianoche en El Salvador.`,
        };
      }

      const inicioMin = ms(datos.minInicio);
      const enMinuto = inicioMin && ahora - inicioMin < VENTANA_MINUTO_MS;
      const conteoMin = enMinuto ? Number(datos.minConteo || 0) : 0;
      if (conteoMin >= MAX_POR_MINUTO) {
        return {
          ok: false,
          status: 429,
          codigo: 'limite_velocidad',
          imagenesRestantes: Math.max(0, limite - usadas),
          limite,
          periodo: 'hoy',
          error: 'Espera unos segundos antes de generar otra imagen.',
        };
      }

      const nuevasUsadas = usadas + 1;
      t.set(
        cuotaRef,
        {
          clave: plan.clave,
          deviceId,
          fecha: hoy,
          usadas: nuevasUsadas,
          minInicio: enMinuto ? inicioMin : ahora,
          minConteo: conteoMin + 1,
          actualizadoEn: ahora,
        },
        { merge: true }
      );

      return {
        ok: true,
        modo: 'pase',
        docId,
        imagenesRestantes: Math.max(0, limite - nuevasUsadas),
        limite,
        periodo: 'hoy',
      };
    });
  }

  // Usuario sin pase: 1 imagen gratis de prueba total + tope de red semanal
  const clienteRef = db.collection('img_cuotas_gratis_clientes').doc(clienteKey);
  const redRef = db.collection('img_cuotas_gratis_redes').doc(huella);

  return db.runTransaction(async (t) => {
    const [clienteSnap, redSnap] = await Promise.all([t.get(clienteRef), t.get(redRef)]);
    const datosCliente = clienteSnap.exists ? clienteSnap.data() || {} : {};
    const datosRed = redSnap.exists ? redSnap.data() || {} : {};

    const usadasCliente = Number(datosCliente.usadas || 0);
    if (usadasCliente >= LIMITE_GRATIS_CLIENTE) {
      return {
        ok: false,
        status: 402,
        codigo: 'sin_imagenes',
        imagenesRestantes: 0,
        limite: LIMITE_GRATIS_CLIENTE,
        periodo: 'prueba',
        error: 'Ya usaste tu imagen gratis de prueba. Adquiere un pase para generar hasta 10 imágenes al día.',
      };
    }

    const inicioRed = ms(datosRed.semInicio);
    const enSemana = inicioRed && ahora - inicioRed < VENTANA_SEMANA_MS;
    const usadasRed = enSemana ? Number(datosRed.semConteo || 0) : 0;
    if (usadasRed >= LIMITE_GRATIS_RED_SEMANA) {
      return {
        ok: false,
        status: 402,
        codigo: 'sin_imagenes',
        imagenesRestantes: 0,
        limite: LIMITE_GRATIS_CLIENTE,
        periodo: 'prueba',
        error: 'Se alcanzó el límite de imágenes de prueba en esta red. Adquiere un pase para continuar.',
      };
    }

    const nuevasUsadas = usadasCliente + 1;
    t.set(clienteRef, { deviceId, usadas: nuevasUsadas, actualizadoEn: ahora }, { merge: true });
    t.set(
      redRef,
      { semInicio: enSemana ? inicioRed : ahora, semConteo: usadasRed + 1, actualizadoEn: ahora },
      { merge: true }
    );

    return {
      ok: true,
      modo: 'gratis',
      clienteKey,
      huella,
      imagenesRestantes: Math.max(0, LIMITE_GRATIS_CLIENTE - nuevasUsadas),
      limite: LIMITE_GRATIS_CLIENTE,
      periodo: 'prueba',
    };
  });
}

// Devuelve la cuota de imagen si Cloudflare falla o expira el tiempo de espera.
export async function devolverCuotaImagen(db, reserva) {
  if (!reserva) return;
  try {
    if (reserva.modo === 'pase' && reserva.docId) {
      const ref = db.collection('img_cuotas_pase').doc(reserva.docId);
      await db.runTransaction(async (t) => {
        const snap = await t.get(ref);
        if (snap.exists) {
          const usadas = Number(snap.data()?.usadas || 0);
          if (usadas > 0) t.update(ref, { usadas: usadas - 1 });
        }
      });
    } else if (reserva.modo === 'gratis' && reserva.clienteKey && reserva.huella) {
      const cRef = db.collection('img_cuotas_gratis_clientes').doc(reserva.clienteKey);
      const rRef = db.collection('img_cuotas_gratis_redes').doc(reserva.huella);
      await db.runTransaction(async (t) => {
        const [cSnap, rSnap] = await Promise.all([t.get(cRef), t.get(rRef)]);
        if (cSnap.exists) {
          const usadas = Number(cSnap.data()?.usadas || 0);
          if (usadas > 0) t.update(cRef, { usadas: usadas - 1 });
        }
        if (rSnap.exists) {
          const semConteo = Number(rSnap.data()?.semConteo || 0);
          if (semConteo > 0) t.update(rRef, { semConteo: semConteo - 1 });
        }
      });
    }
  } catch (err) {
    console.error('Error devolviendo cuota de imagen:', err.name);
  }
}

export function crearHandler({ obtenerDb = database, solicitar = fetch, reloj = Date.now, env = process.env } = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, no-transform');

    // Diagnóstico protegido para el administrador (acepta ADMIN_TOKEN o LUMINA_ADMIN_TOKEN)
    if (req.method === 'GET') {
      const autorizado =
        coincide(req.headers['x-admin-token'], env.ADMIN_TOKEN) ||
        administrador(req.headers['x-lumina-admin'], env);
      if (!autorizado) {
        return res.status(401).json({ ok: false, error: 'No autorizado.' });
      }
      const { accountId, apiToken } = obtenerCredencialesCloudflare(env);
      return res.status(200).json({
        ok: true,
        configurado: Boolean(accountId && apiToken),
        modelo: MODELO_FLUX,
        limites: {
          gratis: LIMITE_GRATIS_CLIENTE,
          semanalDiario: LIMITES_DIARIOS_PASE.semanal,
          mensualDiario: LIMITES_DIARIOS_PASE.mensual,
        },
      });
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ ok: false, error: 'Método no permitido.' });
    }

    let db;
    let reserva = null;
    try {
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') {
        throw new Problema(403, 'Abre Lumina en su propia pestaña.');
      }
      const body = bodyOf(req);
      db = await obtenerDb();
      const ahora = reloj();
      const contexto = await resolverContextoImagen(db, req, body, ahora);

      // Consulta ligera de estado de cuota
      if (body.accion === 'estado') {
        const estado = await consultarEstadoImagenes(db, contexto, ahora);
        return res.status(200).json(estado);
      }

      const promptUsuario = String(body.prompt || '').trim();
      if (promptUsuario.length < 3) {
        throw new Problema(400, 'Describe la imagen que quieres crear (mínimo 3 caracteres).');
      }
      if (promptUsuario.length > MAX_PROMPT_CHARS) {
        throw new Problema(400, 'La descripción es demasiado larga (máximo 800 caracteres).');
      }

      const { accountId, apiToken } = obtenerCredencialesCloudflare(env);
      if (!accountId || !apiToken) {
        throw new Problema(
          503,
          'El generador de imágenes aún no está configurado en el servidor.'
        );
      }

      const estilo = Object.hasOwn(ESTILOS, body.estilo) ? body.estilo : 'libre';

      // 1. Reservar cuota en Firestore antes de llamar a Cloudflare
      const resCuota = await reservarCuotaImagen(db, contexto, ahora);
      if (!resCuota.ok) {
        return res.status(resCuota.status).json({
          ok: false,
          error: resCuota.error,
          codigo: resCuota.codigo,
          imagenesRestantes: resCuota.imagenesRestantes,
          limite: resCuota.limite,
          periodo: resCuota.periodo,
        });
      }
      reserva = resCuota;

      // 2. Optimizar prompt al inglés y llamar a Cloudflare FLUX.1 [schnell]
      // El esquema REST de @cf/black-forest-labs/flux-1-schnell solo admite { prompt, steps }.
      const promptFinal = await mejorarPromptParaFlux(promptUsuario, estilo, solicitar, env);
      const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${MODELO_FLUX}`;

      const r = await fetchConTimeout(
        solicitar,
        url,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prompt: promptFinal, steps: 4 }),
        },
        TIMEOUT_CLOUDFLARE
      );

      const tipoContenido = String(r.headers?.get?.('content-type') || '').toLowerCase();
      let base64 = '';
      let mime = 'image/jpeg';

      if (r.ok && tipoContenido.startsWith('image/')) {
        mime = tipoContenido.split(';')[0].trim() || 'image/jpeg';
        base64 = Buffer.from(await r.arrayBuffer()).toString('base64');
      } else {
        const data = await r.json().catch(() => ({}));
        if (!r.ok || data.success === false) {
          await devolverCuotaImagen(db, reserva);
          reserva = null;
          const cfErr = data?.errors?.[0] || {};
          const cfMsg = String(cfErr.message || '');
          const cfCode = cfErr.code ? ` [${cfErr.code}]` : '';
          if (env.VERCEL_ENV === 'preview') {
            console.warn('Lumina imagen_cf', r.status, cfErr.code || '', cfMsg.slice(0, 120));
          }
          if (r.status === 429 || /limit|quota|neuron|exceeded/i.test(cfMsg)) {
            throw new Problema(
              429,
              'Se alcanzó la capacidad gratuita diaria de generación de imágenes. Intenta de nuevo mañana.',
              'capacidad'
            );
          }
          if (r.status === 401 || r.status === 403) {
            throw new Problema(
              502,
              'Error de autenticación con el servicio de imágenes. Revisa las credenciales de Cloudflare.'
            );
          }
          const detallePreview =
            env.VERCEL_ENV === 'preview' ? ` (Cloudflare HTTP ${r.status}${cfCode})` : '';
          throw new Problema(
            502,
            `No se pudo generar la imagen en este momento. Intenta con otra descripción.${detallePreview}`
          );
        }
        base64 = typeof data?.result?.image === 'string' ? data.result.image : '';
      }

      if (!base64.trim()) {
        await devolverCuotaImagen(db, reserva);
        reserva = null;
        throw new Problema(502, 'El motor de imágenes no devolvió contenido. Intenta de nuevo.');
      }

      await registrarGeo(db, req, contexto.saldoId, { accion: 'imagen', ahora }).catch(() => {});
      const salida = {
        ok: true,
        imageUrl: `data:${mime};base64,${base64}`,
        estilo,
        imagenesRestantes: reserva.imagenesRestantes,
        limite: reserva.limite,
        periodo: reserva.periodo,
      };
      reserva = null;
      return res.status(200).json(salida);
    } catch (err) {
      if (reserva && db) await devolverCuotaImagen(db, reserva);
      if (err?.name === 'AbortError') {
        return res.status(502).json({
          ok: false,
          error: 'La generación de imagen tardó demasiado. Conservas tu cuota, intenta de nuevo.',
        });
      }
      return fallo(res, err);
    }
  };
}

export default proteger(crearHandler());
