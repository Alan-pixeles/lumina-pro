// ========================================================
// LUMINA PRO - VERCEL SERVERLESS GEMINI PROXY
// api/gemini.js
// ========================================================

export default async function handler(req, res) {
    // Configuración de encabezados CORS
    res.setHeader('Access-Control-Allow-Credentials', true);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader(
        'Access-Control-Allow-Headers',
        'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
    );

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido. Solo se acepta POST.' });
    }

    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            return res.status(500).json({
                error: 'GEMINI_API_KEY no configurada en las Variables de Entorno de Vercel.'
            });
        }

        const {
            model,
            systemInstruction,
            history,
            prompt,
            message,
            parts
        } = req.body || {};

        const modeloFinal = model || 'gemini-2.5-flash';
        let contentsPayload = [];

        // 1. Manejo con Memoria Conversacional Multi-Turno
        if (Array.isArray(history) && history.length > 0) {
            contentsPayload = history;
        } else {
            // 2. Fallback para turno individual
            const contenidoTexto = prompt || message || '';
            const partesUsuario = [];

            if (Array.isArray(parts) && parts.length > 0) {
                partesUsuario.push(...parts);
            } else if (contenidoTexto) {
                partesUsuario.push({ text: contenidoTexto });
            }

            if (partesUsuario.length === 0) {
                return res.status(400).json({ error: 'No se recibió ningún contenido ni prompt para procesar.' });
            }

            contentsPayload = [{ role: 'user', parts: partesUsuario }];
        }

        // Construir cuerpo para la API de Gemini
        const geminiRequestBody = {
            contents: contentsPayload
        };

        // Inyectar System Instruction si está presente
        if (systemInstruction && typeof systemInstruction === 'string' && systemInstruction.trim().length > 0) {
            geminiRequestBody.systemInstruction = {
                parts: [{ text: systemInstruction }]
            };
        }

        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modeloFinal}:generateContent?key=${apiKey}`;

        const geminiRes = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(geminiRequestBody)
        });

        const geminiData = await geminiRes.json();

        if (!geminiRes.ok) {
            const errorMsg = geminiData.error?.message || 'Error en el servicio de Google Gemini.';
            return res.status(geminiRes.status).json({ error: errorMsg });
        }

        // Extraer texto devuelto
        let textoGenerado = '';
        if (
            geminiData.candidates &&
            geminiData.candidates[0] &&
            geminiData.candidates[0].content &&
            Array.isArray(geminiData.candidates[0].content.parts)
        ) {
            textoGenerado = geminiData.candidates[0].content.parts
                .map(p => p.text || '')
                .join('');
        }

        return res.status(200).json({
            text: textoGenerado,
            model: modeloFinal
        });

    } catch (error) {
        console.error('Error interno en api/gemini.js:', error);
        return res.status(500).json({
            error: error.message || 'Error interno en el servidor proxy.'
        });
    }
}