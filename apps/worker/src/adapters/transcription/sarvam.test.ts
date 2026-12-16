import { describe, it, expect } from "vitest";
import { createSarvamAdapter, sarvamOutputToSegments } from "./sarvam";

function fakeFetch(routes: Record<string, (init?: RequestInit) => unknown>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const key = Object.keys(routes).find((k) => `${init?.method ?? "GET"} ${url}`.includes(k));
    if (!key) return new Response("no route " + url, { status: 500 });
    const body = routes[key]!(init);
    return body instanceof Response ? body : new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const mk = (f: typeof fetch) => createSarvamAdapter({ apiKey: "k", mode: "transcribe", language: "hi-IN", fetchFn: f });

describe("sarvam adapter", () => {
  it("submit: create -> upload-files -> PUT bytes -> start, with the API key header", async () => {
    const { fn, calls } = fakeFetch({
      "POST https://api.sarvam.ai/speech-to-text/job/v1/upload-files": () => ({ upload_urls: { "m1.ogg": { file_url: "https://blob/put" } } }),
      "POST https://api.sarvam.ai/speech-to-text/job/v1/j1/start": () => ({}),
      "POST https://api.sarvam.ai/speech-to-text/job/v1": () => ({ job_id: "j1" }),
      "GET https://signed/audio": () => new Response(new Uint8Array([1, 2, 3])),
      "PUT https://blob/put": () => new Response(null, { status: 201 }),
    });
    const r = await mk(fn).submit({ meetingId: "m1", audioUrl: "https://signed/audio", languages: ["hi-IN"] });
    expect(r.vendorJobId).toBe("j1");
    const create = calls.find((c) => c.url.endsWith("/job/v1"))!;
    expect((create.init?.headers as Record<string, string>)["api-subscription-key"]).toBe("k");
    expect(JSON.parse(create.init!.body as string).job_parameters).toMatchObject({ with_diarization: true, language_code: "hi-IN" });
    expect(calls.map((c) => c.init?.method ?? "GET")).toEqual(["POST", "POST", "GET", "PUT", "POST"]);
  });
  it("fetchResult: pending, failed and done", async () => {
    const mkStatus = (state: string, extra: object = {}) => fakeFetch({ "/status": () => ({ job_state: state, job_details: [], ...extra }) });
    expect((await mk(mkStatus("Running").fn).fetchResult("j")).state).toBe("pending");
    expect(await mk(mkStatus("Failed", { error_message: "boom" }).fn).fetchResult("j")).toEqual({ state: "failed", reason: "boom" });
    const { fn } = fakeFetch({
      "/status": () => ({ job_state: "Completed", job_details: [{ state: "Success", outputs: [{ file_name: "0.json" }] }] }),
      "/download-files": () => ({ download_urls: { "0.json": { file_url: "https://blob/out" } } }),
      "https://blob/out": () => ({ transcript: "namaste", language_code: "hi-IN", diarized_transcript: { entries: [{ transcript: "namaste", start_time_seconds: 0.1, end_time_seconds: 1.5, speaker_id: "0" }] } }),
    });
    const r = await mk(fn).fetchResult("j");
    expect(r).toEqual({ state: "done", result: { vendor: "sarvam", languageMix: "hi-IN", segments: [{ speaker: "0", start: 0.1, end: 1.5, text: "namaste" }] } });
  });
  it("falls back to one segment when there is no diarization", () => {
    expect(sarvamOutputToSegments({ transcript: "hello" }).segments).toEqual([{ speaker: "0", start: 0, end: 0, text: "hello" }]);
  });
  it("parseCallback validates the body", () => {
    const a = mk(fakeFetch({}).fn);
    expect(a.parseCallback({ job_id: "j", job_state: "Completed" })).toEqual({ vendorJobId: "j", state: "completed", reason: undefined });
    expect(a.parseCallback({ job_id: "j", job_state: "Running" }).state).toBe("running");
    expect(() => a.parseCallback({ nope: 1 })).toThrow();
  });
});
