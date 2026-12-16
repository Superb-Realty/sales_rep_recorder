import type { MeetingStatus } from "@sr/shared";
import type { Logger } from "./log";
import type { TranscriptSegment } from "@sr/shared";
import type { Checklist, FinalScore, TranscriptQuality } from "@sr/scoring";
import type { LlmAdapter } from "./adapters/llm";
import type { TranscriptionAdapter } from "./adapters/transcription";

export interface MeetingState {
  id: string; team_id: string; status: MeetingStatus;
  original_path: string | null; normalized_path: string | null;
  transcription_job_id: string | null; duration_seconds: number | null;
}
export interface TranscriptRow {
  vendor: string; language_mix: unknown; segments: unknown; cost_usd: number | null;
}
export interface ScoringInput {
  type: string; clientForm: Record<string, unknown>; durationSeconds: number | null;
  segments: TranscriptSegment[]; checklist: Checklist | null;
}
export interface ScoreRow {
  meetingId: string; teamId: string; checklistId: string; final: FinalScore; model: string; costUsd: number | null;
  quality: TranscriptQuality & { droppedFlags: number; attempts: number };
}
export interface Repo {
  get(meetingId: string): Promise<MeetingState | null>;
  /** Atomic conditional transition. Returns false when the meeting is not in one of `from`. */
  transition(meetingId: string, from: MeetingStatus[], to: MeetingStatus): Promise<boolean>;
  fail(meetingId: string, stage: string, reason: string): Promise<void>;
  event(meetingId: string, stage: string, status: string, error?: string): Promise<void>;
  saveNormalized(meetingId: string, normalizedPath: string, durationSeconds: number): Promise<void>;
  clearOriginal(meetingId: string): Promise<void>;
  saveTranscriptionJob(meetingId: string, vendorJobId: string): Promise<void>;
  saveTranscript(meetingId: string, teamId: string, t: TranscriptRow): Promise<void>;
  findByVendorJob(vendorJobId: string): Promise<string | null>;
  listTranscribing(): Promise<string[]>;
  getScoringInput(meetingId: string): Promise<ScoringInput | null>;
  hasScore(meetingId: string, checklistId: string): Promise<boolean>;
  saveScore(s: ScoreRow): Promise<void>;
}
export interface Blob {
  download(path: string, destFile: string): Promise<void>;
  upload(path: string, srcFile: string, contentType: string): Promise<void>;
  remove(path: string): Promise<void>;
  signedUrl(path: string, ttlSeconds: number): Promise<string>;
}
export interface Media { normalize(inFile: string, outFile: string): Promise<{ durationSeconds: number }> }
export interface JobMessage { job: "normalize" | "transcribe" | "score"; meeting_id: string }
export interface Queue { send(msg: JobMessage): Promise<void> }

export interface Deps {
  repo: Repo; blob: Blob; media: Media; queue: Queue; transcription: TranscriptionAdapter; log: Logger;
  tmpDir: string; usdPerHour?: number; languages: string[]; speakers?: number;
  /** Absent when ANTHROPIC_API_KEY is not configured: score messages then wait in the queue. */
  llm?: LlmAdapter; llmPrices?: import("@sr/scoring").Prices; minWords?: number;
}
