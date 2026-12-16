import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { clipWindow, formatClock, matchesFilter, parseFilter, scoreTone, statusInfo, storedScore, formatIst } from "./view";

describe("formatClock", () => {
  it("formats minutes and hours", () => {
    expect(formatClock(44)).toBe("0:44"); expect(formatClock(605)).toBe("10:05"); expect(formatClock(3723)).toBe("1:02:03");
  });
  it("clamps negatives and rounds down", () => { expect(formatClock(-3)).toBe("0:00"); expect(formatClock(59.9)).toBe("0:59"); });
});

describe("clipWindow", () => {
  it("starts 5s before and ends 20s after", () => expect(clipWindow(44, 120)).toEqual({ start: 39, end: 64 }));
  it("never starts before zero", () => expect(clipWindow(2, 120)).toEqual({ start: 0, end: 22 }));
  it("is clamped to the recording length", () => expect(clipWindow(110, 120)).toEqual({ start: 105, end: 120 }));
  it("still returns a playable window when duration is unknown or the flag is at the very end", () => {
    expect(clipWindow(44, null)).toEqual({ start: 39, end: 64 });
    expect(clipWindow(120, 120).end).toBeGreaterThan(clipWindow(120, 120).start);
  });
});

describe("status and filters", () => {
  it("missing audio overrides the status label", () => expect(statusInfo("logged", true)).toEqual({ label: "No audio", tone: "bad" }));
  it("labels pipeline stages", () => {
    expect(statusInfo("logged", false).label).toBe("Waiting for audio");
    expect(statusInfo("transcribing", false).label).toBe("Transcribing");
    expect(statusInfo("scored", false).tone).toBe("good");
  });
  it("filters", () => {
    expect(matchesFilter("missing", "logged", true)).toBe(true);
    expect(matchesFilter("missing", "scored", false)).toBe(false);
    expect(matchesFilter("processing", "scoring", false)).toBe(true);
    expect(matchesFilter("processing", "logged", false)).toBe(false);
    expect(matchesFilter("failed", "failed", false)).toBe(true);
    expect(matchesFilter("all", "failed", false)).toBe(true);
  });
  it("parseFilter falls back to all for junk input", () => { expect(parseFilter("hax")).toBe("all"); expect(parseFilter(undefined)).toBe("all"); expect(parseFilter("scored")).toBe("scored"); });
  it("score tones", () => { expect(scoreTone(80)).toBe("good"); expect(scoreTone(50)).toBe("ok"); expect(scoreTone(10)).toBe("low"); });
});

describe("storedScore", () => {
  it("accepts what the worker writes (overall arrives as a numeric string from Postgres)", () => {
    const s = storedScore.parse({ overall: "57.5", summary: "ok", areas: [{ id: "a", label: "A", score: 5, weight: 1, reasoning: "r" }],
      flags: [{ kind: "gap", area_id: "a", segment: 2, timestamp: 44, speaker: "S1", quote: "q", note: "n" }], coaching: [], quality: { warnings: ["x"], droppedFlags: 1 } });
    expect(s.overall).toBe(57.5); expect(s.flags[0]?.timestamp).toBe(44);
  });
  it("rejects a malformed flag instead of rendering it", () => {
    expect(() => storedScore.parse({ overall: 1, flags: [{ kind: "weird" }] })).toThrow();
  });
  it("defaults missing optional parts", () => { expect(storedScore.parse({ overall: 3 }).areas).toEqual([]); });
});

it("formats times in Asia/Kolkata", () => expect(formatIst("2026-01-01T00:00:00Z")).toMatch(/5:30\s?am/i));

// Rule 11: the web bundle must never contain the service-role key or AI/vendor keys.
describe("secrets stay out of the web app", () => {
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx|mjs|css)$/.test(f)) files.push(p); } };
  walk(join(__dirname, ".."));
  it("source never references service-role or vendor keys", () => {
    const self = join(__dirname, "view.test.ts");
    const bad = files.filter((f) => f !== self && /SERVICE_ROLE|service_role|OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|SARVAM_API_KEY/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});
