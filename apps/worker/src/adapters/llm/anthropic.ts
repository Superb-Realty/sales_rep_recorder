import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { LlmRefusalError, type LlmAdapter, type StructuredRequest, type StructuredResult } from "./index";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export interface AnthropicOptions { apiKey?: string; model: string; effort: Effort; client?: Anthropic }

export function createAnthropicAdapter(opt: AnthropicOptions): LlmAdapter {
  const client = opt.client ?? new Anthropic({ apiKey: opt.apiKey });
  return {
    model: opt.model,
    async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
      const res = await client.beta.messages.parse({
        model: opt.model,
        max_tokens: req.maxTokens ?? 16000,
        thinking: { type: "adaptive" },
        output_config: { effort: opt.effort, format: zodOutputFormat(req.schema) },
        // Refusal fallback: if a safety classifier declines, the API retries on a fallback model in the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        // Stable prefix first and cached; the transcript comes after the breakpoint.
        system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: req.user }],
      });
      if (res.stop_reason === "refusal") throw new LlmRefusalError(`model refused (${res.stop_details?.category ?? "unspecified"})`);
      if (res.stop_reason === "max_tokens") throw new Error("model output was cut off (max_tokens)");
      const u = res.usage;
      return {
        value: (res.parsed_output as T | null) ?? null,
        model: res.model,
        usage: { inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0 },
      };
    },
  };
}
