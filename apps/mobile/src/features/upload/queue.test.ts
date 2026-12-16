import { describe, it, expect } from "vitest";
import { createRunner, type RunnerPorts } from "./runner";
import { PermanentError, enqueue, extOf, objectPathFor, type NetType, type UploadItem } from "./queue";

const T = "00000000-0000-0000-0000-0000000000b1";
const mid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

function world(opts: { net?: NetType; allowMobile?: boolean } = {}) {
  let items: UploadItem[] = [];
  let now = 1_000_000;
  const w = {
    net: opts.net ?? ("wifi" as NetType), allowMobile: opts.allowMobile ?? false,
    uploads: new Map<string, number>(), completes: new Map<string, number>(),
    failUploadNext: 0, failCompleteNext: 0, completeError: null as Error | null,
    get items() { return items; }, set items(v) { items = v; },
    advance(ms: number) { now += ms; },
    add(n: number) { items = enqueue(items, { id: `u${n}`, meetingId: mid(n), teamId: T, localUri: `file://${n}.m4a`, fileName: `rec${n}.m4a`, mime: "audio/mp4", bytes: 10 }, now).items; },
    ports: null as unknown as RunnerPorts,
  };
  w.ports = {
    load: async () => structuredClone(items), save: async (v) => { items = structuredClone(v); },
    upload: async (i) => { if (w.failUploadNext > 0) { w.failUploadNext--; throw new Error("network lost"); } w.uploads.set(i.meetingId, (w.uploads.get(i.meetingId) ?? 0) + 1); },
    complete: async (i) => {
      if (w.completeError) throw w.completeError;
      if (w.failCompleteNext > 0) { w.failCompleteNext--; throw new Error("network lost"); }
      w.completes.set(i.meetingId, (w.completes.get(i.meetingId) ?? 0) + 1);
    },
    cleanup: async () => {}, network: async () => w.net, settings: async () => ({ allowMobileData: w.allowMobile }), now: () => now,
  };
  return w;
}
const states = (w: ReturnType<typeof world>) => w.items.map((i) => i.state);

describe("helpers", () => {
  it("extOf", () => { expect(extOf("a.M4A")).toBe("m4a"); expect(extOf("noext")).toBe("m4a"); expect(extOf("x.waytoolongext")).toBe("m4a"); });
  it("object path matches server convention", () => expect(objectPathFor(T, mid(1), "m4a")).toBe(`${T}/${mid(1)}/original.m4a`));
  it("rejects duplicate enqueue for the same meeting", () => {
    const a = enqueue([], { id: "a", meetingId: mid(1), teamId: T, localUri: "x", fileName: "a.m4a", mime: "", bytes: 1 }, 0);
    expect(enqueue(a.items, { id: "b", meetingId: mid(1), teamId: T, localUri: "y", fileName: "b.m4a", mime: "", bytes: 1 }, 0).duplicate).toBe(true);
  });
});

describe("runner", () => {
  it("uploads and completes once", async () => {
    const w = world(); w.add(1);
    await createRunner(w.ports).tick();
    expect(states(w)).toEqual(["done"]); expect(w.uploads.get(mid(1))).toBe(1); expect(w.completes.get(mid(1))).toBe(1);
  });
  it("wifi only by default, mobile data when allowed", async () => {
    const w = world({ net: "cellular" }); w.add(1);
    const r = createRunner(w.ports);
    await r.tick(); expect(states(w)).toEqual(["pending"]);
    w.allowMobile = true; await r.tick(); expect(states(w)).toEqual(["done"]);
  });
  it("does nothing offline", async () => {
    const w = world({ net: "none" }); w.add(1); await createRunner(w.ports).tick(); expect(states(w)).toEqual(["pending"]);
  });
  it("retries with backoff after a network failure", async () => {
    const w = world(); w.add(1); w.failUploadNext = 1;
    const r = createRunner(w.ports);
    await r.tick(); expect(states(w)).toEqual(["pending"]); expect(w.items[0]?.attempts).toBe(1);
    await r.tick(); expect(states(w)).toEqual(["pending"]); // backoff not elapsed
    w.advance(10_000); await r.tick(); expect(states(w)).toEqual(["done"]);
  });
  it("does not re-upload when only completion failed", async () => {
    const w = world(); w.add(1); w.failCompleteNext = 1;
    const r = createRunner(w.ports);
    await r.tick(); expect(states(w)).toEqual(["completing"]);
    w.advance(10_000); await r.tick();
    expect(states(w)).toEqual(["done"]); expect(w.uploads.get(mid(1))).toBe(1); expect(w.completes.get(mid(1))).toBe(1);
  });
  it("permanent errors fail without retrying", async () => {
    const w = world(); w.add(1); w.completeError = new PermanentError("not yours");
    await createRunner(w.ports).tick();
    expect(states(w)).toEqual(["failed"]); expect(w.items[0]?.error).toBe("not yours");
  });
  it("app kill mid-upload: a new runner resumes from the persisted queue", async () => {
    const w = world(); w.add(1);
    w.items = w.items.map((i) => ({ ...i, state: "uploading" as const })); // process died here
    await createRunner(w.ports).tick();
    expect(states(w)).toEqual(["done"]); expect(w.completes.get(mid(1))).toBe(1);
  });
  it("concurrent ticks do not double-process", async () => {
    const w = world(); w.add(1); const r = createRunner(w.ports);
    await Promise.all([r.tick(), r.tick(), r.tick()]);
    expect(w.uploads.get(mid(1))).toBe(1); expect(w.completes.get(mid(1))).toBe(1);
  });
  it("20 files with the network dropping repeatedly: 0 lost, 0 duplicated", async () => {
    const w = world(); for (let n = 1; n <= 20; n++) w.add(n);
    let round = 0;
    while (w.items.some((i) => i.state !== "done") && round++ < 200) {
      w.net = round % 3 === 0 ? "none" : "wifi";            // airplane mode toggling
      w.failUploadNext = round % 4 === 0 ? 1 : 0;            // drops mid-upload
      w.failCompleteNext = round % 5 === 0 ? 1 : 0;          // drops during completion
      await createRunner(w.ports).tick();                    // fresh runner = app restart
      w.advance(60_000);
    }
    expect(states(w).every((s) => s === "done")).toBe(true);
    for (let n = 1; n <= 20; n++) expect(w.completes.get(mid(n))).toBe(1);
    expect(w.completes.size).toBe(20);
  });
});
