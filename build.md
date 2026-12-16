# AGENTS.md: Sales Meeting Recorder

Instructions for any AI coding agent working on this repo. Read this file fully before every session. If this file conflicts with a prompt, ask before acting.

---

## 1. What we are building

A system for Superb Realty (Mumbai real estate developer) that:

1. Lets reps **log** each in-person client meeting (site visit, sample flat, office meeting) in a mobile app: client, project, meeting type, consent, GPS.
2. Lets reps **upload** the meeting audio, recorded with the phone's own voice recorder, by sharing the file to the app or picking it from storage. The app attaches it to the logged meeting. (Upload-first. An in-app recorder is a later, optional milestone, M8.)
3. Normalizes the audio, transcribes it (Hindi, Marathi, English and mixed speech), scores the pitch against a checklist with an LLM, and shows the sales head a scorecard. Meetings with no audio are flagged.

Not in scope: phone call recording.

Why upload-first: it removes the riskiest build item (reliable background recording), gets real scorecards to the sales head sooner, and uses the same architecture as the later recorder.

Rollout: 5 to 7 reps first, then 20 to 30, then 100+. **Build for 100+ reps from day one.** Only user count grows between waves. No rewrites.

---

## 2. Architecture (do not change without approval)

```
Rep mobile app ──log meeting──> Postgres (status: logged)
      │
      └──upload audio (share sheet or file picker)──> Supabase Storage (private, resumable)
                                         │
                                  upload complete
                                         ▼
                                Job queue (pgmq) ──> Worker service
                                                       ├─ normalize job ───> ffmpeg (mono Opus ~24 kbps)
                                                       ├─ transcribe job ──> Transcription API (adapter)
                                                       ├─ score job ───────> Claude API (adapter)
                                                       └─ notify job ──────> WhatsApp / email (adapter)
                                         │
                               results written to Postgres
                                         ▼
Sales head web app <──reads── Postgres + RLS
```

### Meeting status (single source of truth)

```
logged > uploaded > normalizing > normalized > transcribing > transcribed > scoring > scored
any stage after logged can go to: failed (with reason)
```

Defined once in `packages/shared`. Every app imports it. Never hardcode status strings.

`missing_audio` is a derived flag, not a status: status is `logged` and `started_at` is more than 24 hours ago.

### Non-negotiable rules

1. The phone logs meetings, captures context and uploads audio. It never calls AI or vendor APIs.
2. Audio goes directly from phone to storage via signed, resumable upload. Never through an API server.
3. A meeting is created before its audio exists. A meeting with no audio is a valid state and must be visible on the dashboard.
4. A meeting cannot be created without the consent tick (`consent_at` set). The server rejects audio for any meeting without `consent_at`.
5. The worker converts every uploaded file to one format (mono Opus, about 24 kbps) before transcription. The original is deleted after successful normalization. Transcription and playback use only the normalized file.
6. Every job is idempotent. Running it twice on the same meeting must not create duplicate rows, files or messages.
7. Jobs never call each other. They communicate only through the meeting status field and the queue.
8. Vendors (transcription, LLM, messaging) are called only through adapters in `apps/worker/src/adapters/`. No vendor SDK imports anywhere else.
9. The pitch checklist is data in the database, versioned. Every score stores `checklist_version_id`.
10. Every row carries `team_id`. Access is enforced by RLS, never only in app code.
11. Secrets: service-role key and AI keys live only in the worker's env. Never in mobile or web bundles.
12. Every AI flag must include a transcript timestamp and a quote.

---

## 3. Tech stack

| Layer | Choice |
| --- | --- |
| Monorepo | pnpm workspaces + Turborepo |
| Language | TypeScript everywhere, `strict: true` |
| Mobile | React Native with Expo (dev client, not Expo Go), Android first. Needs a document picker and Android share-sheet receiving for audio files |
| Web | Next.js (App Router) |
| Worker | Node.js service in a container with ffmpeg, deployed separately (Cloud Run or Railway) |
| DB, auth, storage, queue | Supabase (Postgres, RLS, Storage with TUS, pgmq). Paid plan from the pilot |
| Validation | zod, shared schemas in `packages/shared` |
| Tests | Vitest (packages, worker), Jest/RNTL (mobile), Playwright later (web) |
| Errors | Sentry (mobile, web, worker) |

Do not add a new dependency without stating why in the session summary. Prefer the standard library and existing deps.

---

## 4. Repo structure

