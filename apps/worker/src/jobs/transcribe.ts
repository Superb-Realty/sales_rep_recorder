import type { Deps } from "../ports";

const SIGNED_URL_TTL = 3600;

/** normalized -> transcribing: submit to the vendor once. Collection happens in finalizeTranscription. */
export async function transcribeJob(d: Deps, meetingId: string): Promise<void> {
  const stage = "transcribe";
  const m = await d.repo.get(meetingId);
  if (!m) { d.log("warn", "meeting not found", { meeting_id: meetingId, stage }); return; }
  if (!(await d.repo.transition(meetingId, ["normalized", "transcribing"], "transcribing"))) {
    d.log("info", "skipped, not in transcribable state", { meeting_id: meetingId, stage, status: m.status }); return;
  }
  if (m.transcription_job_id) { d.log("info", "already submitted", { meeting_id: meetingId, stage }); return; }
  if (!m.normalized_path) throw new Error("recording has no normalized_path");

  const audioUrl = await d.blob.signedUrl(m.normalized_path, SIGNED_URL_TTL);
  const { vendorJobId } = await d.transcription.submit({ meetingId, audioUrl, languages: ["hi-IN"] });
  await d.repo.saveTranscriptionJob(meetingId, vendorJobId);
  await d.repo.event(meetingId, stage, "submitted");
  d.log("info", "submitted to vendor", { meeting_id: meetingId, stage, vendor: d.transcription.vendor, vendor_job_id: vendorJobId });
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

  const hours = (m.duration_seconds ?? 0) / 3600;
  const cost = d.usdPerHour !== undefined ? Number((hours * d.usdPerHour).toFixed(4)) : null;
  await d.repo.saveTranscript(meetingId, m.team_id, { vendor: r.result.vendor, language_mix: r.result.languageMix, segments: r.result.segments, cost_usd: cost });
  if (!(await d.repo.transition(meetingId, ["transcribing"], "transcribed"))) return "skipped";
  await d.queue.send({ job: "score", meeting_id: meetingId });
  await d.repo.event(meetingId, stage, "ok");
  d.log("info", "transcribed", { meeting_id: meetingId, stage, segments: r.result.segments.length, audio_minutes: Math.round((m.duration_seconds ?? 0) / 60), cost_usd: cost });
  return "done";
}
