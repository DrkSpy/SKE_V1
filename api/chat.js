import { runRagQuery } from "../rag/engine.mjs";

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.end();
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ error: "Method not allowed. Use POST." }));
  }

  try {
    let body = req.body;
    if (!body || typeof body === "string") {
      const raw = typeof body === "string"
        ? body
        : await new Promise((resolve, reject) => {
            let data = "";
            req.on("data", (chunk) => { data += chunk; });
            req.on("end", () => resolve(data));
            req.on("error", reject);
          });
      body = raw ? JSON.parse(raw) : {};
    }

    const { query, history = [], provider = "auto", apiKeyOverride = "" } = body;
    const result = await runRagQuery({
      query,
      history,
      provider,
      apiKeyOverride
    });

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(result));
  } catch (err) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ error: err.message || "RAG query failed" }));
  }
}
