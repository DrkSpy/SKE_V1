export function getRagStatus(rootDir?: string): {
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
};

export function runRagQuery(params: {
  query: string;
  history?: Array<{ role: string; content: string }>;
  provider?: string;
  apiKeyOverride?: string;
  rootDir?: string;
}): Promise<Record<string, unknown>>;
