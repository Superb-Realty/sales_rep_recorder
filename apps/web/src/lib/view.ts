import { z } from "zod";
import { MEETING_STATUSES, type MeetingStatus } from "@sr/shared";

export const CLIP_BEFORE_SECONDS = 5;
export const CLIP_AFTER_SECONDS = 20;
export const SIGNED_URL_SECONDS = 300;   // playback links expire in 5 minutes (build.md section 9)

/** 0:44, 12:05, 1:02:03 */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Play from a few seconds before the flagged moment to a little after it, clamped to the recording. */
export function clipWindow(at: number, duration: number | null): { start: number; end: number } {
  const start = Math.max(0, at - CLIP_BEFORE_SECONDS);
  const end = duration && duration > 0 ? Math.min(duration, at + CLIP_AFTER_SECONDS) : at + CLIP_AFTER_SECONDS;
  return { start, end: Math.max(end, start + 1) };
}

const ist = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
export const formatIst = (iso: string | Date): string => ist.format(new Date(iso));

export type Tone = "good" | "ok" | "low" | "neutral" | "bad";
export const scoreTone = (n: number): Tone => (n >= 70 ? "good" : n >= 45 ? "ok" : "low");

const LABELS: Record<MeetingStatus, string> = {
  logged: "Logged", uploaded: "Uploaded", normalizing: "Processing audio", normalized: "Audio ready", transcribing: "Transcribing",
  transcribed: "Transcribed", scoring: "Scoring", scored: "Scored", failed: "Failed",
};
export function statusInfo(status: MeetingStatus, missingAudio: boolean): { label: string; tone: Tone } {
  if (missingAudio) return { label: "No audio", tone: "bad" };
  if (status === "scored") return { label: LABELS.scored, tone: "good" };
  if (status === "failed") return { label: LABELS.failed, tone: "bad" };
  if (status === "logged") return { label: "Waiting for audio", tone: "neutral" };
  return { label: LABELS[status], tone: "ok" };
}

export const FILTERS = ["all", "scored", "missing", "processing", "failed"] as const;
export type Filter = (typeof FILTERS)[number];
export const parseFilter = (v: unknown): Filter => (FILTERS as readonly unknown[]).includes(v) ? (v as Filter) : "all";

const PROCESSING = new Set<MeetingStatus>(["uploaded", "normalizing", "normalized", "transcribing", "transcribed", "scoring"]);
export function matchesFilter(f: Filter, status: MeetingStatus, missingAudio: boolean): boolean {
  switch (f) {
    case "all": return true;
    case "scored": return status === "scored";
    case "missing": return missingAudio;
    case "failed": return status === "failed";
    case "processing": return PROCESSING.has(status);
  }
}

// ---- jsonb written by the worker; treated as untrusted input and validated before display ----
export const storedScore = z.object({
  overall: z.coerce.number(),
  summary: z.string().nullable().default(""),
  rep_speaker: z.string().nullable().default(null),
  model: z.string().nullable().default(null),
  areas: z.array(z.object({ id: z.string(), label: z.string(), score: z.number(), weight: z.number(), reasoning: z.string() })).default([]),
  flags: z.array(z.object({
    kind: z.enum(["strength", "gap", "compliance"]), area_id: z.string(), segment: z.number(), timestamp: z.number(),
    speaker: z.string(), quote: z.string(), note: z.string(),
  })).default([]),
  coaching: z.array(z.object({ area_id: z.string(), suggestion: z.string() })).default([]),
  quality: z.object({ warnings: z.array(z.string()).default([]), droppedFlags: z.number().default(0) }).partial().default({}),
});
export type StoredScore = z.infer<typeof storedScore>;

export const isStatus = (v: unknown): v is MeetingStatus => (MEETING_STATUSES as readonly unknown[]).includes(v);
