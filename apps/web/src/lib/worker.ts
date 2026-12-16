import { requireUser } from "./session";

/** Calls the worker's admin API with the signed-in user's own access token. The worker verifies who they are and what they may do. */
export async function callWorker<T>(path: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const { db } = await requireUser();
  const { data: s } = await db.auth.getSession();
  if (!s.session) return { ok: false, error: "Please sign in again." };
  const base = process.env.WORKER_URL ?? "http://localhost:8080";
  try {
    const res = await fetch(`${base}${path}`, {
      method: "POST", cache: "no-store",
      headers: { "content-type": "application/json", authorization: `Bearer ${s.session.access_token}` },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>;
    if (!res.ok) return { ok: false, error: json.error ?? "The request failed." };
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: "Could not reach the server that creates logins. Is the worker running?" };
  }
}
