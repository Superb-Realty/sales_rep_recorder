import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { createAdminHandler } from "./admin/server";
import { createAdminPorts } from "./admin/ports-supabase";
import { createTranscriptionAdapter } from "./adapters/transcription/factory";
import { createLlm } from "./adapters/llm/factory";
import { createBlob } from "./blob-supabase";
import { loadConfig } from "./config";
import { finalizeTranscription } from "./jobs/transcribe";
import { log } from "./log";
import { media } from "./media-ffmpeg";
import type { Deps } from "./ports";
import { consumeOnce } from "./queue/consumer";
import { createQueue } from "./queue/pgmq";
import { createRepo } from "./repo-pg";
import { createWebhookServer } from "./webhooks/server";

const cfg = loadConfig();
const pool = new pg.Pool({ connectionString: cfg.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 5 });
const q = createQueue(pool, cfg.QUEUE_NAME);
const repo = createRepo(pool);
const deps: Deps = {
  repo, blob: createBlob(cfg.SUPABASE_URL, cfg.SUPABASE_SERVICE_ROLE_KEY), media, queue: q.queue,
  transcription: createTranscriptionAdapter(cfg), log, tmpDir: await mkdtemp(join(tmpdir(), "sr-worker-")), usdPerHour: cfg.TRANSCRIPTION_USD_PER_HOUR, minWords: cfg.SCORING_MIN_WORDS,
  llm: createLlm({ provider: cfg.LLM_PROVIDER, anthropicKey: cfg.ANTHROPIC_API_KEY, geminiKey: cfg.GEMINI_API_KEY, openaiKey: cfg.OPENAI_API_KEY, model: cfg.SCORING_MODEL, effort: cfg.SCORING_EFFORT }),
  llmPrices: cfg.SCORING_PRICE_INPUT_PER_MTOK !== undefined && cfg.SCORING_PRICE_OUTPUT_PER_MTOK !== undefined
    ? { input: cfg.SCORING_PRICE_INPUT_PER_MTOK, output: cfg.SCORING_PRICE_OUTPUT_PER_MTOK, cacheRead: cfg.SCORING_PRICE_INPUT_PER_MTOK, cacheWrite: cfg.SCORING_PRICE_INPUT_PER_MTOK } : undefined,
  languages: cfg.TRANSCRIPTION_LANGUAGES, speakers: cfg.TRANSCRIPTION_SPEAKERS,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function consumerLoop(): Promise<never> {
  for (;;) {
    try { if ((await consumeOnce(deps, q, cfg.MAX_ATTEMPTS)) === 0) await sleep(2000); }
    catch (e) { log("error", "consumer loop error", { stage: "consumer", error: String(e).slice(0, 200) }); await sleep(5000); }
  }
}
async function pollerLoop(): Promise<never> {
  for (;;) {
    await sleep(cfg.POLL_INTERVAL_MS);
    try { for (const id of await repo.listTranscribing()) await finalizeTranscription(deps, id); }
    catch (e) { log("error", "poller error", { stage: "poller", error: String(e).slice(0, 200) }); }
  }
}

const admin = createAdminHandler(createAdminPorts(createClient(cfg.SUPABASE_URL, cfg.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }), pool), log);
createWebhookServer(deps, cfg.WEBHOOK_SECRET, admin).listen(cfg.PORT, () => log("info", "worker started", { stage: "boot", port: cfg.PORT }));
void consumerLoop(); void pollerLoop();
