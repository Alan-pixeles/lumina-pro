// api/gemini.js — Proxy para Lumina Pro en Vercel
// Usa GEMINI_API_KEY del entorno (configurada en Vercel)

const ORIGENES_PERMITIDOS = ["https://lumina-pro-phi.vercel.app"];

export default async function handler(req, res) {
  // CORS solo para el dominio oficial de Lumina Pro
  const origin = req.headers.origin || "";
  if (ORIGENES_PERMITIDOS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.status(200).end();
    return;
  }

  // Seguridad: rechazar orígenes no autorizados (opcional, flexible)
  // Si quieres ser estricto, descomenta las siguientes líneas:
  // if (origin && !ORIGENES_PERMITIDOS.includes(origin)) {
  //   return res.status(403).json({ error: "Origen no permitido" });
  // }

  try {
    const url = new URL(req.url, `https://${req.headers.host}`);
    const modeloParam = url.searchParams.get("model") || "gemini-3.5-flash-lite";

    // Si es GET simple, devolver lista básica de modelos disponibles
    if (req.method === "GET" && !req.body) {
      // Intentamos consultar la lista oficial de Google (con la clave del entorno)
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY no configurada en Vercel" });
      }

      const modelosRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
        { headers: { "Content-Type": "application/json" } }
      );

      if (!modelosRes.ok) {
        const errText = await modelosRes.text();
        return res.status(502).json({ error: "Error al consultar modelos de Gemini", detalle: errText });
      }

      const datosModelos = await modelosRes.json();
      return res.status(200).json({
        proxy: "Lumina Pro",
        url_permitida: ORIGENES_PERMITIDOS[0],
        modelos_disponibles: datosModelos.models ? datosModelos.models.map(m => m.name) : [],
        sugerido: "gemini-3.5-flash-lite"
      });
    }

    // POST: generación de contenido (consultas de la app)
    if (req.method === "POST") {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY no configurada en Vercel" });
      }

      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const prompt = body.prompt || body.text || body.mensaje || "";
      const role = body.role || "general";
      const modelo = url.searchParams.get("model") || body.model || "gemini-3.5-flash-lite";

      if (!prompt && !body.fileName) {
        return res.status(400).json({ error: "Se requiere prompt o archivo" });
      }

      // Construimos el contenido para Gemini
      const contenido = [
        {
          role: "user",
          parts: [
            {
              text: `[Rol: ${role}]\n${prompt || "(archivo adjunto indicado: " + (body.fileName || "ninguno") + ")"}`,
            },
          ],
        },
      ];

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: contenido, generationConfig: { temperature: 0.7, maxOutputTokens: 2048 } }),
        }
      );

      if (!geminiRes.ok) {
        const errText = await geminiRes.text();
        // Manejo básico de saturación (503) con mensaje claro
        if (geminiRes.status === 503) {
          return res.status(503).json({ error: "Servicio de Gemini saturado temporalmente. Intenta en unos segundos.", detalle: errText });
        }
        return res.status(502).json({ error: "Respuesta no válida de Gemini", detalle: errText, status: geminiRes.status });
      }

      const geminiData = await geminiRes.json();
      const textoRespuesta = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || "Sin respuesta generada.";

      return res.status(200).json({
        proxy: "Lumina Pro",
        rol: role,
        modelo_usado: modelo,
        respuesta: textoRespuesta,
        origen_permitido: ORIGENES_PERMITIDOS[0],
      });
    }

    return res.status(405).json({ error: "Método no permitido" });
  } catch (e) {
    return res.status(500).json({ error: "Error interno del proxy Lumina Pro", mensaje: e.message });
  }
}
