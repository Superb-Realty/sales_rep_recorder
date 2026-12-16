import { z } from "zod";

const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_DB_URL: z.string().min(1),
  TRANSCRIPTION_VENDOR: z.enum(["sarvam", "deepgram", "azure", "aws"]).default("sarvam"),
  SARVAM_API_KEY: z.string().optional(),
  SARVAM_MODE: z.enum(["transcribe", "codemix", "verbatim"]).default("transcribe"),
  DEEPGRAM_API_KEY: z.string().optional(),
  DEEPGRAM_MODEL: z.string().default("nova-3"),
  AZURE_SPEECH_ENDPOINT: z.string().url().optional(),
  AZURE_SPEECH_KEY: z.string().optional(),
  AWS_REGION: z.string().optional(),
  AWS_S3_BUCKET: z.string().optional(),
  /** Vendor-neutral: comma-separated BCP-47 tags. One = fixed language; several = identification/code-switching. */
  TRANSCRIPTION_LANGUAGES: z.string().default("hi-IN").transform((v) => v.split(",").map((x) => x.trim()).filter(Boolean)),
  TRANSCRIPTION_USD_PER_HOUR: z.coerce.number().positive().optional(),
  WEBHOOK_SECRET: z.string().min(16).optional(),
  PORT: z.coerce.number().default(8080),
  QUEUE_NAME: z.string().default("pipeline"),
  MAX_ATTEMPTS: z.coerce.number().default(3),
  POLL_INTERVAL_MS: z.coerce.number().default(30_000),
});
export type Config = z.infer<typeof schema>;
export const loadConfig = (env: Record<string, string | undefined> = process.env): Config => schema.parse(env);
