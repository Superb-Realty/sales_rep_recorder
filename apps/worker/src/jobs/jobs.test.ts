import { describe, it, expect } from "vitest";
import { makeWorld } from "../testkit";
import { normalizeJob } from "./normalize";
import { finalizeTranscription, transcribeJob } from "./transcribe";

describe("normalize", () => {
  it("normalizes, stores, queues transcribe, and deletes the original only after storing", async () => {
    const { w, deps } = makeWorld();
    await normalizeJob(deps, "m1");
    expect(w.m.status).toBe("normalized");
    expect(w.m.normalized_path).toBe("t1/m1/normalized.opus");
    expect(w.sent).toEqual([{ job: "transcribe", meeting_id: "m1" }]);
    expect(w.files.has("t1/m1/original.m4a")).toBe(false);
    expect(w.order.indexOf("upload")).toBeLessThan(w.order.indexOf("remove"));
    expect(w.m.original_path).toBeNull();
  });
  it("is idempotent: a second run does not normalize again", async () => {
    const { w, deps } = makeWorld();
    await normalizeJob(deps, "m1"); await normalizeJob(deps, "m1");
    expect(w.normalizeCalls).toBe(1);
    expect(w.files.has("t1/m1/original.m4a")).toBe(false);
  });
  it("keeps the original if normalization fails, and succeeds on retry", async () => {
    const { w, deps } = makeWorld(); w.failMedia = 1;
    await expect(normalizeJob(deps, "m1")).rejects.toThrow("ffmpeg crashed");
    expect(w.files.has("t1/m1/original.m4a")).toBe(true);
    expect(w.m.status).toBe("normalizing");
    await normalizeJob(deps, "m1");
    expect(w.m.status).toBe("normalized"); expect(w.files.has("t1/m1/original.m4a")).toBe(false);
  });
  it("recovers when the process dies after normalizing but before queueing", async () => {
    const { w, deps } = makeWorld(); w.failSend = 1;
    await expect(normalizeJob(deps, "m1")).rejects.toThrow("queue down");
    expect(w.m.status).toBe("normalized"); expect(w.sent).toHaveLength(0);
    await normalizeJob(deps, "m1");
    expect(w.sent).toEqual([{ job: "transcribe", meeting_id: "m1" }]);
    expect(w.files.has("t1/m1/original.m4a")).toBe(false);
    expect(w.normalizeCalls).toBe(1);
  });
  it("ignores meetings that are not uploaded", async () => {
    const { w, deps } = makeWorld({ status: "logged" });
    await normalizeJob(deps, "m1");
    expect(w.normalizeCalls).toBe(0); expect(w.m.status).toBe("logged");
  });
});

describe("transcribe", () => {
  const ready = () => makeWorld({ status: "normalized", normalized_path: "t1/m1/normalized.opus", original_path: null, duration_seconds: 1800 });
  it("submits once even if delivered twice", async () => {
    const { w, deps } = ready();
    await transcribeJob(deps, "m1"); await transcribeJob(deps, "m1");
    expect(w.submitCalls).toBe(1); expect(w.m.status).toBe("transcribing"); expect(w.m.transcription_job_id).toBe("vj1");
  });
  it("finalize waits while the vendor is pending", async () => {
    const { w, deps } = ready(); await transcribeJob(deps, "m1");
    expect(await finalizeTranscription(deps, "m1")).toBe("pending"); expect(w.m.status).toBe("transcribing");
  });
  it("finalize stores the transcript once, logs cost, queues score once", async () => {
    const { w, deps } = ready(); await transcribeJob(deps, "m1");
    w.vendor = { state: "done", result: { vendor: "fake", languages: ["hi-IN"], segments: [{ speaker: "S1", start: 0, end: 2, text: "namaste" }] } };
    expect(await finalizeTranscription(deps, "m1")).toBe("done");
    expect(await finalizeTranscription(deps, "m1")).toBe("skipped");
    expect(w.m.status).toBe("transcribed");
    expect(w.transcripts[0]?.cost_usd).toBe(0.75);   // 0.5 h * $1.5
    expect(w.sent.filter((x) => x.job === "score")).toHaveLength(1);
  });
  it("vendor failure marks the meeting failed with a reason", async () => {
    const { w, deps } = ready(); await transcribeJob(deps, "m1");
    w.vendor = { state: "failed", reason: "bad audio" };
    expect(await finalizeTranscription(deps, "m1")).toBe("failed");
    expect(w.m.status).toBe("failed"); expect(w.failReason).toContain("bad audio");
  });
});

describe("transcribe with a synchronous vendor", () => {
  const ready = () => {
    const x = makeWorld({ status: "normalized", normalized_path: "t1/m1/normalized.opus", original_path: null, duration_seconds: 3600 });
    x.w.immediate = { vendor: "fake", languages: ["hi-IN"], segments: [{ speaker: "S1", start: 0, end: 1, text: "namaste" }] };
    return x;
  };
  it("completes in one step and queues scoring once", async () => {
    const { w, deps } = ready();
    await transcribeJob(deps, "m1");
    expect(w.m.status).toBe("transcribed"); expect(w.transcripts).toHaveLength(1);
    expect(w.sent.filter((x) => x.job === "score")).toHaveLength(1);
    expect(w.m.transcription_job_id).toBeNull();          // nothing to poll for
  });
  it("a redelivered message does not transcribe twice", async () => {
    const { w, deps } = ready();
    await transcribeJob(deps, "m1"); await transcribeJob(deps, "m1");
    expect(w.submitCalls).toBe(1); expect(w.sent.filter((x) => x.job === "score")).toHaveLength(1);
  });
  it("a crash before completion resubmits and still ends in one transcript", async () => {
    const { w, deps } = ready(); w.failSend = 1;
    await expect(transcribeJob(deps, "m1")).rejects.toThrow("queue down");
    await transcribeJob(deps, "m1");
    expect(w.m.status).toBe("transcribed"); expect(w.transcripts).toHaveLength(1);
    expect(w.sent.filter((x) => x.job === "score")).toHaveLength(1);   // not lost by the crash
    expect(w.submitCalls).toBe(1);                                      // and no second vendor call
  });
});
