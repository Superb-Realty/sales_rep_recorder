import { describe, it, expect } from "vitest";
import { loadConfig } from "./config";

const base = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", SUPABASE_DB_URL: "postgresql://x", SARVAM_API_KEY: "s" };
describe("loadConfig", () => {
  it("treats blank optional values as unset", () => {
    const c = loadConfig({ ...base, TRANSCRIPTION_USD_PER_HOUR: "", WEBHOOK_SECRET: "  " });
    expect(c.TRANSCRIPTION_USD_PER_HOUR).toBeUndefined(); expect(c.WEBHOOK_SECRET).toBeUndefined();
  });
  it("parses languages and applies defaults", () => {
    const c = loadConfig({ ...base, TRANSCRIPTION_LANGUAGES: "hi-IN, en-IN" });
    expect(c.TRANSCRIPTION_LANGUAGES).toEqual(["hi-IN", "en-IN"]); expect(c.SARVAM_MODE).toBe("transcribe");
  });
  it("requires the Sarvam key", () => { expect(() => loadConfig({ ...base, SARVAM_API_KEY: "" })).toThrow(); });
});
