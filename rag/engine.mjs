import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { cosineSimilarity, loadEnvFiles, tokenize } from "./text-utils.mjs";
import { embedWithGemini } from "./embeddings.mjs";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

const DEFAULT_GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
  "gemini-flash-latest"
];

let cachedWorkingGeminiModel = null;

let cachedIndex = null;
let cachedIndexMtime = 0;

/**
 * Load the compiled RAG index from src/data/rag-index.json with mtime caching.
 */
export function loadRagIndex(rootDir = process.cwd()) {
  const localPath = path.join(rootDir, "src", "data", "rag-index.json");
  const moduleRelativePath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "src",
    "data",
    "rag-index.json"
  );
  const indexPath = fs.existsSync(localPath) ? localPath : moduleRelativePath;

  if (fs.existsSync(indexPath)) {
    const stat = fs.statSync(indexPath);
    if (cachedIndex && stat.mtimeMs === cachedIndexMtime) {
      return cachedIndex;
    }
    const parsed = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    cachedIndex = parsed;
    cachedIndexMtime = stat.mtimeMs;
    return cachedIndex;
  }

  // Fallback static require ensures Vercel serverless file tracing bundles rag-index.json
  try {
    const require = createRequire(import.meta.url);
    cachedIndex = require("../src/data/rag-index.json");
    return cachedIndex;
  } catch {
    throw new Error("RAG index not found at src/data/rag-index.json. Run `npm run rag:ingest` first.");
  }
}

/**
 * BM25 lexical scoring over pre-indexed chunks.
 */
function scoreBm25(query, index) {
  const queryTokens = tokenize(query);
  const queryLower = query.toLowerCase();
  const k1 = 1.5;
  const b = 0.75;
  const avgDl = index.avgDocLength || 1;

  return index.chunks.map((chunk) => {
    let score = 0;
    const dl = chunk.length || 1;

    for (const term of queryTokens) {
      const tf = chunk.tf?.[term] || 0;
      if (tf === 0) continue;
      const idf = index.idf?.[term] ?? 0.5;
      const numerator = tf * (k1 + 1);
      const denominator = tf + k1 * (1 - b + b * (dl / avgDl));
      score += idf * (numerator / denominator);
    }

    // Small exact-title & phrase boost for precision engineering identifiers
    const titleLower = chunk.title.toLowerCase();
    for (const term of queryTokens) {
      if (term.length >= 3 && titleLower.includes(term)) {
        score += 0.35;
      }
    }
    if (queryLower.length >= 4 && chunk.content.toLowerCase().includes(queryLower)) {
      score += 1.25;
    }

    return { chunk, bm25Score: score };
  });
}

/**
 * Retrieve top-k chunks using Hybrid Dense Vector + BM25 (Reciprocal Rank Fusion)
 * when embeddings exist, or BM25 Lexical ranking otherwise.
 */
export async function retrieveContext(query, index, { topK = 5, geminiApiKey = "" } = {}) {
  const bm25Results = scoreBm25(query, index)
    .sort((a, b) => b.bm25Score - a.bm25Score);

  const hasEmbeddings = Boolean(index.embeddingModel) &&
    index.chunks.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);

  let retrievalMode = "BM25_LEXICAL";
  let denseScoresById = new Map();

  if (hasEmbeddings && geminiApiKey) {
    try {
      const embeddedQuery = await embedWithGemini(query, {
        apiKey: geminiApiKey,
        taskType: "RETRIEVAL_QUERY",
        preferredModel: index.embeddingModel
      });

      if (embeddedQuery?.values) {
        retrievalMode = "HYBRID_VECTOR_BM25";
        const denseRanked = index.chunks
          .map((chunk) => ({
            id: chunk.id,
            cosine: cosineSimilarity(embeddedQuery.values, chunk.embedding)
          }))
          .sort((a, b) => b.cosine - a.cosine);

        denseRanked.forEach((item, rank) => {
          denseScoresById.set(item.id, { cosine: item.cosine, rank });
        });
      }
    } catch {
      // Gracefully fall back to BM25 if embedding API hits transient limit
      retrievalMode = "BM25_LEXICAL_FALLBACK";
    }
  }

  const bm25RankById = new Map();
  bm25Results.forEach((item, rank) => {
    bm25RankById.set(item.chunk.id, { bm25: item.bm25Score, rank });
  });

  const RRF_K = 60;
  const fused = index.chunks.map((chunk) => {
    const bm25Info = bm25RankById.get(chunk.id) || { bm25: 0, rank: index.chunks.length };
    const denseInfo = denseScoresById.get(chunk.id);

    let score;
    if (denseInfo && retrievalMode === "HYBRID_VECTOR_BM25") {
      // Reciprocal Rank Fusion weighted slightly toward semantic vector + strong exact match
      const rrfDense = 1 / (RRF_K + denseInfo.rank + 1);
      const rrfBm25 = bm25Info.bm25 > 0 ? 1 / (RRF_K + bm25Info.rank + 1) : 0;
      score = rrfDense * 1.15 + rrfBm25;
    } else {
      score = bm25Info.bm25;
    }

    return {
      chunk,
      score,
      bm25Score: bm25Info.bm25,
      cosineScore: denseInfo ? denseInfo.cosine : null
    };
  });

  const ranked = fused.sort((a, b) => b.score - a.score);
  const top = ranked.slice(0, topK);

  // If no lexical/dense hits at all, still provide overview + contact chunks for graceful handling
  const hasAnySignal = top.some((item) => item.score > 0);
  const selected = hasAnySignal
    ? top
    : ranked.filter((item) => item.chunk.category === "overview" || item.chunk.category === "contact").slice(0, topK);

  const maxScore = Math.max(...selected.map((s) => s.score), 0.0001);

  return {
    retrievalMode,
    chunks: selected.map((item) => ({
      id: item.chunk.id,
      title: item.chunk.title,
      route: item.chunk.route,
      category: item.chunk.category,
      source: item.chunk.source,
      content: item.chunk.content,
      relevance: Number(Math.min(1, item.score / maxScore).toFixed(2)),
      rawScore: Number(item.score.toFixed(4))
    }))
  };
}

