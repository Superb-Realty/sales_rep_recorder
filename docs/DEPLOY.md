# Deploying (pilot): Supabase + Railway (worker) + Vercel (web) + EAS (mobile)

Secrets are typed into each host's dashboard by a human. They never go in git, chat or the mobile/web bundles.

## 1. Production Supabase (separate from dev; no real client audio in dev)
1. Create a new Supabase project (paid plan from the pilot). Note its URL, anon key, service-role key and DB connection string.
2. Apply migrations to it: set `SUPABASE_DB_URL` in a local `.env` to the PROD connection string, run `pnpm --filter @sr/db run migrate`, then put the dev string back.
3. Run `supabase/seed.sql` for the org, region, team and the first project + checklist. Create the first sales head and set the `profiles` row.
4. Confirm the private storage bucket and the pgmq queue exist (migrations create them).

## 2. Worker on Railway
1. New project -> Deploy from GitHub repo. Settings: root directory = repo root, builder = Dockerfile, Dockerfile path = `apps/worker/Dockerfile`.
2. Variables (worker only): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SARVAM_API_KEY`, `LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `SCORING_MODEL`, `WEBHOOK_SECRET` (16+ random chars), optional price vars. See `.env.example`.
3. Networking: generate a public domain. Health: the worker logs `worker started` on port 8080.
4. Register `https://<worker-domain>/...` as the Sarvam callback (see apps/worker/src/webhooks) with the same `WEBHOOK_SECRET`.

## 3. Web on Vercel
1. Import the repo; Root Directory = `apps/web`; framework = Next.js.
2. Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `WORKER_URL=https://<worker-domain>`. No service-role or AI keys here.
3. Pick the Vercel region closest to the Supabase project.

## 4. Mobile (EAS)
Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the EAS `production` environment to the PROD values, then `eas build --platform android --profile preview`.

## 5. Before real reps use it
- Change every test password; delete `test-credentials.local.txt`.
- Rate-limit the worker admin endpoints (follow-up).
- Run one real upload end to end; run the 20-file airplane-mode upload test on a real phone.
- Agree the scoring eval threshold with real recordings (M5).
