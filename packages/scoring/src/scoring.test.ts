import { describe, it, expect } from "vitest";
import type { TranscriptSegment } from "@sr/shared";
import { assessTranscript, buildSystemPrompt, buildUserPrompt, costUsd, validateScore, type Checklist, type ModelScore } from "./index";

const checklist: Checklist = { id: "cl1", version: 1, projectName: "Sample Project", items: [{ id: "intro", label: "Introduces self" }, { id: "price", label: "Discusses pricing" }], weights: { intro: 1, price: 3 } };
const segs: TranscriptSegment[] = [
  { speaker: "S1", start: 1, end: 5, text: "Namaste, main Rahul Superb Realty se bol raha hoon." },
  { speaker: "S2", start: 6, end: 9, text: "Mala 2 BHK pahije, budget kitna hoga?" },
  { speaker: "S1", start: 65, end: 70, text: "2 BHK ka price एक करोड़ बीस लाख hai, all inclusive." },
];
const good: ModelScore = {
  rep_speaker: "S1",
  areas: [{ id: "intro", score: 8, reasoning: "Introduced himself and the company." }, { id: "price", score: 5, reasoning: "Gave a price but no payment plan." }],
  flags: [{ kind: "strength", area_id: "intro", segment: 0, quote: "main Rahul Superb Realty se bol raha hoon", note: "Clear introduction" }],
  summary: "Good start, thin on pricing.", coaching: [{ area_id: "price", suggestion: "Explain the payment plan." }],
};

describe("prompt", () => {
  it("system prompt is identical for the same checklist (cacheable) and contains every item with its weight", () => {
    const a = buildSystemPrompt(checklist), b = buildSystemPrompt({ ...checklist });
    expect(a).toBe(b); expect(a).toContain('"id": "price"'); expect(a).toContain('"weight": 3');
  });
  it("user prompt carries indexed, timestamped segments and never client identity", () => {
    const u = buildUserPrompt(segs, { type: "office", clientForm: { interest: "hot", budget_lakhs: 120 } });
    expect(u).toContain("[#2 1:05 S1]"); expect(u).toContain("budget_lakhs"); expect(u).not.toMatch(/phone|\+91/);
    expect(buildSystemPrompt(checklist)).not.toContain("[#0");
  });
});

describe("validateScore", () => {
  it("accepts a good score, derives timestamps from the transcript and computes the weighted overall", () => {
    const v = validateScore(good, checklist, segs);
    expect(v.errors).toEqual([]);
    expect(v.score!.flags[0]).toMatchObject({ segment: 0, timestamp: 1, speaker: "S1" });
    expect(v.score!.overall).toBe(57.5);          // (1*8 + 3*5) / (4*10)
  });
  it("matches quotes ignoring punctuation, case and spacing, including Devanagari", () => {
    const o = { ...good, flags: [{ ...good.flags[0]!, segment: 2, area_id: "price", quote: "एक  करोड़ बीस लाख" }, { ...good.flags[0]!, segment: 1, quote: "MALA 2 bhk pahije" }] };
    const v = validateScore(o, checklist, segs);
    expect(v.errors).toEqual([]); expect(v.score!.flags).toHaveLength(2);
  });
  it("drops flags whose quote is not in the cited segment (rule 12) and reports them", () => {
    const o = { ...good, flags: [{ ...good.flags[0]!, quote: "we guarantee 20 percent returns" }] };
    const v = validateScore(o, checklist, segs);
    expect(v.errors[0]).toMatch(/not verbatim/); expect(v.score!.flags).toEqual([]); expect(v.score!.droppedFlags).toBe(1);
  });
  it("rejects a quote placed on the wrong segment", () => {
    const v = validateScore({ ...good, flags: [{ ...good.flags[0]!, segment: 1 }] }, checklist, segs);
    expect(v.score!.flags).toEqual([]); expect(v.errors.length).toBe(1);
  });
  it("flags missing, unknown, duplicate and out-of-range areas; no score is produced", () => {
    expect(validateScore({ ...good, areas: [good.areas[0]!] }, checklist, segs).errors.join()).toMatch(/"price" was not scored/);
    expect(validateScore({ ...good, areas: [...good.areas, { id: "zzz", score: 1, reasoning: "" }] }, checklist, segs).errors.join()).toMatch(/unknown checklist item/);
    expect(validateScore({ ...good, areas: [good.areas[0]!, good.areas[0]!, good.areas[1]!] }, checklist, segs).errors.join()).toMatch(/more than once/);
    const bad = validateScore({ ...good, areas: [{ id: "intro", score: 11, reasoning: "" }, good.areas[1]!] }, checklist, segs);
    expect(bad.errors.join()).toMatch(/integer 0-10/); expect(bad.score).toBeNull();
  });
  it("rejects a rep speaker that is not in the transcript", () => {
    const v = validateScore({ ...good, rep_speaker: "S9" }, checklist, segs);
    expect(v.errors[0]).toMatch(/rep_speaker/); expect(v.score).toBeNull();
  });
  it("missing weights default to 1", () => {
    const v = validateScore(good, { ...checklist, weights: {} }, segs);
    expect(v.score!.overall).toBe(65);            // (8+5)/20
  });
});

describe("assessTranscript", () => {
  it("flags too-short transcripts", () => expect(assessTranscript([segs[0]!], 4).tooShort).toBe(true));
  it("warns on single speaker and sparse speech in long audio", () => {
    const q = assessTranscript(Array.from({ length: 5 }, (_, i) => ({ speaker: "S1", start: i, end: i + 1, text: "ek do teen char paanch chhah saat aath nau das" })), 600);
    expect(q.tooShort).toBe(false); expect(q.warnings.join()).toMatch(/one speaker/); expect(q.warnings.join()).toMatch(/words\/min/);
  });
});

describe("costUsd", () => {
  it("prices all four token kinds", () => expect(costUsd("claude-opus-5-5", { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 500_000, cacheWriteTokens: 200_000 })).toBe(4 + 2 + 0.1 + 1));
  it("returns null for an unknown model rather than guessing", () => expect(costUsd("mystery", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull());
});
