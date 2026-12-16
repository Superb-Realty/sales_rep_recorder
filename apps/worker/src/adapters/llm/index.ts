import type { z } from "zod";

export interface LlmUsage { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }
export class LlmRefusalError extends Error {}

export interface StructuredRequest<T> {
  /** Stable prefix (instructions + checklist). Adapters should cache it. */
  system: string;
  /** Variable part (transcript + form). */
  user: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
}
export interface StructuredResult<T> { value: T | null; usage: LlmUsage; model: string }

/** The only way jobs call an LLM (rule 8). Returns value=null when the output did not match the schema. */
export interface LlmAdapter {
  readonly model: string;
  completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>>;
}
