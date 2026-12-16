import { describe, it, expect } from "vitest";
import { areaAverages, byRep, complianceFlags, formPairs, groupBy, mapsLink, parseRange, rangeStart, recordingState, scoreBuckets, summarize, toFact, trend, type Fact } from "./reports";

const NOW = new Date("2026-06-10T12:00:00Z");
const base = { id: "m", rep_id: "r1", status: "scored", started_at: "2026-06-09T10:00:00Z", type: "office", start_lat: 19.076, start_lng: 72.8777, client_form: { interest: "hot", notes: "" },
  client: { name: "Client A" }, project: { name: "Proj" } };
const sc = (overall: number, extra: object = {}) => ({ overall: String(overall), summary: "s", areas: [{ id: "intro", label: "Intro", score: 8 }, { id: "price", label: "Price", score: 4 }], flags: [], ...extra });
const mk = (o: Record<string, unknown> = {}): Fact => toFact({ ...base, scores: [sc(80)], ...o }, NOW)!;

describe("toFact", () => {
  it("parses a scored meeting, with the numeric string from Postgres", () => {
    const f = mk(); expect(f.score?.overall).toBe(80); expect(f.submitted).toBe(true); expect(f.client).toBe("Client A"); expect(f.lat).toBe(19.076);
  });
  it("logged is not submitted; logged over 24h is also missing", () => {
    expect(mk({ status: "logged", scores: [], started_at: "2026-06-10T09:00:00Z" })).toMatchObject({ submitted: false, missing: false });
    expect(mk({ status: "logged", scores: [], started_at: "2026-06-08T09:00:00Z" })).toMatchObject({ submitted: false, missing: true });
  });
  it("drops rows with unknown status or malformed shape instead of guessing", () => {
    expect(toFact({ ...base, status: "weird" }, NOW)).toBeNull(); expect(toFact({ nope: 1 }, NOW)).toBeNull();
  });
  it("ignores a malformed score but keeps the meeting", () => {
    const f = mk({ scores: [{ overall: "x", flags: [{ kind: "bad" }] }] }); expect(f.score).toBeNull(); expect(f.id).toBe("m");
  });
});

describe("summarize", () => {
  const facts = [mk({ id: "a" }), mk({ id: "b", scores: [sc(60)] }), mk({ id: "c", status: "logged", scores: [], started_at: "2026-06-07T09:00:00Z" }),
    mk({ id: "d", status: "transcribing", scores: [] }), mk({ id: "e", status: "failed", scores: [] })];
  it("counts the funnel", () => {
    const s = summarize(facts);
    expect(s).toMatchObject({ meetings: 5, submitted: 4, notSubmitted: 1, missing: 1, processing: 1, failed: 1, scored: 2, avgScore: 70, submissionRate: 80 });
  });
  it("counts flags by kind and handles an empty list", () => {
    const f = mk({ scores: [sc(50, { flags: [{ kind: "compliance", area_id: "price", timestamp: 5, speaker: "S1", quote: "q", note: "n" }, { kind: "gap", area_id: "price", timestamp: 9, speaker: "S1", quote: "q2", note: "n" }] })] });
    expect(summarize([f])).toMatchObject({ compliance: 1, gaps: 1, strengths: 0 });
    expect(summarize([])).toMatchObject({ meetings: 0, avgScore: null, submissionRate: null });
  });
});

describe("byRep", () => {
  it("one row per rep, including a rep with no meetings, with last meeting time", () => {
    const rows = byRep([mk({ id: "a", rep_id: "r1" }), mk({ id: "b", rep_id: "r1", started_at: "2026-06-05T10:00:00Z" }), mk({ id: "c", rep_id: "r2" })],
      [{ id: "r2", name: "Zed", email: null, active: true }, { id: "r1", name: "Asha", email: "a@x.in", active: true }, { id: "r3", name: "Newbie", email: null, active: true }]);
    expect(rows.map((r) => r.rep.name)).toEqual(["Asha", "Newbie", "Zed"]);
    expect(rows[0]).toMatchObject({ meetings: 2, lastMeetingAt: "2026-06-09T10:00:00Z" });
    expect(rows[1]).toMatchObject({ meetings: 0, avgScore: null, lastMeetingAt: null });
  });
});

