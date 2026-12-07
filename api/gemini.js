// api/gemini.js - Proxy Lumina Pro con descubrimiento automático de modelos
const cacheModelos = new Map();
const TTL_CACHE = 10 * 60 * 1000;

const EXCLUIR = ['tts', 'image', 'embedding', 'live', 'audio', 'robotics', 'computer-use', 'aqa', 'native'];

async function obtenerModelos(apiKey) {
    const ahora = Date.now();
    const cache = cacheModelos.get(apiKey);
    if (cache && ahora - cache.tiempo < TTL_CACHE) return cache.lista;

    const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}&pageSize=200`
    );
    if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error?.message || `ListModels HTTP ${r.status}`);
    }

    const data = await r.json();
    const lista = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace('models/', ''))
        .filter((n) => n.startsWith('gemini') && !EXCLUIR.some((e) => n.includes(e)));

    cacheModelos.set(apiKey, { lista, tiempo: ahora });
    return lista;
}

function ordenarModelos(lista, solicitado) {
    const s = String(solicitado || '').toLowerCase();
    const preferencia = s.includes('lite') ? 'lite' : s.includes('pro') ? 'pro' : 'flash';

    const puntaje = (n) => {
        let p = 0;
        if (n.includes(preferencia)) p += 10;
        if (preferencia === 'flash' && n.includes('lite')) p -= 2;
        if (n.includes('preview') || n.includes('exp')) p -= 3;
        if (n.includes('latest')) p += 1;
        if (n.includes('8b')) p -= 1;
        return p;
    };

    return [...lista].sort((a, b) => puntaje(b) - puntaje(a));
}

export default async function handler(req, res) {
    // Cabeceras CORS
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader(
        'Access-Control-Allow-Headers',
        'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
    );

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    const apiKeys = (process.env.GEMINI_API_KEY || '')
        .split(',')
        .map((k) => k.trim())
        .filter((k) => k.length > 5);

    if (apiKeys.length === 0) {
        return res.status(500).json({ error: 'Falta configurar la variable GEMINI_API_KEY en Vercel.' });
    }

    // Diagnóstico: abre /api/gemini en el navegador para ver los modelos disponibles
    if (req.method === 'GET') {
        const info = { clavesCargadas: apiKeys.length, modelosDisponibles: [] };
        try {
            info.modelosDisponibles = await obtenerModelos(apiKeys[0]);
        } catch (e) {
            info.error = e.message;
        }
        return res.status(200).json(info);
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido. Utiliza POST.' });
    }

    // Parser universal del cuerpo de la petición
    let body = req.body;
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch (e) {
            body = {};
        }
    }
    body = body || {};

    const model = body.model;
    const rawItems =
        Array.isArray(body.contents) && body.contents.length > 0
            ? body.contents
            : Array.isArray(body.messages) && body.messages.length > 0
            ? body.messages
            : Array.isArray(body.history) && body.history.length > 0
            ? body.history
            : [];

    const promptText = (
        typeof body.prompt === 'string' ? body.prompt :
        typeof body.message === 'string' ? body.message :
        typeof body.text === 'string' ? body.text : ''
    ).trim();

    const formattedContents = [];

    for (const item of rawItems) {
        if (!item) continue;
        const role = item.role === 'model' || item.role === 'assistant' ? 'model' : 'user';
        const parts = [];

        if (Array.isArray(item.parts)) {
            for (const p of item.parts) {
                if (typeof p === 'string' && p.trim()) {
                    parts.push({ text: p });
                } else if (p && typeof p === 'object') {
                    if (p.text !== undefined && String(p.text).trim()) {
                        parts.push({ text: String(p.text) });
                    } else if (p.inlineData) {
                        parts.push({ inlineData: p.inlineData });
                    }
                }
            }
        } else if (typeof item.text === 'string' && item.text.trim()) {
            parts.push({ text: item.text.trim() });
        } else if (typeof item.content === 'string' && item.content.trim()) {
            parts.push({ text: item.content.trim() });
        }

        if (parts.length > 0) formattedContents.push({ role, parts });
    }

    if (promptText) {
        const ultimo = formattedContents[formattedContents.length - 1];
        const yaEsta = ultimo && ultimo.role === 'user' &&
            ultimo.parts.some((p) => p.text && p.text.trim() === promptText);
        if (!yaEsta) formattedContents.push({ role: 'user', parts: [{ text: promptText }] });
    }

    if (formattedContents.length === 0) {
        return res.status(400).json({ error: 'No se detectó texto en la solicitud.' });
    }

    // Alternancia estricta usuario <-> modelo
    const turnos = [];
    for (const turno of formattedContents) {
        const prev = turnos[turnos.length - 1];
        if (prev && prev.role === turno.role) {
            prev.parts.push(...turno.parts);
        } else {
            turnos.push({ role: turno.role, parts: [...turno.parts] });
        }
    }
    while (turnos.length > 0 && turnos[0].role !== 'user') turnos.shift();
    while (turnos.length > 0 && turnos[turnos.length - 1].role !== 'user') turnos.pop();
    if (turnos.length === 0) {
        turnos.push({ role: 'user', parts: [{ text: promptText || 'Hola' }] });
    }

    const payload = {
        contents: turnos,
        generationConfig: {
            temperature: 0.7,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 8192
        }
    };

    const sysInstruction = typeof body.systemInstruction === 'string' ? body.systemInstruction.trim() : '';
    if (sysInstruction) {
        payload.systemInstruction = { parts: [{ text: sysInstruction }] };
    }

    let ultimoError = { status: 500, msg: 'Sin respuesta' };
    let saturado = false;

    for (const apiKey of apiKeys) {
        let modelos;
        try {
            modelos = ordenarModelos(await obtenerModelos(apiKey), model).slice(0, 4);
        } catch (e) {
            ultimoError = { status: 500, msg: e.message };
            continue;
        }

        if (modelos.length === 0) {
            ultimoError = { status: 404, msg: 'Esta clave no tiene modelos de texto disponibles' };
            continue;
        }

        for (const modelo of modelos) {
            try {
                const r = await fetch(
                    `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`,
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    }
                );

                if (r.ok) {
                    const data = await r.json();
                    return res.status(200).json(data);
                }

                const err = await r.json().catch(() => ({}));
                const msg = err.error?.message || r.statusText || 'Error desconocido';
                ultimoError = { status: r.status, msg };

                if (r.status === 503 || /demand|overloaded/i.test(msg)) saturado = true;

                // Cuota agotada o clave rechazada: pasar a la siguiente clave
                if (r.status === 429 || r.status === 403) break;

                // Modelo no disponible o saturado: probar el siguiente modelo
            } catch (e) {
                ultimoError = { status: 500, msg: e.message };
            }
        }
    }

    if (saturado) {
        return res.status(503).json({
            error: 'Los servidores de Google se encuentran ocupados momentáneamente. Reintenta en unos segundos.'
        });
    }

    return res.status(ultimoError.status || 500).json({
        error: `Error al conectar con los servidores de IA (${ultimoError.msg}).`
    });
}