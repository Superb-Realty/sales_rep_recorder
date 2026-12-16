import type { TranscriptSegment } from "@sr/shared";

export interface TranscriptQuality { words: number; segments: number; speakers: number; wordsPerMinute: number | null; tooShort: boolean; warnings: string[] }
export const MIN_WORDS = 40;

/** Deterministic check, run before spending money on an LLM call. */
export function assessTranscript(segments: TranscriptSegment[], durationSeconds: number | null, minWords = MIN_WORDS): TranscriptQuality {
  const words = segments.reduce((n, s) => n + s.text.split(/\s+/).filter(Boolean).length, 0);
  const speakers = new Set(segments.map((s) => s.speaker)).size;
  const wpm = durationSeconds && durationSeconds > 0 ? Math.round((words / durationSeconds) * 60) : null;
  const warnings: string[] = [];
  if (speakers < 2) warnings.push("only one speaker was detected; speaker separation may have failed");
  if (wpm !== null && durationSeconds! >= 60 && wpm < 25) warnings.push(`very little speech was recognised (${wpm} words/min); the audio may be noisy`);
  return { words, segments: segments.length, speakers, wordsPerMinute: wpm, tooShort: words < minWords, warnings };
}
