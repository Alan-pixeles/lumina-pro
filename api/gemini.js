// api/gemini.js — Proxy Lumina Pro para Vercel
const ORIGENES_PERMITIDOS = ["https://lumina-pro-phi.vercel.app"];
const MODELO_DEFECTO = "gemini-3.5-flash-lite";

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  if (ORIGENES_PERMITIDOS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY no configurada en Vercel" });
  }

  // GET para probar: /api/gemini
  if (req.method === "GET") {
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`
      );
      const j = await r.json();
      return res.status(200).json({
        proxy: "Lumina Pro",
        ok: true,
        url_permitida: ORIGENES_PERMITIDOS[0],
        sugerido: MODELO_DEFECTO,
        modelos_disponibles: j.models ? j.models.map(m => m.name) : []
      });
    } catch (e) {
      return res.status(200).json({
        proxy: "Lumina Pro",
        ok: true,
        url_permitida: ORIGENES_PERMITIDOS[0],
        sugerido: MODELO_DEFECTO,
        nota: "Proxy activo, no se pudo listar modelos: " + e.message
      });
    }
  }

  // POST desde index.html: /api/gemini?model=...
  if (req.method === "POST") {
    try {
      const url = new URL(req.url, `https://${req.headers.host}`);
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      
      const modelo = url.searchParams.get("model") || body.model || MODELO_DEFECTO;
      const prompt = body.prompt || body.text || body.mensaje || "";
      const rol = body.role || body.rol || "general";

      if (!prompt && !body.fileName) {
        return res.status(400).json({ error: "Se requiere prompt" });
      }

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: `[Rol: ${rol}]\n${prompt}` }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
          })
        }
      );

      const geminiData = await geminiRes.json();

      if (!geminiRes.ok) {
        return res.status(502).json({ 
          error: "Error de Gemini", 
          status: geminiRes.status, 
          detalle: JSON.stringify(geminiData).slice(0, 1000) 
        });
      }

      const texto = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || "Sin respuesta generada.";

      // Devuelvo los 3 campos para que tu index.html actual lo lea bien
      // y ya no muestre {"proxy":"Lumina Pro"...}
      return res.status(200).json({
        proxy: "Lumina Pro",
        rol: rol,
        modelo_usado: modelo,
        respuesta: texto,
        reply: texto,
        text: texto
      });

    } catch (e) {
      return res.status(500).json({ error: "Error interno del proxy", mensaje: e.message });
    }
  }

  return res.status(405).json({ error: "Método no permitido" });
}