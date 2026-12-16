import { audioInputSchema } from "@sr/shared";
import type { TranscriptOutput } from "../adapters/transcription";
import type { Deps, MeetingState } from "../ports";

const SIGNED_URL_TTL = 3600;

/** normalized -> transcribing: submit to the vendor once. Collection happens in finalizeTranscription. */
export async function transcribeJob(d: Deps, meetingId: string): Promise<void> {
  const stage = "transcribe";
  const m = await d.repo.get(meetingId);
  if (!m) { d.log("warn", "meeting not found", { meeting_id: meetingId, stage }); return; }
  if (!(await d.repo.transition(meetingId, ["normalized", "transcribing"], "transcribing"))) {
    // A crash after storing the transcript but before queueing would otherwise lose the score message (scoring is idempotent).
    if (m.status === "transcribed") await d.queue.send({ job: "score", meeting_id: meetingId });
    d.log("info", "skipped, not in transcribable state", { meeting_id: meetingId, stage, status: m.status }); return;
  }
  if (m.transcription_job_id) { d.log("info", "already submitted", { meeting_id: meetingId, stage }); return; }
  if (!m.normalized_path) throw new Error("recording has no normalized_path");

  const audioUrl = await d.blob.signedUrl(m.normalized_path, SIGNED_URL_TTL);
  const input = audioInputSchema.parse({ meetingId, audioUrl, languages: d.languages, durationSeconds: m.duration_seconds ?? undefined, diarization: { enabled: true, speakers: d.speakers } });
  const { vendorJobId, result } = await d.transcription.submit(input);
  if (result) { await completeTranscript(d, m, result); return; }   // synchronous vendor: no job id to keep
  await d.repo.saveTranscriptionJob(meetingId, vendorJobId);
  await d.repo.event(meetingId, stage, "submitted");
  d.log("info", "submitted to vendor", { meeting_id: meetingId, stage, vendor: d.transcription.vendor, vendor_job_id: vendorJobId });
}

/** Stores the transcript, logs cost, moves transcribing -> transcribed and queues scoring. Idempotent. */
async function completeTranscript(d: Deps, m: MeetingState, r: TranscriptOutput): Promise<boolean> {
  const stage = "transcribe";
  const hours = (m.duration_seconds ?? 0) / 3600;
  const cost = d.usdPerHour !== undefined ? Number((hours * d.usdPerHour).toFixed(4)) : null;
  await d.repo.saveTranscript(m.id, m.team_id, { vendor: r.vendor, language_mix: r.languages, segments: r.segments, cost_usd: cost });
  if (!(await d.repo.transition(m.id, ["transcribing"], "transcribed"))) return false;
  await d.queue.send({ job: "score", meeting_id: m.id });
  await d.repo.event(m.id, stage, "ok");
  d.log("info", "transcribed", { meeting_id: m.id, stage, segments: r.segments.length, audio_minutes: Math.round((m.duration_seconds ?? 0) / 60), cost_usd: cost });
  return true;
}

export type FinalizeOutcome = "pending" | "done" | "failed" | "skipped";

/** Called by the webhook and the poller (both entry points, never by another job). Idempotent. */
export async function finalizeTranscription(d: Deps, meetingId: string): Promise<FinalizeOutcome> {
  const stage = "transcribe";
  const m = await d.repo.get(meetingId);
  if (!m || m.status !== "transcribing" || !m.transcription_job_id) return "skipped";

  const r = await d.transcription.fetchResult(m.transcription_job_id);
  if (r.state === "pending") return "pending";
  if (r.state === "failed") { await d.repo.fail(meetingId, stage, r.reason); d.log("error", "vendor failed", { meeting_id: meetingId, stage }); return "failed"; }

  return (await completeTranscript(d, m, r.result)) ? "done" : "skipped";
}
