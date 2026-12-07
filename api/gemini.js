// api/gemini.js - Proxy Lumina Pro con soporte Multi-Versión (v1 / v1beta) y modelos canónicos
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

    // Extracción limpia de API keys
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

    // 1. Normalización de contenidos
    let formattedContents = [];

    if (Array.isArray(contents) && contents.length > 0) {
        formattedContents = contents.map((c) => ({
            role: c.role === 'assistant' ? 'model' : (c.role || 'user'),
            parts: Array.isArray(c.parts) ? c.parts : [{ text: String(c.text || c.content || '') }]
        }));
    } else if (Array.isArray(history) && history.length > 0) {
        formattedContents = history.map((h) => ({
            role: h.role === 'assistant' ? 'model' : (h.role || 'user'),
            parts: [{ text: String(h.content || h.text || '') }]
        }));
        if (prompt) {
            formattedContents.push({
                role: 'user',
                parts: [{ text: String(prompt) }]
            });
        }
    } else if (prompt) {
        formattedContents = [
            {
                role: 'user',
                parts: [{ text: String(prompt) }]
            }
        ];
    } else {
        return res.status(400).json({ error: 'No se envió contenido válido.' });
    }

    const payload = {
        contents: formattedContents,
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

    // Lista de modelos ordenada por máxima compatibilidad y disponibilidad global
    // Usamos los alias canónicos que Google garantiza en todas las cuentas
    const MODELOS_A_PROBAR = [
        { name: 'gemini-1.5-flash-latest', apiVer: 'v1beta' },
        { name: 'gemini-1.5-flash', apiVer: 'v1' },
        { name: 'gemini-1.5-flash', apiVer: 'v1beta' },
        { name: 'gemini-2.0-flash', apiVer: 'v1beta' },
        { name: 'gemini-1.5-pro-latest', apiVer: 'v1beta' },
        { name: 'gemini-1.5-flash-8b', apiVer: 'v1beta' }
    ];

    let ultimoErrorHttp = null;
    let ultimoMensaje = '';

    // Probar a través de cada API Key y cada combinación de Modelo / Versión de API
    for (let k = 0; k < apiKeys.length; k++) {
        const apiKeyActual = apiKeys[k];

        for (let m = 0; m < MODELOS_A_PROBAR.length; m++) {
            const { name: modeloActual, apiVer } = MODELOS_A_PROBAR[m];

            try {
                const url = `https://generativelanguage.googleapis.com/${apiVer}/models/${encodeURIComponent(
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
                ultimoErrorHttp = response.status;
                ultimoMensaje = errorData.error?.message || response.statusText || 'Error desconocido';

                // Si este modelo o versión falla (404, 503, 429), salta silenciosamente al siguiente
                continue;
            } catch (errRed) {
                ultimoErrorHttp = 500;
                ultimoMensaje = errRed.message;
            }
        }
    }

    // Si todos fallaron
    if (
        ultimoErrorHttp === 503 ||
        String(ultimoMensaje).toLowerCase().includes('demand') ||
        String(ultimoMensaje).toLowerCase().includes('overloaded')
    ) {
        return res.status(503).json({
            error: 'Los servidores de Google se encuentran ocupados momentáneamente. Por favor, reintenta en unos segundos.'
        });
    }

    return res.status(ultimoErrorHttp || 500).json({
        error: `Servidores de Google no disponibles temporalmente (${ultimoMensaje}).`
    });
}