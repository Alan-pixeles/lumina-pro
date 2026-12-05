// api/gemini.js — Lumina Pro (simple y robusto)
const ORIGENES_PERMITIDOS = ["https://lumina-pro-phi.vercel.app"];

export default async function handler(req, res) {
  // CORS
  const origin = req.headers.origin || "";
  if (ORIGENES_PERMITIDOS.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY no configurada en Vercel" });

  try {
    // GET /api/gemini para probar
    if (req.method === "GET") {
      return res.status(200).json({
        proxy: "Lumina Pro",
        url_permitida: ORIGENES_PERMITIDOS[0],
        ok: true,
        mensaje: "Proxy funcionando. Usa POST para consultar."
      });
    }

    // POST /api/gemini?model=...
    if (req.method === "POST") {
      const url = new URL(req.url, `https://${req.headers.host}`);
      const body = req.body || {};
      const modelo = url.searchParams.get("model") || body.model || "gemini-3.5-flash-lite";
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
          error: "Respuesta no válida de Gemini",
          status: geminiRes.status,
          detalle: geminiData.error?.message || JSON.stringify(geminiData).slice(0, 800)
        });
      }

      const texto = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || "Sin respuesta generada.";
      return res.status(200).json({
        proxy: "Lumina Pro",
        rol: rol,
        modelo_usado: modelo,
        respuesta: texto,
        reply: texto,
        text: texto
      });
    }

    return res.status(405).json({ error: "Método no permitido" });
  } catch (e) {
    return res.status(500).json({ error: "Error interno del proxy", mensaje: e.message });
  }
}