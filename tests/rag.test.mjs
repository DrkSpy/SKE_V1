import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { chunkText, cosineSimilarity, tokenize } from "../rag/text-utils.mjs";
import { getRagStatus, loadRagIndex, retrieveContext, runRagQuery } from "../rag/engine.mjs";
import chatHandler from "../api/chat.js";
import healthHandler from "../api/health.js";

test("tokenize preserves engineering terms and normalizes plurals", () => {
  const tokens = tokenize("Tolerance ±0.005mm for TFO Pulleys on Jyoti DX200 CNC & ABEC-7");
  assert.ok(tokens.includes("tolerance"));
  assert.ok(tokens.includes("0.005mm"));
  assert.ok(tokens.includes("tfo"));
  assert.ok(tokens.includes("pulley"));
  assert.ok(tokens.includes("dx200"));
  assert.ok(tokens.includes("abec-7"));
});

test("chunkText splits long documents with overlap", () => {
  const text = Array.from({ length: 12 }, (_, i) => `Paragraph ${i + 1}: precision machining tolerances and metallurgical balancing.`).join("\n\n");
  const chunks = chunkText(text, { maxChars: 240, overlapChars: 40 });
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 240);
  }
});

test("cosineSimilarity handles orthogonal and identical vectors", () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0, 0], [0, 1, 0]), 0);
});

test("retrieveContext returns relevant chunks for SKE domain queries", async () => {
  const index = loadRagIndex();
  assert.ok(index.docCount >= 10);

  const lab = await retrieveContext("Jyoti DX200 CNC quantity and lathes", index, { topK: 3 });
  assert.ok(lab.chunks.some((c) => c.route === "/laboratory"));

  const product = await retrieveContext("Pressure Pulley ISO G2.5 dynamic balancing", index, { topK: 3 });
  assert.equal(product.chunks[0].route, "/products");

  const hours = await retrieveContext("operating hours Wednesday closed Surat address", index, { topK: 3 });
  assert.ok(hours.chunks.some((c) => /Udhana GIDC/i.test(c.content)));
});

test("getRagStatus and runRagQuery return structured responses", async () => {
  const status = getRagStatus();
  assert.equal(status.status, "operational");
  assert.ok(status.docCount > 0);
  assert.ok("/products" in status.routesIndexed);

  const res = await runRagQuery({ query: "What is the tolerance of SKE pulleys?" });
  assert.ok(typeof res.answer === "string" && res.answer.length > 20);
  assert.ok(Array.isArray(res.citations) && res.citations.length > 0);
  assert.ok(res.citations.some((c) => c.content.includes("0.005")));
});

function createMockRes() {
  const headers = {};
  return {
    statusCode: 0,
    headers,
    body: "",
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk = "") {
      this.body += chunk;
    }
  };
}

test("api/health and api/chat serverless handlers return valid JSON", async () => {
  const healthRes = createMockRes();
  await healthHandler({ method: "GET" }, healthRes);
  assert.equal(healthRes.statusCode, 200);
  const healthJson = JSON.parse(healthRes.body);
  assert.equal(healthJson.status, "operational");

  const payload = JSON.stringify({ query: "Pressure Pulley specs", provider: "auto" });
  const reqStream = Readable.from([payload]);
  reqStream.method = "POST";

  const chatRes = createMockRes();
  await chatHandler(reqStream, chatRes);
  assert.equal(chatRes.statusCode, 200);
  const chatJson = JSON.parse(chatRes.body);
  assert.ok(chatJson.answer.length > 0);
  assert.equal(chatJson.citations[0].route, "/products");
});
