import fs from "node:fs";
import path from "node:path";
import { chunkText, loadEnvFiles, termFrequency, tokenize } from "../rag/text-utils.mjs";
import { embedDocumentsWithGemini } from "../rag/embeddings.mjs";

const ROOT = process.cwd();
const OUTPUT_PATH = path.join(ROOT, "src", "data", "rag-index.json");

function readSafe(relPath) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) return "";
  return fs.readFileSync(fullPath, "utf8");
}

/**
 * Strip JSX/HTML tags and extract clean readable text while preserving structure.
 */
function stripMarkupToText(source) {
  return source
    // Remove import/export statements & style blocks
    .replace(/^\s*import\s+.*?;?\s*$/gm, "")
    .replace(/<style>\{`[\s\S]*?`\}<\/style>/g, "")
    .replace(/<svg[\s\S]*?<\/svg>/g, " ")
    // Remove className / style / motion prop attributes
    .replace(/\b(className|style|initial|animate|exit|transition|layoutId|viewBox|d|strokeWidth|strokeLinecap|strokeLinejoin)=\{?["'`][^"'`]*["'`]\}?/g, " ")
    .replace(/\b(className|style|initial|animate|exit|transition|layoutId)=\{[\s\S]*?\}/g, " ")
    // Replace tags with spaces/newlines
    .replace(/<\/(h[1-6]|p|li|div|section|article|tr|header|footer)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    // Clean JSX expressions & excess whitespace
    .replace(/\{[^}]*\}/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

/**
 * Extract structured documents from the SKE_V1 website codebase.
 */
function extractWebsiteDocs() {
  const docs = [];

  // 1. index.html metadata
  const indexHtml = readSafe("index.html");
  if (indexHtml) {
    const title = indexHtml.match(/<title>(.*?)<\/title>/i)?.[1]?.trim() || "";
    const desc = indexHtml.match(/name="description"\s+content="([^"]*)"/i)?.[1]?.trim() || "";
    const ogUrl = indexHtml.match(/property="og:url"\s+content="([^"]*)"/i)?.[1]?.trim() || "";
    docs.push({
      title: "Website Overview & Metadata",
      route: "/",
      category: "overview",
      source: "index.html",
      content: [
        title && `Title: ${title}`,
        desc && `Description: ${desc}`,
        ogUrl && `Official Website URL: ${ogUrl}`
      ].filter(Boolean).join("\n")
    });
  }

  // 2. Layout.tsx (facility, contacts, hours, navigation)
  const layoutSrc = readSafe("src/Layout.tsx");
  if (layoutSrc) {
    const emails = [...new Set(layoutSrc.match(/[a-zA-Z0-9._%+-]+@saikrupaengineering\.in/g) || [])];
    docs.push({
      title: "Manufacturing Facility, Contact & Operating Hours",
      route: "/",
      category: "contact",
      source: "src/Layout.tsx",
      content: [
        "Company Name: Saikrupa Engineering Works (Sai Krupa Engineering Works)",
        "Manufacturing Facility Address: Rd Number 6, Udhana GIDC, Udhna Udhyog Nagar, Udhana, Surat, Gujarat 394210, India.",
        emails.length > 0 ? `Direct Communication Emails: ${emails.join(", ")}` : "",
        "Operating Hours: Thursday - Tuesday, 9:00 AM - 7:00 PM. Wednesday: Closed. Sunday working hours applicable.",
        "Precision Tolerance Banner: ±0.005MM.",
        "Site Navigation Pages: Products (/products), The History / Archive (/archive), The Laboratory / Machinery Matrix (/laboratory), Technical Briefing / Consultation (/briefing)."
      ].filter(Boolean).join("\n")
    });
  }

  // 3. Monolith.tsx (Home page)
  const monolithSrc = readSafe("src/pages/Monolith.tsx");
  if (monolithSrc) {
    docs.push({
      title: "Home — The Core of Industry & Philosophy",
      route: "/",
      category: "overview",
      source: "src/pages/Monolith.tsx",
      content: [
        "Hero: 25 Years of Excellence — The Core of Industry.",
        "Description: Manufacturing the utmost precise TFO Machine Pulleys and textile components. Engineered down to the micron.",
        "Featured Hero Specification: Diameter 450.00MM, Tolerance ±0.005MM.",
        "Philosophy (01): PERFECTION IS NOT AN ACCIDENT. IT IS ENGINEERED. At Saikrupa Engineering Works, our entire methodology is built around the eradication of variance. For 25 years, we have supplied the textile and aerospace sectors with TFO pulleys and mechanical components that do not just meet specifications—they define them.",
        "The Machinery Matrix Preview: Analyze our production capabilities, from 12-station CNC turning centers to highly specialized manual lathes (/laboratory).",
        "Component Catalog Preview: Examine our precision-engineered Bush Pulleys, Corner Pulleys, and Flat Belt Pulleys (/products)."
      ].join("\n\n")
    });
  }

  // 4. Products.tsx (Structured product array extraction)
  const productsSrc = readSafe("src/pages/Products.tsx");
  if (productsSrc) {
    const productRegex = /\{\s*title:\s*"([^"]+)",\s*spec:\s*"([^"]+)",[\s\S]*?points:\s*\[([\s\S]*?)\]\s*\}/g;
    let match;
    let count = 0;
    while ((match = productRegex.exec(productsSrc)) !== null) {
      count++;
      const [, title, spec, pointsRaw] = match;
      const points = [...pointsRaw.matchAll(/"([^"]+)"/g)].map((m) => `- ${m[1]}`);
      docs.push({
        title: `Product: ${title} (${spec})`,
        route: "/products",
        category: "products",
        source: "src/pages/Products.tsx",
        content: [
          `Product Name: ${title}`,
          `Classification / Specification: ${spec}`,
          "Technical Characteristics:",
          ...points
        ].join("\n")
      });
    }
    if (count === 0) {
      docs.push({
        title: "Products Catalog",
        route: "/products",
        category: "products",
        source: "src/pages/Products.tsx",
        content: stripMarkupToText(productsSrc)
      });
    }
  }

  // 5. Laboratory.tsx (Machinery Matrix)
  const labSrc = readSafe("src/pages/Laboratory.tsx");
  if (labSrc) {
    docs.push({
      title: "The Laboratory — Machinery Matrix & Production Capabilities",
      route: "/laboratory",
      category: "machinery",
      source: "src/pages/Laboratory.tsx",
      content: [
        "Sys. 04 // Machinery Matrix — Production Capability View (FLEET: OPERATIONAL, CAPACITY: HIGH-YIELD).",
        "1. Automated Machining Cell: Jyoti DX200 CNC (Quantity: 02, Status: ACTIVE). Application: High-Volume Repeatability. Architecture: Rigid Slant Bed. Precision: Micro-Tolerance.",
        "2. Manual Engineering Fleet: Heavy Duty Lathes (Quantity: 09 units, Bespoke Tooling). Essential for specialized one-off prototypes, massive diameter turning, and maintaining a 25-year heritage of metallurgical mastery.",
        "3. Secondary Operations: Vertical Drilling Stations (Quantity: 02).",
        "4. Metrology & Verification: Tactile & Gauge Inspection (VERIFIED).",
        "5. Textile Production Focus: TFO Pulleys (High-Yield), Spindle Wharves (High-Yield), Custom Tooling (On-Demand)."
      ].join("\n")
    });
  }

  // 6. Archive.tsx (Timeline & History)
  const archiveSrc = readSafe("src/pages/Archive.tsx");
  if (archiveSrc) {
    docs.push({
      title: "The Archive — 25-Year Engineering Timeline (1995–2024)",
      route: "/archive",
      category: "history",
      source: "src/pages/Archive.tsx",
      content: [
        "Document 01. Timeline — The Archive: A chronography of twenty-five years dedicated to absolute precision.",
        "Epoch 01 — 1995 (Foundation Protocol): Facility 2,400 Sq. Ft., Machining Manual Lathe, Tolerance ±0.05MM, Primary Sector Automotive. Original workshop focused on high-durability components for local automotive assemblies.",
        "Epoch 02 — 2008 (CNC Integration): System 3-Axis CNC, Material Aerospace Aluminum, Tolerance ±0.01MM, Certification ISO 9001. Transition to automated numerical control for repeatability and complex aerospace contractor geometries.",
        "Epoch 03 — 2024 (The Monolith Era): System 5-Axis Simultaneous, Environment Climate ISO 7, Tolerance ±0.005MM, Primary Sector Medical/Space. Utilizing 5-axis monolithic milling centers in temperature-controlled clean rooms for sub-micron surgical and satellite applications."
      ].join("\n")
    });
  }

  // 7. Briefing.tsx (Technical Consultation & RFQ)
  const briefingSrc = readSafe("src/pages/Briefing.tsx");
  if (briefingSrc) {
    docs.push({
      title: "Technical Briefing — Engineering Consultation & RFQ Submission",
      route: "/briefing",
      category: "consultation",
      source: "src/pages/Briefing.tsx",
      content: [
        "Engineering Consultation / Technical Briefing (/briefing): Submit specifications for review by the Saikrupa Engineering Works team, who respond within one business cycle.",
        "Required Form Fields: Full Name, Email, Company Name, Product Type (e.g., V-Belt Pulley).",
        "Optional Form Fields: Phone Number, Estimated Quantity (e.g., 100 pieces), Technical Specifications (diameter, bore size, material preferences, etc.), Additional Message."
      ].join("\n")
    });
  }

  // 8. DESIGN.md (Brand & Design Identity)
  const designMd = readSafe("DESIGN.md");
  if (designMd) {
    const bodyOnly = designMd.replace(/^---[\s\S]*?---\s*/, "").trim();
    docs.push({
      title: "Brand Identity & Precision Engineering Design System",
      route: "/",
      category: "brand",
      source: "DESIGN.md",
      content: bodyOnly
    });
  }

  return docs;
}

/**
 * Load all custom markdown/text files from rag-docs/.
 */
function extractRagDocsFolder() {
  const dir = path.join(ROOT, "rag-docs");
  if (!fs.existsSync(dir)) return [];

  const docs = [];
  for (const entry of fs.readdirSync(dir)) {
    if (entry.toLowerCase() === "readme.md") continue;
    if (!/\.(md|txt)$/i.test(entry)) continue;
    const fullPath = path.join(dir, entry);
    const raw = fs.readFileSync(fullPath, "utf8").trim();
    if (!raw) continue;

    // Split by markdown H2 headings for cleaner semantic sections
    const sections = raw.split(/\n(?=##\s+)/);
    for (const section of sections) {
      const headingMatch = section.match(/^##?\s+(.+)/);
      const sectionTitle = headingMatch ? headingMatch[1].trim() : entry.replace(/\.(md|txt)$/i, "");
      const body = section.replace(/^#+\s+.+\n?/, "").trim();
      if (!body) continue;

      docs.push({
        title: sectionTitle,
        route: "/assistant",
        category: "knowledge-doc",
        source: `rag-docs/${entry}`,
        content: body
      });
    }
  }
  return docs;
}

/**
 * Optionally fetch and extract text from a live URL passed via --url.
 */
async function extractLiveUrl(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status}`);
  }
  const html = await res.text();
  const title = html.match(/<title>(.*?)<\/title>/i)?.[1]?.trim() || url;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [{
    title: `Live Page: ${title}`,
    route: new URL(url).pathname || "/",
    category: "web",
    source: url,
    content: text
  }];
}

/**
 * Build BM25 index stats + optional dense Gemini embeddings across all chunks.
 */
async function buildIndex(rawDocs, { apiKey, skipEmbed }) {
  const chunks = [];

  for (const doc of rawDocs) {
    const pieces = chunkText(doc.content, { maxChars: 680, overlapChars: 120 });
    pieces.forEach((piece, idx) => {
      const searchableText = `${doc.title}\n${piece}`;
      const tokens = tokenize(searchableText);
      chunks.push({
        id: `${doc.category}-${chunks.length + 1}`,
        title: pieces.length > 1 ? `${doc.title} (Part ${idx + 1})` : doc.title,
        route: doc.route,
        category: doc.category,
        source: doc.source,
        content: piece,
        length: tokens.length,
        tf: termFrequency(tokens),
        embedding: null
      });
    });
  }

  // Compute Document Frequency (DF) and BM25 Inverse Document Frequency (IDF)
  const docCount = chunks.length;
  const df = {};
  let totalLength = 0;

  for (const chunk of chunks) {
    totalLength += chunk.length;
    for (const term of Object.keys(chunk.tf)) {
      df[term] = (df[term] || 0) + 1;
    }
  }

  const avgDocLength = docCount > 0 ? totalLength / docCount : 0;
  const idf = {};
  for (const [term, count] of Object.entries(df)) {
    idf[term] = Math.log(1 + (docCount - count + 0.5) / (count + 0.5));
  }

  let existingEmbeddings = new Map();
  let existingModel = null;
  let existingDim = 0;
  if (fs.existsSync(OUTPUT_PATH)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUTPUT_PATH, "utf8"));
      existingModel = prev.embeddingModel || null;
      existingDim = prev.embeddingDim || 0;
      for (const prevChunk of prev.chunks || []) {
        if (Array.isArray(prevChunk.embedding) && prevChunk.embedding.length > 0) {
          existingEmbeddings.set(`${prevChunk.title}::${prevChunk.content}`, prevChunk.embedding);
        }
      }
    } catch {
      // Ignore corrupt prior index
    }
  }

  let embeddingModel = null;
  let embeddingDim = 0;

  const missingChunks = chunks.filter(
    (c) => !existingEmbeddings.has(`${c.title}::${c.content}`)
  );

  if (missingChunks.length === 0 && existingModel && existingDim > 0 && !skipEmbed) {
    embeddingModel = existingModel;
    embeddingDim = existingDim;
    chunks.forEach((chunk) => {
      chunk.embedding = existingEmbeddings.get(`${chunk.title}::${chunk.content}`) || null;
    });
    console.log(`[rag:ingest] Reused cached dense embeddings (${embeddingModel}, dim=${embeddingDim}) for ${chunks.length} unchanged chunks.`);
  } else if (apiKey && !skipEmbed && chunks.length > 0) {
    try {
      console.log(`[rag:ingest] Generating dense embeddings via Gemini for ${chunks.length} chunks...`);
      const { model, vectors } = await embedDocumentsWithGemini(chunks, { apiKey });
      embeddingModel = model;
      embeddingDim = vectors[0]?.length || 0;
      chunks.forEach((chunk, i) => {
        chunk.embedding = vectors[i];
      });
      console.log(`[rag:ingest] Dense embeddings generated (${embeddingModel}, dim=${embeddingDim}).`);
    } catch (err) {
      if (existingModel && existingDim > 0 && missingChunks.length < chunks.length) {
        embeddingModel = existingModel;
        embeddingDim = existingDim;
        chunks.forEach((chunk) => {
          chunk.embedding = existingEmbeddings.get(`${chunk.title}::${chunk.content}`) || null;
        });
        console.warn(`[rag:ingest] Warning: Dense embedding generation failed (${err.message}); preserved cached embeddings where unchanged.`);
      } else {
        console.warn(`[rag:ingest] Warning: Dense embedding generation failed (${err.message}). Falling back to BM25 lexical index.`);
      }
    }
  } else if (!skipEmbed) {
    console.log("[rag:ingest] No GEMINI_API_KEY found; built BM25 lexical index (dense embeddings will activate once GEMINI_API_KEY is set and you run `npm run rag:ingest`).");
  }

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    embeddingModel,
    embeddingDim,
    docCount,
    avgDocLength,
    idf,
    chunks
  };
}

async function main() {
  const args = process.argv.slice(2);
  const skipEmbed = args.includes("--no-embed");
  const urlFlagIdx = args.indexOf("--url");
  const liveUrl = urlFlagIdx !== -1 ? args[urlFlagIdx + 1] : null;

  const env = loadEnvFiles(ROOT);
  const apiKey = env.GEMINI_API_KEY || "";

  const docs = [
    ...extractWebsiteDocs(),
    ...extractRagDocsFolder()
  ];

  if (liveUrl) {
    console.log(`[rag:ingest] Fetching live URL: ${liveUrl}`);
    const webDocs = await extractLiveUrl(liveUrl);
    docs.push(...webDocs);
  }

  const index = await buildIndex(docs, { apiKey, skipEmbed });

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(index, null, 2), "utf8");

  console.log(`[rag:ingest] Indexed ${index.docCount} chunks from ${docs.length} documents -> ${path.relative(ROOT, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error("[rag:ingest] Fatal error:", err);
  process.exit(1);
});
