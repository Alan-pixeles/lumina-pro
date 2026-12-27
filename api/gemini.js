import { validarClaveDetalle } from '../lib/licencias.js';
import {
  CREDITOS_INICIALES,
  CREDITOS_POR_REFERIDO,
  MAX_REFERIDOS,
  aplicarCabecerasSeguridad,
  convertirAMilisegundos,
  esClientIdValido,
  esDeviceIdValido,
  huellaDeRed,
  leerBody,
  obtenerDb,
  tokenAdminValido,
} from '../lib/servidor.js';

const TIMEOUT_POR_INTENTO = 20000;   // ms por cada modelo intentado
const PRESUPUESTO_TOTAL = 45000;     // ms máximos para toda la petición
const TTL_CACHE = 10 * 60 * 1000;    // 10 min de caché para la lista de modelos
const MAX_INTENTOS = 4;

// Límites defensivos contra abuso y consumo descontrolado de cuota
const MAX_TURNOS = 16;
const MAX_CARACTERES_TEXTO = 120000;
const MAX_SYSTEM_CHARS = 4000;
const MAX_ADJUNTOS = 1;
const MAX_BASE64_CHARS = 4500000; // ~3.3 MB binarios (compatible con el límite de 4.5 MB de Vercel)
const MIME_PERMITIDOS = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

// Cuotas anti-abuso en servidor
const VENTANA_RED_MS = 7 * 86400000; // 7 días
const MAX_GRATIS_POR_RED_SEMANA = 15;
const VENTANA_MINUTO_MS = 60000;
const MAX_GRATIS_POR_MINUTO_RED = 8;
const MAX_PASE_POR_MINUTO = 20;

// Modelo que envía el frontend -> nivel de respaldo
const NIVEL_POR_MODELO = {
  'gemini-2.5-flash': 'flash',
  'gemini-3.5-flash': 'pro',
  'gemini-3.5-flash-lite': 'lite',
};

// Modelos de respaldo por nivel (solo nombres que existen para esta clave)
const PREFERIDOS = {
  flash: ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'],
  lite: ['gemini-2.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash'],
  pro: ['gemini-pro-latest', 'gemini-2.5-flash', 'gemini-flash-latest'],
};

let cacheModelos = null;
let cacheModelosTiempo = 0;