function buildSystemPrompt(retrievedChunks) {
  const formattedSources = retrievedChunks
    .map(
      (c, i) =>
        `[SOURCE ${i + 1}] Title: ${c.title} | Page: ${c.route}\n${c.content}`
    )
    .join("\n\n---\n\n");

  return [
    "You are the Technical Engineering Assistant for Saikrupa Engineering Works (SKE), located in Udhana GIDC, Surat, Gujarat.",
    "Answer the user's question accurately using ONLY the verified retrieved website sources below.",
    "Rules:",
    "1. Cite exact figures, tolerances (e.g., ±0.005mm), machinery names (e.g., Jyoti DX200 CNC), and product details from the sources.",
    "2. If pricing, lead times, custom dimensions, or details not present in the sources are requested, clearly state what is not published on the website and guide the user to submit an engineering specification via the Technical Briefing page (/briefing) or email info@saikrupaengineering.in.",
    "3. Keep responses concise, structured, and technical—matching SKE's precision engineering tone.",
    "4. Reference source indices like [1] or page paths (e.g., /products, /laboratory, /archive, /briefing) naturally where helpful.",
    "",
    "RETRIEVED CONTEXT:",
    formattedSources
  ].join("\n");
}

/**
 * Discover available text-chat Flash models via Gemini /v1beta/models.
 */
async function discoverGeminiFlashModels(apiKey) {
  const res = await fetch(`${GEMINI_API_BASE}/models?key=${encodeURIComponent(apiKey)}`);
  if (!res.ok) return [];
  const data = await res.json();
  const models = data?.models || [];
  return models
    .filter(
      (m) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes("generateContent") &&
        /flash/i.test(m.name) &&
        !/(tts|image|transcribe|robotics|lyria|computer-use)/i.test(m.name)
    )
    .map((m) => m.name.replace(/^models\//, ""));
}

async function callGeminiChat({ apiKey, preferredModel, systemPrompt, history, query }) {
  const ordered = [
    preferredModel,
    cachedWorkingGeminiModel,
    ...DEFAULT_GEMINI_MODELS
  ].filter(Boolean);
  const candidates = [...new Set(ordered)];

  const contents = [
    ...history.slice(-6).map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: String(msg.content || "") }]
    })),
    { role: "user", parts: [{ text: query }] }
  ];

  let lastError = null;
  let triedDiscovery = false;
  const RETRYABLE_STATUSES = new Set([404, 429, 500, 503]);

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 900
          }
        })
      });
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (cachedWorkingGeminiModel === model) {
        cachedWorkingGeminiModel = null;
      }
      continue;
    }

    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text)
        .filter(Boolean)
        .join("\n")
        .trim();
      if (text) {
        cachedWorkingGeminiModel = model;
        return { provider: "gemini", model, answer: text };
      }
    }

    const errText = await res.text().catch(() => "");
    lastError = new Error(`Gemini (${model}) error ${res.status}: ${errText}`);
    if (cachedWorkingGeminiModel === model) {
      cachedWorkingGeminiModel = null;
    }

    if (!RETRYABLE_STATUSES.has(res.status)) {
      break;
    }

    if (!triedDiscovery && i === candidates.length - 1) {
      triedDiscovery = true;
      const discovered = await discoverGeminiFlashModels(apiKey);
      for (const d of discovered) {
        if (!candidates.includes(d)) {
          candidates.push(d);
        }
      }
    }
  }

  throw lastError || new Error("Gemini generation failed");
}

