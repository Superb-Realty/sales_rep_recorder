import type { Deps } from "../ports";
import { normalizeJob } from "../jobs/normalize";
import { scoreJob } from "../jobs/score";
import { transcribeJob } from "../jobs/transcribe";
import type { createQueue } from "./pgmq";

type Q = ReturnType<typeof createQueue>;

/** Reads one batch. Jobs never call each other: they only change status and enqueue messages. */
export async function consumeOnce(d: Deps, q: Q, maxAttempts: number): Promise<number> {
  const batch = await q.read(120, 5);
  for (const m of batch) {
    let meetingId: string | undefined;
    try {
      const msg = q.parse(m.raw);
      meetingId = msg.meeting_id;
      if (msg.job === "normalize") await normalizeJob(d, msg.meeting_id);
      else if (msg.job === "transcribe") await transcribeJob(d, msg.meeting_id);
      else {
        if (!d.llm) { d.log("warn", "ANTHROPIC_API_KEY not set; score job left queued", { meeting_id: meetingId, stage: "score" }); await q.retryIn(m.msgId, 300); continue; }
        await scoreJob(d, msg.meeting_id);
      }
      await q.archive(m.msgId);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      d.log("error", "job failed", { meeting_id: meetingId, stage: "consumer", attempt: m.readCount, error: reason.slice(0, 300) });
      if (!meetingId) { await q.archive(m.msgId); continue; }          // malformed message: drop
      await d.repo.event(meetingId, "consumer", "error", reason.slice(0, 300));
      if (m.readCount >= maxAttempts) { await d.repo.fail(meetingId, "consumer", reason); await q.archive(m.msgId); }
      else await q.retryIn(m.msgId, 30 * m.readCount);                  // backoff, then redelivery
    }
  }
  return batch.length;
}
