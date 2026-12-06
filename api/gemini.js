// ========================================================
// LUMINA PRO - VERCEL SERVERLESS GEMINI PROXY (CON SMART FALLBACK)
// api/gemini.js
// ========================================================

export default async function handler(req, res) {
    // Encabezados CORS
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

        // 1. Armar el contenido del mensaje o historial conversacional
        let contentsPayload = [];

        if (Array.isArray(history) && history.length > 0) {
            contentsPayload = history;
        } else {
            const contenidoTexto = prompt || message || '';
            const partesUsuario = [];

            if (Array.isArray(parts) && parts.length > 0) {
                partesUsuario.push(...parts);
            } else if (contenidoTexto) {
                partesUsuario.push({ text: contenidoTexto });
            }

            if (partesUsuario.length === 0) {
                return res.status(400).json({ error: 'No se recibió ningún contenido para procesar.' });
            }

            contentsPayload = [{ role: 'user', parts: partesUsuario }];
        }

        // Construir cuerpo de petición
        const geminiRequestBody = {
            contents: contentsPayload
        };

        if (systemInstruction && typeof systemInstruction === 'string' && systemInstruction.trim().length > 0) {
            geminiRequestBody.systemInstruction = {
                parts: [{ text: systemInstruction }]
            };
        }

        // 2. SISTEMA DE RESPALDO EN CASCADA (SMART FALLBACK)
        // Mapea los modelos de Lumina Pro a los modelos oficiales activos de Google.
        // Si uno falla o está saturado ("high demand"), pasa de inmediato al siguiente sin alertar al usuario.
        const CASCADA_MODELOS = {
            'gemini-2.5-flash': ['gemini-1.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash-8b'],
            'gemini-3.5-flash': ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro'],
            'gemini-3.5-flash-lite': ['gemini-1.5-flash-8b', 'gemini-1.5-flash', 'gemini-2.0-flash']
        };

        // Si el modelo pedido no está en la lista, usamos la cascada más rápida y estable
        const modelosAProbar = CASCADA_MODELOS[model] || ['gemini-1.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash-8b'];

        let textoGenerado = '';
        let modeloExitoso = '';
        let ultimoError = '';

        // Probar cada modelo en secuencia hasta que uno responda exitosamente
        for (const candidateModel of modelosAProbar) {
            try {
                const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${candidateModel}:generateContent?key=${apiKey}`;

                const geminiRes = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(geminiRequestBody)
                });

                const geminiData = await geminiRes.json();

                // Si Google devolvió un error (503 saturado, 404, 429 cuota, etc.), pasamos al siguiente
                if (!geminiRes.ok || geminiData.error) {
                    ultimoError = geminiData.error?.message || `HTTP ${geminiRes.status}`;
                    console.warn(`El modelo ${candidateModel} reportó sobrecarga o error: ${ultimoError}. Saltando al modelo de respaldo...`);
                    continue; 
                }

                // Si obtuvimos respuesta válida, extraemos el texto y salimos del bucle
                if (
                    geminiData.candidates &&
                    geminiData.candidates[0] &&
                    geminiData.candidates[0].content &&
                    Array.isArray(geminiData.candidates[0].content.parts)
                ) {
                    textoGenerado = geminiData.candidates[0].content.parts
                        .map(p => p.text || '')
                        .join('');

                    if (textoGenerado && textoGenerado.trim().length > 0) {
                        modeloExitoso = candidateModel;
                        break; // ¡Respuesta conseguida con éxito!
                    }
                }
            } catch (fetchErr) {
                ultimoError = fetchErr.message;
                console.warn(`Fallo de red en ${candidateModel}: ${ultimoError}. Reintentando con siguiente modelo...`);
            }
        }

        // Si ningún modelo pudo responder (caso extremo de API Key inválida o sin conexión total)
        if (!textoGenerado) {
            return res.status(503).json({
                error: `Los servidores de Google se encuentran ocupados momentáneamente. Por favor, reintenta tu pregunta en unos segundos.`
            });
        }

        // Retornar la respuesta generada limpiamente
        return res.status(200).json({
            text: textoGenerado,
            model: modeloExitoso
        });

    } catch (error) {
        console.error('Error general en api/gemini.js:', error);
        return res.status(500).json({
            error: 'Ocurrió un error inesperado al procesar tu solicitud.'
        });
    }
}