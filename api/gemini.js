// api/gemini.js - Proxy Lumina Pro con verificación de API Keys y cascada de respaldo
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

    // 1. Detección y limpieza de las claves en Vercel
    const envKeys = process.env.GEMINI_API_KEY || '';
    const apiKeys = envKeys
        .split(',')
        .map((k) => k.trim())
        .filter((k) => k.length > 5);

    // =========================================================================
    // BLOQUE TEMPORAL DE COMPROBACIÓN (Se activa cuando abres el enlace en el navegador)
    // =========================================================================
    if (req.method === 'GET') {
        return res.status(200).json({
            ok: true,
            clavesCargadas: apiKeys.length,
            mensaje:
                apiKeys.length === 2
                    ? '¡Perfecto! Ambas claves están correctamente conectadas y activas.'
                    : `Se han detectado ${apiKeys.length} clave(s). Si querías 2, asegúrate de pegarlas separadas por coma en Vercel.`
        });
    }
    // =========================================================================

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido. Utiliza POST.' });
    }

    if (apiKeys.length === 0) {
        return res.status(500).json({
            error: 'Falta configurar la variable GEMINI_API_KEY en Vercel.'
        });
    }

    const { model, prompt, contents, systemInstruction, history } = req.body || {};

    // 2. Cascada contra saturación de Google
    const CASCADA_MODELOS = {
        'gemini-3.5-flash': [
            'gemini-2.0-flash',
            'gemini-1.5-flash',
            'gemini-1.5-flash-8b',
            'gemini-1.5-pro'
        ],
        'gemini-2.5-flash': [
            'gemini-1.5-flash',
            'gemini-1.5-flash-8b',
            'gemini-2.0-flash'
        ],
        'gemini-3.5-flash-lite': [
            'gemini-1.5-flash-8b',
            'gemini-1.5-flash',
            'gemini-2.0-flash'
        ]
    };

    const modeloSolicitado = model || 'gemini-3.5-flash';
    const listaModelos = CASCADA_MODELOS[modeloSolicitado] || [
        'gemini-1.5-flash',
        'gemini-2.0-flash',
        'gemini-1.5-flash-8b'
    ];

    // 3. Normalización del historial y prompt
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

    let ultimoErrorHttp = null;
    let ultimoMensaje = '';

    // 4. Intentar con cada clave y cada modelo
    for (let k = 0; k < apiKeys.length; k++) {
        const apiKeyActual = apiKeys[k];

        for (let m = 0; m < listaModelos.length; m++) {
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
                ultimoErrorHttp = response.status;
                ultimoMensaje = errorData.error?.message || response.statusText || 'Error desconocido';

                // Si Google está saturado (503) o con límite (429), pasa al siguiente modelo
                continue;
            } catch (errRed) {
                ultimoErrorHttp = 500;
                ultimoMensaje = errRed.message;
            }
        }
    }

    if (
        ultimoErrorHttp === 503 ||
        String(ultimoMensaje).toLowerCase().includes('demand') ||
        String(ultimoMensaje).toLowerCase().includes('overloaded')
    ) {
        return res.status(503).json({
            error: 'Los servidores de Google se encuentran ocupados momentáneamente. Por favor, reintenta tu pregunta en unos segundos.'
        });
    }

    return res.status(ultimoErrorHttp || 500).json({
        error: `Error al conectar con los servidores de IA (${ultimoMensaje}).`
    });
}