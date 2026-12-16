import type { AudioInput, TranscriptOutput } from "@sr/shared";

export type { AudioInput, TranscriptOutput };
/** @deprecated name kept for readability in jobs; it is the canonical shared schema. */
export type TranscriptResult = TranscriptOutput;

export type VendorState =
  | { state: "pending" }
  | { state: "failed"; reason: string }
  | { state: "done"; result: TranscriptOutput };

export interface CallbackEvent { vendorJobId: string; state: "completed" | "failed" | "running"; reason?: string }

/**
 * The only way the app talks to a speech vendor (rule 8). Same input and same output for every vendor,
 * so switching providers is a config change. Every adapter must pass adapter-contract.ts.
 */
export interface TranscriptionAdapter {
  readonly vendor: string;
  /**
   * Asynchronous vendors return only a job id (collected via fetchResult or a callback).
   * Synchronous vendors also return the finished transcript in `result`.
   * Must be safe to call again for the same meeting (no duplicate vendor jobs where the vendor allows it).
   */
  submit(input: AudioInput): Promise<{ vendorJobId: string; result?: TranscriptOutput }>;
  /** Zod-validated webhook body. Throws on malformed input or when the vendor has no callbacks. */
  parseCallback(body: unknown): CallbackEvent;
  /** Polling; also used after a callback to download the transcript. */
  fetchResult(vendorJobId: string): Promise<VendorState>;
}