async function callOpenRouterChat({ apiKey, preferredModel, systemPrompt, history, query }) {
  const model = preferredModel || "openrouter/free";
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.slice(-6).map((msg) => ({
      role: msg.role === "assistant" ? "assistant" : "user",
      content: String(msg.content || "")
    })),
    { role: "user", content: query }
  ];

  const res = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
      "HTTP-Referer": "https://ske-v1.vercel.app",
      "X-Title": "Saikrupa Engineering Works RAG"
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      max_tokens: 900
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenRouter (${model}) error ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error("OpenRouter returned an empty completion");
  }

  return {
    provider: "openrouter",
    model: data?.model || model,
    answer: text
  };
}

/**
 * Full RAG query execution: Retrieve -> Ground -> Generate (with multi-provider fallback).
 */
export async function runRagQuery({
  query,
  history = [],
  provider = "auto",
  apiKeyOverride = "",
  rootDir = process.cwd()
}) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) {
    throw new Error("Query must be a non-empty string.");
  }

  const env = loadEnvFiles(rootDir);
  const index = loadRagIndex(rootDir);

  let geminiKey = env.GEMINI_API_KEY || "";
  let openrouterKey = env.OPENROUTER_API_KEY || "";

  // Optional in-memory testing key from client UI when server env isn't configured yet
  if (apiKeyOverride) {
    if (provider === "openrouter" || apiKeyOverride.startsWith("sk-or-")) {
      if (!openrouterKey) openrouterKey = apiKeyOverride;
    } else if (!geminiKey) {
      geminiKey = apiKeyOverride;
    }
  }

  const retrieval = await retrieveContext(cleanQuery, index, {
    topK: 5,
    geminiApiKey: geminiKey
  });

  const systemPrompt = buildSystemPrompt(retrieval.chunks);

  // Determine provider execution order
  const order = [];
  if (provider === "gemini" && geminiKey) {
    order.push("gemini");
    if (openrouterKey) order.push("openrouter");
  } else if (provider === "openrouter" && openrouterKey) {
    order.push("openrouter");
    if (geminiKey) order.push("gemini");
  } else {
    if (geminiKey) order.push("gemini");
    if (openrouterKey) order.push("openrouter");
  }

  const errors = [];
  for (const target of order) {
    try {
      const result = target === "gemini"
        ? await callGeminiChat({
            apiKey: geminiKey,
            preferredModel: env.GEMINI_MODEL || "",
            systemPrompt,
            history,
            query: cleanQuery
          })
        : await callOpenRouterChat({
            apiKey: openrouterKey,
            preferredModel: env.OPENROUTER_MODEL || "",
            systemPrompt,
            history,
            query: cleanQuery
          });

      return {
        answer: result.answer,
        provider: result.provider,
        model: result.model,
        retrievalMode: retrieval.retrievalMode,
        citations: retrieval.chunks,
        indexedChunks: index.docCount
      };
    } catch (err) {
      errors.push(err.message);
    }
  }

  // Graceful Retrieval-Only Mode if no API keys are configured or all providers failed
  const summaryLines = retrieval.chunks
    .slice(0, 3)
    .map((c, idx) => `[${idx + 1}] **${c.title}** (${c.route})\n${c.content}`)
    .join("\n\n");

  const notice = order.length === 0
    ? "No free LLM API key is configured on the server yet (`GEMINI_API_KEY` or `OPENROUTER_API_KEY`). Showing direct RAG retrieval results from the SKE knowledge index:"
    : `LLM provider error (${errors.join(" | ")}). Showing direct RAG retrieval results from the SKE knowledge index:`;

  return {
    answer: `${notice}\n\n${summaryLines}`,
    provider: "retrieval-only",
    model: "bm25-local-retriever",
    retrievalMode: retrieval.retrievalMode,
    citations: retrieval.chunks,
    indexedChunks: index.docCount,
    warning: order.length === 0 ? "MISSING_API_KEY" : errors.join(" | ")
  };
}

/**
 * Return safe, non-secret status metadata about the RAG index and configured providers.
 */
export function getRagStatus(rootDir = process.cwd()) {
  const env = loadEnvFiles(rootDir);
  const index = loadRagIndex(rootDir);

  const sources = {};
  for (const chunk of index.chunks) {
    sources[chunk.route] = (sources[chunk.route] || 0) + 1;
  }

  return {
    status: "operational",
    generatedAt: index.generatedAt,
    docCount: index.docCount,
    embeddingModel: index.embeddingModel,
    embeddingDim: index.embeddingDim,
    routesIndexed: sources,
    providersConfigured: {
      gemini: Boolean(env.GEMINI_API_KEY),
      openrouter: Boolean(env.OPENROUTER_API_KEY)
    },
    defaultModels: {
      gemini: env.GEMINI_MODEL || DEFAULT_GEMINI_MODELS[0],
      openrouter: env.OPENROUTER_MODEL || "openrouter/free"
    }
  };
}
