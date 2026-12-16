import { createAnthropicAdapter, type Effort } from "./anthropic";
import { createGeminiAdapter } from "./gemini";
import { createOpenAiAdapter } from "./openai";
import type { LlmAdapter } from "./index";

export interface LlmConfig {
  provider?: "anthropic" | "gemini" | "openai";
  anthropicKey?: string; geminiKey?: string; openaiKey?: string;
  model?: string; effort: Effort;
}

/** Provider comes from LLM_PROVIDER, else from whichever key is set. Returns undefined when no key is configured. */
export function createLlm(c: LlmConfig): LlmAdapter | undefined {
  const keys = [c.anthropicKey && "anthropic", c.geminiKey && "gemini", c.openaiKey && "openai"].filter(Boolean) as ("anthropic" | "gemini" | "openai")[];
  if (!c.provider && keys.length > 1) throw new Error(`several LLM keys are set (${keys.join(", ")}); set LLM_PROVIDER to choose one`);
  const provider = c.provider ?? keys[0];
  if (provider === "openai") {
    if (!c.openaiKey) return undefined;
    if (!c.model) throw new Error("SCORING_MODEL must be set when using OpenAI (run `pnpm --filter @sr/worker llm:models:openai` to list the models your key can see)");
    return createOpenAiAdapter({ apiKey: c.openaiKey, model: c.model });
  }
  if (provider === "gemini") {
    if (!c.geminiKey) return undefined;
    if (!c.model) throw new Error("SCORING_MODEL must be set when using Gemini (run `pnpm --filter @sr/worker llm:models` to list the models your key can use)");
    return createGeminiAdapter({ apiKey: c.geminiKey, model: c.model });
  }
  if (provider === "anthropic" && c.anthropicKey) return createAnthropicAdapter({ apiKey: c.anthropicKey, model: c.model ?? "claude-opus-5-5", effort: c.effort });
  return undefined;
}
