import { GoogleGenAI } from "@google/genai";
import { loadConfig } from "../../config";

// Lists the Gemini models this key can call with generateContent, so SCORING_MODEL is never a guess.
const cfg = loadConfig();
if (!cfg.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set in .env");
const ai = new GoogleGenAI({ apiKey: cfg.GEMINI_API_KEY });
for await (const m of await ai.models.list()) {
  if (m.supportedActions?.includes("generateContent")) console.log(m.name?.replace(/^models\//, ""), "-", m.displayName ?? "");
}
