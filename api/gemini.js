const ORIGENES_PERMITIDOS = ["https://lumina-pro-phi.vercel.app"];
const MODELOS = ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash", "gemini-pro"];

async function llamarGemini(apiKey, modelo, texto) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: texto }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
      })
    }
  );
  const data = await r.json();
  return { ok: r.ok, status: r.status, data };
}

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  if (ORIGENES_PERMITIDOS.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY no configurada" });

  const url = new URL(req.url, `https://${req.headers.host}`);

  // GET diagnóstico
  if (req.method === "GET") {
    try {
      // /api/gemini?listar=1  -> modelos disponibles para tu clave
      if (url.searchParams.get("listar")) {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
        const j = await r.json();
        const modelos = (j.models || [])
          .filter(m => m.supportedGenerationMethods?.includes("generateContent"))
          .map(m => m.name.replace("models/", ""));
        return res.status(200).json({ status_google: r.status, modelos, error_google: j.error?.message || null });
      }
      // /api/gemini?test=1  -> hace una llamada real a Gemini
      if (url.searchParams.get("test")) {
        const modelo = url.searchParams.get("model") || MODELOS[0];
        const r = await llamarGemini(apiKey, modelo, "hola");
        return res.status(200).json({
          modelo,
          status_google: r.status,
          ok: r.ok,
          respuesta: r.ok ? (r.data.candidates?.[0]?.content?.parts?.[0]?.text || "") : null,
          error_google: r.ok ? null : (r.data.error?.message || JSON.stringify(r.data).slice(0, 500))
        });
      }
      return res.status(200).json({ proxy: "Lumina Pro", ok: true, url_permitida: ORIGENES_PERMITIDOS[0] });
    } catch (e) {
      return res.status(500).json({ error: "Fallo en diagnóstico", mensaje: e.message });
    }
  }

  // POST consulta real
  if (req.method === "POST") {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      const prompt = body.prompt || body.text || body.mensaje || "";
      const rol = body.role || body.rol || "general";
      const preferido = url.searchParams.get("model") || body.model || MODELOS[0];

      if (!prompt) return res.status(400).json({ error: "Se requiere prompt" });

      const orden = [preferido, ...MODELOS.filter(m => m !== preferido)];
      const errores = [];

      for (const m of orden) {
        try {
          const r = await llamarGemini(apiKey, m, `[Rol: ${rol}]\n${prompt}`);
          if (r.ok) {
            const texto = r.data.candidates?.[0]?.content?.parts?.[0]?.text || "Sin respuesta generada.";
            return res.status(200).json({ proxy: "Lumina Pro", rol, modelo_usado: m, respuesta: texto, reply: texto, text: texto });
          }
          errores.push({ modelo: m, status: r.status, error: r.data.error?.message || "sin detalle" });
        } catch (e) {
          errores.push({ modelo: m, error: e.message });
        }
      }

      return res.status(502).json({ error: "Gemini no respondió con ningún modelo", errores });
    } catch (e) {
      return res.status(500).json({ error: "Error interno del proxy", mensaje: e.message });
    }
  }

  return res.status(405).json({ error: "Método no permitido" });
}
