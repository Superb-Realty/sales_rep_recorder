import { z } from "zod";
import type { CallbackEvent, Segment, TranscriptionAdapter, VendorState } from "./index";

// Endpoints and field names from docs.sarvam.ai (batch STT). UNVERIFIED against a live key:
// the callback registration field, language auto-detect, and the real output file shape.
const BASE = "https://api.sarvam.ai";

export interface SarvamOptions { apiKey: string; mode: string; language: string; fetchFn?: typeof fetch }

const createRes = z.object({ job_id: z.string() }).passthrough();
const uploadRes = z.object({ upload_urls: z.record(z.string(), z.object({ file_url: z.string() })) }).passthrough();
const statusRes = z.object({
  job_state: z.string(),
  error_message: z.string().nullish(),
  job_details: z.array(z.object({
    state: z.string().nullish(), error_message: z.string().nullish(),
    outputs: z.array(z.object({ file_name: z.string() })).default([]),
  }).passthrough()).default([]),
}).passthrough();
const downloadRes = z.object({ download_urls: z.record(z.string(), z.object({ file_url: z.string() })) }).passthrough();
const outputFile = z.object({
  transcript: z.string().default(""),
  language_code: z.string().nullish(),
  diarized_transcript: z.object({ entries: z.array(z.object({
    transcript: z.string(), start_time_seconds: z.number(), end_time_seconds: z.number(), speaker_id: z.union([z.string(), z.number()]),
  })) }).nullish(),
}).passthrough();
const callbackBody = z.object({ job_id: z.string(), job_state: z.string(), error_message: z.string().nullish() }).passthrough();

export function sarvamOutputToSegments(raw: unknown): { segments: Segment[]; language: string | null } {
  const o = outputFile.parse(raw);
  const entries = o.diarized_transcript?.entries;
  const segments: Segment[] = entries?.length
    ? entries.map((e) => ({ speaker: String(e.speaker_id), start: e.start_time_seconds, end: e.end_time_seconds, text: e.transcript }))
    : o.transcript ? [{ speaker: "0", start: 0, end: 0, text: o.transcript }] : [];
  return { segments, language: o.language_code ?? null };
}

export function createSarvamAdapter(opt: SarvamOptions): TranscriptionAdapter {
  const f = opt.fetchFn ?? fetch;
  async function api(path: string, init: { method: string; body?: unknown }): Promise<unknown> {
    const r = await f(`${BASE}${path}`, {
      method: init.method,
      headers: { "api-subscription-key": opt.apiKey, "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`sarvam ${init.method} ${path} -> ${r.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : {};
  }

  return {
    vendor: "sarvam",

    async submit({ meetingId, audioUrl, languages }) {
      const created = createRes.parse(await api("/speech-to-text/job/v1", { method: "POST", body: {
        job_parameters: { model: "saaras:v4", mode: opt.mode, language_code: languages[0] ?? opt.language, with_diarization: true, num_speakers: 2 },
      } }));
      const name = `${meetingId}.ogg`;
      const up = uploadRes.parse(await api("/speech-to-text/job/v1/upload-files", { method: "POST", body: { job_id: created.job_id, files: [name] } }));
      const url = up.upload_urls[name]?.file_url;
      if (!url) throw new Error("sarvam: no upload url returned");
      const audio = await f(audioUrl);
      if (!audio.ok) throw new Error(`audio fetch failed: ${audio.status}`);
      const put = await f(url, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob", "content-type": "audio/ogg" }, body: await audio.arrayBuffer() });
      if (!put.ok) throw new Error(`sarvam upload failed: ${put.status}`);
      await api(`/speech-to-text/job/v1/${created.job_id}/start`, { method: "POST" });
      return { vendorJobId: created.job_id };
    },

    parseCallback(body: unknown): CallbackEvent {
      const b = callbackBody.parse(body);
      const state = b.job_state === "Completed" ? "completed" : b.job_state === "Failed" ? "failed" : "running";
      return { vendorJobId: b.job_id, state, reason: b.error_message ?? undefined };
    },

    async fetchResult(vendorJobId): Promise<VendorState> {
      const st = statusRes.parse(await api(`/speech-to-text/job/v1/${vendorJobId}/status`, { method: "GET" }));
      if (st.job_state === "Failed") return { state: "failed", reason: st.error_message || "vendor job failed" };
      if (st.job_state !== "Completed") return { state: "pending" };
      const d = st.job_details[0];
      if (!d || (d.state && d.state !== "Success")) return { state: "failed", reason: d?.error_message || `vendor file state: ${d?.state ?? "missing"}` };
      const file = d.outputs[0]?.file_name;
      if (!file) return { state: "failed", reason: "vendor returned no output file" };
      const dl = downloadRes.parse(await api("/speech-to-text/job/v1/download-files", { method: "POST", body: { job_id: vendorJobId, files: [file] } }));
      const url = dl.download_urls[file]?.file_url;
      if (!url) return { state: "failed", reason: "no download url" };
      const out = await f(url);
      if (!out.ok) throw new Error(`sarvam output download failed: ${out.status}`);
      const { segments, language } = sarvamOutputToSegments(await out.json());
      return { state: "done", result: { vendor: "sarvam", languageMix: language, segments } };
    },
  };
}
