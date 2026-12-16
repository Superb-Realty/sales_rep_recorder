import { createAnthropicAdapter, type Effort } from "./anthropic";
import { createGeminiAdapter } from "./gemini";
import type { LlmAdapter } from "./index";

export interface LlmConfig {
  provider?: "anthropic" | "gemini";
  anthropicKey?: string; geminiKey?: string;
  model?: string; effort: Effort;
}

/** Provider comes from LLM_PROVIDER, else from whichever key is set. Returns undefined when no key is configured. */
export function createLlm(c: LlmConfig): LlmAdapter | undefined {
  const provider = c.provider ?? (c.geminiKey && !c.anthropicKey ? "gemini" : c.anthropicKey ? "anthropic" : undefined);
  if (provider === "gemini") {
    if (!c.geminiKey) return undefined;
    if (!c.model) throw new Error("SCORING_MODEL must be set when using Gemini (run `pnpm --filter @sr/worker llm:models` to list the models your key can use)");
    return createGeminiAdapter({ apiKey: c.geminiKey, model: c.model });
  }
  if (provider === "anthropic" && c.anthropicKey) return createAnthropicAdapter({ apiKey: c.anthropicKey, model: c.model ?? "claude-opus-5-5", effort: c.effort });
  return undefined;
}
