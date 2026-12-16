import { z } from "zod";

const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_DB_URL: z.string().min(1),
  SARVAM_API_KEY: z.string().min(1),
  SARVAM_MODE: z.enum(["transcribe", "codemix", "verbatim"]).default("transcribe"),
  /** Comma-separated BCP-47 tags. One = fixed language; several = code-mixed speech (Sarvam codemix mode). */
  TRANSCRIPTION_LANGUAGES: z.string().default("hi-IN").transform((v) => v.split(",").map((x) => x.trim()).filter(Boolean)),
  /** Blank = Sarvam detects the number of speakers. Set 2-20 to force a count. */
  TRANSCRIPTION_SPEAKERS: z.coerce.number().int().min(2).max(20).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  OPENAI_API_KEY: z.string().min(1).optional(),
  LLM_PROVIDER: z.enum(["anthropic", "gemini", "openai"]).optional(),
  /** Required for Gemini and OpenAI; defaults to claude-opus-5-5 for Anthropic. */
  SCORING_MODEL: z.string().min(1).optional(),
  /** USD per million tokens. Gemini prices are not built in: set these to get cost_usd, else it is stored as null. */
  SCORING_PRICE_INPUT_PER_MTOK: z.coerce.number().nonnegative().optional(),
  SCORING_PRICE_OUTPUT_PER_MTOK: z.coerce.number().nonnegative().optional(),
  SCORING_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
  /** Transcripts with fewer words than this are not scored (the sales head sees a clear reason instead). */
  SCORING_MIN_WORDS: z.coerce.number().int().min(1).default(40),
  TRANSCRIPTION_USD_PER_HOUR: z.coerce.number().positive().optional(),
  WEBHOOK_SECRET: z.string().min(16).optional(),
  PORT: z.coerce.number().default(8080),
  QUEUE_NAME: z.string().default("pipeline"),
  MAX_ATTEMPTS: z.coerce.number().default(3),
  POLL_INTERVAL_MS: z.coerce.number().default(30_000),
});
export type Config = z.infer<typeof schema>;
/** A blank value (e.g. `WEBHOOK_SECRET=` copied from .env.example) means "not set". */
export const loadConfig = (env: Record<string, string | undefined> = process.env): Config =>
  schema.parse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== "")));
