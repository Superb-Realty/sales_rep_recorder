import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { Logger } from "../log";
import { AdminError, createRep, resetRepPassword, setRepActive, type AdminPorts } from "./reps";

const uuid = z.guid();   // seeded ids are not RFC-4122 versioned, so accept any UUID-shaped value

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (c: Buffer) => { body += c.toString(); if (body.length > 20_000) { req.destroy(); reject(new AdminError(413, "Request too large.")); } });
    req.on("end", () => { try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new AdminError(400, "Invalid JSON.")); } });
    req.on("error", reject);
  });
}

/**
 * Handles /admin/reps*. Returns false when the URL is not an admin route so the caller can try other routes.
 * Credentials are never logged; log lines carry only ids and the outcome.
 */
export function createAdminHandler(p: AdminPorts, log: Logger) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? "/", "http://x");
    if (!url.pathname.startsWith("/admin/reps")) return false;
    const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); };
    try {
      if (req.method !== "POST") throw new AdminError(405, "Method not allowed.");
      const auth = req.headers.authorization;
      const token = typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice(7) : null;
      const body = await readJson(req);
      const parts = url.pathname.split("/").filter(Boolean);          // ["admin","reps",id?,action?]
      if (parts.length === 2) {
        const out = await createRep(p, token, body);
        log("info", "rep created", { stage: "admin", rep_id: out.id });
        send(201, out);
      } else if (parts.length === 4 && uuid.safeParse(parts[2]).success && parts[3] === "reset-password") {
        const out = await resetRepPassword(p, token, parts[2]!, body);
        log("info", "rep password reset", { stage: "admin", rep_id: parts[2] });
        send(200, out);
      } else if (parts.length === 4 && uuid.safeParse(parts[2]).success && parts[3] === "active") {
        const out = await setRepActive(p, token, parts[2]!, body);
        log("info", "rep active changed", { stage: "admin", rep_id: parts[2], active: out.active });
        send(200, out);
      } else throw new AdminError(404, "Not found.");
    } catch (e) {
      if (e instanceof AdminError) send(e.status, { error: e.message });
      else { log("error", "admin request failed", { stage: "admin", error: e instanceof Error ? e.message.slice(0, 200) : "?" }); send(500, { error: "Something went wrong." }); }
    }
    return true;
  };
}