```
sales-recorder/
├── apps/
│   ├── mobile/src/features/{auth,meeting,upload}/     (recorder/ is added at M8 only)
│   ├── web/src/app/{meetings,team,checklists,admin}/
│   └── worker/src/{jobs,adapters/{transcription,llm,messaging},queue,webhooks}/
│       jobs/ = normalize.ts, transcribe.ts, score.ts, notify.ts
├── packages/
│   ├── shared/     types, status enum, zod schemas
│   ├── scoring/    prompt builder, output schema, validator
│   └── db/         generated Supabase types, query helpers
├── supabase/
│   ├── migrations/ numbered, one change per file
│   ├── policies/   RLS, versioned
│   └── seed.sql
├── evals/          real transcripts + expected scores
└── docs/           PRD, decisions (ADR-xxx.md)
```

Import direction: `apps/*` may import `packages/*`. `packages/*` never import `apps/*`. Apps never import each other. Enforce with an ESLint boundaries rule.

---

## 5. Data model (starting point for M1)

| Table | Key columns |
| --- | --- |
| organizations | id, name |
| regions | id, org_id, name |
| teams | id, region_id, name |
| profiles | id (auth user), team_id, role (`rep`, `sales_head`, `regional_head`, `admin`), active |
| projects | id, org_id, name |
| clients | id, team_id, name, phone (unique per org), lead_source |
| meetings | id, team_id, rep_id, client_id, project_id, type, status, failure_reason, started_at, ended_at (nullable), start_lat, start_lng, consent_at (required), client_form (jsonb) |
| recordings | id, meeting_id, source (`upload` or `in_app`), original_format, original_bytes, normalized_path, duration_seconds, chunk_count and manifest (nullable, in_app only), deleted_at |
| transcripts | id, meeting_id, vendor, language_mix, segments (jsonb with speaker, start, end, text) |
| checklists | id, project_id, version, items (jsonb), weights (jsonb), active |
| scores | id, meeting_id, checklist_version_id, overall, areas (jsonb), flags (jsonb), summary, coaching (jsonb), model, cost_usd |
| coaching_notes | id, meeting_id, author_id, body |
| outbox | id, channel, recipient, payload, status, attempts |
| job_events | id, meeting_id, stage, status, error, created_at |

Also create a view `missing_audio_meetings` implementing the derived flag from Section 2.

Indexes: `meetings(team_id, started_at)`, `meetings(status)`, `meetings(client_id)`.

RLS:
- rep: own meetings only
- sales_head: meetings where `team_id` in their teams
- regional_head: their region
- admin: all

Audio, transcripts and scores are separate tables so audio can be deleted at 90 days while scores stay.

---

## 6. Build plan: one milestone at a time

**Work on exactly one milestone per session.** Do not start the next until the current one meets its "done when" and is committed.

| # | Milestone | Done when | Do not build yet |
| --- | --- | --- | --- |
| M0 | Repo scaffold | Monorepo, TS strict, lint with boundary rule, Turborepo pipeline, CI runs lint + typecheck + test | Any feature |
| M1 | Foundations | Schema + migrations + RLS + seed; test proves rep, sales head, admin each see only their rows | App screens beyond login |
| M2 | Meeting logging | Rep logs a meeting: client select or create, project, type, mandatory consent tick, GPS at log time, post-meeting form. Status `logged`. Two reps use it for a few real meetings and data lands correctly | Audio |
| M3 | Audio upload | Share sheet and file picker attach audio to a logged meeting. Wi-Fi only by default, setting to allow mobile data. TUS resumable upload, retry, local queue survives app kill. 20 files with airplane mode toggled mid-upload: 0 lost, 0 duplicated. Works with files from at least 3 phone brands. Status `uploaded` | Processing |
| M4 | Normalize + transcription | Upload completion enqueues a job. Normalize job (ffmpeg) makes mono Opus about 24 kbps and deletes the original after success. Transcription adapter with callback. Retries, failed state, job_events. Vendor bake-off: same 10 real recordings through 3 vendors, results written to `docs/ADR-transcription.md` | Scoring |
| M5 | Scoring | Checklist from DB, strict JSON output validated with zod, retry once on invalid, eval suite in `evals/` passes the agreed threshold | Dashboards |
| M6 | Sales head web app | Meeting list, scorecard, clip playback at flag timestamps via signed URLs, coaching notes, missing-audio flag from the view | Trends, alerts |
| M7 | Alerts + team view | Outbox sender, scored-meeting alerts, weekly digest, team trends, stuck-job alert | CRM sync, iOS |
| M8 | In-app recorder (optional, wave 2) | 10-minute chunks, background recording, 90-minute test with locked screen and an incoming call, no audio lost, on 3 real Android phones. Reuses the M3 upload path | iOS |

