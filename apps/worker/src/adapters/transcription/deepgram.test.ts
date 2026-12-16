import { describe, it, expect } from "vitest";
import { createDeepgramAdapter } from "./deepgram";
import { INPUT, runAdapterContract, type Scenario } from "./contract";
import { fakeFetch, status } from "./fake-http";

const ok = {
  metadata: { request_id: "req-1", duration: 5 },
  results: {
    utterances: [
      { start: 2.6, end: 5, transcript: "Mala 2 BHK pahije", speaker: 1, confidence: 0.9 },   // out of order on purpose
      { start: 0.1, end: 2.4, transcript: "  Namaste, aap kaise hain? ", speaker: 0 },
    ],
    channels: [{ detected_language: "hi", alternatives: [{ transcript: "x", words: [{ language: "hi" }, { language: "en" }] }] }],
  },
};
const build = (s: Scenario) => {
  const { fn } = fakeFetch([["POST https://api.deepgram.com", () => s === "ok" ? ok : s === "error" ? status(401, '{"err_code":"INVALID_AUTH"}') : { nope: 1 }]]);
  return createDeepgramAdapter({ apiKey: "K", model: "nova-3", fetchFn: fn });
};

runAdapterContract("deepgram", build, { vendor: "deepgram" });

describe("deepgram specifics", () => {
  it("sends the URL with diarization on, maps hi-IN to hi, and returns inline", async () => {
    const { fn, calls } = fakeFetch([["POST https://api.deepgram.com", () => ok]]);
    const r = await createDeepgramAdapter({ apiKey: "K", model: "nova-3", fetchFn: fn }).submit({ ...INPUT, languages: ["mr-IN"] });
    expect(r.vendorJobId).toBe("req-1"); expect(r.result?.languages).toEqual(["hi", "en"]);
    const c = calls[0]!; expect(c.url).toContain("language=mr"); expect(c.url).toContain("diarize=true"); expect(c.url).toContain("model=nova-3");
    expect((c.init!.headers as Record<string, string>).authorization).toBe("Token K");
    expect(JSON.parse(c.init!.body as string)).toEqual({ url: INPUT.audioUrl });
  });
  it("uses multi-language mode when several languages are requested", async () => {
    const { fn, calls } = fakeFetch([["POST https://api.deepgram.com", () => ok]]);
    await createDeepgramAdapter({ apiKey: "K", model: "nova-3", fetchFn: fn }).submit({ ...INPUT, languages: ["hi-IN", "en-IN"] });
    expect(calls[0]!.url).toContain("language=multi");
  });
});
