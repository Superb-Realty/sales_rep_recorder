import type { TranscriptSegment } from "@sr/shared";
import type { Checklist, FinalScore, ModelScore, StoredFlag } from "./schema";

/** Lowercase, NFC, strip punctuation and collapse whitespace so quote matching ignores formatting only. */
export const norm = (s: string): string =>
  s.normalize("NFC").toLowerCase().replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();

export interface Validation { errors: string[]; score: FinalScore | null }

/**
 * Checks the model output against the checklist and the transcript.
 * errors = problems worth a retry (bad ids, missing areas, unverifiable quotes);
 * score = the cleaned result, with unverifiable flags dropped (rule 12: no flag without a real quote).
 */
export function validateScore(out: ModelScore, checklist: Checklist, segments: TranscriptSegment[]): Validation {
  const errors: string[] = [];
  const known = new Map(checklist.items.map((i) => [i.id, i]));
  const speakers = new Set(segments.map((s) => s.speaker));
  if (!speakers.has(out.rep_speaker)) errors.push(`rep_speaker "${out.rep_speaker}" is not a speaker in the transcript (speakers: ${[...speakers].join(", ")})`);

  const seen = new Set<string>();
  for (const a of out.areas) {
    if (!known.has(a.id)) errors.push(`unknown checklist item id "${a.id}"`);
    else if (seen.has(a.id)) errors.push(`checklist item "${a.id}" scored more than once`);
    seen.add(a.id);
    if (!Number.isInteger(a.score) || a.score < 0 || a.score > 10) errors.push(`score for "${a.id}" must be an integer 0-10, got ${a.score}`);
  }
  for (const id of known.keys()) if (!seen.has(id)) errors.push(`checklist item "${id}" was not scored`);

  const flags: StoredFlag[] = [];
  let dropped = 0;
  for (const f of out.flags) {
    const seg = Number.isInteger(f.segment) ? segments[f.segment] : undefined;
    const q = norm(f.quote);
    if (!known.has(f.area_id)) { errors.push(`flag references unknown area "${f.area_id}"`); dropped++; continue; }
    if (!seg) { errors.push(`flag cites segment ${f.segment}, which does not exist`); dropped++; continue; }
    if (q.length < 3 || !norm(seg.text).includes(q)) { errors.push(`flag quote is not verbatim in segment ${f.segment}: "${f.quote.slice(0, 80)}"`); dropped++; continue; }
    flags.push({ kind: f.kind, area_id: f.area_id, segment: f.segment, timestamp: seg.start, speaker: seg.speaker, quote: f.quote.trim(), note: f.note });
  }

  const usable = out.areas.filter((a) => known.has(a.id) && Number.isInteger(a.score) && a.score >= 0 && a.score <= 10);
  const complete = [...known.keys()].every((id) => usable.some((a) => a.id === id));
  if (!complete || !speakers.has(out.rep_speaker)) return { errors, score: null };

  const areas = checklist.items.map((i) => {
    const a = usable.find((x) => x.id === i.id)!;
    return { id: i.id, label: i.label, score: a.score, weight: checklist.weights[i.id] ?? 1, reasoning: a.reasoning };
  });
  const totalW = areas.reduce((s, a) => s + a.weight, 0);
  const overall = totalW > 0 ? Math.round((areas.reduce((s, a) => s + a.weight * a.score, 0) / (totalW * 10)) * 1000) / 10 : 0;
  return {
    errors,
    score: { overall, areas, flags, summary: out.summary.trim(), coaching: out.coaching.filter((c) => known.has(c.area_id)).slice(0, 5), repSpeaker: out.rep_speaker, droppedFlags: dropped },
  };
}
