const ORIGENES_PERMITIDOS = ["https://lumina-pro-phi.vercel.app"];
const MODELOS_RESPALDO = ["gemini-1.5-flash", "gemini-pro", "gemini-3.5-flash-lite"];

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  if (ORIGENES_PERMITIDOS.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY no configurada" });

  if (req.method === "GET") {
    return res.status(200).json({ proxy: "Lumina Pro", url_permitida: ORIGENES_PERMITIDOS[0], ok: true });
  }

  if (req.method === "POST") {
    try {
      const url = new URL(req.url, `https://${req.headers.host}`);
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      const prompt = body.prompt || body.text || body.mensaje || "";
      const rol = body.role || body.rol || "general";
      let modelo = url.searchParams.get("model") || body.model || "gemini-1.5-flash";

      if (!prompt && !body.fileName) return res.status(400).json({ error: "Se requiere prompt" });

      let ultimoError = "";
      for (const m of [modelo, ...MODELOS_RESPALDO.filter(x => x !== modelo)]) {
        try {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: `[Rol: ${rol}]\n${prompt}` }] }],
                generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
              })
            }
          );
          const data = await r.json();
          if (r.ok) {
            const texto = data.candidates?.[0]?.content?.parts?.[0]?.text || "Sin respuesta generada.";
            return res.status(200).json({ proxy: "Lumina Pro", rol, modelo_usado: m, respuesta: texto, reply: texto, text: texto });
          } else {
            ultimoError = (data.error?.message || JSON.stringify(data)).slice(0, 600);
          }
        } catch (e) {
          ultimoError = e.message;
        }
      }
      return res.status(502).json({ error: "Respuesta no válida del proxy: 502", detalle: ultimoError, modelos_intentados: MODELOS_RESPALDO });
    } catch (e) {
      return res.status(500).json({ error: "Error interno", mensaje: e.message });
    }
  }
  return res.status(405).json({ error: "Método no permitido" });
}