// api/gemini.js - Proxy Lumina Pro con timeouts, modelos estables y respuestas validadas
const TIMEOUT_POR_INTENTO = 20000;
const PRESUPUESTO_TOTAL = 45000;
const TTL_CACHE = 10 * 60 * 1000;

const PREFERIDOS = {
    flash: ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'],
    lite: ['gemini-2.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash'],
    pro: ['gemini-pro-latest', 'gemini-2.5-flash', 'gemini-flash-latest']
};

const cacheModelos = new Map();

async function listarModelos(apiKey) {
    const c = cacheModelos.get(apiKey);
    if (c && Date.now() - c.tiempo < TTL_CACHE) return c.lista;

    const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${apiKey}`
    );
    if (!r.ok) throw new Error(`ListModels HTTP ${r.status}`);

    const d = await r.json();
    const lista = (d.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace('models/', ''));

    cacheModelos.set(apiKey, { lista, tiempo: Date.now() });
    return lista;
}

function elegirModelos(solicitado, disponibles) {
    const s = String(solicitado || '').toLowerCase();
    const tier = s.includes('lite') ? 'lite' : s.includes('pro') ? 'pro' : 'flash';
    const preferidos = PREFERIDOS[tier];

    // Si no pudimos consultar la lista, usamos los preferidos directamente
    if (disponibles.length === 0) return preferidos;

    const elegidos = preferidos.filter((m) => disponibles.includes(m));
    if (elegidos.length > 0) return elegidos;

    // Respaldo: cualquier modelo flash estable disponible
    return disponibles
        .filter((m) => m.includes('flash') && !/preview|exp|tts|image|live|audio|omni|nano|transcribe|customtools|robotics/.test(m))
        .slice(0, 3);
}

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader(
        'Access-Control-Allow-Headers',
        'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
    );

    if (req.method === 'OPTIONS') return res.status(200).end();

    const apiKeys = (process.env.GEMINI_API_KEY || '')
        .split(',')
        .map((k) => k.trim())
        .filter((k) => k.length > 5);

    if (apiKeys.length === 0) {
        return res.status(500).json({ error: 'Falta configurar la variable GEMINI_API_KEY en Vercel.' });
    }

    if (req.method === 'GET') {
        let modelos = [];
        try {
            modelos = await listarModelos(apiKeys[0]);
        } catch (e) {
            return res.status(200).json({ clavesCargadas: apiKeys.length, error: e.message });
        }
        return res.status(200).json({ clavesCargadas: apiKeys.length, modelosDisponibles: modelos });
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido. Utiliza POST.' });
    }

    // Parser del cuerpo de la petición
    let body = req.body;
    if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch (e) { body = {}; }
    }
    body = body || {};

    const rawItems =
        Array.isArray(body.contents) && body.contents.length > 0 ? body.contents :
        Array.isArray(body.messages) && body.messages.length > 0 ? body.messages :
        Array.isArray(body.history) && body.history.length > 0 ? body.history : [];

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
                if (typeof p === 'string' && p.trim()) parts.push({ text: p });
                else if (p && typeof p === 'object') {
                    if (p.text !== undefined && String(p.text).trim()) parts.push({ text: String(p.text) });
                    else if (p.inlineData) parts.push({ inlineData: p.inlineData });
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
        if (prev && prev.role === turno.role) prev.parts.push(...turno.parts);
        else turnos.push({ role: turno.role, parts: [...turno.parts] });
    }
    while (turnos.length > 0 && turnos[0].role !== 'user') turnos.shift();
    while (turnos.length > 0 && turnos[turnos.length - 1].role !== 'user') turnos.pop();
    if (turnos.length === 0) turnos.push({ role: 'user', parts: [{ text: promptText || 'Hola' }] });

    const payload = {
        contents: turnos,
        generationConfig: { temperature: 0.7, topK: 40, topP: 0.95, maxOutputTokens: 8192 }
    };

    const sysInstruction = typeof body.systemInstruction === 'string' ? body.systemInstruction.trim() : '';
    if (sysInstruction) payload.systemInstruction = { parts: [{ text: sysInstruction }] };

    const inicio = Date.now();
    let ultimoError = { status: 500, msg: 'Sin respuesta de Google' };
    let saturado = false;

    for (const apiKey of apiKeys) {
        let disponibles = [];
        try {
            disponibles = await listarModelos(apiKey);
        } catch (e) {
            disponibles = [];
        }

        const modelos = elegirModelos(body.model, disponibles).slice(0, 3);

        for (const modelo of modelos) {
            if (Date.now() - inicio > PRESUPUESTO_TOTAL) break;

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), TIMEOUT_POR_INTENTO);

            try {
                const r = await fetch(
                    `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`,
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload),
                        signal: controller.signal
                    }
                );
                clearTimeout(timer);

                const data = await r.json().catch(() => ({}));

                if (r.ok) {
                    const texto = (data.candidates?.[0]?.content?.parts || [])
                        .map((p) => p.text || '')
                        .join('')
                        .trim();

                    if (texto) return res.status(200).json(data);

                    ultimoError = {
                        status: 502,
                        msg: 'El modelo no devolvió texto (posible filtro de seguridad). Reformula tu pregunta.'
                    };
                    continue;
                }

                const msg = data.error?.message || r.statusText || 'Error desconocido';
                ultimoError = { status: r.status, msg };

                if (r.status === 503 || /demand|overloaded/i.test(msg)) saturado = true;
                if (r.status === 429 || r.status === 403) break;
            } catch (e) {
                clearTimeout(timer);
                ultimoError = {
                    status: 504,
                    msg: e.name === 'AbortError' ? 'El modelo tardó demasiado en responder' : e.message
                };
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