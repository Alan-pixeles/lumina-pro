const ORIGENES_PERMITIDOS = new Set([
  "https://lumina-pro-phi.vercel.app"
]);

const MODELOS_RESPALDO = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash",
  "gemini-1.5-flash",
  "gemini-pro"
];

const INSTRUCCIONES = {
  general:
    "Eres Lumina Pro, un asistente de inteligencia artificial en español neutro. Responde de forma clara, útil y profesional.",
  negocios:
    "Eres Lumina Pro en modo Negocios. Ayudas con estrategia empresarial, marketing, finanzas, ventas y emprendimiento. Responde en español neutro.",
  excel:
    "Eres Lumina Pro en modo Excel. Ayudas con fórmulas, tablas, análisis de datos y automatización de hojas de cálculo. Responde en español neutro.",
  profesor:
    "Eres Lumina Pro en modo Profesor. Explicas con claridad, ejemplos y material didáctico. Responde en español neutro.",
  codigo:
    "Eres Lumina Pro en modo Código. Eres un ingeniero de software senior. Cuando el usuario pida código web, debes devolver SIEMPRE un único bloque html con el archivo COMPLETO desde <!DOCTYPE html> hasta </html>, incluyendo <head>, <style>, <body> y <script>. No omitas el inicio ni el final. Si el archivo es largo, reduce efectos antes de recortar código.",
  traductor:
    "Eres Lumina Pro en modo Traductor. Traduces y adaptas textos entre idiomas manteniendo el significado y el tono. Responde en español neutro."
};

function textoInstruccion(rol, prompt) {
  const base = INSTRUCCIONES[rol] || INSTRUCCIONES.general;

  const pideCodigo =
    rol === "codigo" ||
    /c[oó]digo|html|css|javascript|script|p[aá]gina|web|crear|árbol|navidad/i.test(prompt);

  const reglaCodigo = pideCodigo
    ? " REGLA OBLIGATORIA: Si entregas código web, devuelve un único bloque html con el archivo completo desde <!DOCTYPE html> hasta </html>, incluyendo <head>, <style>, <body> y <script>. No omitas ninguna parte. No devuelvas fragmentos sueltos. Si es largo, reduce efectos antes de recortar código."
    : "";

  return base + reglaCodigo;
}

module.exports = async (req, res) => {
  const origen = req.headers.origin;

  if (origen && ORIGENES_PERMITIDOS.has(origen)) {
    res.setHeader("Access-Control-Allow-Origin", origen);
  }

  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method === "GET" && req.query && req.query.test === "1") {
    return res.status(200).json({ ok: true, respuesta: "Hola!" });
  }

  if (origen && !ORIGENES_PERMITIDOS.has(origen)) {
    return res.status(403).json({ error: "Origen no permitido" });
  }

  const API_KEY = process.env.GEMINI_API_KEY;

  if (!API_KEY) {
    return res.status(500).json({
      error: "Falta GEMINI_API_KEY en las variables de entorno de Vercel"
    });
  }

  let body = req.body;

  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch (error) {
      return res.status(400).json({ error: "JSON inválido" });
    }
  }

  body = body || {};

  const prompt = String(body.prompt || body.message || "").trim();

  if (!prompt) {
    return res.status(400).json({ error: "Falta el prompt" });
  }

  const rol = body.role || "general";
  const fileName = body.fileName || null;
  const solicitado =
    (req.query && req.query.model) || body.model || "gemini-3.5-flash-lite";

  const modelos = [
    solicitado,
    ...MODELOS_RESPALDO.filter((modelo) => modelo !== solicitado)
  ];

  const systemInstruction = {
    parts: [{ text: textoInstruccion(rol, prompt) }]
  };

  let ultimoError = "No se pudo obtener respuesta";

  for (const modelo of modelos) {
    const modeloLimpio = String(modelo).replace(/^models\//, "");

    const endpoint =
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(modeloLimpio) +
      ":generateContent?key=" +
      API_KEY;

    const payload = {
      systemInstruction,
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature: 0.7,
        topP: 0.95,
        maxOutputTokens: 32768
      }
    };

    try {
      let respuesta = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      let raw = await respuesta.text();
      let data;

      try {
        data = JSON.parse(raw);
      } catch (error) {
        data = { error: { message: raw } };
      }

      if (!respuesta.ok) {
        ultimoError =
          (data && data.error && data.error.message) ||
          "HTTP " + respuesta.status;

        if (/maxOutputTokens|max_output_tokens/i.test(ultimoError)) {
          payload.generationConfig.maxOutputTokens = 8192;

          respuesta = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });

          raw = await respuesta.text();

          try {
            data = JSON.parse(raw);
          } catch (error) {
            data = { error: { message: raw } };
          }

          if (!respuesta.ok) {
            ultimoError =
              (data && data.error && data.error.message) ||
              "HTTP " + respuesta.status;
            continue;
          }
        } else {
          continue;
        }
      }

      const candidate = data.candidates && data.candidates[0];

      const texto =
        candidate &&
        candidate.content &&
        candidate.content.parts &&
        candidate.content.parts
          .map((parte) => parte.text || "")
          .join("")
          .trim();

      if (!texto) {
        ultimoError =
          (data.promptFeedback && data.promptFeedback.blockReason) ||
          "Respuesta vacía";
        continue;
      }

      return res.status(200).json({
        respuesta: texto,
        reply: texto,
        text: texto,
        modelo: modeloLimpio,
        finishReason: candidate.finishReason || null,
        fileName
      });
    } catch (error) {
      ultimoError = error.message || String(error);
    }
  }

  return res.status(502).json({
    error: "No se pudo conectar con Gemini",
    detalle: ultimoError
  });
};
