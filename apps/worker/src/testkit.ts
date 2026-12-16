import type { MeetingStatus } from "@sr/shared";
import type { TranscriptionAdapter, TranscriptOutput, VendorState } from "./adapters/transcription";
import type { Checklist } from "@sr/scoring";
import type { LlmAdapter, LlmUsage, StructuredResult } from "./adapters/llm";
import type { Deps, JobMessage, MeetingState, ScoreRow, ScoringInput, TranscriptRow } from "./ports";

export function makeWorld(initial: Partial<MeetingState> = {}) {
  const w = {
    m: { id: "m1", team_id: "t1", status: "uploaded" as MeetingStatus, original_path: "t1/m1/original.m4a", normalized_path: null, transcription_job_id: null, duration_seconds: null, ...initial } as MeetingState,
    files: new Set<string>(["t1/m1/original.m4a"]),
    order: [] as string[], sent: [] as JobMessage[], events: [] as string[], transcripts: [] as TranscriptRow[],
    failReason: null as string | null,
    normalizeCalls: 0, submitCalls: 0,
    failMedia: 0, failSend: 0, vendor: { state: "pending" } as VendorState,
    immediate: null as TranscriptOutput | null,
    scoring: null as ScoringInput | null, scores: [] as ScoreRow[], llmCalls: [] as { user: string }[], llmReplies: [] as (unknown | Error)[],
    usage: { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 } as LlmUsage,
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
  const llm: LlmAdapter = {
    model: "claude-opus-5-5",
    async completeStructured<T>(req: { user: string }): Promise<StructuredResult<T>> {
      w.llmCalls.push({ user: req.user });
      const r = w.llmReplies.shift();
      if (r instanceof Error) throw r;
      return { value: (r ?? null) as T | null, usage: w.usage, model: "claude-opus-5-5" };
    },
  };
  const deps: Deps = {
    llm, minWords: 10,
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
      getScoringInput: async () => w.scoring,
      hasScore: async (_id, c) => w.scores.some((s) => s.checklistId === c),
      saveScore: async (s) => { if (!w.scores.some((x) => x.checklistId === s.checklistId)) w.scores.push(s); },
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

export const CHECKLIST: Checklist = { id: "cl1", version: 1, projectName: "Sample", items: [{ id: "intro", label: "Introduces self" }, { id: "price", label: "Discusses pricing" }], weights: { intro: 1, price: 3 } };
export const SEGMENTS = [
  { speaker: "S1", start: 1, end: 5, text: "Namaste, main Rahul Superb Realty se bol raha hoon, aapka swagat hai." },
  { speaker: "S2", start: 6, end: 9, text: "Mala 2 BHK pahije, budget kitna hoga ya project mein?" },
  { speaker: "S1", start: 65, end: 70, text: "2 BHK ka price ek crore bees lakh hai, all inclusive, payment plan bhi hai." },
];
export const GOOD_SCORE = {
  rep_speaker: "S1",
  areas: [{ id: "intro", score: 8, reasoning: "Introduced." }, { id: "price", score: 5, reasoning: "Gave price." }],
  flags: [{ kind: "strength", area_id: "intro", segment: 0, quote: "main Rahul Superb Realty se bol raha hoon", note: "Clear intro" }],
  summary: "Decent.", coaching: [{ area_id: "price", suggestion: "Explain payment plan." }],
};
export const scorable = () => makeWorld({ status: "transcribed", duration_seconds: 120, original_path: null, normalized_path: "t1/m1/normalized.opus" });
export const withInput = (w: ReturnType<typeof makeWorld>["w"]) => { w.scoring = { type: "office", clientForm: { interest: "hot" }, durationSeconds: 120, segments: SEGMENTS, checklist: CHECKLIST }; };
