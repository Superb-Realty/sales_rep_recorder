import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { LlmRefusalError, type LlmAdapter, type StructuredRequest, type StructuredResult } from "./index";

/** Minimal slice of the SDK we use, so tests can inject a fake. */
export interface GeminiClientLike {
  models: { generateContent(req: Record<string, unknown>): Promise<GeminiResponse> };
}
export interface GeminiResponse {
  text?: string;
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number };
}
export interface GeminiOptions { apiKey?: string; model: string; client?: GeminiClientLike }

const REFUSAL_FINISH = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

export function createGeminiAdapter(opt: GeminiOptions): LlmAdapter {
  const client: GeminiClientLike = opt.client ?? (new GoogleGenAI({ apiKey: opt.apiKey }) as unknown as GeminiClientLike);
  return {
    model: opt.model,
    async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
      const jsonSchema = { ...(z.toJSONSchema(req.schema) as Record<string, unknown>) };
      delete jsonSchema.$schema;
      const res = await client.models.generateContent({
        model: opt.model,
        contents: req.user,
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchema,
          maxOutputTokens: req.maxTokens ?? 16000,
        },
      });
      if (res.promptFeedback?.blockReason) throw new LlmRefusalError(`model blocked the request (${res.promptFeedback.blockReason})`);
      const finish = res.candidates?.[0]?.finishReason;
      if (finish && REFUSAL_FINISH.has(finish)) throw new LlmRefusalError(`model refused (${finish})`);
      if (finish === "MAX_TOKENS") throw new Error("model output was cut off (max_tokens)");

      const u = res.usageMetadata ?? {};
      const cached = u.cachedContentTokenCount ?? 0;
      const usage = {
        inputTokens: Math.max(0, (u.promptTokenCount ?? 0) - cached),
        outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),   // thinking tokens are billed as output
        cacheReadTokens: cached,
        cacheWriteTokens: 0,
      };
      let value: T | null = null;
      try {
        const parsed = req.schema.safeParse(JSON.parse(res.text ?? ""));
        value = parsed.success ? parsed.data : null;
      } catch { value = null; }
      return { value, usage, model: opt.model };
    },
  };
}
