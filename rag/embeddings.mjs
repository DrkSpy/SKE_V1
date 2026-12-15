const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

const EMBEDDING_MODELS = [
  "gemini-embedding-001",
  "gemini-embedding-2",
  "text-embedding-004"
];

/**
 * Request a dense embedding vector from the Gemini API.
 * Tries preferred/fallback models automatically if one is unavailable.
 */
export async function embedWithGemini(text, {
  apiKey,
  taskType = "RETRIEVAL_QUERY",
  preferredModel = null,
  title = undefined
}) {
  if (!apiKey) return null;

  const candidates = preferredModel
    ? [preferredModel, ...EMBEDDING_MODELS.filter((m) => m !== preferredModel)]
    : EMBEDDING_MODELS;

  let lastError = null;

  for (const model of candidates) {
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      model: `models/${model}`,
      content: {
        parts: [{ text }]
      },
      taskType
    };
    if (title && taskType === "RETRIEVAL_DOCUMENT") {
      body.title = title;
    }

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (res.ok) {
      const data = await res.json();
      const values = data?.embedding?.values;
      if (Array.isArray(values) && values.length > 0) {
        return { model, values };
      }
    }

    const errText = await res.text().catch(() => "");
    lastError = new Error(`Gemini embedContent (${model}) failed (${res.status}): ${errText}`);

    // Only try fallback model on 404/400 (model not found/unsupported); abort on auth/rate errors.
    if (res.status !== 404 && res.status !== 400) {
      break;
    }
  }

  throw lastError || new Error("No Gemini embedding model succeeded");
}

/**
 * Batch embed an array of chunks using Gemini batchEmbedContents when available,
 * falling back to sequential embedContent.
 */
export async function embedDocumentsWithGemini(docs, { apiKey, preferredModel = null }) {
  if (!apiKey || docs.length === 0) return { model: null, vectors: [] };

  const candidates = preferredModel
    ? [preferredModel, ...EMBEDDING_MODELS.filter((m) => m !== preferredModel)]
    : EMBEDDING_MODELS;

  for (const model of candidates) {
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`;
    const requests = docs.map((doc) => ({
      model: `models/${model}`,
      content: { parts: [{ text: `${doc.title}\n${doc.content}` }] },
      taskType: "RETRIEVAL_DOCUMENT",
      title: doc.title
    }));

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requests })
    });

    if (res.ok) {
      const data = await res.json();
      const embeddings = data?.embeddings;
      if (Array.isArray(embeddings) && embeddings.length === docs.length) {
        return {
          model,
          vectors: embeddings.map((e) => e.values)
        };
      }
    }

    if (res.status !== 404 && res.status !== 400) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini batchEmbedContents (${model}) failed (${res.status}): ${errText}`);
    }
  }

  // Fallback to individual embedContent calls
  const vectors = [];
  let usedModel = null;
  for (const doc of docs) {
    const result = await embedWithGemini(`${doc.title}\n${doc.content}`, {
      apiKey,
      taskType: "RETRIEVAL_DOCUMENT",
      preferredModel: usedModel || preferredModel,
      title: doc.title
    });
    usedModel = result.model;
    vectors.push(result.values);
  }
  return { model: usedModel, vectors };
}
