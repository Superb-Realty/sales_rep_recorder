import { z } from "zod";
import { normalizeTranscript, toVendorLanguage, type AudioInput, type TranscriptOutput } from "@sr/shared";
import type { CallbackEvent, TranscriptionAdapter, VendorState } from "./index";

// Endpoints and field names from docs.sarvam.ai (batch STT). UNVERIFIED against a live key:
// callback registration field, language auto-detect, the real output file shape.
const BASE = "https://api.sarvam.ai";
const MODEL = "saaras:v4";

export interface SarvamOptions { apiKey: string; mode: string; fetchFn?: typeof fetch }

const createRes = z.object({ job_id: z.string() }).passthrough();
const uploadRes = z.object({ upload_urls: z.record(z.string(), z.object({ file_url: z.string() })) }).passthrough();
const statusRes = z.object({
  job_state: z.string(), error_message: z.string().nullish(),
  job_details: z.array(z.object({ state: z.string().nullish(), error_message: z.string().nullish(), outputs: z.array(z.object({ file_name: z.string() })).default([]) }).passthrough()).default([]),
}).passthrough();
const downloadRes = z.object({ download_urls: z.record(z.string(), z.object({ file_url: z.string() })) }).passthrough();
const outputFile = z.object({
  transcript: z.string().default(""), language_code: z.string().nullish(),
  diarized_transcript: z.object({ entries: z.array(z.object({ transcript: z.string(), start_time_seconds: z.number(), end_time_seconds: z.number(), speaker_id: z.union([z.string(), z.number()]) })) }).nullish(),
}).passthrough();
const callbackBody = z.object({ job_id: z.string(), job_state: z.string(), error_message: z.string().nullish() }).passthrough();

export function sarvamOutputToTranscript(raw: unknown, requested: string[]): TranscriptOutput {
  const o = outputFile.parse(raw);
  const entries = o.diarized_transcript?.entries;
  const segments = entries?.length
    ? entries.map((e) => ({ speaker: e.speaker_id, start: e.start_time_seconds, end: e.end_time_seconds, text: e.transcript }))
    : o.transcript ? [{ speaker: 0, start: 0, end: 0, text: o.transcript }] : [];
  return normalizeTranscript({ vendor: "sarvam", model: MODEL, languages: o.language_code ? [o.language_code] : requested, segments });
}

export function createSarvamAdapter(opt: SarvamOptions): TranscriptionAdapter {
  const f = opt.fetchFn ?? fetch;
  const requested = new Map<string, string[]>();   // vendorJobId -> requested languages (fallback label)
  async function api(path: string, init: { method: string; body?: unknown }): Promise<unknown> {
    const r = await f(`${BASE}${path}`, { method: init.method, headers: { "api-subscription-key": opt.apiKey, "content-type": "application/json" }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    const text = await r.text();
    if (!r.ok) throw new Error(`sarvam ${init.method} ${path} -> ${r.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : {};
  }
  return {
    vendor: "sarvam",
    async submit(input: AudioInput) {
      const created = createRes.parse(await api("/speech-to-text/job/v1", { method: "POST", body: { job_parameters: {
        model: MODEL, mode: input.languages.length > 1 ? "codemix" : opt.mode, language_code: toVendorLanguage("sarvam", input.languages[0]!),
        with_diarization: input.diarization.enabled, num_speakers: input.diarization.maxSpeakers } } }));
      const name = `${input.meetingId}.ogg`;
      const up = uploadRes.parse(await api("/speech-to-text/job/v1/upload-files", { method: "POST", body: { job_id: created.job_id, files: [name] } }));
      const url = up.upload_urls[name]?.file_url;
      if (!url) throw new Error("sarvam: no upload url returned");
      const audio = await f(input.audioUrl);
      if (!audio.ok) throw new Error(`audio fetch failed: ${audio.status}`);
      const put = await f(url, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob", "content-type": input.mimeType }, body: await audio.arrayBuffer() });
      if (!put.ok) throw new Error(`sarvam upload failed: ${put.status}`);
      await api(`/speech-to-text/job/v1/${created.job_id}/start`, { method: "POST" });
      requested.set(created.job_id, input.languages);
      return { vendorJobId: created.job_id };
    },
    parseCallback(body: unknown): CallbackEvent {
      const b = callbackBody.parse(body);
      return { vendorJobId: b.job_id, state: b.job_state === "Completed" ? "completed" : b.job_state === "Failed" ? "failed" : "running", reason: b.error_message ?? undefined };
    },
    async fetchResult(jobId): Promise<VendorState> {
      const st = statusRes.parse(await api(`/speech-to-text/job/v1/${jobId}/status`, { method: "GET" }));
      if (st.job_state === "Failed") return { state: "failed", reason: st.error_message || "vendor job failed" };
      if (st.job_state !== "Completed") return { state: "pending" };
      const d = st.job_details[0];
      if (!d || (d.state && d.state !== "Success")) return { state: "failed", reason: d?.error_message || `vendor file state: ${d?.state ?? "missing"}` };
      const file = d.outputs[0]?.file_name;
      if (!file) return { state: "failed", reason: "vendor returned no output file" };
      const dl = downloadRes.parse(await api("/speech-to-text/job/v1/download-files", { method: "POST", body: { job_id: jobId, files: [file] } }));
      const url = dl.download_urls[file]?.file_url;
      if (!url) return { state: "failed", reason: "no download url" };
      const out = await f(url);
      if (!out.ok) throw new Error(`sarvam output download failed: ${out.status}`);
      return { state: "done", result: sarvamOutputToTranscript(await out.json(), requested.get(jobId) ?? []) };
    },
  };
}
