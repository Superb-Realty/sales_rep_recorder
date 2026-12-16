import { describe, it, expect } from "vitest";
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { LlmRefusalError } from "./index";
import { createAnthropicAdapter } from "./anthropic";

const schema = z.object({ a: z.number() });
function fakeClient(reply: object, seen: { req?: Record<string, unknown> } = {}) {
  return { beta: { messages: { parse: async (req: Record<string, unknown>) => { seen.req = req; return reply; } } } } as unknown as Anthropic;
}
const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 7, cache_creation_input_tokens: null };

describe("anthropic llm adapter", () => {
  it("caches the stable system prefix, enables refusal fallback, sets effort, and maps usage", async () => {
    const seen: { req?: Record<string, unknown> } = {};
    const a = createAnthropicAdapter({ model: "claude-opus-5-5", effort: "medium", client: fakeClient({ stop_reason: "end_turn", parsed_output: { a: 1 }, usage, model: "claude-opus-5-5" }, seen) });
    const r = await a.completeStructured({ system: "SYS", user: "USER", schema });
    expect(r.value).toEqual({ a: 1 }); expect(r.usage).toEqual({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 7, cacheWriteTokens: 0 });
    const q = seen.req!;
    expect(q.model).toBe("claude-opus-5-5"); expect(q.fallbacks).toBe("default"); expect(q.betas).toContain("server-side-fallback-2026-07-01");
    expect((q.output_config as { effort: string }).effort).toBe("medium"); expect(q.thinking).toEqual({ type: "adaptive" });
    expect(q.system).toEqual([{ type: "text", text: "SYS", cache_control: { type: "ephemeral" } }]);
    expect(q.messages).toEqual([{ role: "user", content: "USER" }]);
  });
  it("returns null value when the output could not be parsed", async () => {
    const a = createAnthropicAdapter({ model: "m", effort: "low", client: fakeClient({ stop_reason: "end_turn", parsed_output: null, usage, model: "m" }) });
    expect((await a.completeStructured({ system: "s", user: "u", schema })).value).toBeNull();
  });
  it("raises a refusal error and a truncation error", async () => {
    const refusal = createAnthropicAdapter({ model: "m", effort: "low", client: fakeClient({ stop_reason: "refusal", stop_details: { category: "bio" }, usage }) });
    await expect(refusal.completeStructured({ system: "s", user: "u", schema })).rejects.toBeInstanceOf(LlmRefusalError);
    const cut = createAnthropicAdapter({ model: "m", effort: "low", client: fakeClient({ stop_reason: "max_tokens", usage }) });
    await expect(cut.completeStructured({ system: "s", user: "u", schema })).rejects.toThrow("cut off");
  });
});
