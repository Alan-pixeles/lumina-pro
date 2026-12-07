// api/gemini.js - Proxy Lumina Pro con soporte nativo Gemini 2.5 y rotación de claves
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

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido. Utiliza POST.' });
    }

    // Extracción limpia de API Keys
    const envKeys = process.env.GEMINI_API_KEY || '';
    const apiKeys = envKeys
        .split(',')
        .map((k) => k.trim())
        .filter((k) => k.length > 5);

    if (apiKeys.length === 0) {
        return res.status(500).json({
            error: 'Falta configurar la variable GEMINI_API_KEY en Vercel.'
        });
    }

    const { model, prompt, contents, systemInstruction, history } = req.body || {};

    // 1. Recolección de turnos de la conversación
    let turnosCrudos = [];

    if (Array.isArray(contents) && contents.length > 0) {
        for (const c of contents) {
            const role = c.role === 'assistant' || c.role === 'model' ? 'model' : 'user';
            const text = Array.isArray(c.parts)
                ? c.parts.map((p) => p.text || '').join('')
                : String(c.text || c.content || '');
            if (text.trim()) turnosCrudos.push({ role, text: text.trim() });
        }
    } else if (Array.isArray(history) && history.length > 0) {
        for (const h of history) {
            const role = h.role === 'assistant' || h.role === 'model' ? 'model' : 'user';
            const text = String(h.content || h.text || '').trim();
            if (text) turnosCrudos.push({ role, text });
        }
        if (prompt && typeof prompt === 'string' && prompt.trim()) {
            const ultimoTurno = turnosCrudos[turnosCrudos.length - 1];
            if (!ultimoTurno || ultimoTurno.text !== prompt.trim()) {
                turnosCrudos.push({ role: 'user', text: prompt.trim() });
            }
        }
    } else if (prompt && typeof prompt === 'string' && prompt.trim()) {
        turnosCrudos.push({ role: 'user', text: prompt.trim() });
    }

    // 2. Sanitización estricta para Google: alternancia usuario <-> modelo
    const turnosFusionados = [];
    for (const turno of turnosCrudos) {
        const ultimo = turnosFusionados[turnosFusionados.length - 1];
        if (ultimo && ultimo.role === turno.role) {
            ultimo.text += '\n\n' + turno.text;
        } else {
            turnosFusionados.push({ role: turno.role, text: turno.text });
        }
    }

    // Debe comenzar con turno de usuario y terminar con turno de usuario
    while (turnosFusionados.length > 0 && turnosFusionados[0].role !== 'user') {
        turnosFusionados.shift();
    }
    while (turnosFusionados.length > 0 && turnosFusionados[turnosFusionados.length - 1].role !== 'user') {
        turnosFusionados.pop();
    }

    if (turnosFusionados.length === 0) {
        if (prompt && typeof prompt === 'string' && prompt.trim()) {
            turnosFusionados.push({ role: 'user', text: prompt.trim() });
        } else {
            return res.status(400).json({ error: 'No se envió contenido válido para procesar.' });
        }
    }

    const payload = {
        contents: turnosFusionados.map((t) => ({
            role: t.role,
            parts: [{ text: t.text }]
        })),
        generationConfig: {
            temperature: 0.7,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 8192
        }
    };

    if (systemInstruction && typeof systemInstruction === 'string' && systemInstruction.trim().length > 0) {
        payload.systemInstruction = {
            parts: [{ text: systemInstruction.trim() }]
        };
    }

    // 3. Modelos oficiales activos y vigentes de Google
    const CASCADA_MODELOS = {
        'gemini-3.5-flash': [
            'gemini-2.5-flash',
            'gemini-1.5-flash',
            'gemini-2.5-flash-lite',
            'gemini-1.5-pro'
        ],
        'gemini-2.5-flash': [
            'gemini-2.5-flash',
            'gemini-1.5-flash',
            'gemini-2.5-flash-lite'
        ],
        'gemini-3.5-flash-lite': [
            'gemini-2.5-flash-lite',
            'gemini-1.5-flash',
            'gemini-2.5-flash'
        ]
    };

    const modeloSolicitado = model || 'gemini-3.5-flash';
    const listaModelos = CASCADA_MODELOS[modeloSolicitado] || [
        'gemini-2.5-flash',
        'gemini-1.5-flash',
        'gemini-2.5-flash-lite'
    ];

    let ultimoErrorHttp = null;
    let ultimoMensaje = '';
    let huboSaturacion = false;

    // 4. Ejecución con rotación inteligente de claves y modelos
    for (let k = 0; k < apiKeys.length; k++) {
        const apiKeyActual = apiKeys[k];
        let claveAgotada = false;

        for (let m = 0; m < listaModelos.length; m++) {
            if (claveAgotada) break;

            const modeloActual = listaModelos[m];

            try {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                    modeloActual
                )}:generateContent?key=${apiKeyActual}`;

                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });

                if (response.ok) {
                    const data = await response.json();
                    return res.status(200).json(data);
                }

                const errorData = await response.json().catch(() => ({}));
                const errStatus = response.status;
                const errMsg = errorData.error?.message || response.statusText || 'Error desconocido';

                ultimoErrorHttp = errStatus;
                ultimoMensaje = errMsg;

                // Si la clave agotó su cuota por minuto (429), salta inmediatamente a la siguiente clave
                if (errStatus === 429) {
                    claveAgotada = true;
                    break;
                }

                if (
                    errStatus === 503 ||
                    errMsg.toLowerCase().includes('demand') ||
                    errMsg.toLowerCase().includes('overloaded')
                ) {
                    huboSaturacion = true;
                }

                // Si fue 404 u otro error, continúa al siguiente modelo de la lista
                continue;
            } catch (errRed) {
                ultimoErrorHttp = 500;
                ultimoMensaje = errRed.message;
            }
        }
    }

    if (huboSaturacion) {
        return res.status(503).json({
            error: 'Los servidores de Google se encuentran ocupados momentáneamente. Por favor, reintenta tu pregunta en unos segundos.'
        });
    }

    return res.status(ultimoErrorHttp || 500).json({
        error: `Error de conexión con Google AI (${ultimoMensaje}).`
    });
}