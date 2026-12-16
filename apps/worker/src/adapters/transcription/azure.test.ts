import { describe, it, expect } from "vitest";
import { createAzureAdapter } from "./azure";
import { INPUT, runAdapterContract, type Scenario } from "./contract";
import { fakeFetch, status } from "./fake-http";

const EP = "https://centralindia.api.cognitive.microsoft.com";
const T = 10_000_000;
const file = { durationInTicks: 5 * T, recognizedPhrases: [
  { recognitionStatus: "Success", speaker: 2, offsetInTicks: 2.6 * T, durationInTicks: 2.4 * T, locale: "mr-IN", nBest: [{ display: "Mala 2 BHK pahije", confidence: 0.8 }] },
  { recognitionStatus: "Success", speaker: 1, offsetInTicks: 0.1 * T, durationInTicks: 2.3 * T, locale: "hi-IN", nBest: [{ display: "Namaste, aap kaise hain?", confidence: 0.95 }] },
  { recognitionStatus: "Failure", speaker: 1, offsetInTicks: 6 * T, durationInTicks: T, nBest: [] },
] };
const routes = (s: Scenario): [string, () => Response | object][] => [
  ["POST " + EP + "/speechtotext/transcriptions:submit", () => s === "error" ? status(401, "denied") : { self: `${EP}/speechtotext/transcriptions/tx-1?api-version=2024-11-15`, status: "NotStarted" }],
  ["GET " + EP + "/speechtotext/transcriptions/tx-1/files", () => ({ values: [{ kind: "TranscriptionReport", links: { contentUrl: "https://blob/report" } }, { kind: "Transcription", links: { contentUrl: "https://blob/tx" } }] })],
  ["GET " + EP + "/speechtotext/transcriptions/tx-1?", () => ({ status: "Succeeded" })],
  ["DELETE " + EP, () => status(204)],
  ["GET https://blob/tx", () => s === "malformed" ? { recognizedPhrases: [{ nope: 1 }] } : file],
];
const build = (s: Scenario) => createAzureAdapter({ endpoint: EP, apiKey: "K", fetchFn: fakeFetch(routes(s)).fn });

runAdapterContract("azure", build, { vendor: "azure" });

describe("azure specifics", () => {
  it("submits the signed URL with diarization and a TTL, using the subscription key header", async () => {
    const { fn, calls } = fakeFetch(routes("ok"));
    const r = await createAzureAdapter({ endpoint: EP, apiKey: "K", fetchFn: fn }).submit(INPUT);
    expect(r.vendorJobId).toBe("tx-1");
    const c = calls[0]!; expect(c.url).toContain("api-version=2024-11-15");
    expect((c.init!.headers as Record<string, string>)["ocp-apim-subscription-key"]).toBe("K");
    expect(JSON.parse(c.init!.body as string)).toMatchObject({ locale: "hi-IN", contentUrls: [INPUT.audioUrl], properties: { timeToLiveHours: 48, diarization: { enabled: true, maxSpeakers: 2 } } });
  });
  it("turns on language identification for several languages", async () => {
    const { fn, calls } = fakeFetch(routes("ok"));
    await createAzureAdapter({ endpoint: EP, apiKey: "K", fetchFn: fn }).submit({ ...INPUT, languages: ["hi-IN", "mr-IN", "en-IN"] });
    expect(JSON.parse(calls[0]!.init!.body as string).properties.languageIdentification.candidateLocales).toEqual(["hi-IN", "mr-IN", "en-IN"]);
  });
  it("stays pending while running, and deletes the transcription after fetching", async () => {
    const running = fakeFetch([["GET " + EP, () => ({ status: "Running" })]]);
    expect((await createAzureAdapter({ endpoint: EP, apiKey: "K", fetchFn: running.fn }).fetchResult("tx-1")).state).toBe("pending");
    const { fn, calls } = fakeFetch(routes("ok"));
    await createAzureAdapter({ endpoint: EP, apiKey: "K", fetchFn: fn }).fetchResult("tx-1");
    expect(calls.some((c) => c.method === "DELETE")).toBe(true);
  });
  it("records the languages found per phrase", async () => {
    const r = await createAzureAdapter({ endpoint: EP, apiKey: "K", fetchFn: fakeFetch(routes("ok")).fn }).fetchResult("tx-1");
    expect(r.state === "done" && r.result.languages).toEqual(["mr-IN", "hi-IN"]);
  });
});
