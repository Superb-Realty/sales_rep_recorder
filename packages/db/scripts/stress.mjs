// Stress test: 120 reps / 12 teams / ~48k meetings in a throwaway in-memory Postgres (PGlite), timed under RLS.
// Not part of CI. Run: pnpm --filter @sr/db run stress   (PGlite is single-threaded WASM, so read numbers as relative, not production latency.)
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");
const REPS = +(process.env.REPS ?? 120), TEAMS = +(process.env.TEAMS ?? 12), PER_REP = +(process.env.PER_REP ?? 400);
const db = new PGlite();
await db.exec(`
  create role authenticated; create role anon; create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
  create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security; grant usage on schema storage to authenticated; grant all on storage.objects to authenticated;
  create schema pgmq; create table pgmq.q (msg jsonb);
  create function pgmq.send(queue text, msg jsonb) returns bigint language sql as $$ insert into pgmq.q values (msg) returning 1::bigint $$;`);
for (const f of readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql") && !f.includes("pgmq")).sort()) await db.exec(readFileSync(join(root, "migrations", f), "utf8"));
await db.exec(readFileSync(join(root, "seed.sql"), "utf8"));
await db.exec(`grant usage on schema public to authenticated; grant all on all tables in schema public to authenticated;`);

const ORG = "00000000-0000-0000-0000-000000000001", PROJ = "00000000-0000-0000-0000-0000000000c1";
const uuid = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const t0 = Date.now();
await db.exec(`
  insert into teams (id, region_id, name) select ('b${"0"}000000-0000-4000-8000-' || lpad(g::text,12,'0'))::uuid, (select id from regions limit 1), 'T'||g from generate_series(1,${TEAMS}) g;
  insert into auth.users select ('a0000000-0000-4000-8000-' || lpad(g::text,12,'0'))::uuid from generate_series(1,${REPS + TEAMS}) g;
  -- reps 1..REPS spread over teams; sales heads REPS+1..REPS+TEAMS, one per team
  insert into profiles (id, team_id, role, display_name) select ('a0000000-0000-4000-8000-' || lpad(g::text,12,'0'))::uuid, ('b0000000-0000-4000-8000-' || lpad((1 + (g-1) % ${TEAMS})::text,12,'0'))::uuid, 'rep', 'Rep '||g from generate_series(1,${REPS}) g;
  insert into profiles (id, team_id, role, display_name) select ('a0000000-0000-4000-8000-' || lpad(g::text,12,'0'))::uuid, ('b0000000-0000-4000-8000-' || lpad((g-${REPS})::text,12,'0'))::uuid, 'sales_head', 'Head '||(g-${REPS}) from generate_series(${REPS + 1},${REPS + TEAMS}) g;
  insert into rep_projects select id, '${PROJ}', team_id from profiles where role='rep';
  -- ~40 clients per rep
  insert into clients (id, team_id, org_id, name, phone) select ('c0000000-0000-4000-8000-' || lpad(g::text,12,'0'))::uuid, p.team_id, '${ORG}', 'Client '||g, '+91'||(9000000000+g)
    from generate_series(1,${REPS * 40}) g join profiles p on p.id = ('a0000000-0000-4000-8000-' || lpad((1 + (g-1) % ${REPS})::text,12,'0'))::uuid;
  insert into meetings (team_id, rep_id, client_id, project_id, type, status, consent_at, started_at, ended_at, start_place)
    select p.team_id, p.id, ('c0000000-0000-4000-8000-' || lpad((1 + ((r-1) + ${REPS} * (m % 40)))::text,12,'0'))::uuid, '${PROJ}',
           (array['site_visit','sample_flat','office'])[1 + m % 3]::meeting_type,
           (case when m % 10 < 6 then 'scored' when m % 10 < 8 then 'uploaded' else 'logged' end)::meeting_status,
           now(), now() - (m || ' hours')::interval * 1.5, now() - (m || ' hours')::interval * 1.5 + interval '30 minutes', 'Place '||m
    from generate_series(1,${REPS}) r join profiles p on p.id = ('a0000000-0000-4000-8000-' || lpad(r::text,12,'0'))::uuid, generate_series(1,${PER_REP}) m;
  insert into scores (meeting_id, team_id, checklist_version_id, overall, areas, flags, summary, coaching, model, cost_usd)
    select m.id, m.team_id, (select id from checklists limit 1), 40 + (random()*55)::int, '[{"id":"intro","score":4}]', '[]', 'Summary text '||m.id, '[]', 'm', 0.01 from meetings m where m.status='scored';
  analyze;`);
const total = (await db.query("select count(*)::int n from meetings")).rows[0].n;
console.log(`seeded ${REPS} reps, ${TEAMS} teams, ${total} meetings in ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);

const as = async (n, sql) => { await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-${String(n).padStart(12, "0")}',false)`); try { return await db.query(sql); } finally { await db.exec("reset role"); } };
const COLS = "id,rep_id,status,started_at,type,start_lat,start_lng,start_place,client_form,(select name from clients c where c.id=client_id) as client,(select name from projects p where p.id=project_id) as project,(select json_agg(s) from (select overall,summary,areas,flags from scores s where s.meeting_id=meetings.id) s) as scores";
async function time(label, n, sql, runs = 5) {
  const ts = []; let rows = 0;
  for (let i = 0; i < runs; i++) { const s = performance.now(); rows = (await as(n, sql)).rows.length; ts.push(performance.now() - s); }
  ts.sort((a, b) => a - b); console.log(`${label.padEnd(58)} ${String(rows).padStart(5)} rows   median ${ts[Math.floor(runs / 2)].toFixed(0).padStart(5)} ms   max ${ts[runs - 1].toFixed(0)} ms`);
}
const HEAD = REPS + 1, REP = 1, since30 = "now() - interval '30 days'";
console.log("--- sales head (RLS: own team, ~10 reps) ---");
await time("meetings list (newest 50)", HEAD, `select ${COLS} from meetings order by started_at desc limit 50`);
await time("dashboard facts page 1 (1000 rows, 30 days)", HEAD, `select ${COLS} from meetings where started_at >= ${since30} order by started_at desc, id limit 1000`);
await time("dashboard facts, all 5 pages x1000 (worst case)", HEAD, `select ${COLS} from meetings order by started_at desc, id limit 5000`);
await time("missing_audio_meetings view", HEAD, `select * from missing_audio_meetings limit 200`);
await time("rep report (one rep, 30 days)", HEAD, `select ${COLS} from meetings where rep_id='a0000000-0000-4000-8000-${"1".padStart(12, "0")}' and started_at >= ${since30} order by started_at desc`);
console.log("--- rep (RLS: own rows) ---");
await time("phone home list (newest 50, own)", REP, `select id,status,type,started_at,start_place,(select name from clients c where c.id=client_id) from meetings order by started_at desc limit 50`);
await time("client page (one client's meetings)", REP, `select id,status,started_at from meetings where client_id='c0000000-0000-4000-8000-${"1".padStart(12, "0")}' order by started_at desc limit 100`);
await time("client search list (team clients)", REP, `select id,name,phone from clients order by name`);
await time("assigned projects", REP, `select project_id from rep_projects`);
console.log("\n--- query plans (rep-scoped, as the rep) ---");
await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-${"1".padStart(12, "0")}',false)`);
const plan = async (sql) => (await db.query("explain " + sql)).rows.map((r) => r["QUERY PLAN"]).slice(0, 4).join("\n   ");
console.log("phone home list:\n   " + await plan("select id from meetings order by started_at desc limit 50"));
await db.exec("reset role");
console.log("\nindexes on meetings:", (await db.query("select indexname from pg_indexes where tablename='meetings'")).rows.map((r) => r.indexname).join(", "));
