import type { Config } from "../../config";
import type { TranscriptionAdapter } from "./index";
import { createSarvamAdapter } from "./sarvam";

export function createTranscriptionAdapter(c: Config): TranscriptionAdapter {
  if (c.TRANSCRIPTION_VENDOR === "sarvam") {
    if (!c.SARVAM_API_KEY) throw new Error("SARVAM_API_KEY is required for TRANSCRIPTION_VENDOR=sarvam");
    return createSarvamAdapter({ apiKey: c.SARVAM_API_KEY, mode: c.SARVAM_MODE, language: c.SARVAM_LANGUAGE });
  }
  throw new Error(`unknown vendor ${String(c.TRANSCRIPTION_VENDOR)}`);
}
