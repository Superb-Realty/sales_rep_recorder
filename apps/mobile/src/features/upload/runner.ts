import { MAX_ATTEMPTS, PermanentError, backoffMs, canRun, pickNext, type NetType, type UploadItem, type UploadSettings } from "./queue";

export interface RunnerPorts {
  load(): Promise<UploadItem[]>;
  save(items: UploadItem[]): Promise<void>;
  /** Resumable upload of the bytes. Must be safe to call again after a partial upload. */
  upload(item: UploadItem): Promise<void>;
  /** Server-side idempotent completion (complete_upload RPC). */
  complete(item: UploadItem): Promise<void>;
  cleanup(item: UploadItem): Promise<void>;
  network(): Promise<NetType>;
  settings(): Promise<UploadSettings>;
  now(): number;
}

/** Processes the persisted queue. State lives in the store, so a killed app resumes from it. */
export function createRunner(p: RunnerPorts) {
  let busy = false;
  async function update(id: string, patch: Partial<UploadItem>): Promise<void> {
    const items = await p.load();
    await p.save(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }
  async function tick(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      // Crash recovery: an item left "uploading" restarts as pending (TUS resumes it).
      const loaded = await p.load();
      if (loaded.some((x) => x.state === "uploading")) await p.save(loaded.map((x) => (x.state === "uploading" ? { ...x, state: "pending" } : x)));
      for (;;) {
        if (!canRun(await p.network(), await p.settings())) return;
        const item = pickNext(await p.load(), p.now());
        if (!item) return;
        try {
          if (item.state === "pending") {
            await update(item.id, { state: "uploading" });
            await p.upload(item);
            await update(item.id, { state: "completing" });
          }
          await p.complete(item);
          await update(item.id, { state: "done", error: undefined });
          await p.cleanup(item);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          const attempts = item.attempts + 1;
          const uploaded = (await p.load()).find((x) => x.id === item.id)?.state === "completing";
          if (e instanceof PermanentError || attempts >= MAX_ATTEMPTS) await update(item.id, { state: "failed", attempts, error: msg });
          else await update(item.id, { state: uploaded ? "completing" : "pending", attempts, error: msg, nextAttemptAt: p.now() + backoffMs(attempts) });
        }
      }
    } finally { busy = false; }
  }
  return { tick };
}
