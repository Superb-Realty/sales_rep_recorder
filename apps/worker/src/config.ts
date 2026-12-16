import { z } from "zod";

const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_DB_URL: z.string().min(1),
  TRANSCRIPTION_VENDOR: z.enum(["sarvam", "deepgram"]).default("sarvam"),
  SARVAM_API_KEY: z.string().optional(),
  SARVAM_LANGUAGE: z.string().default("hi-IN"),
  SARVAM_MODE: z.enum(["transcribe", "codemix", "verbatim"]).default("transcribe"),
  DEEPGRAM_API_KEY: z.string().optional(),
  DEEPGRAM_MODEL: z.string().default("nova-3"),
  /** hi, mr, en, or "multi" (code-switching; check Marathi coverage in the bake-off). */
  DEEPGRAM_LANGUAGE: z.string().default("hi"),
  TRANSCRIPTION_USD_PER_HOUR: z.coerce.number().positive().optional(),
  WEBHOOK_SECRET: z.string().min(16).optional(),
  PORT: z.coerce.number().default(8080),
  QUEUE_NAME: z.string().default("pipeline"),
  MAX_ATTEMPTS: z.coerce.number().default(3),
  POLL_INTERVAL_MS: z.coerce.number().default(30_000),
});
export type Config = z.infer<typeof schema>;
export const loadConfig = (env: Record<string, string | undefined> = process.env): Config => schema.parse(env);
