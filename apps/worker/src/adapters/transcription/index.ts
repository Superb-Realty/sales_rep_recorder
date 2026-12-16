import { z } from "zod";

export const segmentSchema = z.object({ speaker: z.string(), start: z.number(), end: z.number(), text: z.string() });
export type Segment = z.infer<typeof segmentSchema>;
export interface TranscriptResult { vendor: string; languageMix: string | null; segments: Segment[] }

export type VendorState =
  | { state: "pending" }
  | { state: "failed"; reason: string }
  | { state: "done"; result: TranscriptResult };

export interface CallbackEvent { vendorJobId: string; state: "completed" | "failed" | "running"; reason?: string }

/** Vendors are reached only through this interface (rule 8). Jobs never import a vendor file. */
export interface TranscriptionAdapter {
  readonly vendor: string;
  /**
   * Asynchronous vendors return only a job id (collected later via callback/fetchResult).
   * Synchronous vendors return the finished transcript in `result`.
   */
  submit(input: { meetingId: string; audioUrl: string; languages: string[] }): Promise<{ vendorJobId: string; result?: TranscriptResult }>;
  /** Zod-validated webhook body. Throws on malformed input. */
  parseCallback(body: unknown): CallbackEvent;
  /** Polling fallback; also used after a callback to download the transcript. */
  fetchResult(vendorJobId: string): Promise<VendorState>;
}