**Start with M0.**

**M8 gate:** do not start M8 unless a human says so. The expected trigger is a missing-audio rate that stays high during the pilot (default threshold: above 15% after 3 weeks; a human can change it).

---

## 7. How to work (efficiency rules)

### Before writing code
1. Read this file and only the files relevant to the current milestone. Do not scan the whole repo.
2. Write a short plan: files to create or change, schema changes, tests to add, open questions. Max 15 lines.
3. If anything is ambiguous or conflicts with Section 2, **stop and ask**. Do not guess on architecture.

### While writing code
4. Small, focused changes. One concern per commit.
5. Reuse before creating. Check `packages/shared` and `packages/db` before writing a new type or query.
6. Write the test with the code, not after. Every job, adapter and RLS policy gets a test.
7. Run lint, typecheck and tests for the affected package only (`pnpm turbo run test --filter=<pkg>`), not the whole repo, until the final check.
8. Do not refactor code outside the milestone scope. Note it in "Follow-ups" instead.
9. Do not leave TODOs without a matching entry in Follow-ups.
10. No placeholder or mock logic presented as done. If something is stubbed, say so clearly.

### After writing code
11. Run the full check: `pnpm turbo run lint typecheck test`.
12. Commit with a conventional message: `feat(worker): add normalize job with ffmpeg`.
13. End every session with this summary:

```
## Session summary
Milestone: Mx
Done: (what now works, with how it was verified)
Not done / stubbed:
Tests added:
Decisions made: (anything a human should know or approve)
Follow-ups:
Next step:
```

### Cost and token discipline
- Do not paste large files back into the conversation; reference paths and line ranges.
- Do not regenerate whole files to change a few lines. Edit in place.
- Do not run the app or long builds unless needed to verify the current change.
- For LLM calls in the worker: keep the checklist and instructions in a cached prompt prefix; send only the transcript and client form as variable input.
- Log cost per meeting from the start: audio minutes, transcription cost, tokens, `cost_usd` on the score.

---

## 8. Coding conventions

- TypeScript strict, no `any`. Use `unknown` plus zod parsing at boundaries.
- All external input (API payloads, webhook bodies, LLM output) is validated with zod before use.
- Functions over classes, except adapters, which implement an interface.
- File names kebab-case; React components PascalCase.
- Errors: throw typed errors; jobs catch, log to `job_events`, set `failed` with reason, and re-queue per retry policy.
- Logs are structured JSON with `meeting_id` and `stage` on every line.
- Times stored in UTC; displayed in Asia/Kolkata.
- No client personal data in logs. Log IDs, not names or phone numbers.

### Adapter interface pattern

```ts
// apps/worker/src/adapters/transcription/index.ts
export interface TranscriptionAdapter {
  submit(input: { meetingId: string; audioUrl: string; languages: string[] }): Promise<{ vendorJobId: string }>;
  parseCallback(body: unknown): TranscriptResult; // zod-validated
}
```

Jobs import the interface and get the implementation from config. Never from a vendor file directly.

---

## 9. Privacy and compliance (India, DPDP Act)

- The rep must tick consent before a meeting can be created; store `consent_at`. The rep tells the client the meeting is recorded before recording starts.
- Never infer age, religion, caste, income or similar from audio or text. Demographics come only from the form.
- Audio bucket is private. Playback only through signed URLs that expire in 5 minutes; log each playback.
- Original uploaded files are deleted right after normalization. Normalized audio is deleted at 90 days (configurable). Scores and transcripts stay.
- Confirm vendors do not train on our data before using real client audio.
- Separate Supabase projects for dev and prod. No real client audio in dev.

---

## 10. Never do

- Never record phone calls or use accessibility APIs for audio.
- Never start M8 (in-app recorder) without a human approving it.
- Never put service-role keys or AI keys in mobile or web code.
- Never edit tables by hand in the Supabase dashboard. Migrations only.
- Never disable RLS to make something work.
- Never let one job call another job directly.
- Never keep original uploaded audio after normalization succeeds.
- Never change the architecture, status flow or data model without asking first.
- Never mark a milestone done without meeting its "done when" test.