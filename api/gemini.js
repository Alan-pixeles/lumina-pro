// api/gemini.js - Proxy Lumina Pro con Doble API Key y Cascada Antifallos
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

    // Detección y limpieza de las claves en Vercel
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

    // Cascada jerárquica: si el modelo primario se satura, pasa de inmediato al siguiente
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

    // Formateo y validación de contenidos para Gemini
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

    // Rotación inteligente: prueba clave 1 -> clave 2 y salta entre modelos disponibles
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

                // Si un modelo está saturado o da error, el bucle continúa automáticamente al siguiente
                continue;
            } catch (errRed) {
                ultimoErrorHttp = 500;
                ultimoMensaje = errRed.message;
            }
        }
    }

    // Respuesta en caso de que Google tenga caída masiva en todos sus centros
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