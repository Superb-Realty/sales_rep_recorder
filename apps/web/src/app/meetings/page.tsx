import Link from "next/link";
import { isStatus, formatIst, matchesFilter, parseFilter, scoreTone, statusInfo, FILTERS } from "@/lib/view";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { signOut } from "../login/actions";

interface Row {
  id: string; type: string; status: string; started_at: string; failure_reason: string | null;
  client: { name: string } | null; project: { name: string } | null; rep: { display_name: string | null } | null;
  scores: { overall: number | string }[];
}
const TYPE: Record<string, string> = { site_visit: "Site visit", sample_flat: "Sample flat", office: "Office" };
const TAB: Record<string, string> = { all: "All", scored: "Scored", missing: "No audio", processing: "Processing", failed: "Failed" };

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const filter = parseFilter((await searchParams).f);
  const { db, userId } = await requireUser();

  // One parallel batch: role, meetings and the missing-audio view. RLS limits what each returns; reps are turned away below.
  const [{ data: prof }, { data, error }, { data: missing }] = await Promise.all([
    profileQuery(db, userId),
    db.from("meetings")
      .select("id,type,status,started_at,failure_reason,client:clients(name),project:projects(name),rep:profiles!rep_id(display_name),scores(overall)")
      .order("started_at", { ascending: false }).limit(300),
    db.from("missing_audio_meetings").select("id"),
  ]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <Shell name={me.name}><div className="card">This dashboard is for sales heads. Reps use the mobile app.</div></Shell>;
  const missingIds = new Set((missing ?? []).map((m) => m.id as string));
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => isStatus(r.status))
    .map((r) => ({ ...r, isMissing: missingIds.has(r.id) }))
    .filter((r) => matchesFilter(filter, r.status as never, r.isMissing));

  return (
    <Shell name={me.name}>
      {missingIds.size > 0 && (
        <div className="banner"><b>{missingIds.size}</b> meeting{missingIds.size === 1 ? "" : "s"} still ha{missingIds.size === 1 ? "s" : "ve"} no audio after 24 hours.{" "}
          <Link href="/meetings?f=missing">Show them</Link></div>
      )}
      <div className="row tabs" style={{ marginBottom: 14 }}>
        {FILTERS.map((f) => <Link key={f} href={f === "all" ? "/meetings" : `/meetings?f=${f}`} className={f === filter ? "on" : ""}>{TAB[f]}</Link>)}
      </div>
      {error && <p className="error">Could not load meetings: {error.message}</p>}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead><tr><th>When</th><th>Rep</th><th>Client</th><th>Project</th><th>Type</th><th>Status</th><th>Score</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const s = statusInfo(r.status as never, r.isMissing);
              const overall = r.scores[0] ? Number(r.scores[0].overall) : null;
              return (
                <tr key={r.id} className="link">
                  <td><Link href={`/meetings/${r.id}`}>{formatIst(r.started_at)}</Link></td>
                  <td>{r.rep?.display_name ?? "Rep"}</td><td>{r.client?.name ?? "-"}</td><td>{r.project?.name ?? "-"}</td>
                  <td>{TYPE[r.type] ?? r.type}</td>
                  <td><span className={`badge ${s.tone}`}>{s.label}</span></td>
                  <td>{overall === null ? <span className="muted">-</span> : <span className={`score ${scoreTone(overall)}`}>{Math.round(overall)}</span>}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={7} className="muted" style={{ padding: 24 }}>No meetings here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}

function Shell({ name, children }: { name: string | null; children: React.ReactNode }) {
  return (
    <div className="shell">
      <div className="top">
        <div><h1>Meetings</h1><span className="muted">Times in IST</span></div>
        <form action={signOut} className="row"><span className="muted">{name ?? "Signed in"}</span><button className="ghost">Sign out</button></form>
      </div>
      {children}
    </div>
  );
}
