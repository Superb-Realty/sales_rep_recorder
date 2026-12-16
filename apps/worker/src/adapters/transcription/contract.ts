import { describe, it, expect } from "vitest";
import { audioInputSchema, transcriptSchema, type AudioInput } from "@sr/shared";
import type { TranscriptionAdapter } from "./index";

/** The same two-speaker conversation, expressed in each vendor's own response format by the fixtures. */
export const DIALOGUE = [
  { speaker: "S1", start: 0.1, end: 2.4, text: "Namaste, aap kaise hain?" },
  { speaker: "S2", start: 2.6, end: 5, text: "Mala 2 BHK pahije" },
];
export const INPUT: AudioInput = audioInputSchema.parse({ meetingId: "11111111-1111-1111-1111-111111111111", audioUrl: "https://signed.example/a.opus", languages: ["hi-IN"] });

export type Scenario = "ok" | "error" | "malformed";
export type Collected = { state: "done"; transcript: ReturnType<typeof transcriptSchema.parse> } | { state: "failed"; reason: string };

/** Drives any adapter the way the worker does: submit, then use the inline result or poll. */
export async function collect(a: TranscriptionAdapter, input: AudioInput = INPUT): Promise<Collected> {
  try {
    const { vendorJobId, result } = await a.submit(input);
    if (result) return { state: "done", transcript: transcriptSchema.parse(result) };
    for (let i = 0; i < 5; i++) {
      const r = await a.fetchResult(vendorJobId);
      if (r.state === "done") return { state: "done", transcript: transcriptSchema.parse(r.result) };
      if (r.state === "failed") return { state: "failed", reason: r.reason };
    }
    return { state: "failed", reason: "never completed" };
  } catch (e) { return { state: "failed", reason: e instanceof Error ? e.message : String(e) }; }
}

/**
 * Every adapter, whatever the vendor, must satisfy this. `build(scenario)` returns the adapter wired to a
 * fake vendor that behaves per the scenario. Switching vendors is only safe if all of these hold.
 */
export function runAdapterContract(name: string, build: (s: Scenario) => TranscriptionAdapter, opts: { vendor: string }) {
  describe(`adapter contract: ${name}`, () => {
    it("reports its vendor name", () => expect(build("ok").vendor).toBe(opts.vendor));
    it("returns a transcript that satisfies the canonical schema", async () => {
      const r = await collect(build("ok"));
      expect(r.state).toBe("done");
      if (r.state === "done") { expect(r.transcript.vendor).toBe(opts.vendor); expect(transcriptSchema.safeParse(r.transcript).success).toBe(true); }
    });
    it("produces the canonical dialogue: S1/S2 labels, seconds, sorted, clean text", async () => {
      const r = await collect(build("ok"));
      if (r.state !== "done") throw new Error(`expected done, got ${r.reason}`);
      expect(r.transcript.segments.map(({ speaker, start, end, text }) => ({ speaker, start: Number(start.toFixed(3)), end: Number(end.toFixed(3)), text }))).toEqual(DIALOGUE);
    });
    it("reports vendor errors as a failure with a reason, never as an empty transcript", async () => {
      const r = await collect(build("error"));
      expect(r.state).toBe("failed");
      if (r.state === "failed") expect(r.reason.length).toBeGreaterThan(0);
    });
    it("rejects malformed vendor responses instead of inventing data", async () => {
      expect((await collect(build("malformed"))).state).toBe("failed");
    });
  });
}
