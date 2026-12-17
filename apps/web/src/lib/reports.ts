import { z } from "zod";
import { isMissingAudio, type MeetingStatus } from "@sr/shared";
import { isStatus, scoreTone, type Tone } from "./view";

export type FlagKind = "strength" | "gap" | "compliance";
export interface FactFlag { kind: FlagKind; area_id: string; timestamp: number; speaker: string; quote: string; note: string }
export interface Fact {
  id: string; repId: string; startedAt: string; status: MeetingStatus; type: string;
  client: string | null; project: string | null; lat: number | null; lng: number | null; place: string | null; form: Record<string, unknown>;
  submitted: boolean;       // audio has been uploaded (the meeting left "logged")
  missing: boolean;         // still no audio after 24h
  score: null | { overall: number; summary: string; areas: { id: string; label: string; score: number }[]; flags: FactFlag[] };
}

const scoreRow = z.object({
  overall: z.coerce.number(),
  summary: z.string().nullable().default(""),
  areas: z.array(z.object({ id: z.string(), label: z.string(), score: z.number() })).default([]),
  flags: z.array(z.object({ kind: z.enum(["strength", "gap", "compliance"]), area_id: z.string(), timestamp: z.number(), speaker: z.string(), quote: z.string(), note: z.string() })).default([]),
});
const rowSchema = z.object({
  id: z.string(), rep_id: z.string(), status: z.string(), started_at: z.string(), type: z.string(),
  start_lat: z.number().nullable().optional(), start_lng: z.number().nullable().optional(), start_place: z.string().nullable().optional(),
  client_form: z.record(z.string(), z.unknown()).nullable().optional(),
  client: z.object({ name: z.string() }).nullable().optional(), project: z.object({ name: z.string() }).nullable().optional(),
  scores: z.array(z.unknown()).optional(),
});

/** Database row (untrusted jsonb included) -> Fact. Rows that do not parse are dropped, never guessed at. */
export function toFact(row: unknown, now = new Date()): Fact | null {
  const r = rowSchema.safeParse(row);
  if (!r.success || !isStatus(r.data.status)) return null;
  const d = r.data, status = d.status as MeetingStatus;
  const sc = scoreRow.safeParse(d.scores?.[0]);
  return {
    id: d.id, repId: d.rep_id, startedAt: d.started_at, status, type: d.type,
    client: d.client?.name ?? null, project: d.project?.name ?? null, lat: d.start_lat ?? null, lng: d.start_lng ?? null, place: d.start_place ?? null,
    form: d.client_form ?? {}, submitted: status !== "logged", missing: isMissingAudio({ status, started_at: new Date(d.started_at) }, now),
    score: sc.success ? { overall: sc.data.overall, summary: sc.data.summary ?? "", areas: sc.data.areas, flags: sc.data.flags } : null,
  };
}

export const RANGES = ["7", "30", "90", "all"] as const;
export type Range = (typeof RANGES)[number];
export const parseRange = (v: unknown): Range => ((RANGES as readonly unknown[]).includes(v) ? (v as Range) : "30");
export const RANGE_LABEL: Record<Range, string> = { "7": "Last 7 days", "30": "Last 30 days", "90": "Last 90 days", all: "All time" };
export const rangeStart = (r: Range, now = new Date()): Date | null => (r === "all" ? null : new Date(now.getTime() - Number(r) * 86_400_000));

export interface Summary {
  meetings: number; submitted: number; notSubmitted: number; missing: number; processing: number; failed: number; scored: number;
  avgScore: number | null; submissionRate: number | null; strengths: number; gaps: number; compliance: number;
}
const PROCESSING = new Set<MeetingStatus>(["uploaded", "normalizing", "normalized", "transcribing", "transcribed", "scoring"]);
const round1 = (n: number) => Math.round(n * 10) / 10;

export function summarize(facts: Fact[]): Summary {
  const scored = facts.filter((f) => f.score);
  const flags = scored.flatMap((f) => f.score!.flags);
  const submitted = facts.filter((f) => f.submitted).length;
  return {
    meetings: facts.length, submitted, notSubmitted: facts.length - submitted, missing: facts.filter((f) => f.missing).length,
    processing: facts.filter((f) => PROCESSING.has(f.status)).length, failed: facts.filter((f) => f.status === "failed").length, scored: scored.length,
    avgScore: scored.length ? round1(scored.reduce((s, f) => s + f.score!.overall, 0) / scored.length) : null,
    submissionRate: facts.length ? Math.round((submitted / facts.length) * 100) : null,
    strengths: flags.filter((f) => f.kind === "strength").length, gaps: flags.filter((f) => f.kind === "gap").length, compliance: flags.filter((f) => f.kind === "compliance").length,
  };
}

