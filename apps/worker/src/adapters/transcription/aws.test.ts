import { describe, it, expect } from "vitest";
import { createAwsAdapter, type AwsPorts, type AwsStartParams } from "./aws";
import { INPUT, runAdapterContract, type Scenario } from "./contract";
import { fakeFetch } from "./fake-http";

// Amazon's format: words with string times, punctuation items, and speaker labels in a separate block.
const transcript = { results: {
  items: [
    { type: "pronunciation", start_time: "0.1", end_time: "0.8", alternatives: [{ content: "Namaste", confidence: "0.99" }] },
    { type: "punctuation", alternatives: [{ content: "," }] },
    { type: "pronunciation", start_time: "0.9", end_time: "1.4", alternatives: [{ content: "aap" }] },
    { type: "pronunciation", start_time: "1.5", end_time: "1.9", alternatives: [{ content: "kaise" }] },
    { type: "pronunciation", start_time: "2.0", end_time: "2.4", alternatives: [{ content: "hain" }] },
    { type: "punctuation", alternatives: [{ content: "?" }] },
    { type: "pronunciation", start_time: "2.6", end_time: "3.0", alternatives: [{ content: "Mala" }] },
    { type: "pronunciation", start_time: "3.1", end_time: "3.5", alternatives: [{ content: "2" }] },
    { type: "pronunciation", start_time: "3.6", end_time: "4.2", alternatives: [{ content: "BHK" }] },
    { type: "pronunciation", start_time: "4.3", end_time: "5.0", alternatives: [{ content: "pahije" }] },
  ],
  speaker_labels: { segments: [
    { speaker_label: "spk_0", items: [{ start_time: "0.1", end_time: "0.8", speaker_label: "spk_0" }, { start_time: "0.9", end_time: "1.4", speaker_label: "spk_0" }, { start_time: "1.5", end_time: "1.9", speaker_label: "spk_0" }, { start_time: "2.0", end_time: "2.4", speaker_label: "spk_0" }] },
    { speaker_label: "spk_1", items: [{ start_time: "2.6", end_time: "3.0", speaker_label: "spk_1" }, { start_time: "3.1", end_time: "3.5", speaker_label: "spk_1" }, { start_time: "3.6", end_time: "4.2", speaker_label: "spk_1" }, { start_time: "4.3", end_time: "5.0", speaker_label: "spk_1" }] },
  ] },
} };

function fakePorts(s: Scenario) {
  const log = { put: [] as string[], started: [] as AwsStartParams[], deleted: [] as string[] };
  const ports: AwsPorts = {
    putObject: async (k) => { log.put.push(k); },
    deleteObject: async (k) => { log.deleted.push(k); },
    startJob: async (p) => { if (s === "error") throw new Error("AccessDenied"); log.started.push(p); },
    getJob: async () => ({ status: "COMPLETED", transcriptUri: "https://aws/tx.json" }),
    readTranscript: async () => (s === "malformed" ? { results: { items: [{ nope: 1 }] } } : transcript),
  };
  return { ports, log };
}
const http = () => fakeFetch([["GET https://signed.example", () => new Response(new Uint8Array([1, 2]))]]).fn;
const build = (s: Scenario) => createAwsAdapter({ ports: fakePorts(s).ports, bucket: "b", fetchFn: http() });

runAdapterContract("aws", build, { vendor: "aws" });

describe("aws specifics", () => {
  it("stages the audio in S3 and starts a deterministic job with speaker labels", async () => {
    const { ports, log } = fakePorts("ok");
    const r = await createAwsAdapter({ ports, bucket: "b", fetchFn: http() }).submit(INPUT);
    expect(r.vendorJobId).toBe(`sr-${INPUT.meetingId}`);
    expect(log.put).toEqual([`transcribe-input/sr-${INPUT.meetingId}.ogg`]);
    expect(log.started[0]).toMatchObject({ s3Uri: `s3://b/transcribe-input/sr-${INPUT.meetingId}.ogg`, languageCode: "hi-IN", showSpeakers: true, maxSpeakers: 2 });
  });
  it("identifies languages when several are requested", async () => {
    const { ports, log } = fakePorts("ok");
    await createAwsAdapter({ ports, bucket: "b", fetchFn: http() }).submit({ ...INPUT, languages: ["hi-IN", "mr-IN"] });
    expect(log.started[0]).toMatchObject({ languageCode: undefined, languageOptions: ["hi-IN", "mr-IN"] });
  });
  it("removes the staged audio once the transcript is fetched", async () => {
    const { ports, log } = fakePorts("ok");
    await createAwsAdapter({ ports, bucket: "b", fetchFn: http() }).fetchResult(`sr-${INPUT.meetingId}`);
    expect(log.deleted).toEqual([`transcribe-input/sr-${INPUT.meetingId}.ogg`]);
  });
  it("stays pending while in progress and reports failures with the vendor reason", async () => {
    const mk = (job: object) => createAwsAdapter({ ports: { ...fakePorts("ok").ports, getJob: async () => job as never }, bucket: "b" });
    expect((await mk({ status: "IN_PROGRESS" }).fetchResult("j")).state).toBe("pending");
    expect(await mk({ status: "FAILED", failureReason: "bad media" }).fetchResult("j")).toEqual({ state: "failed", reason: "bad media" });
  });
});
