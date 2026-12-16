import type { MeetingStatus } from "@sr/shared";
import type { TranscriptionAdapter, TranscriptOutput, VendorState } from "./adapters/transcription";
import type { Deps, JobMessage, MeetingState, TranscriptRow } from "./ports";

export function makeWorld(initial: Partial<MeetingState> = {}) {
  const w = {
    m: { id: "m1", team_id: "t1", status: "uploaded" as MeetingStatus, original_path: "t1/m1/original.m4a", normalized_path: null, transcription_job_id: null, duration_seconds: null, ...initial } as MeetingState,
    files: new Set<string>(["t1/m1/original.m4a"]),
    order: [] as string[], sent: [] as JobMessage[], events: [] as string[], transcripts: [] as TranscriptRow[],
    failReason: null as string | null,
    normalizeCalls: 0, submitCalls: 0,
    failMedia: 0, failSend: 0, vendor: { state: "pending" } as VendorState,
    immediate: null as TranscriptOutput | null,
  };
  const transcription: TranscriptionAdapter = {
    vendor: "fake",
    async submit() { w.submitCalls++; return w.immediate ? { vendorJobId: "sync", result: w.immediate } : { vendorJobId: "vj1" }; },
    parseCallback: (b) => {
      const id = (b as { job_id?: unknown } | null)?.job_id;
      if (typeof id !== "string") throw new Error("invalid callback");
      return { vendorJobId: id, state: "completed" };
    },
    async fetchResult() { return w.vendor; },
  };
  const deps: Deps = {
    tmpDir: "/tmp", languages: ["hi-IN"], log: () => undefined, transcription, usdPerHour: 1.5,
    repo: {
      get: async () => ({ ...w.m }),
      transition: async (_id, from, to) => { if (!from.includes(w.m.status)) return false; w.m.status = to; return true; },
      fail: async (_id, stage, r) => { w.m.status = "failed"; w.failReason = `${stage}: ${r}`; },
      event: async (_id, stage, status) => { w.events.push(`${stage}:${status}`); },
      saveNormalized: async (_id, p, s) => { w.m.normalized_path = p; w.m.duration_seconds = s; w.order.push("saveNormalized"); },
      clearOriginal: async () => { w.m.original_path = null; },
      saveTranscriptionJob: async (_id, j) => { w.m.transcription_job_id = j; },
      saveTranscript: async (_id, _t, t) => { w.transcripts = [t]; },
      findByVendorJob: async (j) => (j === w.m.transcription_job_id ? w.m.id : null),
      listTranscribing: async () => (w.m.status === "transcribing" ? [w.m.id] : []),
    },
    blob: {
      download: async () => { w.order.push("download"); },
      upload: async (p) => { w.files.add(p); w.order.push("upload"); },
      remove: async (p) => { w.files.delete(p); w.order.push("remove"); },
      signedUrl: async (p) => `https://signed/${p}`,
    },
    media: { normalize: async () => { if (w.failMedia-- > 0) throw new Error("ffmpeg crashed"); w.normalizeCalls++; return { durationSeconds: 1800 }; } },
    queue: { send: async (msg) => {
      if (w.failSend-- > 0) throw new Error("queue down");
      if (!w.sent.some((x) => x.job === msg.job && x.meeting_id === msg.meeting_id)) w.sent.push(msg);   // mirrors pgmq dedupe
    } },
  };
  return { w, deps };
}
