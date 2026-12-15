# Saikrupa Engineering Works — RAG Knowledge Documents

Drop any `.md` or `.txt` files here (product datasheets, material specifications, ISO quality docs, shipping & MOQ policies, FAQs) and re-index the RAG knowledge base:

```bash
npm run rag:ingest
```

The ingestion pipeline (`scripts/ingest.mjs`) automatically indexes:
1. All live React pages in `src/pages/` (`Monolith`, `Products`, `Laboratory`, `Archive`, `Briefing`)
2. Layout & facility metadata in `src/Layout.tsx` and `index.html`
3. Brand & design standards in `DESIGN.md`
4. Every `.md` and `.txt` file in `rag-docs/`
5. Optional live website URLs when invoked with `node scripts/ingest.mjs --url https://ske-v1.vercel.app`
