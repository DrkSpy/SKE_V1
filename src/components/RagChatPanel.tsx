import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronDown, ChevronUp, KeyRound, Send, Sparkles, Terminal } from "lucide-react";
import {
  fetchRagStatus,
  queryRag,
  type ProviderChoice,
  type RagCitation,
  type RagMessage,
  type RagStatus
} from "../lib/ragClient";

const SUGGESTED_PROMPTS = [
  "What TFO pulleys do you manufacture and what are their specs?",
  "What CNC machines and lathes are in your Laboratory?",
  "What tolerance and ISO certifications do you maintain?",
  "What is your factory address in Surat and operating hours?"
];

interface RagChatPanelProps {
  compact?: boolean;
  onNavigate?: () => void;
  onCitationsUpdate?: (citations: RagCitation[], meta: { retrievalMode?: string; model?: string; provider?: string }) => void;
  onStatusLoaded?: (status: RagStatus) => void;
}

/**
 * Lightweight inline formatter for headings, bullets, **bold** spans, inline code, and internal routes.
 */
function FormattedInline({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
  const parts = text.split(
    /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(\/(?:products|laboratory|archive|briefing|assistant)\)|\/(?:products|laboratory|archive|briefing|assistant))/g
  );
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={idx} className="font-semibold text-on-surface dark:text-inverse-on-surface">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("`") && part.endsWith("`")) {
          return (
            <code key={idx} className="font-technical-data text-xs px-1 py-0.5 bg-surface-container dark:bg-surface-dim/20">
              {part.slice(1, -1)}
            </code>
          );
        }
        const mdLink = part.match(/^\[([^\]]+)\]\((\/(?:products|laboratory|archive|briefing|assistant))\)$/);
        if (mdLink) {
          return (
            <Link
              key={idx}
              to={mdLink[2]}
              onClick={onNavigate}
              className="font-technical-data text-xs text-tertiary dark:text-tertiary-fixed-dim underline underline-offset-4 hover:opacity-80 mx-0.5"
            >
              {mdLink[1].replace(/`/g, "")}
            </Link>
          );
        }
        if (/^\/(products|laboratory|archive|briefing|assistant)$/.test(part)) {
          return (
            <Link
              key={idx}
              to={part}
              onClick={onNavigate}
              className="font-technical-data text-xs text-tertiary dark:text-tertiary-fixed-dim underline underline-offset-4 hover:opacity-80 mx-0.5"
            >
              {part}
            </Link>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}

function FormattedText({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={lineIdx} className="h-1" />;
        if (/^---+$/.test(trimmed)) {
          return <hr key={lineIdx} className="border-t-[0.5px] border-outline-variant/50 my-2" />;
        }
        const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
          return (
            <h4 key={lineIdx} className="font-label-caps text-xs uppercase tracking-widest text-tertiary dark:text-tertiary-fixed-dim pt-1">
              <FormattedInline text={headingMatch[1]} onNavigate={onNavigate} />
            </h4>
          );
        }
        const bulletMatch = trimmed.match(/^[*-]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={lineIdx} className="flex items-start gap-2 pl-1 font-body-airy break-words">
              <span className="w-1.5 h-1.5 bg-tertiary mt-2 flex-shrink-0" />
              <span className="flex-1">
                <FormattedInline text={bulletMatch[1]} onNavigate={onNavigate} />
              </span>
            </div>
          );
        }
        return (
          <p key={lineIdx} className="font-body-airy break-words">
            <FormattedInline text={line} onNavigate={onNavigate} />
          </p>
        );
      })}
    </div>
  );
}

export default function RagChatPanel({
  compact = false,
  onNavigate,
  onCitationsUpdate,
  onStatusLoaded
}: RagChatPanelProps) {
  const [messages, setMessages] = useState<RagMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Welcome to **Saikrupa Engineering Works Technical Intelligence**. Ask about our Bearing, Jockey, or Pressure Pulleys, CNC Machinery Matrix, ±0.005mm precision tolerances, 25-year engineering timeline, or Surat facility hours."
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState<ProviderChoice>("auto");
  const [status, setStatus] = useState<RagStatus | null>(null);
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [sessionKey, setSessionKey] = useState("");
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchRagStatus()
      .then((s) => {
        if (!active) return;
        setStatus(s);
        onStatusLoaded?.(s);
      })
      .catch(() => {
        // Handled cleanly in UI if backend is unreachable
      });
    return () => {
      active = false;
    };
  }, [onStatusLoaded]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const serverHasAnyKey = Boolean(status?.providersConfigured.gemini || status?.providersConfigured.openrouter);

  async function handleSubmit(queryText: string) {
    const trimmed = queryText.trim();
    if (!trimmed || loading) return;

    const userMsg: RagMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed
    };

    const history = messages
      .filter((m) => m.id !== "welcome")
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await queryRag({
        query: trimmed,
        history,
        provider,
        apiKeyOverride: sessionKey.trim() || undefined
      });

      const assistantMsg: RagMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: res.answer,
        citations: res.citations,
        provider: res.provider,
        model: res.model,
        retrievalMode: res.retrievalMode,
        warning: res.warning
      };

      setMessages((prev) => [...prev, assistantMsg]);
      onCitationsUpdate?.(res.citations, {
        retrievalMode: res.retrievalMode,
        model: res.model,
        provider: res.provider
      });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `System fault: ${err instanceof Error ? err.message : "Unable to reach RAG endpoint."}`
        }
      ]);
    } finally {
      setLoading(false);
    }
  }

  function toggleCitation(id: string) {
    setExpandedCitations((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="flex flex-col h-full bg-background dark:bg-inverse-surface text-on-surface dark:text-inverse-on-surface">
      {/* Telemetry / Provider Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b-[0.5px] border-outline-variant dark:border-outline bg-surface-container-low dark:bg-[#121212]">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 bg-tertiary inline-block" />
          <span className="font-technical-data text-[11px] uppercase tracking-widest text-on-surface-variant dark:text-secondary-fixed-dim">
            {status ? `${status.docCount} CHUNKS INDEXED` : "RAG INDEX READY"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="LLM Provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as ProviderChoice)}
            className="bg-transparent border-[0.5px] border-outline-variant dark:border-outline px-2 py-1 font-technical-data text-[11px] uppercase tracking-wider text-on-surface dark:text-inverse-on-surface focus:outline-none focus:border-tertiary"
          >
            <option value="auto" className="bg-background dark:bg-inverse-surface">PROVIDER: AUTO</option>
            <option value="gemini" className="bg-background dark:bg-inverse-surface">GEMINI FREE</option>
            <option value="openrouter" className="bg-background dark:bg-inverse-surface">OPENROUTER FREE</option>
          </select>

          <button
            type="button"
            onClick={() => setShowKeyInput((v) => !v)}
            title="Optional temporary session API key for testing"
            className={`px-2 py-1 border-[0.5px] font-technical-data text-[11px] uppercase tracking-wider flex items-center gap-1 transition-colors ${
              showKeyInput || sessionKey
                ? "border-tertiary text-tertiary dark:text-tertiary-fixed-dim"
                : "border-outline-variant dark:border-outline text-on-surface-variant dark:text-secondary-fixed-dim hover:border-tertiary"
            }`}
          >
            <KeyRound className="w-3 h-3" />
            {sessionKey ? "KEY SET" : serverHasAnyKey ? "KEY" : "[+] KEY"}
          </button>
        </div>
      </div>

      {/* Optional Session API Key Drawer (only when user opens it) */}
      {showKeyInput && (
        <div className="px-4 py-3 border-b-[0.5px] border-outline-variant dark:border-outline bg-surface-container-lowest dark:bg-[#141414] flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-label-caps text-[10px] uppercase tracking-widest text-tertiary dark:text-tertiary-fixed-dim">
              Session Test Key (In-Memory Only)
            </span>
            <span className="font-technical-data text-[10px] text-outline">
              Gemini AIza... or OpenRouter sk-or-...
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              value={sessionKey}
              onChange={(e) => setSessionKey(e.target.value)}
              placeholder={
                serverHasAnyKey
                  ? "Server key already configured — optional override"
                  : "Paste free Gemini or OpenRouter API key to test generation..."
              }
              className="flex-1 bg-transparent border-b-[0.5px] border-outline-variant dark:border-outline py-1.5 font-technical-data text-xs focus:outline-none focus:border-tertiary"
            />
            {sessionKey && (
              <button
                type="button"
                onClick={() => setSessionKey("")}
                className="px-2 py-1 border-[0.5px] border-outline-variant font-technical-data text-[10px] uppercase hover:border-error hover:text-error"
              >
                CLEAR
              </button>
            )}
          </div>
        </div>
      )}

      {/* Message Feed */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto px-4 py-5 space-y-5 ${compact ? "max-h-[55vh]" : "min-h-[420px] max-h-[62vh]"}`}
      >
        {messages.map((msg) => {
          const isUser = msg.role === "user";
          const citationsOpen = Boolean(expandedCitations[msg.id]);

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span className="font-technical-data text-[10px] uppercase tracking-widest text-outline dark:text-secondary-fixed-dim">
                  {isUser ? "ENGINEER // QUERY" : "SKE // RAG ASSISTANT"}
                </span>
                {msg.retrievalMode && (
                  <span className="font-technical-data text-[10px] px-1.5 py-0.5 border-[0.5px] border-tertiary/40 text-tertiary dark:text-tertiary-fixed-dim">
                    {msg.retrievalMode === "HYBRID_VECTOR_BM25" ? "VECTOR+BM25" : "BM25"}
                  </span>
                )}
              </div>

              <div
                className={`w-full max-w-[92%] p-4 border-[0.5px] ${
                  isUser
                    ? "bg-inverse-surface text-inverse-on-surface dark:bg-surface-container-lowest dark:text-on-surface border-outline"
                    : "bg-surface-container-lowest dark:bg-[#121212] text-on-surface-variant dark:text-primary-fixed-dim border-outline-variant dark:border-outline"
                }`}
              >
                <FormattedText text={msg.content} onNavigate={onNavigate} />

                {/* Source Citations Toggle */}
                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-4 pt-3 border-t-[0.5px] border-outline-variant/60 dark:border-outline/60">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleCitation(msg.id)}
                        className="font-technical-data text-[11px] uppercase tracking-wider text-tertiary dark:text-tertiary-fixed-dim flex items-center gap-1.5 hover:underline"
                      >
                        <Terminal className="w-3 h-3" />
                        <span>{msg.citations.length} Retrieved Sources</span>
                        {citationsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>

                      {msg.model && (
                        <span className="font-technical-data text-[10px] text-outline truncate max-w-[170px]">
                          {msg.provider}: {msg.model}
                        </span>
                      )}
                    </div>

                    {citationsOpen && (
                      <div className="mt-3 space-y-2">
                        {msg.citations.map((cit, idx) => (
                          <div
                            key={cit.id}
                            className="p-2.5 border-[0.5px] border-outline-variant/60 dark:border-outline/50 bg-background dark:bg-inverse-surface"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <Link
                                to={cit.route}
                                onClick={onNavigate}
                                className="font-technical-data text-[11px] text-on-surface dark:text-inverse-on-surface hover:text-tertiary flex items-center gap-1"
                              >
                                <span>[{idx + 1}] {cit.title}</span>
                                <ArrowUpRight className="w-3 h-3 text-tertiary flex-shrink-0" />
                              </Link>
                              <span className="font-technical-data text-[10px] text-tertiary">
                                {Math.round(cit.relevance * 100)}%
                              </span>
                            </div>
                            <p className="font-body-airy text-xs text-on-surface-variant dark:text-secondary-fixed-dim line-clamp-3">
                              {cit.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2 font-technical-data text-xs text-tertiary dark:text-tertiary-fixed-dim">
            <Sparkles className="w-3.5 h-3.5 animate-pulse" />
            <span>RETRIEVING CONTEXT &amp; SYNTHESIZING SPECIFICATION...</span>
          </div>
        )}
      </div>

      {/* Quick Prompts */}
      {messages.length <= 2 && (
        <div className="px-4 py-2.5 border-t-[0.5px] border-outline-variant/50 dark:border-outline/50 flex flex-wrap gap-1.5 bg-surface-container-low/50 dark:bg-[#0e0e0e]">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void handleSubmit(prompt)}
              className="text-left px-2.5 py-1 border-[0.5px] border-outline-variant dark:border-outline font-technical-data text-[11px] text-on-surface-variant dark:text-secondary-fixed-dim hover:border-tertiary hover:text-tertiary dark:hover:text-tertiary-fixed-dim transition-colors"
            >
              + {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit(input);
        }}
        className="p-3 border-t-[0.5px] border-outline-variant dark:border-outline bg-surface-container-lowest dark:bg-[#0f0f0f] flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about pulleys, tolerances, CNC machines, Surat facility..."
          className="flex-1 bg-transparent border-b-[0.5px] border-outline-variant dark:border-outline py-2 px-1 font-body-airy text-sm text-on-surface dark:text-inverse-on-surface placeholder:text-outline focus:outline-none focus:border-tertiary transition-colors"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send query"
          className="px-4 py-2.5 border-[0.5px] border-tertiary text-tertiary dark:text-tertiary-fixed-dim hover:bg-tertiary hover:text-white dark:hover:text-black disabled:opacity-40 transition-colors font-label-caps text-xs uppercase tracking-widest flex items-center gap-1.5"
        >
          <Send className="w-3.5 h-3.5" />
          <span>QUERY</span>
        </button>
      </form>
    </div>
  );
}
