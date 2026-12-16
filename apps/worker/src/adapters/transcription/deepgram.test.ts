import { describe, it, expect } from "vitest";
import { createDeepgramAdapter, deepgramToResult } from "./deepgram";

const body = {
  metadata: { request_id: "req-1" },
  results: {
    utterances: [
      { start: 0.1, end: 2.4, transcript: "Namaste, aap kaise hain?", speaker: 0 },
      { start: 2.6, end: 5, transcript: "Mala 2 BHK pahije", speaker: 1 },
    ],
    channels: [{ detected_language: "hi", alternatives: [{ transcript: "x", words: [{ language: "hi" }, { language: "en" }] }] }],
  },
};
const mk = (fn: typeof fetch) => createDeepgramAdapter({ apiKey: "K", model: "nova-3", language: "hi", fetchFn: fn });

describe("deepgram adapter", () => {
  it("maps utterances to speaker segments and detects the language mix", () => {
    const r = deepgramToResult(body, "hi");
    expect(r.segments).toEqual([
      { speaker: "0", start: 0.1, end: 2.4, text: "Namaste, aap kaise hain?" },
      { speaker: "1", start: 2.6, end: 5, text: "Mala 2 BHK pahije" },
    ]);
    expect(r.languageMix).toBe("en+hi");
  });
  it("falls back to one segment without utterances, and to the requested language", () => {
    const r = deepgramToResult({ results: { channels: [{ alternatives: [{ transcript: "hello" }] }] } }, "mr");
    expect(r.segments).toEqual([{ speaker: "0", start: 0, end: 0, text: "hello" }]);
    expect(r.languageMix).toBe("mr");
  });
  it("submit sends the URL with diarization on and returns the transcript synchronously", async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const fn = (async (url: string, init?: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify(body)); }) as unknown as typeof fetch;
    const r = await mk(fn).submit({ meetingId: "m", audioUrl: "https://signed/a.opus", languages: ["mr"] });
    expect(r.vendorJobId).toBe("req-1"); expect(r.result?.segments).toHaveLength(2);
    expect(seen!.url).toContain("model=nova-3"); expect(seen!.url).toContain("language=mr"); expect(seen!.url).toContain("diarize=true");
    expect((seen!.init!.headers as Record<string, string>).authorization).toBe("Token K");
    expect(JSON.parse(seen!.init!.body as string)).toEqual({ url: "https://signed/a.opus" });
  });
  it("surfaces vendor errors without crashing", async () => {
    const fn = (async () => new Response('{"err_code":"INVALID_AUTH"}', { status: 401 })) as unknown as typeof fetch;
    await expect(mk(fn).submit({ meetingId: "m", audioUrl: "u", languages: ["hi"] })).rejects.toThrow("deepgram 401");
  });
  it("rejects a malformed response", async () => {
    const fn = (async () => new Response('{"nope":1}')) as unknown as typeof fetch;
    await expect(mk(fn).submit({ meetingId: "m", audioUrl: "u", languages: ["hi"] })).rejects.toThrow();
  });
});
