import OpenAI from "openai";
import { z } from "zod";
import { LlmRefusalError, type LlmAdapter, type StructuredRequest, type StructuredResult } from "./index";

/** Minimal slice of the SDK we use, so tests can inject a fake. */
export interface OpenAiClientLike { chat: { completions: { create(req: Record<string, unknown>): Promise<OpenAiCompletion> } } }
export interface OpenAiCompletion {
  model?: string;
  choices: { finish_reason: string | null; message: { content?: string | null; refusal?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
}
export interface OpenAiOptions { apiKey?: string; model: string; client?: OpenAiClientLike }

export function createOpenAiAdapter(opt: OpenAiOptions): LlmAdapter {
  const client: OpenAiClientLike = opt.client ?? (new OpenAI({ apiKey: opt.apiKey }) as unknown as OpenAiClientLike);
  return {
    model: opt.model,
    async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
      const schema = { ...(z.toJSONSchema(req.schema) as Record<string, unknown>) };
      delete schema.$schema;
      const res = await client.chat.completions.create({
        model: opt.model,
        messages: [{ role: "system", content: req.system }, { role: "user", content: req.user }],
        response_format: { type: "json_schema", json_schema: { name: "scorecard", strict: true, schema } },
        max_completion_tokens: req.maxTokens ?? 16000,
      });
      const choice = res.choices[0];
      if (!choice) throw new Error("model returned no choices");
      if (choice.message.refusal) throw new LlmRefusalError(`model refused: ${choice.message.refusal.slice(0, 120)}`);
      if (choice.finish_reason === "content_filter") throw new LlmRefusalError("model output was blocked by the content filter");
      if (choice.finish_reason === "length") throw new Error("model output was cut off (max tokens)");

      const u = res.usage ?? {};
      const cached = u.prompt_tokens_details?.cached_tokens ?? 0;
      const usage = {
        inputTokens: Math.max(0, (u.prompt_tokens ?? 0) - cached),
        outputTokens: u.completion_tokens ?? 0,        // already includes reasoning tokens
        cacheReadTokens: cached, cacheWriteTokens: 0,
      };
      let value: T | null = null;
      try {
        const parsed = req.schema.safeParse(JSON.parse(choice.message.content ?? ""));
        value = parsed.success ? parsed.data : null;
      } catch { value = null; }
      return { value, usage, model: opt.model };
    },
  };
}
