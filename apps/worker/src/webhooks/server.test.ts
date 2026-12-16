import { describe, it, expect, afterEach } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { makeWorld } from "../testkit";
import { createWebhookServer } from "./server";

let srv: Server | undefined;
afterEach(() => { srv?.close(); });
const SECRET = "s".repeat(20);
async function start(world = makeWorld({ status: "transcribing", transcription_job_id: "vj1", duration_seconds: 60 })) {
  srv = createWebhookServer(world.deps, SECRET);
  await new Promise<void>((r) => srv!.listen(0, r));
  return { world, url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/webhooks/transcription` };
}
const post = (url: string, token: string | null, body: unknown) =>
  fetch(url, { method: "POST", headers: token ? { "x-sarvam-job-callback-token": token } : {}, body: JSON.stringify(body) });

describe("webhook", () => {
  it("rejects missing or wrong tokens", async () => {
    const { url } = await start();
    expect((await post(url, null, {})).status).toBe(401);
    expect((await post(url, "x".repeat(20), {})).status).toBe(401);
  });
  it("rejects malformed bodies", async () => {
    const { url } = await start();
    expect((await post(url, SECRET, { nope: 1 })).status).toBe(400);
  });
  it("completes the meeting on a valid callback and is idempotent", async () => {
    const { url, world } = await start();
    world.w.vendor = { state: "done", result: { vendor: "fake", languageMix: null, segments: [] } };
    expect((await post(url, SECRET, { job_id: "vj1", job_state: "Completed" })).status).toBe(200);
    expect((await post(url, SECRET, { job_id: "vj1", job_state: "Completed" })).status).toBe(200);
    expect(world.w.m.status).toBe("transcribed");
    expect(world.w.sent.filter((x) => x.job === "score")).toHaveLength(1);
  });
});
