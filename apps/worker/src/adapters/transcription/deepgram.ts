import { z } from "zod";
import type { CallbackEvent, Segment, TranscriptResult, TranscriptionAdapter, VendorState } from "./index";

// Deepgram pre-recorded API: one synchronous call with a URL, diarization and utterances on.
// Endpoint and field names are from Deepgram's public API as known to us. UNVERIFIED against a live key:
// Marathi/Hinglish quality, diarization quality on Indian languages, and `multi` coverage.
const ENDPOINT = "https://api.deepgram.com/v1/listen";

export interface DeepgramOptions { apiKey: string; model: string; language: string; fetchFn?: typeof fetch; timeoutMs?: number }

const resultSchema = z.object({
  metadata: z.object({ request_id: z.string().optional() }).passthrough().optional(),
  results: z.object({
    utterances: z.array(z.object({ start: z.number(), end: z.number(), transcript: z.string(), speaker: z.number().optional() })).optional(),
    channels: z.array(z.object({
      detected_language: z.string().nullish(),
      alternatives: z.array(z.object({
        transcript: z.string().default(""),
        words: z.array(z.object({ language: z.string().nullish() }).passthrough()).optional(),
      }).passthrough()).default([]),
    }).passthrough()).default([]),
  }).passthrough(),
}).passthrough();

export function deepgramToResult(raw: unknown, requestedLanguage: string): TranscriptResult {
  const r = resultSchema.parse(raw);
  const ch = r.results.channels[0];
  const alt = ch?.alternatives[0];
  const utt = r.results.utterances;
  const segments: Segment[] = utt?.length
    ? utt.map((u) => ({ speaker: String(u.speaker ?? 0), start: u.start, end: u.end, text: u.transcript }))
    : alt?.transcript ? [{ speaker: "0", start: 0, end: 0, text: alt.transcript }] : [];
  const langs = new Set((alt?.words ?? []).map((w) => w.language).filter((l): l is string => !!l));
  const languageMix = langs.size ? [...langs].sort().join("+") : (ch?.detected_language ?? requestedLanguage);
  return { vendor: "deepgram", languageMix, segments };
}

export function createDeepgramAdapter(opt: DeepgramOptions): TranscriptionAdapter {
  const f = opt.fetchFn ?? fetch;
  return {
    vendor: "deepgram",

    async submit({ audioUrl, languages }) {
      const lang = languages[0] ?? opt.language;
      const qs = new URLSearchParams({ model: opt.model, language: lang, diarize: "true", utterances: "true", punctuate: "true", smart_format: "true" });
      const res = await f(`${ENDPOINT}?${qs}`, {
        method: "POST",
        headers: { authorization: `Token ${opt.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ url: audioUrl }),
        signal: AbortSignal.timeout(opt.timeoutMs ?? 10 * 60_000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`deepgram ${res.status}: ${text.slice(0, 300)}`);
      const json: unknown = JSON.parse(text);
      const result = deepgramToResult(json, lang);
      const requestId = resultSchema.parse(json).metadata?.request_id ?? "sync";
      return { vendorJobId: requestId, result };
    },

    parseCallback(): CallbackEvent { throw new Error("deepgram adapter is synchronous; no callbacks are registered"); },

    async fetchResult(): Promise<VendorState> {
      return { state: "failed", reason: "deepgram results are synchronous and cannot be fetched later; resubmit" };
    },
  };
}