describe("area averages, buckets, groups, trend", () => {
  const facts = [mk({ id: "a" }), mk({ id: "b", scores: [{ ...sc(30), areas: [{ id: "intro", label: "Intro", score: 2 }, { id: "price", label: "Price", score: 6 }] }] })];
  it("averages per area, weakest first", () => expect(areaAverages(facts)).toEqual([{ id: "intro", label: "Intro", avg: 5, n: 2 }, { id: "price", label: "Price", avg: 5, n: 2 }].sort((a, b) => a.avg - b.avg)));
  it("buckets by tone", () => expect(scoreBuckets(facts).map((b) => b.count)).toEqual([1, 0, 1]));
  it("groups by project and type, busiest first", () => {
    const g = groupBy([mk({ id: "a" }), mk({ id: "b" }), mk({ id: "c", project: { name: "Other" } }), mk({ id: "d", project: null })], (f) => f.project);
    expect(g.map((x) => [x.key, x.meetings])).toEqual([["Proj", 2], ["Other", 1], ["Unknown", 1]]);
  });
  it("trend is oldest to newest and limited", () => {
    const t = trend([mk({ id: "new", started_at: "2026-06-09T10:00:00Z" }), mk({ id: "old", started_at: "2026-06-01T10:00:00Z", scores: [sc(40)] })], 12);
    expect(t.map((x) => x.id)).toEqual(["old", "new"]); expect(trend(facts, 1)).toHaveLength(1);
  });
});

describe("compliance flags", () => {
  it("lists only compliance flags, newest meeting first, with the meeting and client", () => {
    const flag = (kind: string, ts: number) => ({ kind, area_id: "price", timestamp: ts, speaker: "S1", quote: `q${ts}`, note: "n" });
    const items = complianceFlags([mk({ id: "old", started_at: "2026-06-01T10:00:00Z", scores: [sc(50, { flags: [flag("compliance", 1), flag("gap", 2)] })] }),
      mk({ id: "new", scores: [sc(50, { flags: [flag("compliance", 3)] })] })]);
    expect(items.map((i) => [i.meetingId, i.quote])).toEqual([["new", "q3"], ["old", "q1"]]); expect(items[0]?.client).toBe("Client A");
  });
});

describe("recording state", () => {
  it("describes each situation plainly", () => {
    expect(recordingState({ status: "logged", submitted: false, missing: true }).label).toBe("Not submitted (overdue)");
    expect(recordingState({ status: "logged", submitted: false, missing: false }).label).toBe("Not submitted yet");
    expect(recordingState({ status: "scoring", submitted: true, missing: false }).label).toBe("Submitted, analysing");
    expect(recordingState({ status: "scored", submitted: true, missing: false }).tone).toBe("good");
    expect(recordingState({ status: "failed", submitted: true, missing: false }).tone).toBe("bad");
  });
});

describe("range, maps, form", () => {
  it("parses ranges with a safe default and computes the start", () => {
    expect(parseRange("zzz")).toBe("30"); expect(parseRange("7")).toBe("7");
    expect(rangeStart("7", NOW)?.toISOString()).toBe("2026-06-03T12:00:00.000Z"); expect(rangeStart("all", NOW)).toBeNull();
  });
  it("builds a maps link only for real coordinates", () => {
    expect(mapsLink(19.076, 72.8777)).toBe("https://www.google.com/maps?q=19.076,72.8777");
    expect(mapsLink(null, 72)).toBeNull(); expect(mapsLink(120, 72)).toBeNull(); expect(mapsLink(NaN, 1)).toBeNull();
  });
  it("shows only answered form fields", () => expect(formPairs({ interest: "hot", notes: " ", flat_config: "2BHK", x: null })).toEqual([{ label: "interest", value: "hot" }, { label: "flat config", value: "2BHK" }]));
});