function obtenerClaves() {
  return (process.env.GEMINI_API_KEY || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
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

// Verifica el pase en el servidor (soporta claves v2 renovables y v1 legadas, con o sin guiones).
// También aplica un límite de ráfaga por minuto para impedir uso automatizado de una clave compartida.
async function verificarPase(db, deviceId, clave) {
  const id = String(deviceId || '').trim();
  const invalido = {
    status: 403,
    codigo: 'pase_invalido',
    error: 'Clave incorrecta para este dispositivo. Vuelve a activar tu clave.',
  };
  if (!esDeviceIdValido(id) || !clave) return invalido;

  let detalle = null;
  try {
    detalle = validarClaveDetalle(id, clave);
  } catch {
    detalle = null;
  }
  if (!detalle) return invalido;

  const licenciaRef = db.collection('licencias_activadas').doc(detalle.claveCanonica);
  const ahora = Date.now();

  return await db.runTransaction(async (t) => {
    const snap = await t.get(licenciaRef);
    if (!snap.exists) {
      return {
        status: 403,
        codigo: 'pase_invalido',
        error: 'Tu pase no está activado en el servidor. Vuelve a escribir tu clave en Planes para activarlo.',
      };
    }

    const datos = snap.data() || {};
    if (datos.revocada === true) {
      return {
        status: 403,
        codigo: 'pase_invalido',
        error: 'Tu pase fue revocado. Contacta a soporte si necesitas ayuda.',
      };
    }
    if (datos.deviceId && String(datos.deviceId) !== id) return invalido;

    const expiraEn = convertirAMilisegundos(datos.expiraEn);
    if (!expiraEn || ahora >= expiraEn) {
      return {
        status: 403,
        codigo: 'pase_vencido',
        error: 'Tu pase venció. Adquiere uno nuevo para seguir usando Lumina Pro.',
      };
    }

    // Límite suave de ráfaga por pase (20 consultas/minuto)
    const inicioMinuto = convertirAMilisegundos(datos.rafagaInicio);
    const enVentana = inicioMinuto && ahora - inicioMinuto < VENTANA_MINUTO_MS;
    const conteoMinuto = enVentana ? Number(datos.rafagaConteo || 0) : 0;

    if (conteoMinuto >= MAX_PASE_POR_MINUTO) {
      return {
        status: 429,
        codigo: 'limite_velocidad',
        error: 'Demasiadas consultas en poco tiempo. Espera unos segundos e intenta de nuevo.',
      };
    }

    t.set(
      licenciaRef,
      {
        rafagaInicio: enVentana ? inicioMinuto : ahora,
        rafagaConteo: conteoMinuto + 1,
        ultimoUsoEn: ahora,
      },
      { merge: true }
    );

    return null;
  });
}

// Control autoritativo de créditos gratuitos en servidor (por cliente + cuota semanal y de ráfaga por red).
// Devuelve { ok: true, creditosRestantes, clienteKey, huella } o { ok: false, status, codigo, error, creditosRestantes }.
async function consumirCreditoGratis(db, deviceId, clientId, huella) {
  const clienteKey = esClientIdValido(clientId) ? `c_${clientId}` : `d_${deviceId}`;
  const clienteRef = db.collection('cuotas_gratis_clientes').doc(clienteKey);
  const redRef = db.collection('cuotas_gratis_redes').doc(huella);
  const refContRef = db.collection('ref_contadores').doc(deviceId);
  const refDispRef = db.collection('ref_dispositivos').doc(deviceId);
  const ahora = Date.now();

  return await db.runTransaction(async (t) => {
    const [clienteSnap, redSnap, refContSnap, refDispSnap] = await Promise.all([
      t.get(clienteRef),
      t.get(redRef),
      t.get(refContRef),
      t.get(refDispRef),
    ]);

    const datosCliente = clienteSnap.exists ? clienteSnap.data() || {} : {};
    const datosRed = redSnap.exists ? redSnap.data() || {} : {};
    const datosRefCont = refContSnap.exists ? refContSnap.data() || {} : {};
    const datosRefDisp = refDispSnap.exists ? refDispSnap.data() || {} : {};

    // Solo acredita bonus de referidos si el deviceId no pertenece a otro clientId distinto
    const referidosPropietarioValido =
      !datosRefDisp.clientId ||
      !esClientIdValido(clientId) ||
      datosRefDisp.clientId === clientId;

    const referidosTotal = referidosPropietarioValido
      ? Math.min(Number(datosRefCont.total || 0), MAX_REFERIDOS)
      : 0;

    const limiteCliente = CREDITOS_INICIALES + referidosTotal * CREDITOS_POR_REFERIDO;
    const usadosCliente = Number(datosCliente.usados || 0);

    if (usadosCliente >= limiteCliente) {
      return {
        ok: false,
        status: 402,
        codigo: 'sin_creditos',
        creditosRestantes: 0,
        error: 'Sin créditos gratuitos disponibles. Invita amigos o adquiere un pase para seguir usando Lumina Pro.',
      };
    }

    // Control de ráfaga por minuto en la red
    const redMinInicio = convertirAMilisegundos(datosRed.minInicio);
    const enMinuto = redMinInicio && ahora - redMinInicio < VENTANA_MINUTO_MS;
    const redMinConteo = enMinuto ? Number(datosRed.minConteo || 0) : 0;

    if (redMinConteo >= MAX_GRATIS_POR_MINUTO_RED) {
      return {
        ok: false,
        status: 429,
        codigo: 'limite_velocidad',
        creditosRestantes: Math.max(0, limiteCliente - usadosCliente),
        error: 'Demasiadas consultas en poco tiempo desde tu red. Espera un momento e intenta de nuevo.',
      };
    }

    // Control semanal de consultas gratis por red (evita evadir créditos borrando datos o en modo incógnito)
    const redSemInicio = convertirAMilisegundos(datosRed.semInicio);
    const enSemana = redSemInicio && ahora - redSemInicio < VENTANA_RED_MS;
    const redSemConteo = enSemana ? Number(datosRed.semConteo || 0) : 0;

    if (redSemConteo >= MAX_GRATIS_POR_RED_SEMANA) {
      return {
        ok: false,
        status: 402,
        codigo: 'sin_creditos',
        creditosRestantes: 0,
        error: 'Se alcanzó el límite de consultas gratuitas en esta red. Adquiere un pase para acceso ilimitado.',
      };
    }

    const nuevosUsados = usadosCliente + 1;

    t.set(
      clienteRef,
      {
        deviceId,
        clientId: esClientIdValido(clientId) ? clientId : null,
        usados: nuevosUsados,
        actualizadoEn: ahora,
      },
      { merge: true }
    );

    t.set(
      redRef,
      {
        minInicio: enMinuto ? redMinInicio : ahora,
        minConteo: redMinConteo + 1,
        semInicio: enSemana ? redSemInicio : ahora,
        semConteo: redSemConteo + 1,
        actualizadoEn: ahora,
      },
      { merge: true }
    );

    return {
      ok: true,
      clienteKey,
      huella,
      creditosRestantes: Math.max(0, limiteCliente - nuevosUsados),
    };
  });
}

// Devuelve el crédito si la llamada a Gemini falla antes de entregar una respuesta válida.
async function devolverCreditoGratis(db, clienteKey, huella) {
  if (!clienteKey || !huella) return;
  const clienteRef = db.collection('cuotas_gratis_clientes').doc(clienteKey);
  const redRef = db.collection('cuotas_gratis_redes').doc(huella);
  try {
    await db.runTransaction(async (t) => {
      const [cSnap, rSnap] = await Promise.all([t.get(clienteRef), t.get(redRef)]);
      if (cSnap.exists) {
        const usados = Number(cSnap.data()?.usados || 0);
        if (usados > 0) t.update(clienteRef, { usados: usados - 1 });
      }
      if (rSnap.exists) {
        const semConteo = Number(rSnap.data()?.semConteo || 0);
        if (semConteo > 0) t.update(redRef, { semConteo: semConteo - 1 });
      }
    });
  } catch (err) {
    console.error('Error devolviendo crédito gratuito:', err);
  }
}

async function listarModelos(apiKey) {
  const ahora = Date.now();
  if (cacheModelos && ahora - cacheModelosTiempo < TTL_CACHE) return cacheModelos;
  try {
    const r = await fetchConTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${apiKey}`,
      { method: 'GET' },
      10000
    );
    if (!r.ok) return cacheModelos || [];
    const data = await r.json();
    const nombres = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => String(m.name || '').replace(/^models\//, ''));
    cacheModelos = nombres;
    cacheModelosTiempo = ahora;
    return nombres;
  } catch {
    return cacheModelos || [];
  }
}

// Ordena los modelos a intentar: primero el pedido, luego los de respaldo del mismo nivel
function elegirModelos(solicitado, disponibles) {
  const nivel = NIVEL_POR_MODELO[solicitado] || 'flash';
  const candidatos = [...new Set([solicitado, ...PREFERIDOS[nivel]].filter(Boolean))];
  let lista =
    disponibles && disponibles.length
      ? candidatos.filter((c) => disponibles.includes(c))
      : candidatos;
  if (lista.length === 0) lista = candidatos;
  return lista.slice(0, MAX_INTENTOS);
}

// Valida, limpia y acota el historial del frontend al formato de Gemini.
function prepararContenido(history) {
  if (!Array.isArray(history)) {
    return { error: 'No se envió contenido válido.' };
  }

  let totalCaracteres = 0;
  let totalAdjuntos = 0;
  const resultado = [];

  for (const turno of history.slice(-MAX_TURNOS)) {
    const role = turno && turno.role === 'model' ? 'model' : 'user';
    const rawParts = turno && Array.isArray(turno.parts) ? turno.parts : [];
    const parts = [];

    for (const p of rawParts) {
      if (!p || typeof p !== 'object') continue;

      if (typeof p.text === 'string') {
        const texto = p.text;
        if (!texto.trim()) continue;
        totalCaracteres += texto.length;
        if (totalCaracteres > MAX_CARACTERES_TEXTO) {
          return { error: 'El mensaje o archivo adjunto es demasiado extenso. Reduce el contenido e intenta de nuevo.' };
        }
        parts.push({ text: texto });
      } else if (p.inlineData && typeof p.inlineData === 'object') {
        totalAdjuntos += 1;
        if (totalAdjuntos > MAX_ADJUNTOS) {
          return { error: 'Solo se permite un archivo multimedia por consulta.' };
        }
        const mimeType = String(p.inlineData.mimeType || '').toLowerCase().trim();
        const data = typeof p.inlineData.data === 'string' ? p.inlineData.data.trim() : '';
        if (!MIME_PERMITIDOS.has(mimeType)) {
          return { error: 'Tipo de archivo adjunto no soportado. Usa imágenes o PDF.' };
        }
        if (!data || data.length > MAX_BASE64_CHARS) {
          return { error: 'El archivo adjunto supera el tamaño máximo permitido (3 MB).' };
        }
        parts.push({ inlineData: { mimeType, data } });
      }
    }

    if (parts.length > 0) {
      resultado.push({ role, parts });
    }
  }

  while (resultado.length && resultado[0].role !== 'user') {
    resultado.shift();
  }

  if (resultado.length === 0) {
    return { error: 'No se envió contenido válido.' };
  }

  return { contents: resultado };
}

// Extrae solo el texto visible (omite partes de pensamiento)
function extraerTexto(data) {
  const candidato = data && data.candidates && data.candidates[0];
  const partes =
    candidato && candidato.content && Array.isArray(candidato.content.parts)
      ? candidato.content.parts
      : [];
  return partes
    .filter((p) => p && !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
}

export default async function handler(req, res) {
  aplicarCabecerasSeguridad(res);

  // Diagnóstico protegido: solo el administrador puede consultar claves cargadas y modelos.
  if (req.method === 'GET') {
    try {
      if (!tokenAdminValido(req.headers['x-admin-token'])) {
        return res.status(401).json({ error: 'No autorizado.' });
      }
    } catch (err) {
      console.error('Error de configuración ADMIN_TOKEN:', err);
      return res.status(500).json({ error: 'Servicio no disponible.' });
    }
    const claves = obtenerClaves();
    const modelos = claves.length ? await listarModelos(claves[0]) : [];
    return res.status(200).json({
      clavesCargadas: claves.length,
      modelosDisponibles: modelos,
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const body = leerBody(req);
  if (!body) {
    return res.status(400).json({ error: 'Solicitud JSON inválida.' });
  }

  const claves = obtenerClaves();
  if (claves.length === 0) {
    return res
      .status(500)
      .json({ error: 'El servidor no tiene configurada la clave de la API (GEMINI_API_KEY).' });
  }

  const preparado = prepararContenido(body.history);
  if (preparado.error) {
    return res.status(400).json({ error: preparado.error });
  }

  const deviceId = String(body.deviceId || '').trim();
  const clientId = String(body.clientId || '').trim();
  if (!esDeviceIdValido(deviceId)) {
    return res.status(400).json({ error: 'Identificador de dispositivo inválido.' });
  }

  let db;
  try {
    db = obtenerDb();
  } catch (err) {
    console.error('Error iniciando Firestore:', err);
    return res.status(503).json({ error: 'Servicio de verificación no disponible en este momento.' });
  }

  let reservaGratis = null;

  // Control de acceso: pase de pago o cuota gratuita verificada en servidor.
  if (body.clave) {
    let rechazo = null;
    try {
      rechazo = await verificarPase(db, deviceId, body.clave);
    } catch (err) {
      console.error('Error verificando pase:', err);
      return res
        .status(503)
        .json({ error: 'No se pudo verificar tu pase en este momento. Intenta de nuevo.' });
    }
    if (rechazo) {
      return res.status(rechazo.status).json({ error: rechazo.error, codigo: rechazo.codigo });
    }
  } else {
    try {
      const huella = huellaDeRed(req);
      const cuota = await consumirCreditoGratis(db, deviceId, clientId, huella);
      if (!cuota.ok) {
        return res.status(cuota.status).json({
          error: cuota.error,
          codigo: cuota.codigo,
          creditosRestantes: cuota.creditosRestantes,
        });
      }
      reservaGratis = cuota;
    } catch (err) {
      console.error('Error verificando cuota gratuita:', err);
      return res
        .status(503)
        .json({ error: 'No se pudieron verificar tus créditos en este momento. Intenta de nuevo.' });
    }
  }

  const payload = {
    contents: preparado.contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 8192,
    },
  };
  if (typeof body.systemInstruction === 'string' && body.systemInstruction.trim()) {
    payload.systemInstruction = {
      parts: [{ text: body.systemInstruction.trim().slice(0, MAX_SYSTEM_CHARS) }],
    };
  }

  const inicio = Date.now();
  const modelos = elegirModelos(body.model, await listarModelos(claves[0]));
  let ultimoError = 'No fue posible obtener respuesta del modelo.';

  for (let intento = 0; intento < modelos.length; intento++) {
    const modelo = modelos[intento];
    const transcurrido = Date.now() - inicio;
    if (transcurrido >= PRESUPUESTO_TOTAL) break;

    // Alterna entre las claves disponibles (ayuda con límites de cuota)
    const apiKey = claves[intento % claves.length];
    const ms = Math.min(TIMEOUT_POR_INTENTO, PRESUPUESTO_TOTAL - transcurrido);

    try {
      const r = await fetchConTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        ms
      );

      const data = await r.json().catch(() => ({}));

      if (!r.ok) {
        ultimoError = (data.error && data.error.message) || `Error ${r.status} en ${modelo}.`;
        continue;
      }

      const texto = extraerTexto(data);
      if (texto) {
        const respuesta = { text: texto, modelo };
        if (reservaGratis) {
          respuesta.creditosRestantes = reservaGratis.creditosRestantes;
        }
        return res.status(200).json(respuesta);
      }
      ultimoError =
        'El modelo no devolvió texto (posible filtro de seguridad). Reformula la pregunta.';
    } catch (e) {
      ultimoError =
        e.name === 'AbortError'
          ? 'El modelo tardó demasiado en responder. Intenta de nuevo.'
          : 'Error de conexión con el servicio de IA.';
    }
  }

  // Si falló la generación, devolvemos el crédito gratuito descontado en el servidor
  if (reservaGratis) {
    await devolverCreditoGratis(db, reservaGratis.clienteKey, reservaGratis.huella);
  }

  return res.status(502).json({ error: ultimoError });
}