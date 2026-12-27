// api/imagen.js
// Generación de imágenes con IA mediante Cloudflare Workers AI (FLUX.1 [schnell]).
// Costo $0 en capa gratuita de Cloudflare (10,000 Neurons/día sin tarjeta).
// Control estricto de cuotas en servidor (Firestore):
// - Gratis (sin pase): 1 imagen de prueba total por cliente (y máx. 2 por red cada 7 días)
// - Pase Semanal: 5 imágenes por día
// - Pase Mensual VIP: 10 imágenes por día

import { validarClaveDetalle } from '../lib/licencias.js';
import {
  aplicarCabecerasSeguridad,
  convertirAMilisegundos,
  esClientIdValido,
  esDeviceIdValido,
  huellaDeRed,
  leerBody,
  obtenerDb,
  tokenAdminValido,
} from '../lib/servidor.js';

const MODELO_FLUX = '@cf/black-forest-labs/flux-1-schnell';
const ZONA = 'America/El_Salvador';
const TIMEOUT_CLOUDFLARE = 35000;
const TIMEOUT_TRADUCCION = 5000;
const MAX_PROMPT_CHARS = 800;

const LIMITE_GRATIS_CLIENTE = 1;
const LIMITE_GRATIS_RED_SEMANA = 2;
const VENTANA_SEMANA_MS = 7 * 86400000;
const LIMITES_DIARIOS_PASE = { semanal: 5, mensual: 10 };
const VENTANA_MINUTO_MS = 60000;
const MAX_POR_MINUTO = 3;

const ESTILOS = {
  libre: '',
  realista: 'photorealistic, ultra detailed, natural lighting, sharp focus, 8k photography',
  cine: 'cinematic film still, dramatic lighting, rich colors, depth of field, movie scene',
  anime: 'high quality anime illustration, clean lineart, vibrant colors, studio anime art style',
  '3d': '3D render, Pixar style, soft studio lighting, smooth textures, octane render',
  logo: 'minimalist modern vector logo design, clean geometric shapes, centered composition, flat background, high contrast',
};

function fechaHoy() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function obtenerCredencialesCloudflare() {
  const accountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = String(process.env.CLOUDFLARE_API_TOKEN || '').trim();
  return { accountId, apiToken };
}

function obtenerPrimeraClaveGemini() {
  return (process.env.GEMINI_API_KEY || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)[0] || '';
}

