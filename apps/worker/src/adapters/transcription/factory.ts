import type { Config } from "../../config";
import type { TranscriptionAdapter } from "./index";
import { createSarvamAdapter } from "./sarvam";

/** The only place the vendor is chosen. Jobs receive the interface and never import sarvam.ts. */
export function createTranscriptionAdapter(c: Config): TranscriptionAdapter {
  if (!c.SARVAM_API_KEY) throw new Error("SARVAM_API_KEY is required");
  return createSarvamAdapter({ apiKey: c.SARVAM_API_KEY, mode: c.SARVAM_MODE });
}
