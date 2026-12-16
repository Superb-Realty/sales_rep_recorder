import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { transcriptSegmentSchema } from "@sr/shared";
import { buildSystemPrompt, buildUserPrompt, costUsd, modelScoreSchema, validateScore, type Checklist, type Usage } from "@sr/scoring";
import { z } from "zod";
import { createLlm } from "../adapters/llm/factory";
import { loadConfig } from "../config";

/** Share of cases that must pass. Proposed default; change once the sales head agrees a number. */
const THRESHOLD = 0.8;

const caseSchema = z.object({
  id: z.string(), synthetic: z.boolean(), type: z.string(), clientForm: z.record(z.string(), z.unknown()), segments: z.array(transcriptSegmentSchema),
  expect: z.object({ rep_speaker: z.string(), overall: z.tuple([z.number(), z.number()]), flag_kinds: z.array(z.string()), no_flag_kinds: z.array(z.string()) }),
});

// Same default checklist as supabase/seed.sql, so evals run without touching the database.
const checklist: Checklist = {
  id: "eval", version: 1, projectName: "Sample Project",
  items: [{ id: "intro", label: "Introduces self and company" }, { id: "needs", label: "Asks about budget and needs" }, { id: "usp", label: "Explains project USPs" }, { id: "price", label: "Discusses pricing and payment plan" }, { id: "next", label: "Agrees a next step" }],
  weights: { intro: 1, needs: 2, usp: 2, price: 2, next: 3 },
};

const cfg = loadConfig();
const llm = createLlm({ provider: cfg.LLM_PROVIDER, anthropicKey: cfg.ANTHROPIC_API_KEY, geminiKey: cfg.GEMINI_API_KEY, openaiKey: cfg.OPENAI_API_KEY, model: cfg.SCORING_MODEL, effort: cfg.SCORING_EFFORT });
if (!llm) throw new Error("set one of ANTHROPIC_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY to run evals");
const dir = join(import.meta.dirname, "../../../../evals/cases");

let passed = 0, total = 0, flags = 0, verified = 0, spend = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const c = caseSchema.parse(JSON.parse(readFileSync(join(dir, f), "utf8")));
  total++;
  const u: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  const res = await llm.completeStructured({ system: buildSystemPrompt(checklist), user: buildUserPrompt(c.segments, { type: c.type, clientForm: c.clientForm }), schema: modelScoreSchema });
  u.inputTokens = res.usage.inputTokens; u.outputTokens = res.usage.outputTokens; u.cacheReadTokens = res.usage.cacheReadTokens; u.cacheWriteTokens = res.usage.cacheWriteTokens;
  spend += costUsd(llm.model, u, cfg.SCORING_PRICE_INPUT_PER_MTOK !== undefined && cfg.SCORING_PRICE_OUTPUT_PER_MTOK !== undefined ? { [llm.model]: { input: cfg.SCORING_PRICE_INPUT_PER_MTOK, output: cfg.SCORING_PRICE_OUTPUT_PER_MTOK, cacheRead: cfg.SCORING_PRICE_INPUT_PER_MTOK, cacheWrite: cfg.SCORING_PRICE_INPUT_PER_MTOK } } : undefined) ?? 0;
  const v = res.value ? validateScore(res.value, checklist, c.segments) : null;
  const s = v?.score;
  const problems: string[] = [];
  if (!s) problems.push(`no valid score (${v?.errors.join("; ") ?? "unparseable output"})`);
  else {
    flags += res.value!.flags.length; verified += s.flags.length;
    if (s.repSpeaker !== c.expect.rep_speaker) problems.push(`rep_speaker ${s.repSpeaker}, expected ${c.expect.rep_speaker}`);
    if (s.overall < c.expect.overall[0] || s.overall > c.expect.overall[1]) problems.push(`overall ${s.overall} outside [${c.expect.overall}]`);
    for (const k of c.expect.flag_kinds) if (!s.flags.some((x) => x.kind === k)) problems.push(`missing a "${k}" flag`);
    for (const k of c.expect.no_flag_kinds) if (s.flags.some((x) => x.kind === k)) problems.push(`unexpected "${k}" flag`);
  }
  if (problems.length === 0) passed++;
  console.log(`${problems.length ? "FAIL" : "pass"}  ${c.id}${c.synthetic ? " (synthetic)" : ""}  overall=${s?.overall ?? "-"}  ${problems.join(" | ")}`);
}
const rate = total ? passed / total : 0;
const flagRate = flags ? verified / flags : 1;
console.log(`\ncases passed: ${passed}/${total} (${(rate * 100).toFixed(0)}%)   flags verified: ${verified}/${flags}   spend: $${spend.toFixed(4)}   model: ${llm.model}`);
const ok = rate >= THRESHOLD && flagRate === 1;
console.log(ok ? `RESULT: meets threshold (>= ${THRESHOLD * 100}% cases, 100% flags verified)` : `RESULT: BELOW threshold (>= ${THRESHOLD * 100}% cases, 100% flags verified)`);
process.exit(ok ? 0 : 1);
