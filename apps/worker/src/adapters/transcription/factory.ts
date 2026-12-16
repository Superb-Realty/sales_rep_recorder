import type { Config } from "../../config";
import type { TranscriptionAdapter } from "./index";
import { createAwsAdapter, createAwsPorts } from "./aws";
import { createAzureAdapter } from "./azure";
import { createDeepgramAdapter } from "./deepgram";
import { createSarvamAdapter } from "./sarvam";

const need = (v: string | undefined, name: string): string => { if (!v) throw new Error(`${name} is required for TRANSCRIPTION_VENDOR`); return v; };

/** The only place a vendor is chosen. Jobs receive the interface and never see which one it is. */
export function createTranscriptionAdapter(c: Config): TranscriptionAdapter {
  switch (c.TRANSCRIPTION_VENDOR) {
    case "sarvam": return createSarvamAdapter({ apiKey: need(c.SARVAM_API_KEY, "SARVAM_API_KEY"), mode: c.SARVAM_MODE });
    case "deepgram": return createDeepgramAdapter({ apiKey: need(c.DEEPGRAM_API_KEY, "DEEPGRAM_API_KEY"), model: c.DEEPGRAM_MODEL });
    case "azure": return createAzureAdapter({ endpoint: need(c.AZURE_SPEECH_ENDPOINT, "AZURE_SPEECH_ENDPOINT"), apiKey: need(c.AZURE_SPEECH_KEY, "AZURE_SPEECH_KEY") });
    case "aws": {
      const bucket = need(c.AWS_S3_BUCKET, "AWS_S3_BUCKET");
      return createAwsAdapter({ ports: createAwsPorts(need(c.AWS_REGION, "AWS_REGION"), bucket), bucket });
    }
  }
}
