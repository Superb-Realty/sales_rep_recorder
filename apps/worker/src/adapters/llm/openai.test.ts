import { describe, it, expect } from "vitest";
import { z } from "zod";
import { LlmRefusalError } from "./index";
import { createOpenAiAdapter, type OpenAiCompletion } from "./openai";

const schema = z.object({ a: z.number() });
const fake = (reply: OpenAiCompletion, seen: { req?: Record<string, unknown> } = {}) =>
  ({ chat: { completions: { create: async (r: Record<string, unknown>) => { seen.req = r; return reply; } } } });
const ok = (content: string | null, extra: Partial<OpenAiCompletion["choices"][0]> = {}): OpenAiCompletion => ({
  choices: [{ finish_reason: "stop", message: { content }, ...extra }],
  usage: { prompt_tokens: 100, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 40 } },
});

describe("openai llm adapter", () => {
  it("sends system + user, a strict json_schema, and maps usage (cached split out)", async () => {
    const seen: { req?: Record<string, unknown> } = {};
    const r = await createOpenAiAdapter({ model: "m1", client: fake(ok('{"a":1}'), seen) }).completeStructured({ system: "SYS", user: "USER", schema });
    expect(r.value).toEqual({ a: 1 });
    expect(r.usage).toEqual({ inputTokens: 60, outputTokens: 50, cacheReadTokens: 40, cacheWriteTokens: 0 });
    const q = seen.req as { messages: unknown[]; response_format: { type: string; json_schema: { strict: boolean; schema: object } } };
    expect(q.messages).toEqual([{ role: "system", content: "SYS" }, { role: "user", content: "USER" }]);
    expect(q.response_format.type).toBe("json_schema"); expect(q.response_format.json_schema.strict).toBe(true);
    expect(q.response_format.json_schema.schema).not.toHaveProperty("$schema");
  });
  it("returns null for invalid JSON or schema mismatch", async () => {
    for (const c of ["nope", '{"a":"x"}', null])
      expect((await createOpenAiAdapter({ model: "m", client: fake(ok(c)) }).completeStructured({ system: "s", user: "u", schema })).value).toBeNull();
  });
  it("maps refusal and content filter to a refusal error, and truncation to an error", async () => {
    const run = (r: OpenAiCompletion) => createOpenAiAdapter({ model: "m", client: fake(r) }).completeStructured({ system: "s", user: "u", schema });
    await expect(run(ok(null, { message: { refusal: "cannot help" } }))).rejects.toBeInstanceOf(LlmRefusalError);
    await expect(run(ok("{}", { finish_reason: "content_filter" }))).rejects.toBeInstanceOf(LlmRefusalError);
    await expect(run(ok("{}", { finish_reason: "length" }))).rejects.toThrow("cut off");
  });
});
