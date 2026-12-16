import { createServer, type Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { Deps } from "../ports";
import { finalizeTranscription } from "../jobs/transcribe";

const safeEq = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

import type { IncomingMessage, ServerResponse } from "node:http";

/** `extra` handles additional routes (the admin API); it returns true when it served the request. */
export type ExtraRoutes = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;

export function createWebhookServer(d: Deps, secret: string | undefined, extra?: ExtraRoutes): Server {
  return createServer((req, res) => {
    if (!extra) { route(req, res); return; }
    extra(req, res).then((served) => { if (!served) route(req, res); }).catch(() => { if (!res.headersSent) res.writeHead(500).end(); });
  });

  function route(req: IncomingMessage, res: ServerResponse): void {
    if (req.method === "GET" && req.url === "/healthz") { res.writeHead(200).end("ok"); return; }
    if (req.method !== "POST" || req.url !== "/webhooks/transcription") { res.writeHead(404).end(); return; }
    // Sarvam echoes the configured auth token in this header.
    const token = req.headers["x-sarvam-job-callback-token"];
    if (!secret || typeof token !== "string" || !safeEq(token, secret)) { res.writeHead(401).end(); return; }
    let body = "";
    req.on("data", (c: Buffer) => { body += c.toString(); if (body.length > 1_000_000) req.destroy(); });
    req.on("end", () => {
      void (async () => {
        try {
          const ev = d.transcription.parseCallback(JSON.parse(body));
          const meetingId = await d.repo.findByVendorJob(ev.vendorJobId);
          if (meetingId && ev.state !== "running") await finalizeTranscription(d, meetingId);
          res.writeHead(200).end("ok");
        } catch (e) {
          d.log("warn", "bad callback", { stage: "webhook", error: e instanceof Error ? e.message.slice(0, 200) : "?" });
          res.writeHead(400).end();
        }
      })();
    });
  }
}
