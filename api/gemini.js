import admin from 'firebase-admin';
import { validarClave } from '../lib/licencias.js';

const TIMEOUT_POR_INTENTO = 20000;   // ms por cada modelo intentado
const PRESUPUESTO_TOTAL = 45000;     // ms máximos para toda la petición
const TTL_CACHE = 10 * 60 * 1000;    // 10 min de caché para la lista de modelos
const MAX_INTENTOS = 4;
// Modelo que envía el frontend -> nivel de respaldo
const NIVEL_POR_MODELO = {
    'gemini-2.5-flash': 'flash',
    'gemini-3.5-flash': 'pro',
    'gemini-3.5-flash-lite': 'lite'
};
// Modelos de respaldo por nivel (solo nombres que existen para esta clave)
const PREFERIDOS = {
    flash: ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'],
    lite: ['gemini-2.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash'],
    pro: ['gemini-pro-latest', 'gemini-2.5-flash', 'gemini-flash-latest']
};
let cacheModelos = null;
let cacheModelosTiempo = 0;
let dbFirestore = null;

function obtenerClaves() {
    return (process.env.GEMINI_API_KEY || '')
        .split(',')
        .map(k => k.trim())
        .filter(Boolean);
}

// Inicializa Firebase una sola vez (misma variable que usan activar, crm y referidos)
function obtenerDb() {
    if (!dbFirestore) {
        if (!admin.apps.length) {
            const cuenta = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
            admin.initializeApp({ credential: admin.credential.cert(cuenta) });
        }
        dbFirestore = admin.firestore();
    }
    return dbFirestore;
}

function convertirAMilisegundos(valor) {
    if (typeof valor === 'number') return valor;
    if (valor && typeof valor.toMillis === 'function') return valor.toMillis();
    const n = Number(valor);
    return Number.isFinite(n) ? n : 0;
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

// Verifica el pase en el servidor.
// Devuelve null si el pase es válido, o { status, codigo, error } si debe rechazarse.
// Lanza error si Firestore no responde (en ese caso no se borra el pase del dispositivo).
async function verificarPase(deviceId, clave) {
    const id = String(deviceId || '');
    const claveCanonica = String(clave || '').trim().toUpperCase();
    const invalido = {
        status: 403,
        codigo: 'pase_invalido',
        error: 'Clave incorrecta para este dispositivo. Vuelve a activar tu clave.'
    };
    if (!/^\d{4}$/.test(id) || !claveCanonica) return invalido;

    let tipo = null;
    try {
        tipo = validarClave(id, claveCanonica);
    } catch (e) {
        tipo = null;
    }
    if (!tipo) return invalido;

    const snap = await obtenerDb().collection('licencias_activadas').doc(claveCanonica).get();
    if (!snap.exists) {
        return {
            status: 403,
            codigo: 'pase_invalido',
            error: 'Tu pase no está activado en el servidor. Vuelve a escribir tu clave en Planes para activarlo.'
        };
    }

    const datos = snap.data() || {};
    if (datos.deviceId && String(datos.deviceId) !== id) return invalido;

    const expiraEn = convertirAMilisegundos(datos.expiraEn);
    if (!expiraEn || Date.now() >= expiraEn) {
        return {
            status: 403,
            codigo: 'pase_vencido',
            error: 'Tu pase venció. Adquiere uno nuevo para seguir usando Lumina Pro.'
        };
    }

    return null;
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
            .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
            .map(m => String(m.name || '').replace(/^models\//, ''));
        cacheModelos = nombres;
        cacheModelosTiempo = ahora;
        return nombres;
    } catch (e) {
        return cacheModelos || [];
    }
}

// Ordena los modelos a intentar: primero el pedido, luego los de respaldo del mismo nivel
function elegirModelos(solicitado, disponibles) {
    const nivel = NIVEL_POR_MODELO[solicitado] || 'flash';
    const candidatos = [...new Set([solicitado, ...PREFERIDOS[nivel]].filter(Boolean))];
    let lista = disponibles && disponibles.length
        ? candidatos.filter(c => disponibles.includes(c))
        : candidatos;
    if (lista.length === 0) lista = candidatos;
    return lista.slice(0, MAX_INTENTOS);
}

// Convierte el historial del frontend al formato de Gemini
function prepararContenido(history) {
    if (!Array.isArray(history)) return [];
    return history
        .map(turno => {
            const role = turno && turno.role === 'model' ? 'model' : 'user';
            const parts = turno && Array.isArray(turno.parts)
                ? turno.parts.filter(p => p && (typeof p.text === 'string' ? p.text.trim() !== '' : p.inlineData))
                : [];
            return { role, parts };
        })
        .filter(turno => turno.parts.length > 0);
}

// Extrae solo el texto visible (omite partes de pensamiento)
function extraerTexto(data) {
    const candidato = data && data.candidates && data.candidates[0];
    const partes = candidato && candidato.content && Array.isArray(candidato.content.parts)
        ? candidato.content.parts
        : [];
    return partes
        .filter(p => p && !p.thought && typeof p.text === 'string')
        .map(p => p.text)
        .join('')
        .trim();
}

export default async function handler(req, res) {
    // Diagnóstico: confirma cuántas claves están cargadas y qué modelos ve la clave
    if (req.method === 'GET') {
        const claves = obtenerClaves();
        const modelos = claves.length ? await listarModelos(claves[0]) : [];
        return res.status(200).json({
            clavesCargadas: claves.length,
            modelosDisponibles: modelos
        });
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido.' });
    }

    let body = req.body;
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch (e) {
            body = {};
        }
    }
    body = body || {};

    // Control del pase: si el dispositivo envía una clave, se verifica en el servidor.
    // Sin clave se trata como usuario de créditos gratis (ese control sigue en el navegador).
    if (body.clave) {
        let rechazo = null;
        try {
            rechazo = await verificarPase(body.deviceId, body.clave);
        } catch (e) {
            return res.status(503).json({ error: 'No se pudo verificar tu pase en este momento. Intenta de nuevo.' });
        }
        if (rechazo) {
            return res.status(rechazo.status).json({ error: rechazo.error, codigo: rechazo.codigo });
        }
    }

    const claves = obtenerClaves();
    if (claves.length === 0) {
        return res.status(500).json({ error: 'El servidor no tiene configurada la clave de la API (GEMINI_API_KEY).' });
    }

    const contents = prepararContenido(body.history);
    if (contents.length === 0) {
        return res.status(400).json({ error: 'No se envió contenido válido.' });
    }

    const payload = {
        contents,
        generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 8192
        }
    };
    if (typeof body.systemInstruction === 'string' && body.systemInstruction.trim()) {
        payload.systemInstruction = { parts: [{ text: body.systemInstruction }] };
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
                    body: JSON.stringify(payload)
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
                return res.status(200).json({ text: texto, modelo });
            }
            ultimoError = 'El modelo no devolvió texto (posible filtro de seguridad). Reformula la pregunta.';
        } catch (e) {
            ultimoError = e.name === 'AbortError'
                ? 'El modelo tardó demasiado en responder. Intenta de nuevo.'
                : 'Error de conexión con el servicio de IA.';
        }
    }

    return res.status(502).json({ error: ultimoError });
}