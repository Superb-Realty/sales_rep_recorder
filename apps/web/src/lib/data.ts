import type { Db } from "./session";
import { toFact, type Fact, type RepInfo } from "./reports";

const PAGE = 1000;           // Supabase returns at most 1000 rows per request
const MAX_PAGES = 5;

const MEETING_COLUMNS = "id,rep_id,status,started_at,type,start_lat,start_lng,start_place,client_form,client:clients(name),project:projects(name),scores(overall,summary,areas,flags)";

/** Meetings visible to the signed-in head (RLS) as report facts. Pages through results; `truncated` is true if the cap was hit. */
export async function fetchFacts(db: Db, opts: { since: Date | null; repId?: string }): Promise<{ facts: Fact[]; truncated: boolean; error: string | null }> {
  const facts: Fact[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    let q = db.from("meetings").select(MEETING_COLUMNS).order("started_at", { ascending: false }).order("id").range(page * PAGE, page * PAGE + PAGE - 1);
    if (opts.since) q = q.gte("started_at", opts.since.toISOString());
    if (opts.repId) q = q.eq("rep_id", opts.repId);
    const { data, error } = await q;
    if (error) return { facts, truncated: false, error: error.message };
    for (const r of data ?? []) { const f = toFact(r); if (f) facts.push(f); }
    if ((data?.length ?? 0) < PAGE) return { facts, truncated: false, error: null };
  }
  return { facts, truncated: true, error: null };
}

export async function fetchReps(db: Db, repId?: string): Promise<RepInfo[]> {
  let q = db.from("profiles").select("id,display_name,login_email,active").eq("role", "rep");
  if (repId) q = q.eq("id", repId);
  const { data } = await q;
  return (data ?? []).map((p) => ({ id: p.id as string, name: (p.display_name as string | null) ?? "Unnamed rep", email: (p.login_email as string | null) ?? null, active: Boolean(p.active) }));
}

export interface ProjectInfo { id: string; name: string }
export async function fetchProjects(db: Db): Promise<ProjectInfo[]> {
  const { data } = await db.from("projects").select("id,name").order("name");
  return (data ?? []).map((p) => ({ id: p.id as string, name: p.name as string }));
}
/** rep id -> project ids, for the reps this head can see. */
export async function fetchAssignments(db: Db, repId?: string): Promise<Map<string, string[]>> {
  let q = db.from("rep_projects").select("rep_id,project_id");
  if (repId) q = q.eq("rep_id", repId);
  const { data } = await q;
  const m = new Map<string, string[]>();
  for (const r of data ?? []) { const k = r.rep_id as string; m.set(k, [...(m.get(k) ?? []), r.project_id as string]); }
  return m;
}
