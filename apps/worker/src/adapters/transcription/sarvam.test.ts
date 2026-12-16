import { describe, it, expect } from "vitest";
import { createSarvamAdapter, sarvamOutputToTranscript } from "./sarvam";
import { INPUT, runAdapterContract, type Scenario } from "./contract";
import { fakeFetch, status } from "./fake-http";

const outFile = { transcript: "x", language_code: "hi-IN", diarized_transcript: { entries: [
  { transcript: "Mala 2 BHK pahije", start_time_seconds: 2.6, end_time_seconds: 5, speaker_id: "1" },
  { transcript: "Namaste, aap kaise hain?", start_time_seconds: 0.1, end_time_seconds: 2.4, speaker_id: "0" },
] } };
const base = "https://api.sarvam.ai/speech-to-text/job/v1";
const routes = (s: Scenario): [string, () => Response | object][] => [
  [`POST ${base}/upload-files`, () => ({ upload_urls: { [`${INPUT.meetingId}.ogg`]: { file_url: "https://blob/put" } } })],
  [`POST ${base}/j1/start`, () => ({})],
  [`POST ${base}/download-files`, () => ({ download_urls: { "0.json": { file_url: "https://blob/out" } } })],
  [`GET ${base}/j1/status`, () => s === "error" ? { job_state: "Failed", error_message: "bad audio", job_details: [] } : { job_state: "Completed", job_details: [{ state: "Success", outputs: [{ file_name: "0.json" }] }] }],
  [`POST ${base}`, () => s === "error" ? status(401, "invalid key") : { job_id: "j1" }],
  ["GET https://signed.example", () => new Response(new Uint8Array([1]))],
  ["PUT https://blob/put", () => status(201)],
  ["GET https://blob/out", () => s === "malformed" ? { diarized_transcript: { entries: [{ nope: 1 }] } } : outFile],
];
const build = (s: Scenario) => createSarvamAdapter({ apiKey: "k", mode: "transcribe", fetchFn: fakeFetch(routes(s)).fn });

runAdapterContract("sarvam", build, { vendor: "sarvam" });

describe("sarvam specifics", () => {
  it("submit: create -> upload-files -> PUT -> start, with key header and canonical parameters", async () => {
    const { fn, calls } = fakeFetch(routes("ok"));
    await createSarvamAdapter({ apiKey: "k", mode: "transcribe", fetchFn: fn }).submit(INPUT);
    expect(calls.map((c) => `${c.method} ${c.url.replace(base, "")}`)).toEqual(["POST ", "POST /upload-files", "GET https://signed.example/a.opus", "PUT https://blob/put", "POST /j1/start"]);
    const create = calls[0]!;
    expect((create.init!.headers as Record<string, string>)["api-subscription-key"]).toBe("k");
    const params = JSON.parse(create.init!.body as string).job_parameters;
    expect(params).toMatchObject({ with_diarization: true, language_code: "hi-IN" });
    expect(params).not.toHaveProperty("num_speakers");          // auto-detect by default
  });
  it("sends num_speakers only when a count is set", async () => {
    const { fn, calls } = fakeFetch(routes("ok"));
    await createSarvamAdapter({ apiKey: "k", mode: "transcribe", fetchFn: fn }).submit({ ...INPUT, diarization: { enabled: true, speakers: 3 } });
    expect(JSON.parse(calls[0]!.init!.body as string).job_parameters.num_speakers).toBe(3);
  });
  it("uses codemix mode when several languages are requested", async () => {
    const { fn, calls } = fakeFetch(routes("ok"));
    await createSarvamAdapter({ apiKey: "k", mode: "transcribe", fetchFn: fn }).submit({ ...INPUT, languages: ["hi-IN", "en-IN"] });
    expect(JSON.parse(calls[0]!.init!.body as string).job_parameters.mode).toBe("codemix");
  });
  it("falls back to one segment without diarization", () => {
    expect(sarvamOutputToTranscript({ transcript: "hello" }, ["hi-IN"]).segments).toEqual([{ speaker: "S1", start: 0, end: 0, text: "hello" }]);
  });
  it("parseCallback validates the body", () => {
    const a = createSarvamAdapter({ apiKey: "k", mode: "transcribe", fetchFn: fakeFetch([]).fn });
    expect(a.parseCallback({ job_id: "j", job_state: "Completed" }).state).toBe("completed");
    expect(a.parseCallback({ job_id: "j", job_state: "Running" }).state).toBe("running");
    expect(() => a.parseCallback({ nope: 1 })).toThrow();
  });
});
