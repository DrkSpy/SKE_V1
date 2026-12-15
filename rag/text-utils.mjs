import fs from "node:fs";
import path from "node:path";

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "could",
  "do", "does", "for", "from", "had", "has", "have", "he", "her", "here",
  "him", "his", "how", "i", "if", "in", "into", "is", "it", "its", "just",
  "me", "more", "most", "my", "no", "not", "of", "on", "or", "our", "out",
  "she", "should", "so", "some", "such", "than", "that", "the", "their",
  "them", "then", "there", "these", "they", "this", "to", "too", "us",
  "very", "was", "we", "were", "what", "when", "where", "which", "who",
  "why", "will", "with", "would", "you", "your"
]);

/**
 * Lightweight suffix normalization for English + engineering terms.
 */
function normalizeToken(token) {
  if (token.length <= 3) return token;
  if (token.endsWith("ies") && token.length > 4) {
    return token.slice(0, -3) + "y";
  }
  if (token.endsWith("es") && token.length > 4 && !token.endsWith("ses")) {
    return token.slice(0, -2);
  }
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 3) {
    return token.slice(0, -1);
  }
  if (token.endsWith("ing") && token.length > 5) {
    return token.slice(0, -3);
  }
  return token;
}

/**
 * Tokenize text for BM25 lexical matching while preserving engineering identifiers
 * such as "dx200", "abec-7", "0.005mm", "iso", "tfo", "g2.5".
 */
export function tokenize(text) {
  if (!text || typeof text !== "string") return [];
  const cleaned = text
    .toLowerCase()
    .replace(/[±]/g, " ")
    .replace(/[^a-z0-9.\-/+]+/g, " ");

  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const tokens = [];

  for (const raw of rawTokens) {
    const trimmed = raw.replace(/^[.\-/+]+|[.\-/+]+$/g, "");
    if (!trimmed || STOP_WORDS.has(trimmed)) continue;
    tokens.push(normalizeToken(trimmed));

    // Also emit split sub-tokens for hyphenated/slashed terms like "abec-7" or "medical/space"
    if (trimmed.includes("-") || trimmed.includes("/")) {
      for (const part of trimmed.split(/[-/]+/)) {
        if (part && !STOP_WORDS.has(part)) {
          tokens.push(normalizeToken(part));
        }
      }
    }
  }

  return tokens;
}

/**
 * Compute term frequency map for a token list.
 */
export function termFrequency(tokens) {
  const tf = {};
  for (const t of tokens) {
    tf[t] = (tf[t] || 0) + 1;
  }
  return tf;
}

/**
 * Cosine similarity between two numeric vectors.
 */
export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Split long text into overlapping chunks along paragraph/sentence boundaries.
 */
export function chunkText(text, { maxChars = 680, overlapChars = 120 } = {}) {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized.split(/\n\n+/);
  const chunks = [];
  let current = "";

  for (const para of paragraphs) {
    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }

    if (current) {
      chunks.push(current.trim());
      const tail = current.slice(-overlapChars).trim();
      current = tail ? `${tail}\n\n${para}` : para;
    } else {
      // Paragraph itself exceeds maxChars; split by sentences or hard slice.
      const sentences = para.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [para];
      let sentenceBuf = "";
      for (const sentence of sentences) {
        if ((sentenceBuf + " " + sentence).trim().length <= maxChars) {
          sentenceBuf = (sentenceBuf + " " + sentence).trim();
        } else {
          if (sentenceBuf) chunks.push(sentenceBuf);
          sentenceBuf = sentence.trim();
        }
      }
      current = sentenceBuf;
    }

    while (current.length > maxChars) {
      chunks.push(current.slice(0, maxChars).trim());
      current = current.slice(maxChars - overlapChars).trim();
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

/**
 * Load .env and .env.local from rootDir without external dependencies.
 * Existing process.env variables take precedence.
 */
export function loadEnvFiles(rootDir = process.cwd()) {
  const env = { ...process.env };
  for (const filename of [".env", ".env.local"]) {
    const filePath = path.join(rootDir, filename);
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) {
        env[key] = value;
      }
    }
  }
  return env;
}
