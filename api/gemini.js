// api/gemini.js - Proxy Lumina Pro con Parser Universal, Gemini 2.5 y Doble API Key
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

    // 1. Detección y limpieza de API Keys configuradas en Vercel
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

    // 2. Parser Universal: asegura decodificación correcta aunque Vercel lo reciba como string
    let body = req.body;
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch (e) {
            body = {};
        }
    }
    body = body || {};

    // 3. Extracción tolerante a cualquier formato de entrada
    const rawItems = Array.isArray(body.contents) && body.contents.length > 0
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

    let formattedContents = [];

    // Procesar historial existente
    for (const item of rawItems) {
        if (!item) continue;

        let role = 'user';
        if (item.role === 'model' || item.role === 'assistant') {
            role = 'model';
        }

        let parts = [];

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

        if (parts.length > 0) {
            formattedContents.push({ role, parts });
        }
    }

    // Si llegó un prompt independiente, adjuntarlo
    if (promptText) {
        const lastTurn = formattedContents[formattedContents.length - 1];
        const alreadyHasIt = lastTurn && lastTurn.role === 'user' &&
            lastTurn.parts.some(p => p.text && p.text.trim() === promptText);

        if (!alreadyHasIt) {
            formattedContents.push({
                role: 'user',
                parts: [{ text: promptText }]
            });
        }
    }

    // Si aún está vacío, rescatar el texto disponible
    if (formattedContents.length === 0) {
        if (promptText) {
            formattedContents.push({
                role: 'user',
                parts: [{ text: promptText }]
            });
        } else {
            return res.status(400).json({ error: 'No se detectó texto en la solicitud.' });
        }
    }

    // 4. Normalización para Google: alternancia estricta usuario <-> modelo
    const turnosValidados = [];
    for (const turn of formattedContents) {
        const prev = turnosValidados[turnosValidados.length - 1];
        if (prev && prev.role === turn.role) {
            prev.parts.push(...turn.parts);
        } else {
            turnosValidados.push({ role: turn.role, parts: [...turn.parts] });
        }
    }

    while (turnosValidados.length > 0 && turnosValidados[0].role !== 'user') {
        turnosValidados.shift();
    }
    while (turnosValidados.length > 0 && turnosValidados[turnosValidados.length - 1].role !== 'user') {
        turnosValidados.pop();
    }

    if (turnosValidados.length === 0) {
        turnosValidados.push({
            role: 'user',
            parts: [{ text: promptText || 'Hola' }]
        });
    }

    // Configuración para la API de Google
    const payload = {
        contents: turnosValidados,
        generationConfig: {
            temperature: 0.7,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 8192
        }
    };

    const sysInstruction = (typeof body.systemInstruction === 'string' ? body.systemInstruction : '').trim();
    if (sysInstruction) {
        payload.systemInstruction = {
            parts: [{ text: sysInstruction }]
        };
    }

    // 5. Lista de modelos oficiales vigentes en Google AI
    const MODELOS_CANDIDATOS = [
        'gemini-2.5-flash',
        'gemini-1.5-flash',
        'gemini-2.0-flash',
        'gemini-2.5-pro'
    ];

    let ultimoErrorHttp = null;
    let ultimoMensaje = '';

    // 6. Bucle de ejecución: prueba Clave 1 y Clave 2, rotando modelos si alguno se satura
    for (let k = 0; k < apiKeys.length; k++) {
        const apiKeyActual = apiKeys[k];
        let claveAgotada = false;

        for (let m = 0; m < MODELOS_CANDIDATOS.length; m++) {
            if (claveAgotada) break;

            const modeloActual = MODELOS_CANDIDATOS[m];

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

                // Si la clave agotó su cuota por minuto (429), pasar inmediatamente a la siguiente clave
                if (response.status === 429) {
                    claveAgotada = true;
                    break;
                }

                // Si Google da 503 (ocupado) o 404, continúa al siguiente modelo de la lista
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