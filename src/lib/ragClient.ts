export interface RagCitation {
  id: string;
  title: string;
  route: string;
  category: string;
  source: string;
  content: string;
  relevance: number;
  rawScore: number;
}

export interface RagMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: RagCitation[];
  provider?: string;
  model?: string;
  retrievalMode?: string;
  warning?: string;
}

export interface RagResponse {
  answer: string;
  provider: string;
  model: string;
  retrievalMode: string;
  citations: RagCitation[];
  indexedChunks: number;
  warning?: string;
}

export interface RagStatus {
  status: string;
  generatedAt: string;
  docCount: number;
  embeddingModel: string | null;
  embeddingDim: number;
  routesIndexed: Record<string, number>;
  providersConfigured: {
    gemini: boolean;
    openrouter: boolean;
  };
  defaultModels: {
    gemini: string;
    openrouter: string;
  };
}

export type ProviderChoice = "auto" | "gemini" | "openrouter";

export async function fetchRagStatus(): Promise<RagStatus> {
  const res = await fetch("/api/health");
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return res.json() as Promise<RagStatus>;
}

export async function queryRag(params: {
  query: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  provider: ProviderChoice;
  apiKeyOverride?: string;
}): Promise<RagResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as RagResponse;
}
