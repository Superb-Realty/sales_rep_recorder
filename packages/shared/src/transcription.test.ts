import { describe, it, expect } from "vitest";
import { audioInputSchema, normalizeTranscript, transcriptSchema } from "./transcription";

describe("normalizeTranscript", () => {
  it("relabels speakers by first appearance, sorts, trims and drops empties", () => {
    const t = normalizeTranscript({ vendor: "x", segments: [
      { speaker: 7, start: 5, end: 8, text: "  second   speaker " },
      { speaker: "A", start: 0, end: 4, text: "first" },
      { speaker: "A", start: 4, end: 4.5, text: "   " },
    ] });
    expect(t.segments.map((s) => [s.speaker, s.text])).toEqual([["S1", "first"], ["S2", "second speaker"]]);
  });
  it("clamps end to start and negative times to 0, keeps valid confidence only", () => {
    const t = normalizeTranscript({ vendor: "x", segments: [{ speaker: 0, start: -1, end: -2, text: "hi", confidence: 1.4 }] });
    expect(t.segments[0]).toMatchObject({ start: 0, end: 0, confidence: 1 });
  });
  it("accepts BCP-47 languages only on segments", () => {
    const t = normalizeTranscript({ vendor: "x", segments: [{ speaker: 0, start: 0, end: 1, text: "a", language: "hi-IN" }, { speaker: 0, start: 1, end: 2, text: "b", language: "hindi" }] });
    expect(t.segments.map((s) => s.language)).toEqual(["hi-IN", undefined]);
  });
  it("output always satisfies the canonical schema", () => {
    expect(transcriptSchema.safeParse(normalizeTranscript({ vendor: "x", segments: [] })).success).toBe(true);
  });
});
describe("audioInputSchema", () => {
  it("accepts an explicit speaker count and rejects nonsense", () => {
    const ok = audioInputSchema.parse({ meetingId: "m", audioUrl: "https://x/a.opus", diarization: { enabled: true, speakers: 3 } });
    expect(ok.diarization.speakers).toBe(3);
    expect(audioInputSchema.safeParse({ meetingId: "m", audioUrl: "https://x", diarization: { speakers: 1 } }).success).toBe(false);
  });
  it("applies defaults and rejects bad language tags", () => {
    const a = audioInputSchema.parse({ meetingId: "m", audioUrl: "https://x/a.opus" });
    expect(a.languages).toEqual(["hi-IN"]); expect(a.diarization).toEqual({ enabled: true });
    expect(audioInputSchema.safeParse({ meetingId: "m", audioUrl: "https://x", languages: ["hindi"] }).success).toBe(false);
  });
});
