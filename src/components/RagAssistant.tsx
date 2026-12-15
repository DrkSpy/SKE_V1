import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowUpRight, MessageSquare, X } from "lucide-react";
import RagChatPanel from "./RagChatPanel";

export default function RagAssistant() {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Floating Blueprint Trigger */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open Technical AI Assistant"
        className="fixed bottom-6 right-6 z-[120] border-[0.5px] border-tertiary dark:border-tertiary-fixed-dim bg-background/95 dark:bg-inverse-surface/95 backdrop-blur-md px-5 py-3.5 flex items-center gap-3 text-on-surface dark:text-inverse-on-surface hover:border-on-surface dark:hover:border-inverse-on-surface transition-colors"
      >
        <span className="w-2 h-2 bg-tertiary dark:bg-tertiary-fixed-dim animate-pulse" />
        <MessageSquare className="w-4 h-4 text-tertiary dark:text-tertiary-fixed-dim" />
        <span className="font-label-caps text-label-caps uppercase tracking-widest">
          {open ? "Close AI" : "Technical AI // RAG"}
        </span>
      </button>

      {/* Slide-Over Blueprint Drawer */}
      <AnimatePresence>
        {open && (
          <motion.aside
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-20 right-4 md:right-6 z-[120] w-[calc(100vw-2rem)] sm:w-[460px] max-h-[80vh] flex flex-col border-[0.5px] border-outline dark:border-tertiary-fixed-dim bg-background dark:bg-inverse-surface"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b-[0.5px] border-outline-variant dark:border-outline bg-surface-container-lowest dark:bg-[#0f0f0f]">
              <div>
                <p className="font-technical-data text-[10px] uppercase tracking-widest text-tertiary dark:text-tertiary-fixed-dim">
                  SYS. 05 // GROUNDED RAG
                </p>
                <h2 className="font-display-xl text-lg text-on-surface dark:text-inverse-on-surface">
                  SKE Technical Assistant
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  to="/assistant"
                  onClick={() => setOpen(false)}
                  className="px-2.5 py-1 border-[0.5px] border-outline-variant dark:border-outline font-technical-data text-[10px] uppercase tracking-wider text-on-surface-variant dark:text-secondary-fixed-dim hover:border-tertiary hover:text-tertiary flex items-center gap-1"
                >
                  <span>Full Console</span>
                  <ArrowUpRight className="w-3 h-3" />
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close assistant drawer"
                  className="w-8 h-8 border-[0.5px] border-outline-variant dark:border-outline flex items-center justify-center text-on-surface-variant hover:border-tertiary hover:text-tertiary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 flex flex-col">
              <RagChatPanel compact onNavigate={() => setOpen(false)} />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
