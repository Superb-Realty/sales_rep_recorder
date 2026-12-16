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
    create role authenticated; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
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
