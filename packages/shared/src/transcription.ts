import { z } from "zod";

/**
 * Provider-neutral contract for speech-to-text. The worker's adapters accept AudioInput and return
 * TranscriptOutput; nothing else in the system knows which vendor produced a transcript.
 */

/** BCP-47 language tags we support, e.g. hi-IN (Hindi), mr-IN (Marathi), en-IN (Indian English). */
export const languageTag = z.string().regex(/^[a-z]{2,3}-[A-Z]{2}$/, "expected BCP-47 like hi-IN");

export const audioInputSchema = z.object({
  meetingId: z.string().min(1),
  /** Short-lived signed HTTPS URL of the normalized file. */
  audioUrl: z.string().url(),
  mimeType: z.literal("audio/ogg").default("audio/ogg"),
  codec: z.literal("opus").default("opus"),
  channels: z.literal(1).default(1),
  durationSeconds: z.number().positive().optional(),
  /** One language = fixed. Several = vendor-side language identification / code-switching. */
  languages: z.array(languageTag).min(1).default(["hi-IN"]),
  diarization: z.object({ enabled: z.boolean().default(true), maxSpeakers: z.number().int().min(2).max(10).default(2) }).default({ enabled: true, maxSpeakers: 2 }),
});
export type AudioInput = z.infer<typeof audioInputSchema>;
export type AudioInputArgs = z.input<typeof audioInputSchema>;

export const speakerId = z.string().regex(/^S\d+$/, "speaker ids are S1, S2, ...");

export const transcriptSegmentSchema = z.object({
  speaker: speakerId,
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string().min(1),
  confidence: z.number().min(0).max(1).optional(),
  language: languageTag.optional(),
}).refine((s) => s.end >= s.start, { message: "end must be >= start" });
export type TranscriptSegment = z.infer<typeof transcriptSegmentSchema>;

export const transcriptSchema = z.object({
  vendor: z.string().min(1),
  model: z.string().optional(),
  languages: z.array(z.string()).default([]),
  durationSeconds: z.number().min(0).optional(),
  segments: z.array(transcriptSegmentSchema),
}).superRefine((t, ctx) => {
  t.segments.forEach((s, i) => {
    const prev = t.segments[i - 1];
    if (prev && s.start < prev.start) ctx.addIssue({ code: "custom", message: `segments must be sorted by start (index ${i})` });
  });
});
export type TranscriptOutput = z.infer<typeof transcriptSchema>;

/** What an adapter hands to normalizeTranscript: vendor speaker ids, any order, possibly messy. */
export interface RawSegment { speaker: string | number | null | undefined; start: number; end: number; text: string; confidence?: number | null; language?: string | null }
export interface RawTranscript { vendor: string; model?: string; languages?: string[]; durationSeconds?: number; segments: RawSegment[] }

/**
 * The single place that makes vendor output uniform: trims and drops empty text, sorts by time,
 * clamps end >= start, relabels speakers S1, S2... by first appearance, then validates.
 */
export function normalizeTranscript(raw: RawTranscript): TranscriptOutput {
  const cleaned = raw.segments
    .map((s) => ({ ...s, text: s.text.replace(/\s+/g, " ").trim() }))
    .filter((s) => s.text.length > 0 && Number.isFinite(s.start) && Number.isFinite(s.end))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const labels = new Map<string, string>();
  const label = (v: RawSegment["speaker"]): string => {
    const key = v === null || v === undefined ? "unknown" : String(v);
    if (!labels.has(key)) labels.set(key, `S${labels.size + 1}`);
    return labels.get(key)!;
  };
  const segments = cleaned.map((s) => {
    const start = Math.max(0, s.start);
    const seg: TranscriptSegment = { speaker: label(s.speaker), start, end: Math.max(start, s.end), text: s.text };
    if (typeof s.confidence === "number") seg.confidence = Math.min(1, Math.max(0, s.confidence));
    if (s.language && languageTag.safeParse(s.language).success) seg.language = s.language;
    return seg;
  });
  return transcriptSchema.parse({ vendor: raw.vendor, model: raw.model, languages: raw.languages ?? [], durationSeconds: raw.durationSeconds, segments });
}

export interface RawWord { speaker: string | number | null | undefined; start: number; end: number; text: string; confidence?: number | null }

/** Vendors that return words (AWS) are grouped into turns: a new segment on speaker change or a long pause. */
export function groupWordsIntoSegments(words: RawWord[], maxGapSeconds = 2): RawSegment[] {
  const out: RawSegment[] = [];
  for (const w of [...words].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && String(last.speaker) === String(w.speaker) && w.start - last.end <= maxGapSeconds) {
      last.text += ` ${w.text}`; last.end = Math.max(last.end, w.end);
    } else out.push({ speaker: w.speaker, start: w.start, end: w.end, text: w.text });
  }
  return out;
}

const VENDOR_LANG_FIRST = (tag: string): string => tag.split("-")[0] ?? tag;
/** BCP-47 -> vendor code. Central so adapters never invent their own mapping. */
export function toVendorLanguage(vendor: "deepgram" | "sarvam" | "azure" | "aws", tag: string): string {
  return vendor === "deepgram" ? VENDOR_LANG_FIRST(tag) : tag;
}