export interface RepInfo { id: string; name: string; email: string | null; active: boolean }
export interface RepRow extends Summary { rep: RepInfo; lastMeetingAt: string | null }

/** One row per rep, including reps with no meetings yet. Sorted by name. */
export function byRep(facts: Fact[], reps: RepInfo[]): RepRow[] {
  return reps.map((rep) => {
    const mine = facts.filter((f) => f.repId === rep.id);
    const last = mine.reduce<string | null>((m, f) => (m === null || f.startedAt > m ? f.startedAt : m), null);
    return { rep, ...summarize(mine), lastMeetingAt: last };
  }).sort((a, b) => a.rep.name.localeCompare(b.rep.name));
}

export interface AreaAvg { id: string; label: string; avg: number; n: number }
/** Average per checklist area (out of 10), weakest first: where coaching should focus. */
export function areaAverages(facts: Fact[]): AreaAvg[] {
  const m = new Map<string, { label: string; sum: number; n: number }>();
  for (const f of facts) for (const a of f.score?.areas ?? []) {
    const cur = m.get(a.id) ?? { label: a.label, sum: 0, n: 0 };
    cur.sum += a.score; cur.n += 1; m.set(a.id, cur);
  }
  return [...m].map(([id, v]) => ({ id, label: v.label, avg: round1(v.sum / v.n), n: v.n })).sort((a, b) => a.avg - b.avg);
}

export interface Bucket { label: string; tone: Tone; count: number }
export function scoreBuckets(facts: Fact[]): Bucket[] {
  const b: Bucket[] = [{ label: "Strong (70+)", tone: "good", count: 0 }, { label: "Fair (45-69)", tone: "ok", count: 0 }, { label: "Needs work (under 45)", tone: "low", count: 0 }];
  for (const f of facts) if (f.score) b[scoreTone(f.score.overall) === "good" ? 0 : scoreTone(f.score.overall) === "ok" ? 1 : 2]!.count++;
  return b;
}

export interface Group { key: string; meetings: number; scored: number; avgScore: number | null }
export function groupBy(facts: Fact[], key: (f: Fact) => string | null): Group[] {
  const m = new Map<string, Fact[]>();
  for (const f of facts) { const k = key(f) ?? "Unknown"; m.set(k, [...(m.get(k) ?? []), f]); }
  return [...m].map(([k, fs]) => { const s = summarize(fs); return { key: k, meetings: s.meetings, scored: s.scored, avgScore: s.avgScore }; })
    .sort((a, b) => b.meetings - a.meetings || a.key.localeCompare(b.key));
}

export interface ComplianceItem extends FactFlag { meetingId: string; repId: string; client: string | null; startedAt: string }
export function complianceFlags(facts: Fact[]): ComplianceItem[] {
  return facts.flatMap((f) => (f.score?.flags ?? []).filter((x) => x.kind === "compliance").map((x) => ({ ...x, meetingId: f.id, repId: f.repId, client: f.client, startedAt: f.startedAt })))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** Oldest to newest overall scores, for a small trend chart. */
export function trend(facts: Fact[], limit = 12): { id: string; overall: number; at: string }[] {
  return facts.filter((f) => f.score).sort((a, b) => a.startedAt.localeCompare(b.startedAt)).slice(-limit).map((f) => ({ id: f.id, overall: f.score!.overall, at: f.startedAt }));
}

export type Recording = { label: string; tone: Tone };
export function recordingState(f: Pick<Fact, "status" | "submitted" | "missing">): Recording {
  if (f.missing) return { label: "Not submitted (overdue)", tone: "bad" };
  if (!f.submitted) return { label: "Not submitted yet", tone: "neutral" };
  if (f.status === "failed") return { label: "Submitted, analysis failed", tone: "bad" };
  if (f.status === "scored") return { label: "Submitted and analysed", tone: "good" };
  return { label: "Submitted, analysing", tone: "ok" };
}

export function mapsLink(lat: number | null, lng: number | null): string | null {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return `https://www.google.com/maps?q=${lat},${lng}`;
}
export const formatCoords = (lat: number, lng: number) => `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

/** Post-meeting form as readable pairs; empty answers are dropped. */
export function formPairs(form: Record<string, unknown>): { label: string; value: string }[] {
  return Object.entries(form).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
    .map(([k, v]) => ({ label: k.replace(/_/g, " "), value: typeof v === "object" ? JSON.stringify(v) : String(v) }));
}
