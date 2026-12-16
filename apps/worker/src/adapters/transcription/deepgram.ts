import { z } from "zod";
import { normalizeTranscript, toVendorLanguage, type AudioInput, type TranscriptOutput } from "@sr/shared";
import type { CallbackEvent, TranscriptionAdapter, VendorState } from "./index";

// Deepgram pre-recorded API, synchronous. UNVERIFIED against a live key: Marathi/Hinglish quality,
// diarization quality on Indian languages, and whether `multi` covers Marathi.
const ENDPOINT = "https://api.deepgram.com/v1/listen";

export interface DeepgramOptions { apiKey: string; model: string; fetchFn?: typeof fetch; timeoutMs?: number }

const resultSchema = z.object({
  metadata: z.object({ request_id: z.string().optional(), duration: z.number().optional() }).passthrough().optional(),
  results: z.object({
    utterances: z.array(z.object({ start: z.number(), end: z.number(), transcript: z.string(), speaker: z.number().optional(), confidence: z.number().optional() })).optional(),
    channels: z.array(z.object({
      detected_language: z.string().nullish(),
      alternatives: z.array(z.object({ transcript: z.string().default(""), words: z.array(z.object({ language: z.string().nullish() }).passthrough()).optional() }).passthrough()).default([]),
    }).passthrough()).default([]),
  }).passthrough(),
}).passthrough();

export function deepgramToTranscript(raw: unknown, requested: string[], model: string): TranscriptOutput {
  const r = resultSchema.parse(raw);
  const ch = r.results.channels[0]; const alt = ch?.alternatives[0]; const utt = r.results.utterances;
  const segments = utt?.length
    ? utt.map((u) => ({ speaker: u.speaker ?? 0, start: u.start, end: u.end, text: u.transcript, confidence: u.confidence }))
    : alt?.transcript ? [{ speaker: 0, start: 0, end: 0, text: alt.transcript }] : [];
  const seen = [...new Set((alt?.words ?? []).map((w) => w.language).filter((l): l is string => !!l))];
  const languages = seen.length ? seen : ch?.detected_language ? [ch.detected_language] : requested;
  return normalizeTranscript({ vendor: "deepgram", model, languages, durationSeconds: r.metadata?.duration, segments });
}

export function createDeepgramAdapter(opt: DeepgramOptions): TranscriptionAdapter {
  const f = opt.fetchFn ?? fetch;
  return {
    vendor: "deepgram",
    async submit(input: AudioInput) {
      const lang = input.languages.length > 1 ? "multi" : toVendorLanguage("deepgram", input.languages[0]!);
      const qs = new URLSearchParams({ model: opt.model, language: lang, diarize: String(input.diarization.enabled), utterances: "true", punctuate: "true", smart_format: "true" });
      const res = await f(`${ENDPOINT}?${qs}`, {
        method: "POST", headers: { authorization: `Token ${opt.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ url: input.audioUrl }), signal: AbortSignal.timeout(opt.timeoutMs ?? 10 * 60_000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`deepgram ${res.status}: ${text.slice(0, 300)}`);
      const json: unknown = JSON.parse(text);
      return { vendorJobId: resultSchema.parse(json).metadata?.request_id ?? "sync", result: deepgramToTranscript(json, input.languages, opt.model) };
    },
    parseCallback(): CallbackEvent { throw new Error("deepgram adapter is synchronous; no callbacks"); },
    async fetchResult(): Promise<VendorState> { return { state: "failed", reason: "deepgram results are synchronous and cannot be fetched later; resubmit" }; },
  };
}
