# ADR: transcription vendor

Status: **Sarvam only** (batch API, model `saaras:v4`, diarization on). Decided by the product owner.
Deepgram, Azure and AWS adapters were built and then removed (see git history, commit c8937c8, if a second vendor is ever needed).

## Structure
- Vendor code lives only in `apps/worker/src/adapters/transcription/sarvam.ts` (rule 8). Jobs use the `TranscriptionAdapter` interface from `index.ts`.
- Input: `AudioInput`; output: `TranscriptOutput` (both in `packages/shared/src/transcription.ts`). `normalizeTranscript()` makes output uniform: speakers `S1`, `S2`, times in seconds, sorted, clean text.
- `contract.ts` holds the contract tests every adapter must pass; `sarvam.test.ts` runs them against a fake Sarvam.

## Verified on 2026-12-16 with a real key (2 short test files)
- Create, upload-files, PUT, start, status polling, download-files and the `<meeting>.ogg` / `audio/ogg` upload of our mono Opus files all work as implemented.
- `mode=codemix`, `language_code=hi-IN`, `with_diarization=true` and `num_speakers=2` were accepted. Default is now auto-detect (no `num_speakers`); set `TRANSCRIPTION_SPEAKERS` to force a count.
- The output file parsed through `diarized_transcript.entries`; a 4.6 s Hindi clip produced one segment, speaker S1, Devanagari text.
- A 3 s sine tone produced 0 segments and was stored as an empty transcript (status `transcribed`).
- Not yet tested: a real multi-speaker conversation, Marathi, long audio, callbacks.

## Still unverified (needs a longer real recording)
- The callback registration field in the create-job body. Polling is the working path; the webhook endpoint exists but is not registered.
- Whether `language_code` may be omitted for automatic language detection (we send the first of `TRANSCRIPTION_LANGUAGES`).
- The real output file shape (docs disagree on `chunks` vs `words`). We read `diarized_transcript.entries`.
- Whether the `<meeting>.ogg` upload with `audio/ogg` is accepted for our Opus files.
- Price per hour (`TRANSCRIPTION_USD_PER_HOUR`) for `transcripts.cost_usd`.
- Marathi and mixed-language accuracy, and speaker-label accuracy.

## Acceptance (M4 done-when, replaces the 3-vendor bake-off)
Run 10 real, consented recordings (Hindi, Marathi, English, mixed) through Sarvam. Hand-correct a 2-minute sample of each. Record word error rate, speaker-label accuracy and turnaround here. Confirm Sarvam does not train on our data before using real client audio.
