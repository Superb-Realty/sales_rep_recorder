import OpenAI from "openai";
import { loadConfig } from "../../config";

// Lists model ids this key can see, so SCORING_MODEL is never a guess. Pick a chat model that supports structured outputs.
const cfg = loadConfig();
if (!cfg.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set in .env");
const ids: string[] = [];
for await (const m of new OpenAI({ apiKey: cfg.OPENAI_API_KEY }).models.list()) ids.push(m.id);
console.log(ids.sort().join("\n"));
