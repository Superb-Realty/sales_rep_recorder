import Link from "next/link";
import { NotForReps, Shell } from "@/components/Shell";
import { Badge, BarRow, Kpi } from "@/components/ui";
import { fetchFacts, fetchReps } from "@/lib/data";
import { areaAverages, byRep, complianceFlags, groupBy, parseRange, RANGE_LABEL, RANGES, rangeStart, scoreBuckets, summarize } from "@/lib/reports";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { formatClock, formatIst, scoreTone } from "@/lib/view";

const TYPE: Record<string, string> = { site_visit: "Site visit", sample_flat: "Sample flat", office: "Office" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const range = parseRange((await searchParams).range);
  const { db, userId } = await requireUser();
  const [{ data: prof }, reps, { facts, truncated, error }] = await Promise.all([
    profileQuery(db, userId), fetchReps(db), fetchFacts(db, { since: rangeStart(range) }),
  ]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <NotForReps name={me.name} />;

  const s = summarize(facts), rows = byRep(facts, reps).filter((r) => r.meetings > 0).sort((a, b) => (b.avgScore ?? -1) - (a.avgScore ?? -1));
  const areas = areaAverages(facts), buckets = scoreBuckets(facts), flags = complianceFlags(facts).slice(0, 10);
  const maxBucket = Math.max(1, ...buckets.map((b) => b.count));
  const repName = new Map(reps.map((r) => [r.id, r.name]));
  const byProject = groupBy(facts, (f) => f.project), byType = groupBy(facts, (f) => TYPE[f.type] ?? f.type);

  return (
    <Shell name={me.name} title="Overall report" subtitle={RANGE_LABEL[range]}>
      <div className="row tabs">{RANGES.map((r) => <a key={r} href={`/reports?range=${r}`} className={r === range ? "on" : ""}>{RANGE_LABEL[r]}</a>)}</div>
      {error && <p className="error">Could not load meetings: {error}</p>}
      {truncated && <p className="muted">Showing the most recent 5,000 meetings only. Pick a shorter range for exact numbers.</p>}

      <div className="kpis" style={{ marginBottom: 16 }}>
        <Kpi label="Meetings" value={s.meetings} />
        <Kpi label="Audio submitted" value={s.submissionRate === null ? "-" : `${s.submissionRate}%`} hint={`${s.submitted} of ${s.meetings}`} tone={s.submissionRate !== null && s.submissionRate < 70 ? "low" : undefined} />
        <Kpi label="No audio (24h+)" value={s.missing} tone={s.missing > 0 ? "bad" : undefined} />
        <Kpi label="Analysed" value={s.scored} hint={`${s.processing} in progress, ${s.failed} failed`} />
        <Kpi label="Average score" value={s.avgScore === null ? "-" : Math.round(s.avgScore)} tone={s.avgScore === null ? undefined : scoreTone(s.avgScore)} />
        <Kpi label="Compliance flags" value={s.compliance} tone={s.compliance > 0 ? "bad" : undefined} />
      </div>

      <div className="two">
        <div className="card"><h2>Pipeline</h2>
          <BarRow label="Logged" value={s.meetings} max={s.meetings} text={String(s.meetings)} />
          <BarRow label="Audio submitted" value={s.submitted} max={s.meetings} text={String(s.submitted)} />
          <BarRow label="Analysed" value={s.scored} max={s.meetings} text={String(s.scored)} tone="good" />
          <BarRow label="No audio (24h+)" value={s.missing} max={s.meetings} text={String(s.missing)} tone="bad" />
          <BarRow label="Failed" value={s.failed} max={s.meetings} text={String(s.failed)} tone="bad" />
        </div>
        <div className="card"><h2>Score distribution</h2>
          {buckets.map((b) => <BarRow key={b.label} label={b.label} value={b.count} max={maxBucket} text={String(b.count)} tone={b.tone} />)}
          <span className="muted small">Analysed meetings only</span></div>
      </div>

      <div className="card" style={{ marginTop: 16, padding: 0, overflowX: "auto" }}>
        <h2 style={{ padding: "16px 16px 0" }}>Rep comparison</h2>
        <table>
          <thead><tr><th>Rep</th><th>Meetings</th><th>Audio submitted</th><th>No audio</th><th>Analysed</th><th>Avg score</th><th>Compliance</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rep.id} className="link">
                <td><Link href={`/reps/${r.rep.id}?range=${range}`}>{r.rep.name}</Link></td><td>{r.meetings}</td>
                <td>{r.submissionRate}%</td><td>{r.missing > 0 ? <Badge tone="bad">{r.missing}</Badge> : "0"}</td><td>{r.scored}</td>
                <td>{r.avgScore === null ? <span className="muted">-</span> : <span className={`score ${scoreTone(r.avgScore)}`}>{Math.round(r.avgScore)}</span>}</td>
                <td>{r.compliance > 0 ? <Badge tone="bad">{r.compliance}</Badge> : "0"}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="muted" style={{ padding: 24 }}>No meetings in this period.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="two" style={{ marginTop: 16 }}>
        <div className="card"><h2>Where the team is weakest</h2>
          {areas.length === 0 && <span className="muted">No analysed meetings yet.</span>}
          {areas.map((a) => <BarRow key={a.id} label={a.label} value={a.avg} max={10} text={`${a.avg}/10`} tone={scoreTone(a.avg * 10)} />)}
          {areas.length > 0 && <span className="muted small">Average checklist score across the team. Weakest first: a good place to focus coaching.</span>}</div>
        <div className="card"><h2>By project and meeting type</h2>
          {[...byProject.map((g) => ({ ...g, key: `Project: ${g.key}` })), ...byType.map((g) => ({ ...g, key: `Type: ${g.key}` }))].map((g) => (
            <BarRow key={g.key} label={g.key} value={g.meetings} max={s.meetings} text={`${g.meetings}${g.avgScore !== null ? ` · ${Math.round(g.avgScore)}` : ""}`} />
          ))}
          <span className="muted small">Meetings, then average score where analysed</span></div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Recent compliance flags</h2>
        {flags.length === 0 && <span className="muted">None in this period.</span>}
        {flags.map((f, i) => (
          <div className="flag compliance" key={i}>
            <div className="row"><b>{repName.get(f.repId) ?? "Rep"}</b><span className="muted">{f.client ?? "Client"} · {formatIst(f.startedAt)} · {formatClock(f.timestamp)}</span>
              <Link href={`/meetings/${f.meetingId}`}>Open</Link></div>
            <div className="quote">“{f.quote}”</div><div>{f.note}</div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
