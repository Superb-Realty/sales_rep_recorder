import { join } from "node:path";
import { rm } from "node:fs/promises";
import type { Deps } from "../ports";

/**
 * uploaded -> normalizing -> normalized. Idempotent: every step is safe to repeat, so a crash anywhere
 * is recovered by redelivery. The original is deleted only after the normalized file is stored (rule 5).
 */
export async function normalizeJob(d: Deps, meetingId: string): Promise<void> {
  const stage = "normalize";
  const m = await d.repo.get(meetingId);
  if (!m) { d.log("warn", "meeting not found", { meeting_id: meetingId, stage }); return; }

  const claimed = await d.repo.transition(meetingId, ["uploaded", "normalizing"], "normalizing");
  if (!claimed) {
    // Already past normalizing. Re-send the next message in case a crash lost it (transcribe is idempotent).
    if (m.status === "normalized") await d.queue.send({ job: "transcribe", meeting_id: meetingId });
    if (m.original_path && m.normalized_path) { await d.blob.remove(m.original_path); await d.repo.clearOriginal(meetingId); }
    d.log("info", "skipped, already processed", { meeting_id: meetingId, stage, status: m.status });
    return;
  }
  await d.repo.event(meetingId, stage, "started");
  if (!m.original_path) throw new Error("recording has no original_path");

  const inFile = join(d.tmpDir, `${meetingId}.in`);
  const outFile = join(d.tmpDir, `${meetingId}.opus`);
  const normalizedPath = `${m.team_id}/${meetingId}/normalized.opus`;
  try {
    await d.blob.download(m.original_path, inFile);
    const { durationSeconds } = await d.media.normalize(inFile, outFile);
    await d.blob.upload(normalizedPath, outFile, "audio/ogg");           // upsert: safe to repeat
    await d.repo.saveNormalized(meetingId, normalizedPath, durationSeconds);
    await d.repo.transition(meetingId, ["normalizing"], "normalized");
    await d.queue.send({ job: "transcribe", meeting_id: meetingId });
    await d.blob.remove(m.original_path);                                 // only after success
    await d.repo.clearOriginal(meetingId);
    await d.repo.event(meetingId, stage, "ok");
    d.log("info", "normalized", { meeting_id: meetingId, stage, duration_seconds: durationSeconds });
  } finally {
    await rm(inFile, { force: true }); await rm(outFile, { force: true });
  }
}
