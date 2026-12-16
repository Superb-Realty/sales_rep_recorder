import { transcriptSegmentSchema } from "@sr/shared";
import { assessTranscript, buildSystemPrompt, buildUserPrompt, costUsd, modelScoreSchema, validateScore, type FinalScore, type Usage } from "@sr/scoring";
import { z } from "zod";
import { LlmRefusalError } from "../adapters/llm";
import type { Deps } from "../ports";

const MAX_ATTEMPTS = 2;   // one retry on invalid output (plan M5)

/** transcribed -> scoring -> scored. Idempotent: a stored score is never regenerated (no second LLM bill). */
export async function scoreJob(d: Deps, meetingId: string): Promise<void> {
  const stage = "score";
  if (!d.llm) throw new Error("llm adapter not configured");
  const m = await d.repo.get(meetingId);
  if (!m) { d.log("warn", "meeting not found", { meeting_id: meetingId, stage }); return; }
  if (!(await d.repo.transition(meetingId, ["transcribed", "scoring"], "scoring"))) {
    d.log("info", "skipped, not in a scorable state", { meeting_id: meetingId, stage, status: m.status }); return;
  }
  await d.repo.event(meetingId, stage, "started");

  const input = await d.repo.getScoringInput(meetingId);
  if (!input) throw new Error("transcript missing");
  if (!input.checklist) { await d.repo.fail(meetingId, stage, "no active checklist for this project"); return; }
  const segments = z.array(transcriptSegmentSchema).parse(input.segments);

  const quality = assessTranscript(segments, input.durationSeconds ?? m.duration_seconds, d.minWords);
  if (quality.tooShort) { await d.repo.fail(meetingId, stage, `transcript too short to score (${quality.words} words)`); return; }

  if (await d.repo.hasScore(meetingId, input.checklist.id)) {     // crash after saving: just finish
    await d.repo.transition(meetingId, ["scoring"], "scored"); return;
  }

  const system = buildSystemPrompt(input.checklist);
  const baseUser = buildUserPrompt(segments, { type: input.type, clientForm: input.clientForm });
  const total: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  let final: FinalScore | null = null;
  let feedback: string[] = [];
  let used = 0;                      // model calls actually made

  try {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS && !final; attempt++) {
      used = attempt;
      const user = feedback.length ? `${baseUser}\n\nYour previous answer had these problems. Fix them and return the complete result again:\n- ${feedback.join("\n- ")}` : baseUser;
      const res = await d.llm.completeStructured({ system, user, schema: modelScoreSchema });
      total.inputTokens += res.usage.inputTokens; total.outputTokens += res.usage.outputTokens;
      total.cacheReadTokens += res.usage.cacheReadTokens; total.cacheWriteTokens += res.usage.cacheWriteTokens;
      if (!res.value) { feedback = ["the output did not match the required structure"]; continue; }
      const v = validateScore(res.value, input.checklist, segments);
      if (v.errors.length === 0) final = v.score;
      else if (attempt === MAX_ATTEMPTS && v.score) final = v.score;   // last try: keep the verified part, unverifiable flags already dropped
      else feedback = v.errors;
    }
  } catch (e) {
    if (e instanceof LlmRefusalError) { await d.repo.fail(meetingId, stage, e.message); return; }
    throw e;
  }
  if (!final) throw new Error("model output stayed invalid after a retry");

  const cost = costUsd(d.llm.model, total, d.llmPrices ? { [d.llm.model]: d.llmPrices } : undefined);
  await d.repo.saveScore({ meetingId, teamId: m.team_id, checklistId: input.checklist.id, final, model: d.llm.model, costUsd: cost, quality: { ...quality, droppedFlags: final.droppedFlags, attempts: used } });
  await d.repo.transition(meetingId, ["scoring"], "scored");
  await d.repo.event(meetingId, stage, "ok");
  d.log("info", "scored", { meeting_id: meetingId, stage, overall: final.overall, flags: final.flags.length, dropped_flags: final.droppedFlags, attempts: used, model: d.llm.model, cost_usd: cost, input_tokens: total.inputTokens, output_tokens: total.outputTokens, cache_read_tokens: total.cacheReadTokens });
}
