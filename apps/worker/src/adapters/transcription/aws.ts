import { z } from "zod";
import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GetTranscriptionJobCommand, StartTranscriptionJobCommand, TranscribeClient } from "@aws-sdk/client-transcribe";
import { groupWordsIntoSegments, normalizeTranscript, type AudioInput, type RawWord, type TranscriptOutput } from "@sr/shared";
import type { CallbackEvent, TranscriptionAdapter, VendorState } from "./index";

// Amazon Transcribe batch. Needs the audio in S3, so submit stages the file there first.
// UNVERIFIED against a live account: Marathi diarization quality, MediaFormat "ogg" with Opus in batch,
// whether TranscriptFileUri is https or s3, and the IdentifyMultipleLanguages + LanguageOptions combination.

export interface AwsStartParams { name: string; s3Uri: string; languageCode?: string; languageOptions?: string[]; showSpeakers: boolean; maxSpeakers: number }
export interface AwsJob { status: "QUEUED" | "IN_PROGRESS" | "COMPLETED" | "FAILED"; failureReason?: string; transcriptUri?: string }
/** The only AWS surface the adapter logic depends on, so it is testable without the SDK. */
export interface AwsPorts {
  putObject(key: string, body: Uint8Array, contentType: string): Promise<void>;
  deleteObject(key: string): Promise<void>;
  /** Resolves normally if the job already exists (idempotent resubmit). */
  startJob(p: AwsStartParams): Promise<void>;
  getJob(name: string): Promise<AwsJob>;
  readTranscript(uri: string): Promise<unknown>;
}
export interface AwsOptions { ports: AwsPorts; bucket: string; fetchFn?: typeof fetch }

const num = z.union([z.string(), z.number()]).transform(Number);
const transcriptFile = z.object({ results: z.object({
  items: z.array(z.object({
    type: z.string(), start_time: num.optional(), end_time: num.optional(), speaker_label: z.string().optional(),
    alternatives: z.array(z.object({ content: z.string(), confidence: num.optional() })).default([]),
  }).passthrough()).default([]),
  speaker_labels: z.object({ segments: z.array(z.object({
    speaker_label: z.string(), items: z.array(z.object({ start_time: num, end_time: num, speaker_label: z.string() })).default([]),
  })).default([]) }).nullish(),
}).passthrough() }).passthrough();

export function awsToTranscript(raw: unknown, requested: string[]): TranscriptOutput {
  const { results } = transcriptFile.parse(raw);
  const bySpan = new Map<string, string>();
  for (const seg of results.speaker_labels?.segments ?? []) for (const it of seg.items) bySpan.set(`${it.start_time}:${it.end_time}`, it.speaker_label);
  const words: RawWord[] = [];
  for (const it of results.items) {
    const text = it.alternatives[0]?.content ?? "";
    if (it.type === "punctuation") { const last = words[words.length - 1]; if (last) last.text += text; continue; }
    if (it.start_time === undefined || it.end_time === undefined) continue;
    words.push({ speaker: it.speaker_label ?? bySpan.get(`${it.start_time}:${it.end_time}`) ?? "spk_0", start: it.start_time, end: it.end_time, text, confidence: it.alternatives[0]?.confidence });
  }
  return normalizeTranscript({ vendor: "aws", languages: requested, segments: groupWordsIntoSegments(words) });
}

const inputKey = (jobName: string): string => `transcribe-input/${jobName}.ogg`;

export function createAwsAdapter(opt: AwsOptions): TranscriptionAdapter {
  const f = opt.fetchFn ?? fetch;
  const requested = new Map<string, string[]>();
  return {
    vendor: "aws",
    async submit(input: AudioInput) {
      const name = `sr-${input.meetingId}`;
      const audio = await f(input.audioUrl);
      if (!audio.ok) throw new Error(`audio fetch failed: ${audio.status}`);
      await opt.ports.putObject(inputKey(name), new Uint8Array(await audio.arrayBuffer()), input.mimeType);
      const multi = input.languages.length > 1;
      await opt.ports.startJob({
        name, s3Uri: `s3://${opt.bucket}/${inputKey(name)}`, languageCode: multi ? undefined : input.languages[0], languageOptions: multi ? input.languages : undefined,
        showSpeakers: input.diarization.enabled, maxSpeakers: input.diarization.maxSpeakers,
      });
      requested.set(name, input.languages);
      return { vendorJobId: name };
    },
    parseCallback(): CallbackEvent { throw new Error("aws adapter polls; no callbacks"); },
    async fetchResult(name): Promise<VendorState> {
      const job = await opt.ports.getJob(name);
      if (job.status === "FAILED") return { state: "failed", reason: job.failureReason ?? "aws transcription failed" };
      if (job.status !== "COMPLETED") return { state: "pending" };
      if (!job.transcriptUri) return { state: "failed", reason: "aws returned no transcript uri" };
      const result = awsToTranscript(await opt.ports.readTranscript(job.transcriptUri), requested.get(name) ?? []);
      await opt.ports.deleteObject(inputKey(name)).catch(() => undefined);   // privacy: remove the staged copy
      return { state: "done", result };
    },
  };
}

/** Real AWS wiring. Credentials come from the standard AWS environment/provider chain. */
export function createAwsPorts(region: string, bucket: string): AwsPorts {
  const s3 = new S3Client({ region });
  const tr = new TranscribeClient({ region });
  return {
    async putObject(Key, Body, ContentType) { await s3.send(new PutObjectCommand({ Bucket: bucket, Key, Body, ContentType })); },
    async deleteObject(Key) { await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key })); },
    async startJob(p) {
      try {
        await tr.send(new StartTranscriptionJobCommand({
          TranscriptionJobName: p.name, Media: { MediaFileUri: p.s3Uri }, MediaFormat: "ogg",
          ...(p.languageCode ? { LanguageCode: p.languageCode as never } : { IdentifyMultipleLanguages: true, LanguageOptions: p.languageOptions as never }),
          Settings: p.showSpeakers ? { ShowSpeakerLabels: true, MaxSpeakerLabels: p.maxSpeakers } : undefined,
        }));
      } catch (e) { if (e instanceof Error && e.name === "ConflictException") return; throw e; }
    },
    async getJob(name) {
      const r = await tr.send(new GetTranscriptionJobCommand({ TranscriptionJobName: name }));
      const j = r.TranscriptionJob;
      return { status: (j?.TranscriptionJobStatus ?? "IN_PROGRESS") as AwsJob["status"], failureReason: j?.FailureReason, transcriptUri: j?.Transcript?.TranscriptFileUri };
    },
    async readTranscript(uri) {
      if (uri.startsWith("s3://")) {
        const [, , b, ...k] = uri.split("/");
        const o = await s3.send(new GetObjectCommand({ Bucket: b, Key: k.join("/") }));
        return JSON.parse((await o.Body?.transformToString()) ?? "{}") as unknown;
      }
      const r = await fetch(uri);
      if (!r.ok) throw new Error(`aws transcript download failed: ${r.status}`);
      return (await r.json()) as unknown;
    },
  };
}
