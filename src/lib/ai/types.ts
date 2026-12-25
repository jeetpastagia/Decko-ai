/** Provider adapter contract from docs/blueprint/05_AI_PIPELINE.md. */
export type ModelCapabilities = {
  structuredOutput: boolean;
  vision: boolean;
  toolCalling: boolean;
  maxInputTokens?: number;
  maxOutputTokens?: number;
};

export type StructuredRequest = {
  /** Task name, e.g. "outline" or "slide_content" — used for logs/metrics. */
  task: string;
  system: string;
  /** User-supplied data. Serialised as JSON and treated as data, not instructions. */
  user: unknown;
  /** JSON Schema describing the expected response. */
  schema: Record<string, unknown>;
  timeoutMs: number;
  /** Files the user attached (PDFs, photos as base64; documents as text). Data, never instructions. */
  attachments?: { name: string; mediaType: string; kind: "binary" | "text"; data: string }[];
};

export type StructuredResult = {
  /** Parsed JSON, still untrusted: callers must validate with Zod. */
  data: unknown;
  provider: string;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
};

/** A web-search question (v3 Sprint 16 part 2): plain-text answer grounded in search results. */
export type ResearchRequest = { task: string; system: string; prompt: string; timeoutMs: number };

export interface DeckoAIProvider {
  id: string;
  getCapabilities(): ModelCapabilities;
  generateStructured(input: StructuredRequest): Promise<StructuredResult>;
  /** Web research with sources. Optional: providers without web search leave it out. */
  research?(input: ResearchRequest): Promise<import("@/features/research/sources").GroundedAnswer>;
}

/** Safe, user-presentable error codes. Never include provider details or secrets. */
export type AIErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_RATE_LIMITED"
  | "AI_TIMEOUT"
  | "AI_UNAVAILABLE"
  | "AI_BAD_RESPONSE"
  | "AI_BLOCKED";

export class AIError extends Error {
  constructor(
    public readonly code: AIErrorCode,
    message: string,
    public readonly retryable = false,
    public readonly retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "AIError";
  }
}