async function fetchConTimeout(url, opciones, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...opciones, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Traduce/enriquece brevemente el prompt del usuario al inglés para mejores resultados en FLUX.
// Si Gemini no responde en 5s o no hay clave, usa el prompt original sin fallar.
async function mejorarPromptParaFlux(promptUsuario, estiloKey) {
  const sufijoEstilo = ESTILOS[estiloKey] || '';
  const respaldo = sufijoEstilo ? `${promptUsuario}, ${sufijoEstilo}` : promptUsuario;
  const geminiKey = obtenerPrimeraClaveGemini();
  if (!geminiKey) return respaldo;

  try {
    const instruccion =
      'Convert the user image description into a concise, vivid English prompt optimized for FLUX image generation (max 70 words). Return ONLY the final English prompt without quotes, labels, or explanations.';
    const textoEntrada = sufijoEstilo
      ? `Description: ${promptUsuario}\nRequested style: ${sufijoEstilo}`
      : `Description: ${promptUsuario}`;

    const r = await fetchConTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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

// Valida si el pase es válido en Firestore. Devuelve { ok, tipo, claveCanonica } o { ok: false, status, codigo, error }.
async function validarPaseImagen(db, deviceId, clave) {
  const invalido = {
    ok: false,
    status: 403,
    codigo: 'pase_invalido',
    error: 'Clave incorrecta para este dispositivo. Vuelve a activar tu clave.',
  };

  let detalle = null;
  try {
    detalle = validarClaveDetalle(deviceId, clave);
  } catch {
    detalle = null;
  }
  if (!detalle) return invalido;

  const snap = await db.collection('licencias_activadas').doc(detalle.claveCanonica).get();
  if (!snap.exists) {
    return {
      ok: false,
      status: 403,
      codigo: 'pase_invalido',
      error: 'Tu pase no está activado en el servidor. Vuelve a escribir tu clave en Planes.',
    };
  }
  const datos = snap.data() || {};
  if (datos.revocada === true) {
    return {
      ok: false,
      status: 403,
      codigo: 'pase_invalido',
      error: 'Tu pase fue revocado. Contacta a soporte si necesitas ayuda.',
    };
  }
  if (datos.deviceId && String(datos.deviceId) !== deviceId) return invalido;

  const expiraEn = convertirAMilisegundos(datos.expiraEn);
  if (!expiraEn || Date.now() >= expiraEn) {
    return {
      ok: false,
      status: 403,
      codigo: 'pase_vencido',
      error: 'Tu pase venció. Adquiere uno nuevo para seguir generando imágenes.',
    };
  }

  return { ok: true, tipo: detalle.tipo, claveCanonica: detalle.claveCanonica };
}

// Consulta cuántas imágenes le quedan al usuario sin consumir ninguna.
async function consultarEstadoImagenes(db, { deviceId, clientId, clave, huella }) {
  const hoy = fechaHoy();

  if (clave) {
    const pase = await validarPaseImagen(db, deviceId, clave);
    if (!pase.ok) return pase;
    const limite = LIMITES_DIARIOS_PASE[pase.tipo] || 5;
    const cuotaRef = db.collection('img_cuotas_pase').doc(`${pase.claveCanonica}_${hoy}`);
    const snap = await cuotaRef.get();
    const usadas = snap.exists ? Number(snap.data()?.usadas || 0) : 0;
    return {
      ok: true,
      imagenesRestantes: Math.max(0, limite - usadas),
      limite,
      periodo: 'hoy',
      plan: pase.tipo,
    };
  }

  const clienteKey = esClientIdValido(clientId) ? `c_${clientId}` : `d_${deviceId}`;
  const [clienteSnap, redSnap] = await Promise.all([
    db.collection('img_cuotas_gratis_clientes').doc(clienteKey).get(),
    db.collection('img_cuotas_gratis_redes').doc(huella).get(),
  ]);

  const usadasCliente = clienteSnap.exists ? Number(clienteSnap.data()?.usadas || 0) : 0;
  const datosRed = redSnap.exists ? redSnap.data() || {} : {};
  const inicioRed = convertirAMilisegundos(datosRed.semInicio);
  const enSemana = inicioRed && Date.now() - inicioRed < VENTANA_SEMANA_MS;
  const usadasRed = enSemana ? Number(datosRed.semConteo || 0) : 0;

  const restantesCliente = Math.max(0, LIMITE_GRATIS_CLIENTE - usadasCliente);
  const restantesRed = Math.max(0, LIMITE_GRATIS_RED_SEMANA - usadasRed);

  return {
    ok: true,
    imagenesRestantes: Math.min(restantesCliente, restantesRed),
    limite: LIMITE_GRATIS_CLIENTE,
    periodo: 'prueba',
    plan: 'gratis',
  };
}

// Reserva 1 imagen en Firestore antes de llamar a Cloudflare.
async function reservarCuotaImagen(db, { deviceId, clientId, clave, huella }) {
  const hoy = fechaHoy();
  const ahora = Date.now();

  if (clave) {
    const pase = await validarPaseImagen(db, deviceId, clave);
    if (!pase.ok) return pase;

    const limite = LIMITES_DIARIOS_PASE[pase.tipo] || 5;
    const docId = `${pase.claveCanonica}_${hoy}`;
    const cuotaRef = db.collection('img_cuotas_pase').doc(docId);

    return await db.runTransaction(async (t) => {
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
          error: `Alcanzaste tu límite diario de ${limite} imágenes. Se renueva mañana.`,
        };
      }

      const inicioMin = convertirAMilisegundos(datos.minInicio);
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
          clave: pase.claveCanonica,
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

  // Usuario sin pase: 1 imagen gratis de prueba total
  const clienteKey = esClientIdValido(clientId) ? `c_${clientId}` : `d_${deviceId}`;
  const clienteRef = db.collection('img_cuotas_gratis_clientes').doc(clienteKey);
  const redRef = db.collection('img_cuotas_gratis_redes').doc(huella);

  return await db.runTransaction(async (t) => {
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

    const inicioRed = convertirAMilisegundos(datosRed.semInicio);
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
    t.set(
      clienteRef,
      {
        deviceId,
        clientId: esClientIdValido(clientId) ? clientId : null,
        usadas: nuevasUsadas,
        actualizadoEn: ahora,
      },
      { merge: true }
    );
    t.set(
      redRef,
      {
        semInicio: enSemana ? inicioRed : ahora,
        semConteo: usadasRed + 1,
        actualizadoEn: ahora,
      },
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

// Devuelve la cuota de imagen si Cloudflare falla.
async function devolverCuotaImagen(db, reserva) {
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
    console.error('Error devolviendo cuota de imagen:', err);
  }
}

export default async function handler(req, res) {
  aplicarCabecerasSeguridad(res);

  // Diagnóstico protegido para el administrador
  if (req.method === 'GET') {
    try {
      if (!tokenAdminValido(req.headers['x-admin-token'])) {
        return res.status(401).json({ ok: false, error: 'No autorizado.' });
      }
    } catch (err) {
      console.error('Error ADMIN_TOKEN en imagen:', err);
      return res.status(500).json({ ok: false, error: 'Servicio no disponible.' });
    }
    const { accountId, apiToken } = obtenerCredencialesCloudflare();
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

  const body = leerBody(req);
  if (!body) {
    return res.status(400).json({ ok: false, error: 'Solicitud JSON inválida.' });
  }

  const deviceId = String(body.deviceId || '').trim();
  const clientId = String(body.clientId || '').trim();
  const clave = body.clave ? String(body.clave).trim() : null;

  if (!esDeviceIdValido(deviceId)) {
    return res.status(400).json({ ok: false, error: 'Identificador de dispositivo inválido.' });
  }

  let db;
  let huella;
  try {
    db = obtenerDb();
    huella = huellaDeRed(req);
  } catch (err) {
    console.error('Error iniciando servicios en imagen:', err);
    return res.status(503).json({ ok: false, error: 'Servicio no disponible en este momento.' });
  }

  // Acción ligera para mostrar al usuario cuántas imágenes le quedan
  if (body.accion === 'estado') {
    try {
      const estado = await consultarEstadoImagenes(db, { deviceId, clientId, clave, huella });
      if (!estado.ok) {
        return res.status(estado.status).json({
          ok: false,
          error: estado.error,
          codigo: estado.codigo,
        });
      }
      return res.status(200).json(estado);
    } catch (err) {
      console.error('Error consultando estado de imágenes:', err);
      return res.status(503).json({ ok: false, error: 'No se pudo consultar tu cuota de imágenes.' });
    }
  }

  const promptUsuario = String(body.prompt || '').trim();
  if (promptUsuario.length < 3) {
    return res.status(400).json({ ok: false, error: 'Describe la imagen que quieres crear (mínimo 3 caracteres).' });
  }
  if (promptUsuario.length > MAX_PROMPT_CHARS) {
    return res.status(400).json({ ok: false, error: 'La descripción es demasiado larga (máximo 800 caracteres).' });
  }

  const { accountId, apiToken } = obtenerCredencialesCloudflare();
  if (!accountId || !apiToken) {
    return res.status(503).json({
      ok: false,
      error: 'El generador de imágenes aún no está configurado en el servidor (CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN).',
    });
  }

  const estilo = Object.prototype.hasOwnProperty.call(ESTILOS, body.estilo) ? body.estilo : 'libre';

  // 1. Reservar cuota en Firestore antes de generar
  let reserva;
  try {
    reserva = await reservarCuotaImagen(db, { deviceId, clientId, clave, huella });
  } catch (err) {
    console.error('Error reservando cuota de imagen:', err);
    return res.status(503).json({ ok: false, error: 'No se pudo verificar tu cuota de imágenes.' });
  }

  if (!reserva.ok) {
    return res.status(reserva.status).json({
      ok: false,
      error: reserva.error,
      codigo: reserva.codigo,
      imagenesRestantes: reserva.imagenesRestantes,
      limite: reserva.limite,
      periodo: reserva.periodo,
    });
  }

  // 2. Mejorar prompt al inglés (opcional, con respaldo instantáneo) y llamar a Cloudflare FLUX
  try {
    const promptFinal = await mejorarPromptParaFlux(promptUsuario, estilo);
    const seed = Math.floor(Math.random() * 2147483647);

    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${MODELO_FLUX}`;
    const r = await fetchConTimeout(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: promptFinal,
          steps: 4,
          seed,
        }),
      },
      TIMEOUT_CLOUDFLARE
    );

    const data = await r.json().catch(() => ({}));

    if (!r.ok || data.success === false) {
      await devolverCuotaImagen(db, reserva);
      const cfMsg = data?.errors?.[0]?.message || '';
      if (r.status === 429 || /limit|quota|neuron|exceeded/i.test(cfMsg)) {
        return res.status(429).json({
          ok: false,
          error: 'Se alcanzó la capacidad gratuita diaria de generación de imágenes. Intenta de nuevo mañana.',
        });
      }
      if (r.status === 401 || r.status === 403) {
        return res.status(502).json({
          ok: false,
          error: 'Error de autenticación con el servicio de imágenes. Verifica las credenciales de Cloudflare.',
        });
      }
      return res.status(502).json({
        ok: false,
        error: 'No se pudo generar la imagen en este momento. Intenta con otra descripción.',
      });
    }

    const base64 = data?.result?.image;
    if (typeof base64 !== 'string' || !base64.trim()) {
      await devolverCuotaImagen(db, reserva);
      return res.status(502).json({
        ok: false,
        error: 'El motor de imágenes no devolvió contenido. Intenta de nuevo.',
      });
    }

    return res.status(200).json({
      ok: true,
      imageUrl: `data:image/jpeg;base64,${base64}`,
      estilo,
      imagenesRestantes: reserva.imagenesRestantes,
      limite: reserva.limite,
      periodo: reserva.periodo,
    });
  } catch (err) {
    await devolverCuotaImagen(db, reserva);
    const esTimeout = err && err.name === 'AbortError';
    return res.status(502).json({
      ok: false,
      error: esTimeout
        ? 'La generación de imagen tardó demasiado. Intenta de nuevo.'
        : 'Error de conexión con el servicio de imágenes.',
    });
  }
}
