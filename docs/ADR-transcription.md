# ADR: transcription vendor

Status: **open**. The M4 bake-off has not been run.

## Provider-neutral contract
- Input: `AudioInput` (`packages/shared/src/transcription.ts`): signed URL of the normalized mono Opus file, BCP-47 languages, diarization settings.
- Output: `TranscriptOutput`: segments `{speaker: S1|S2.., start, end, text, confidence?, language?}` in seconds. `normalizeTranscript()` is the single place that makes every vendor's output uniform.
- `adapter-contract.ts` (`contract.ts`) runs the same dialogue through each vendor's real response format; an adapter is not accepted unless it yields the identical canonical transcript and reports errors/malformed data as failures.
- Switch vendor with `TRANSCRIPTION_VENDOR`. Adding a vendor = one adapter file + one factory line + a contract test.

## Adapters
Four adapters: `sarvam.ts` (async: create, upload, start, poll), `deepgram.ts` (one synchronous call), `azure.ts` (batch REST, polling, deletes the job afterwards), `aws.ts` (stages audio to S3, Transcribe job named `sr-<meeting>` so resubmits are idempotent, deletes the staged copy afterwards).

## Decision so far
Sarvam (batch API, `saaras:v4`, diarization on) is the first adapter, behind `TranscriptionAdapter`.
Switching vendors means adding one file in `apps/worker/src/adapters/transcription/` and a config value.

## What is unverified (needs a real key and real recordings)
- The callback registration field name in the create-job body. Polling is the working path; the webhook endpoint exists but is not registered.
- Whether `language_code` can be omitted for automatic language detection (we send `SARVAM_LANGUAGE`, default `hi-IN`).
- Real output file shape (docs disagree on `chunks` vs `words` for timestamps). We read `diarized_transcript.entries`.
- Whether the `.ogg` upload name with `audio/ogg` is accepted for our Opus files.
- Price per hour (`SARVAM_USD_PER_HOUR`), needed for `transcripts.cost_usd`.

- Azure: whether a Supabase signed URL is accepted as `contentUrls`; hi-IN/mr-IN diarization quality; whether the result `contentUrl` needs the key.
- AWS: Marathi diarization quality; `MediaFormat: ogg` with Opus in batch; `TranscriptFileUri` scheme; the `IdentifyMultipleLanguages` + `LanguageOptions` combination.

## Bake-off protocol (M4 done-when)
Same 10 real, consented recordings (mix of Hindi, Marathi, English and mixed speech) through 3 vendors.
Record per vendor: word error rate on a hand-corrected sample, speaker-label accuracy, language-mix handling, cost per hour, turnaround time, and the vendor's data-training policy. Fill the table below, then set the status to decided.

| Vendor | WER | Speaker accuracy | Mixed-language | $/hour | Turnaround | Trains on our data? |
|---|---|---|---|---|---|---|
| Sarvam | | | | | | |
| Deepgram (nova-3, `hi` / `mr` / `multi`) | | | | | | |
| Azure Speech (hi-IN / mr-IN) | | | | | | |
| AWS Transcribe (hi-IN / mr-IN) | | | | | | |
| (vendor 2) | | | | | | |
| (vendor 3) | | | | | | |
