import { describe, it, expect } from "vitest";
import { LlmRefusalError } from "../adapters/llm";
import { GOOD_SCORE, SEGMENTS, scorable, withInput } from "../testkit";
import { scoreJob } from "./score";

const run = () => { const x = scorable(); withInput(x.w); return x; };

describe("scoreJob", () => {
  it("scores once: verified flags with timestamps, weighted overall, cost and quality stored", async () => {
    const { w, deps } = run(); w.llmReplies = [GOOD_SCORE];
    await scoreJob(deps, "m1");
    expect(w.m.status).toBe("scored"); expect(w.scores).toHaveLength(1);
    const s = w.scores[0]!;
    expect(s.final.overall).toBe(57.5); expect(s.final.flags[0]).toMatchObject({ timestamp: 1, speaker: "S1" });
    expect(s.checklistId).toBe("cl1"); expect(s.model).toBe("claude-opus-5-5");
    expect(s.costUsd).toBe(0.014);                                  // 1000*$4 + 500*$20 per million
    expect(s.quality).toMatchObject({ attempts: 1, droppedFlags: 0, tooShort: false });
  });
  it("sends the transcript and form but no client identity to the model", async () => {
    const { w, deps } = run(); w.llmReplies = [GOOD_SCORE];
    await scoreJob(deps, "m1");
    expect(w.llmCalls[0]!.user).toContain("[#0 0:01 S1]"); expect(w.llmCalls[0]!.user).toContain('"interest":"hot"');
  });
  it("is idempotent: a redelivered message does not call the model again", async () => {
    const { w, deps } = run(); w.llmReplies = [GOOD_SCORE, GOOD_SCORE];
    await scoreJob(deps, "m1"); await scoreJob(deps, "m1");
    expect(w.llmCalls).toHaveLength(1); expect(w.scores).toHaveLength(1);
  });
  it("after a crash that saved the score but not the status, finishes without a second model call", async () => {
    const { w, deps } = run(); w.llmReplies = [GOOD_SCORE];
    await scoreJob(deps, "m1"); w.m.status = "scoring";
    await scoreJob(deps, "m1");
    expect(w.m.status).toBe("scored"); expect(w.llmCalls).toHaveLength(1);
  });
  it("retries once with the problems listed when the output is invalid, then succeeds", async () => {
    const { w, deps } = run();
    w.llmReplies = [{ ...GOOD_SCORE, areas: [GOOD_SCORE.areas[0]] }, GOOD_SCORE];
    await scoreJob(deps, "m1");
    expect(w.llmCalls).toHaveLength(2); expect(w.llmCalls[1]!.user).toContain('"price" was not scored');
    expect(w.m.status).toBe("scored"); expect(w.scores[0]!.quality.attempts).toBe(2);
  });
  it("retries when the model returns unparseable output (null)", async () => {
    const { w, deps } = run(); w.llmReplies = [null, GOOD_SCORE];
    await scoreJob(deps, "m1");
    expect(w.m.status).toBe("scored"); expect(w.llmCalls[1]!.user).toContain("did not match the required structure");
  });
  it("after the retry, keeps the verified score and drops flags whose quote is not in the transcript (rule 12)", async () => {
    const { w, deps } = run();
    const bad = { ...GOOD_SCORE, flags: [GOOD_SCORE.flags[0], { kind: "gap", area_id: "price", segment: 2, quote: "guaranteed 30 percent returns", note: "x" }] };
    w.llmReplies = [bad, bad];
    await scoreJob(deps, "m1");
    expect(w.m.status).toBe("scored"); expect(w.scores[0]!.final.flags).toHaveLength(1); expect(w.scores[0]!.final.droppedFlags).toBe(1);
    expect(w.scores[0]!.quality.droppedFlags).toBe(1);
  });
  it("throws (so the queue retries) when output is unusable after the retry, and stores nothing", async () => {
    const { w, deps } = run(); w.llmReplies = [null, null];
    await expect(scoreJob(deps, "m1")).rejects.toThrow("stayed invalid");
    expect(w.scores).toHaveLength(0); expect(w.m.status).toBe("scoring");
  });
  it("fails with a clear reason and no model call when there is no active checklist", async () => {
    const { w, deps } = run(); w.scoring!.checklist = null;
    await scoreJob(deps, "m1");
    expect(w.m.status).toBe("failed"); expect(w.failReason).toContain("no active checklist"); expect(w.llmCalls).toHaveLength(0);
  });
  it("fails without spending money when the transcript is too short", async () => {
    const { w, deps } = run(); w.scoring!.segments = [SEGMENTS[0]!.text ? { ...SEGMENTS[0]!, text: "hello" } : SEGMENTS[0]!];
    await scoreJob(deps, "m1");
    expect(w.m.status).toBe("failed"); expect(w.failReason).toMatch(/too short/); expect(w.llmCalls).toHaveLength(0);
  });
  it("a model refusal is a permanent failure with the reason", async () => {
    const { w, deps } = run(); w.llmReplies = [new LlmRefusalError("model refused (bio)")];
    await scoreJob(deps, "m1");
    expect(w.m.status).toBe("failed"); expect(w.failReason).toContain("refused");
  });
  it("ignores meetings that are not transcribed", async () => {
    const { w, deps } = run(); w.m.status = "normalized";
    await scoreJob(deps, "m1");
    expect(w.llmCalls).toHaveLength(0);
  });
});
