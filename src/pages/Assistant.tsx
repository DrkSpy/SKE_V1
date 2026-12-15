import { useCallback, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowUpRight, Cpu, Database, Layers } from "lucide-react";
import RagChatPanel from "../components/RagChatPanel";
import type { RagCitation, RagStatus } from "../lib/ragClient";

export default function Assistant() {
  const [status, setStatus] = useState<RagStatus | null>(null);
  const [latestCitations, setLatestCitations] = useState<RagCitation[]>([]);
  const [latestMeta, setLatestMeta] = useState<{
    retrievalMode?: string;
    model?: string;
    provider?: string;
  }>({});

  const handleStatusLoaded = useCallback((s: RagStatus) => {
    setStatus(s);
  }, []);

  const handleCitationsUpdate = useCallback(
    (citations: RagCitation[], meta: { retrievalMode?: string; model?: string; provider?: string }) => {
      setLatestCitations(citations);
      setLatestMeta(meta);
    },
    []
  );

  return (
    <div className="flex-grow px-6 md:px-margin-page py-16 md:py-24 bg-background dark:bg-inverse-surface text-on-surface dark:text-inverse-on-surface w-full min-h-[calc(100vh-80px)] transition-colors duration-1000">
      <div className="max-w-[1600px] mx-auto">
        <header className="mb-12 flex flex-col md:flex-row justify-between md:items-end gap-4 border-b-[0.5px] border-outline-variant dark:border-outline pb-6">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.9, ease: [0.25, 0.1, 0.25, 1.0] }}
          >
            <h1 className="font-display-xl text-4xl md:text-headline-lg text-on-surface dark:text-inverse-on-surface">
              Technical Intelligence
            </h1>
            <p className="font-technical-data text-technical-data text-on-surface-variant dark:text-secondary-fixed-dim mt-2 uppercase tracking-widest">
              Sys. 05 // Hybrid RAG Retrieval &amp; Grounded Engineering Console
            </p>
          </motion.div>

          <div className="text-left md:text-right font-technical-data text-xs space-y-1">
            <p className="text-tertiary dark:text-tertiary-fixed-dim uppercase tracking-widest">
              INDEX: {status ? `${status.docCount} CHUNKS ONLINE` : "LOADING..."}
            </p>
            <p className="text-on-surface-variant dark:text-secondary-fixed-dim uppercase tracking-widest">
              MODE: {latestMeta.retrievalMode || (status?.embeddingModel ? "HYBRID VECTOR + BM25" : "BM25 LEXICAL")}
            </p>
          </div>
        </header>

        {/* 12-Column Architectural Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-[0.5px] bg-outline-variant dark:bg-outline p-[0.5px]">
          {/* Left 8 Columns: Interactive RAG Chat */}
          <div className="lg:col-span-8 bg-background dark:bg-inverse-surface flex flex-col">
            <RagChatPanel
              onStatusLoaded={handleStatusLoaded}
              onCitationsUpdate={handleCitationsUpdate}
            />
          </div>

          {/* Right 4 Columns: Knowledge Index & Context Telemetry */}
          <aside className="lg:col-span-4 bg-surface-container-lowest dark:bg-[#101010] p-6 flex flex-col gap-8">
            {/* System Telemetry */}
            <div>
              <div className="flex items-center justify-between border-b-[0.5px] border-outline-variant dark:border-outline pb-3 mb-4">
                <span className="font-label-caps text-xs uppercase tracking-widest text-tertiary dark:text-tertiary-fixed-dim flex items-center gap-2">
                  <Database className="w-3.5 h-3.5" />
                  Knowledge Index Telemetry
                </span>
                <span className="font-technical-data text-[10px] text-outline">LIVE</span>
              </div>

              <dl className="space-y-2.5 font-technical-data text-xs">
                <div className="flex justify-between gap-4 border-b-[0.5px] border-outline-variant/40 pb-2">
                  <dt className="text-on-surface-variant dark:text-secondary-fixed-dim">INDEXED CHUNKS</dt>
                  <dd className="text-on-surface dark:text-inverse-on-surface">{status?.docCount ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b-[0.5px] border-outline-variant/40 pb-2">
                  <dt className="text-on-surface-variant dark:text-secondary-fixed-dim">DENSE EMBEDDINGS</dt>
                  <dd className="text-tertiary dark:text-tertiary-fixed-dim">
                    {status?.embeddingModel ? `${status.embeddingModel} (${status.embeddingDim}d)` : "BM25 ACTIVE (ADD GEMINI KEY FOR VECTORS)"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b-[0.5px] border-outline-variant/40 pb-2">
                  <dt className="text-on-surface-variant dark:text-secondary-fixed-dim">GEMINI FREE</dt>
                  <dd className={status?.providersConfigured.gemini ? "text-tertiary" : "text-outline"}>
                    {status?.providersConfigured.gemini ? "CONFIGURED" : "UNSET"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b-[0.5px] border-outline-variant/40 pb-2">
                  <dt className="text-on-surface-variant dark:text-secondary-fixed-dim">OPENROUTER FREE</dt>
                  <dd className={status?.providersConfigured.openrouter ? "text-tertiary" : "text-outline"}>
                    {status?.providersConfigured.openrouter ? "CONFIGURED" : "UNSET"}
                  </dd>
                </div>
                {latestMeta.model && (
                  <div className="flex justify-between gap-4 pb-1">
                    <dt className="text-on-surface-variant dark:text-secondary-fixed-dim">LAST MODEL</dt>
                    <dd className="text-on-surface dark:text-inverse-on-surface truncate max-w-[180px]">
                      {latestMeta.model}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Indexed Routes Breakdown */}
            {status?.routesIndexed && (
              <div>
                <div className="flex items-center gap-2 border-b-[0.5px] border-outline-variant dark:border-outline pb-3 mb-4">
                  <Layers className="w-3.5 h-3.5 text-tertiary" />
                  <span className="font-label-caps text-xs uppercase tracking-widest text-on-surface dark:text-inverse-on-surface">
                    Indexed Site Coverage
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(status.routesIndexed).map(([route, count]) => (
                    <Link
                      key={route}
                      to={route}
                      className="p-2.5 border-[0.5px] border-outline-variant/70 dark:border-outline/70 hover:border-tertiary transition-colors flex items-center justify-between font-technical-data text-xs"
                    >
                      <span>{route}</span>
                      <span className="text-tertiary">{count}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Live Retrieval Context Inspector */}
            <div className="flex-1 flex flex-col">
              <div className="flex items-center gap-2 border-b-[0.5px] border-outline-variant dark:border-outline pb-3 mb-4">
                <Cpu className="w-3.5 h-3.5 text-tertiary" />
                <span className="font-label-caps text-xs uppercase tracking-widest text-on-surface dark:text-inverse-on-surface">
                  Retrieved Context Inspector
                </span>
              </div>

              {latestCitations.length === 0 ? (
                <p className="font-body-airy text-xs text-on-surface-variant dark:text-secondary-fixed-dim leading-relaxed">
                  Submit a query to inspect the exact top-ranked chunks, source routes, and RRF/BM25 relevance scores retrieved from your website knowledge index.
                </p>
              ) : (
                <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                  {latestCitations.map((cit, idx) => (
                    <div
                      key={cit.id}
                      className="p-3 border-[0.5px] border-outline-variant/70 dark:border-outline/70 bg-background dark:bg-inverse-surface"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <Link
                          to={cit.route}
                          className="font-technical-data text-[11px] text-on-surface dark:text-inverse-on-surface hover:text-tertiary flex items-center gap-1"
                        >
                          <span>[{idx + 1}] {cit.title}</span>
                          <ArrowUpRight className="w-3 h-3 text-tertiary flex-shrink-0" />
                        </Link>
                        <span className="font-technical-data text-[10px] text-tertiary">
                          {Math.round(cit.relevance * 100)}%
                        </span>
                      </div>
                      <p className="font-body-airy text-xs text-on-surface-variant dark:text-secondary-fixed-dim">
                        {cit.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </section>
      </div>
    </div>
  );
}
