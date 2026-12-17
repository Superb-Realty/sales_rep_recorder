import Link from "next/link";
import { Shell, NotForReps } from "@/components/Shell";
import { Icon } from "@/components/icons";
import { Alert, Avatar, Badge, Card, Empty, Kpi, LocationLink, Segmented } from "@/components/ui";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { isStatus, formatIst, matchesFilter, parseFilter, scoreTone, statusInfo, FILTERS } from "@/lib/view";

interface Row {
  id: string; type: string; status: string; started_at: string; failure_reason: string | null; start_lat: number | null; start_lng: number | null; start_place: string | null;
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
      .select("id,type,status,started_at,failure_reason,start_lat,start_lng,start_place,client:clients(name),project:projects(name),rep:profiles!rep_id(display_name),scores(overall)")
      .order("started_at", { ascending: false }).limit(300),
    db.from("missing_audio_meetings").select("id"),
  ]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <NotForReps name={me.name} />;

  const missingIds = new Set((missing ?? []).map((m) => m.id as string));
  const all = ((data ?? []) as unknown as Row[]).filter((r) => isStatus(r.status)).map((r) => ({ ...r, isMissing: missingIds.has(r.id) }));
  const rows = all.filter((r) => matchesFilter(filter, r.status as never, r.isMissing));
  const scored = all.filter((r) => r.scores[0]);
  const avg = scored.length ? scored.reduce((s, r) => s + Number(r.scores[0]!.overall), 0) / scored.length : null;

  return (
    <Shell name={me.name} role={me.role} title="Meetings" subtitle="Every logged client meeting, newest first. Times in IST."
      actions={<Segmented current={filter} items={FILTERS.map((f) => ({ key: f, label: TAB[f]!, href: f === "all" ? "/meetings" : `/meetings?f=${f}` }))} />}>
      <div className="kpis">
        <Kpi icon="calendar" label="Meetings" value={all.length} />
        <Kpi icon="target" label="Analysed" value={scored.length} hint={`${all.filter((r) => matchesFilter("processing", r.status as never, false)).length} in progress`} tone="good" />
        <Kpi icon="trend" label="Average score" value={avg === null ? "-" : Math.round(avg)} tone={avg === null ? undefined : scoreTone(avg)} />
        <Kpi icon="alert" label="No audio (24h+)" value={missingIds.size} tone={missingIds.size ? "bad" : "good"} />
      </div>
      {missingIds.size > 0 && filter !== "missing" && (
        <Alert><b>{missingIds.size}</b> meeting{missingIds.size === 1 ? " has" : "s have"} no recording after 24 hours. <Link href="/meetings?f=missing">Review {missingIds.size === 1 ? "it" : "them"}</Link></Alert>
      )}
      {error && <Alert>Could not load meetings: {error.message}</Alert>}
      <Card flush className="p0">
        {rows.length === 0 ? <Empty icon="calendar" title="No meetings here yet">Meetings your reps log will show up here.</Empty> : (
          <div className="tbl-wrap"><table>
            <thead><tr><th>When</th><th>Rep</th><th>Client</th><th>Project</th><th>Location</th><th>Status</th><th>Score</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const s = statusInfo(r.status as never, r.isMissing);
                const overall = r.scores[0] ? Number(r.scores[0].overall) : null;
                const rep = r.rep?.display_name ?? "Rep";
                return (
                  <tr key={r.id} className="link">
                    <td><Link className="cell" href={`/meetings/${r.id}`}>{formatIst(r.started_at)}</Link></td>
                    <td><span className="person"><Avatar name={rep} size={28} />{rep}</span></td>
                    <td>{r.client?.name ?? "-"}</td><td>{r.project?.name ?? "-"}<div className="muted small">{TYPE[r.type] ?? r.type}</div></td>
                    <td><LocationLink lat={r.start_lat} lng={r.start_lng} place={r.start_place} compact /></td>
                    <td><Badge tone={s.tone}>{s.label}</Badge></td>
                    <td>{overall === null ? <span className="muted">-</span> : <span className={`scorepill ${scoreTone(overall)}`}>{Math.round(overall)}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </Card>
      <p className="muted small" style={{ marginTop: 12 }}><Icon name="clock" size={13} /> Showing up to 300 recent meetings.</p>
    </Shell>
  );
}
