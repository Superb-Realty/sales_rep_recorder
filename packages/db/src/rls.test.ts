import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { MEETING_STATUSES } from "@sr/shared";

const root = join(__dirname, "../../../supabase");
const U = (n: number) => `00000000-0000-0000-0000-00000000010${n}`;
const T1 = "00000000-0000-0000-0000-0000000000b1";
const T2 = "00000000-0000-0000-0000-0000000000b2";
const PROJ = "00000000-0000-0000-0000-0000000000c1";
const ORG = "00000000-0000-0000-0000-000000000001";
// users: 1 rep(T1), 2 rep(T1), 3 rep(T2), 4 sales_head(T1), 5 regional_head(T1), 6 admin(T1)
const users = [
  [1, T1, "rep"], [2, T1, "rep"], [3, T2, "rep"],
  [4, T1, "sales_head"], [5, T1, "regional_head"], [6, T1, "admin"],
] as const;

let db: PGlite;
async function as(n: number, sql: string) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${U(n)}',false)`);
  try { return (await db.query<Record<string, unknown>>(sql)).rows; }
  finally { await db.exec("reset role"); }
}
const ids = (rows: Record<string, unknown>[]) => rows.map((r) => r.id as string).sort();

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant all on storage.objects to authenticated;
    create schema pgmq; create table pgmq.q (msg jsonb);
    create function pgmq.send(queue text, msg jsonb) returns bigint language sql as $$ insert into pgmq.q values (msg) returning 1::bigint $$;`);
  const files = readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql") && !f.includes("pgmq")).sort();
  for (const f of files) await db.exec(readFileSync(join(root, "migrations", f), "utf8"));
  await db.exec(readFileSync(join(root, "seed.sql"), "utf8"));
  await db.exec(`grant usage on schema public to authenticated; grant all on all tables in schema public to authenticated;`);
  for (const [n, team, role] of users) {
    await db.exec(`insert into auth.users values ('${U(n)}'); insert into profiles values ('${U(n)}','${team}','${role}')`);
  }
  await db.exec(`
    insert into clients (id, team_id, org_id, name, phone) values
     ('00000000-0000-0000-0000-0000000001c1','${T1}','${ORG}','C1','111'),
     ('00000000-0000-0000-0000-0000000001c2','${T2}','${ORG}','C2','222');
    insert into meetings (id, team_id, rep_id, client_id, project_id, type, consent_at) values
     ('00000000-0000-0000-0000-0000000002a1','${T1}','${U(1)}','00000000-0000-0000-0000-0000000001c1','${PROJ}','site_visit',now()),
     ('00000000-0000-0000-0000-0000000002a2','${T1}','${U(2)}','00000000-0000-0000-0000-0000000001c1','${PROJ}','office',now()),
     ('00000000-0000-0000-0000-0000000002a3','${T2}','${U(3)}','00000000-0000-0000-0000-0000000001c2','${PROJ}','office',now());
    insert into rep_projects (rep_id, project_id, team_id) values ('${U(1)}','${PROJ}','${T1}'),('${U(2)}','${PROJ}','${T1}'),('${U(3)}','${PROJ}','${T2}');
    insert into job_events (meeting_id, stage, status) values ('00000000-0000-0000-0000-0000000002a1','normalize','ok');`);
});

const M1 = "00000000-0000-0000-0000-0000000002a1", M2 = "00000000-0000-0000-0000-0000000002a2", M3 = "00000000-0000-0000-0000-0000000002a3";

describe("RLS visibility", () => {
  it("rep sees only own meetings", async () => expect(ids(await as(1, "select id from meetings"))).toEqual([M1]));
  it("sales_head sees own team only", async () => expect(ids(await as(4, "select id from meetings"))).toEqual([M1, M2]));
  it("regional_head sees whole region", async () => expect(ids(await as(5, "select id from meetings"))).toEqual([M1, M2, M3]));
  it("admin sees all", async () => expect(ids(await as(6, "select id from meetings"))).toEqual([M1, M2, M3]));
  it("child rows follow meeting visibility", async () => {
    expect(await as(1, "select id from job_events")).toHaveLength(1);
    expect(await as(2, "select id from job_events")).toHaveLength(0);
    expect(await as(3, "select id from job_events")).toHaveLength(0);
  });
  it("child rows inherit team_id from meeting", async () => {
    const r = await db.query<{ team_id: string }>("select team_id from job_events");
    expect(r.rows[0]?.team_id).toBe(T1);
  });
  it("rep cannot read outbox", async () => {
    await db.exec(`insert into outbox (channel, recipient, payload) values ('email','x@y.z','{}')`);
    expect(await as(1, "select * from outbox")).toHaveLength(0);
  });
});

describe("RLS writes and consent", () => {
  const ins = (n: number, rep: number, team: string, consent = "now()") =>
    as(n, `insert into meetings (team_id, rep_id, client_id, project_id, type, consent_at)
           values ('${team}','${U(rep)}','00000000-0000-0000-0000-0000000001c1','${PROJ}','office',${consent})`);
  it("rep can log own meeting", async () => { await ins(1, 1, T1); });
  it("rep cannot log for another rep", async () => { await expect(ins(1, 2, T1)).rejects.toThrow(); });
  it("rep cannot log into another team", async () => { await expect(ins(1, 1, T2)).rejects.toThrow(); });
  it("meeting without consent is rejected", async () => { await expect(ins(1, 1, T1, "null")).rejects.toThrow(); });
  it("sales_head cannot create meetings", async () => { await expect(ins(4, 4, T1)).rejects.toThrow(); });
  it("rep cannot move status forward", async () => {
    await expect(as(1, `update meetings set status='uploaded' where id='${M1}'`)).rejects.toThrow();
    const r = await db.query<{ status: string }>(`select status from meetings where id='${M1}'`);
    expect(r.rows[0]?.status).toBe("logged");
  });
  it("sales_head can add coaching notes, rep cannot", async () => {
    await as(4, `insert into coaching_notes (meeting_id, author_id, body) values ('${M1}','${U(4)}','good')`);
    await expect(as(1, `insert into coaching_notes (meeting_id, author_id, body) values ('${M1}','${U(1)}','x')`)).rejects.toThrow();
  });
  it("sales_head cannot note on other team's meeting", async () => {
    await expect(as(4, `insert into coaching_notes (meeting_id, author_id, body) values ('${M3}','${U(4)}','x')`)).rejects.toThrow();
  });
});

describe("schema", () => {
  it("DB status enum equals shared MEETING_STATUSES", async () => {
    const r = await db.query<{ e: string }>(`select unnest(enum_range(null::meeting_status))::text as e`);
    expect(r.rows.map((x) => x.e)).toEqual([...MEETING_STATUSES]);
  });
  it("missing_audio view flags only old logged meetings", async () => {
    await db.exec(`update meetings set started_at = now() - interval '25 hours' where id='${M2}'`);
    const r = await db.query<{ id: string }>("select id from missing_audio_meetings");
    expect(r.rows.map((x) => x.id)).toEqual([M2]);
  });
});

describe("audio upload (M3)", () => {
  const path = (team: string, m: string) => `${team}/${m}/original.m4a`;
  const putObj = (n: number, p: string) => as(n, `insert into storage.objects (bucket_id, name) values ('meeting-audio','${p}')`);
  const complete = (n: number, m: string, p: string) => as(n, `select complete_upload('${m}','${p}','m4a',1000) as s`);

  it("rep can upload to own logged meeting only", async () => {
    await putObj(1, path(T1, M1));
    await expect(putObj(2, path(T1, M1))).rejects.toThrow();   // other rep
    await expect(putObj(1, path(T2, M1))).rejects.toThrow();   // wrong team prefix
    await expect(putObj(1, `${T1}/${M1}/evil.sh`)).rejects.toThrow(); // bad filename
    await expect(putObj(4, path(T1, M1))).rejects.toThrow();   // sales head can't upload
  });
  it("completion rejects a missing object and non-owners", async () => {
    await expect(complete(3, M3, path(T2, M3))).rejects.toThrow(/object not uploaded/);
    await expect(complete(2, M1, path(T1, M1))).rejects.toThrow(/not yours/);
  });
  it("completion is idempotent: one recording, one queue message", async () => {
    expect((await complete(1, M1, path(T1, M1)))[0]?.s).toBe("uploaded");
    expect((await complete(1, M1, path(T1, M1)))[0]?.s).toBe("uploaded");
    expect((await db.query("select 1 from recordings where meeting_id=$1", [M1])).rows).toHaveLength(1);
    expect((await db.query("select 1 from pgmq.q")).rows).toHaveLength(1);
    const m = await db.query<{ status: string }>("select status from meetings where id=$1", [M1]);
    expect(m.rows[0]?.status).toBe("uploaded");
  });
  it("no more uploads once the meeting is past logged", async () => {
    await expect(putObj(1, path(T1, M1))).rejects.toThrow();
  });
  it("audio objects follow meeting visibility", async () => {
    expect(await as(4, "select id from storage.objects")).toHaveLength(1); // sales head of T1
    expect(await as(3, "select id from storage.objects")).toHaveLength(0); // rep of T2
  });
});

describe("playback log and coaching notes (M6)", () => {
  const log = (n: number, meeting: string, uid = n) =>
    as(n, `insert into playback_events (meeting_id, user_id, at_seconds) values ('${meeting}','${U(uid)}',12) returning team_id`);

  it("a sales head can log playback on their team's meeting; team_id is derived from the meeting", async () => {
    expect((await log(4, M1))[0]?.team_id).toBe(T1);
  });
  it("cannot log playback on another team's meeting", async () => {
    await expect(log(4, M3)).rejects.toThrow();
  });
  it("cannot log playback as someone else", async () => {
    await expect(log(4, M1, 6)).rejects.toThrow();
  });
  it("reps cannot log playback, even on their own meeting", async () => {
    await expect(log(1, M1)).rejects.toThrow();
  });
  it("playback rows are readable by their author and admin only", async () => {
    expect(await as(4, "select id from playback_events")).toHaveLength(1);
    expect(await as(6, "select id from playback_events")).toHaveLength(1);
    expect(await as(5, "select id from playback_events")).toHaveLength(0);
    expect(await as(1, "select id from playback_events")).toHaveLength(0);
  });
  it("heads add coaching notes on visible meetings; reps cannot; other teams cannot", async () => {
    const add = (n: number, m: string) => as(n, `insert into coaching_notes (meeting_id, author_id, body) values ('${m}','${U(n)}','good') returning id`);
    expect(await add(4, M1)).toHaveLength(1);
    await expect(add(1, M1)).rejects.toThrow();
    await expect(add(4, M3)).rejects.toThrow();
  });
  it("a head sees the rep's display_name, and a rep still cannot read other reps' rows", async () => {
    await db.exec(`update profiles set display_name = 'Asha' where id = '${U(1)}'`);
    const rows = await as(4, "select display_name from profiles where id = '" + U(1) + "'");
    expect(rows[0]?.display_name).toBe("Asha");
    expect(await as(1, `select id from profiles where id = '${U(2)}'`)).toHaveLength(0);
  });
});

describe("rep login emails (0011)", () => {
  it("heads see login_email of reps in their scope; reps never see another rep's", async () => {
    await db.exec(`update profiles set login_email = 'rep1@example.com' where id = '${U(1)}'; update profiles set login_email = 'rep3@example.com' where id = '${U(3)}'`);
    expect((await as(4, `select login_email from profiles where id = '${U(1)}'`))[0]?.login_email).toBe("rep1@example.com");
    expect(await as(4, `select login_email from profiles where id = '${U(3)}'`)).toHaveLength(0);    // other team
    expect(await as(2, `select login_email from profiles where id = '${U(1)}'`)).toHaveLength(0);    // another rep
    expect((await as(1, `select login_email from profiles where id = '${U(1)}'`))[0]?.login_email).toBe("rep1@example.com"); // own
  });
  it("login emails are unique, ignoring case", async () => {
    await expect(db.exec(`update profiles set login_email = 'REP1@example.com' where id = '${U(2)}'`)).rejects.toThrow();
  });
});

describe("meeting place (0012)", () => {
  it("start_place follows meeting visibility and is length-capped", async () => {
    await db.exec(`update meetings set start_place = 'Andheri West, Mumbai' where id = '${M1}'`);
    expect((await as(1, `select start_place from meetings where id = '${M1}'`))[0]?.start_place).toBe("Andheri West, Mumbai");
    expect((await as(4, `select start_place from meetings where id = '${M1}'`))[0]?.start_place).toBe("Andheri West, Mumbai");
    expect(await as(3, `select start_place from meetings where id = '${M1}'`)).toHaveLength(0);   // another team's rep
    await expect(db.exec(`update meetings set start_place = '${"x".repeat(201)}' where id = '${M1}'`)).rejects.toThrow();
  });
});

describe("rep projects (0013)", () => {
  const P2 = "00000000-0000-0000-0000-0000000000c9";
  it("scopes visibility and lets only the sales head of the team manage it", async () => {
    await db.exec(`insert into projects (id, org_id, name) values ('${P2}','${ORG}','Second')`);
    expect(await as(1, "select project_id from rep_projects")).toHaveLength(1);
    expect((await as(4, "select 1 from rep_projects")).length).toBeGreaterThanOrEqual(2);
    await expect(as(1, `insert into rep_projects values ('${U(1)}','${P2}','${T1}')`)).rejects.toThrow();
    await as(4, `insert into rep_projects (rep_id, project_id, team_id) values ('${U(1)}','${P2}','${T1}')`);
    expect(await as(1, "select project_id from rep_projects")).toHaveLength(2);
    await expect(as(4, `insert into rep_projects (rep_id, project_id, team_id) values ('${U(3)}','${P2}','${T2}')`)).rejects.toThrow();
    await as(4, `delete from rep_projects where rep_id = '${U(1)}' and project_id = '${P2}'`);
    expect(await as(1, "select project_id from rep_projects")).toHaveLength(1);
  });
  it("create_project: heads only, copies the checklist, rejects duplicates", async () => {
    await expect(as(1, "select create_project('Rep Tries')")).rejects.toThrow();
    const r = await as(4, "select create_project('Tower Nine') as id");
    const id = r[0]!.id as string;
    expect(await as(4, `select 1 from checklists where project_id = '${id}' and active`)).toHaveLength(1);
    await expect(as(4, "select create_project('tower nine')")).rejects.toThrow();
  });
});

describe("meeting needs an assigned project (0014)", () => {
  const P3 = "00000000-0000-0000-0000-0000000000d3";
  it("rep can log only for assigned projects", async () => {
    await db.exec(`insert into projects (id, org_id, name) values ('${P3}','${ORG}','Unassigned')`);
    const ins = (p: string) => `insert into meetings (team_id, rep_id, client_id, project_id, type, consent_at) values ('${T1}','${U(1)}','00000000-0000-0000-0000-0000000001c1','${p}','office',now())`;
    await expect(as(1, ins(P3))).rejects.toThrow();
    await as(1, ins(PROJ));
  });
});
