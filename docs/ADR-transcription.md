# ADR: transcription vendor

Status: **open**. The M4 bake-off has not been run.

## Adapters
Two adapters exist: `sarvam.ts` (async job: create, upload, start, poll) and `deepgram.ts` (one synchronous call with a signed URL, `diarize` and `utterances` on). Choose with `TRANSCRIPTION_VENDOR` in the worker env.

## Decision so far
Sarvam (batch API, `saaras:v4`, diarization on) is the first adapter, behind `TranscriptionAdapter`.
Switching vendors means adding one file in `apps/worker/src/adapters/transcription/` and a config value.

## What is unverified (needs a real key and real recordings)
- The callback registration field name in the create-job body. Polling is the working path; the webhook endpoint exists but is not registered.
- Whether `language_code` can be omitted for automatic language detection (we send `SARVAM_LANGUAGE`, default `hi-IN`).
- Real output file shape (docs disagree on `chunks` vs `words` for timestamps). We read `diarized_transcript.entries`.
- Whether the `.ogg` upload name with `audio/ogg` is accepted for our Opus files.
- Price per hour (`SARVAM_USD_PER_HOUR`), needed for `transcripts.cost_usd`.

## Bake-off protocol (M4 done-when)
Same 10 real, consented recordings (mix of Hindi, Marathi, English and mixed speech) through 3 vendors.
Record per vendor: word error rate on a hand-corrected sample, speaker-label accuracy, language-mix handling, cost per hour, turnaround time, and the vendor's data-training policy. Fill the table below, then set the status to decided.

| Vendor | WER | Speaker accuracy | Mixed-language | $/hour | Turnaround | Trains on our data? |
|---|---|---|---|---|---|---|
| Sarvam | | | | | | |
| Deepgram (nova-3, `hi` / `mr` / `multi`) | | | | | | |
| (vendor 2) | | | | | | |
| (vendor 3) | | | | | | |
