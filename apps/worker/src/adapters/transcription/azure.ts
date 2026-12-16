import { z } from "zod";
import { normalizeTranscript, type AudioInput, type TranscriptOutput } from "@sr/shared";
import type { CallbackEvent, TranscriptionAdapter, VendorState } from "./index";

// Azure AI Speech batch transcription REST, api-version 2024-11-15 (from learn.microsoft.com).
// UNVERIFIED against a live resource: that a Supabase signed URL is accepted as contentUrls,
// per-locale diarization quality for hi-IN/mr-IN, and whether the result contentUrl needs the key.
const API = "2024-11-15";
const TICKS_PER_SECOND = 10_000_000;

export interface AzureOptions { endpoint: string; apiKey: string; fetchFn?: typeof fetch }

const createRes = z.object({ self: z.string() }).passthrough();
const statusRes = z.object({ status: z.string(), properties: z.object({ error: z.object({ message: z.string().optional() }).passthrough().optional() }).passthrough().optional(), links: z.object({ files: z.string().optional() }).passthrough().optional() }).passthrough();
const filesRes = z.object({ values: z.array(z.object({ kind: z.string(), links: z.object({ contentUrl: z.string() }).passthrough() }).passthrough()) }).passthrough();
const transcriptFile = z.object({
  durationInTicks: z.number().optional(),
  recognizedPhrases: z.array(z.object({
    recognitionStatus: z.string().optional(), speaker: z.number().optional(), locale: z.string().nullish(),
    offsetInTicks: z.number(), durationInTicks: z.number(),
    nBest: z.array(z.object({ display: z.string().optional(), lexical: z.string().optional(), confidence: z.number().optional() }).passthrough()).default([]),
  }).passthrough()).default([]),
}).passthrough();

export function azureToTranscript(raw: unknown, requested: string[]): TranscriptOutput {
  const t = transcriptFile.parse(raw);
  const phrases = t.recognizedPhrases.filter((p) => !p.recognitionStatus || p.recognitionStatus === "Success");
  const segments = phrases.map((p) => {
    const best = p.nBest[0];
    const start = p.offsetInTicks / TICKS_PER_SECOND;
    return { speaker: p.speaker ?? 0, start, end: start + p.durationInTicks / TICKS_PER_SECOND, text: best?.display ?? best?.lexical ?? "", confidence: best?.confidence, language: p.locale ?? undefined };
  });
  const seen = [...new Set(phrases.map((p) => p.locale).filter((l): l is string => !!l))];
  return normalizeTranscript({ vendor: "azure", languages: seen.length ? seen : requested, durationSeconds: t.durationInTicks ? t.durationInTicks / TICKS_PER_SECOND : undefined, segments });
}

export function createAzureAdapter(opt: AzureOptions): TranscriptionAdapter {
  const f = opt.fetchFn ?? fetch;
  const base = opt.endpoint.replace(/\/$/, "");
  const requested = new Map<string, string[]>();
  const headers = { "ocp-apim-subscription-key": opt.apiKey, "content-type": "application/json" };
  async function call(url: string, method: string, body?: unknown): Promise<unknown> {
    const r = await f(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) throw new Error(`azure ${method} ${new URL(url).pathname} -> ${r.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : {};
  }
  const idOf = (self: string): string => new URL(self).pathname.split("/").pop() ?? self;

  return {
    vendor: "azure",
    async submit(input: AudioInput) {
      const multi = input.languages.length > 1;
      const res = createRes.parse(await call(`${base}/speechtotext/transcriptions:submit?api-version=${API}`, "POST", {
        displayName: `sr-${input.meetingId}`, locale: input.languages[0], contentUrls: [input.audioUrl],
        properties: {
          timeToLiveHours: 48, punctuationMode: "DictatedAndAutomatic", profanityFilterMode: "None", wordLevelTimestampsEnabled: false,
          diarization: { enabled: input.diarization.enabled, maxSpeakers: input.diarization.maxSpeakers },
          ...(multi ? { languageIdentification: { mode: "Continuous", candidateLocales: input.languages.slice(0, 10) } } : {}),
        },
      }));
      const id = idOf(res.self);
      requested.set(id, input.languages);
      return { vendorJobId: id };
    },
    parseCallback(): CallbackEvent { throw new Error("azure adapter polls; no callbacks registered"); },
    async fetchResult(id): Promise<VendorState> {
      const st = statusRes.parse(await call(`${base}/speechtotext/transcriptions/${id}?api-version=${API}`, "GET"));
      if (st.status === "Failed") return { state: "failed", reason: st.properties?.error?.message ?? "azure transcription failed" };
      if (st.status !== "Succeeded") return { state: "pending" };
      const files = filesRes.parse(await call(`${base}/speechtotext/transcriptions/${id}/files?api-version=${API}`, "GET"));
      const file = files.values.find((v) => v.kind === "Transcription");
      if (!file) return { state: "failed", reason: "azure returned no transcription file" };
      let r = await f(file.links.contentUrl);                       // normally a SAS URL
      if (r.status === 401 || r.status === 403) r = await f(file.links.contentUrl, { headers: { "ocp-apim-subscription-key": opt.apiKey } });
      if (!r.ok) throw new Error(`azure result download failed: ${r.status}`);
      const result = azureToTranscript(await r.json(), requested.get(id) ?? []);
      await f(`${base}/speechtotext/transcriptions/${id}?api-version=${API}`, { method: "DELETE", headers }).catch(() => undefined);   // privacy: best-effort cleanup
      return { state: "done", result };
    },
  };
}
