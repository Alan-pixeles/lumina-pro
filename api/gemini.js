const GOOGLE_BASE = "https://generativelanguage.googleapis.com/v1beta";
const ORIGENES_PERMITIDOS = ["https://TU-APP.vercel.app"];

module.exports = async function handler(req, res) {
  const origen = req.headers.origin;

  if (origen && !ORIGENES_PERMITIDOS.includes(origen)) {
    return res.status(403).json({ error: "Origen no permitido" });
  }

  if (origen) {
    res.setHeader("Access-Control-Allow-Origin", origen);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Falta la variable GEMINI_API_KEY en el servidor" });
  }

  try {
    let url;
    let opciones;

    if (req.method === "GET") {
      url = `${GOOGLE_BASE}/models`;
      opciones = {
        method: "GET",
        headers: { "x-goog-api-key": apiKey }
      };
    } else if (req.method === "POST") {
      const modelo = req.query.model;
      if (!modelo || !/^[a-zA-Z0-9.\-]+$/.test(modelo)) {
        return res.status(400).json({ error: "Modelo no válido" });
      }
      url = `${GOOGLE_BASE}/models/${modelo}:generateContent`;
      opciones = {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(req.body)
      };
    } else {
      return res.status(405).json({ error: "Método no permitido" });
    }

    const respuesta = await fetch(url, opciones);
    const texto = await respuesta.text();

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(respuesta.status).send(texto);
  } catch (err) {
    return res.status(500).json({ error: "Error del servidor: " + err.message });
  }
};
