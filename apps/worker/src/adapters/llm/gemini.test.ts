import { describe, it, expect } from "vitest";
import { z } from "zod";
import { LlmRefusalError } from "./index";
import { createGeminiAdapter, type GeminiResponse } from "./gemini";
import { createLlm } from "./factory";

const schema = z.object({ a: z.number() });
const fake = (reply: GeminiResponse, seen: { req?: Record<string, unknown> } = {}) =>
  ({ models: { generateContent: async (r: Record<string, unknown>) => { seen.req = r; return reply; } } });
const usage = { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30, cachedContentTokenCount: 40 };

describe("gemini llm adapter", () => {
  it("sends system instruction, JSON schema and mime type; maps usage (thinking counts as output, cached split out)", async () => {
    const seen: { req?: Record<string, unknown> } = {};
    const a = createGeminiAdapter({ model: "m1", client: fake({ text: '{"a":1}', candidates: [{ finishReason: "STOP" }], usageMetadata: usage }, seen) });
    const r = await a.completeStructured({ system: "SYS", user: "USER", schema });
    expect(r.value).toEqual({ a: 1 });
    expect(r.usage).toEqual({ inputTokens: 60, outputTokens: 50, cacheReadTokens: 40, cacheWriteTokens: 0 });
    const q = seen.req as { model: string; contents: string; config: Record<string, unknown> };
    expect(q.model).toBe("m1"); expect(q.contents).toBe("USER");
    expect(q.config).toMatchObject({ systemInstruction: "SYS", responseMimeType: "application/json" });
    expect(JSON.stringify(q.config.responseJsonSchema)).toContain('"a"'); expect(q.config.responseJsonSchema).not.toHaveProperty("$schema");
  });
  it("returns null value for invalid JSON or schema mismatch", async () => {
    for (const text of ["not json", '{"a":"x"}', undefined]) {
      const a = createGeminiAdapter({ model: "m", client: fake({ text, candidates: [{ finishReason: "STOP" }] }) });
      expect((await a.completeStructured({ system: "s", user: "u", schema })).value).toBeNull();
    }
  });
  it("maps blocks and safety stops to a refusal, and truncation to an error", async () => {
    const blocked = createGeminiAdapter({ model: "m", client: fake({ promptFeedback: { blockReason: "SAFETY" } }) });
    await expect(blocked.completeStructured({ system: "s", user: "u", schema })).rejects.toBeInstanceOf(LlmRefusalError);
    const safety = createGeminiAdapter({ model: "m", client: fake({ candidates: [{ finishReason: "SAFETY" }] }) });
    await expect(safety.completeStructured({ system: "s", user: "u", schema })).rejects.toBeInstanceOf(LlmRefusalError);
    const cut = createGeminiAdapter({ model: "m", client: fake({ candidates: [{ finishReason: "MAX_TOKENS" }] }) });
    await expect(cut.completeStructured({ system: "s", user: "u", schema })).rejects.toThrow("cut off");
  });
});

describe("createLlm", () => {
  it("picks gemini when only a Gemini key is set and requires an explicit model", () => {
    expect(() => createLlm({ geminiKey: "k", effort: "medium" })).toThrow("SCORING_MODEL");
    expect(createLlm({ geminiKey: "k", model: "x", effort: "medium" })?.model).toBe("x");
  });
  it("refuses to guess when several keys are set, and supports OpenAI", () => {
    expect(() => createLlm({ geminiKey: "g", openaiKey: "o", effort: "low" })).toThrow("LLM_PROVIDER");
    expect(createLlm({ provider: "openai", geminiKey: "g", openaiKey: "o", model: "om", effort: "low" })?.model).toBe("om");
    expect(() => createLlm({ openaiKey: "o", effort: "low" })).toThrow("SCORING_MODEL");
  });
  it("prefers the explicit provider, defaults Anthropic's model, and returns undefined with no key", () => {
    expect(createLlm({ provider: "anthropic", anthropicKey: "k", geminiKey: "g", effort: "low" })?.model).toBe("claude-opus-5-5");
    expect(createLlm({ provider: "gemini", anthropicKey: "k", geminiKey: "g", model: "gm", effort: "low" })?.model).toBe("gm");
    expect(createLlm({ effort: "low" })).toBeUndefined();
  });
});
