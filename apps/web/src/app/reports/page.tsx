import Link from "next/link";
import { NotForReps, Shell } from "@/components/Shell";
import { Alert, Avatar, Badge, BarRow, Card, Donut, Empty, Kpi, Segmented } from "@/components/ui";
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
  const repName = new Map(reps.map((r) => [r.id, r.name]));
  const byProject = groupBy(facts, (f) => f.project), byType = groupBy(facts, (f) => TYPE[f.type] ?? f.type);

  return (
    <Shell name={me.name} role={me.role} title="Overall report" subtitle={`Team performance · ${RANGE_LABEL[range]}`}
      actions={<Segmented current={range} items={RANGES.map((r) => ({ key: r, label: RANGE_LABEL[r], href: `/reports?range=${r}` }))} />}>
      {error && <Alert>Could not load meetings: {error}</Alert>}
      {truncated && <Alert tone="neutral">Showing the most recent 5,000 meetings only. Pick a shorter range for exact numbers.</Alert>}

      <div className="kpis">
        <Kpi icon="calendar" label="Meetings" value={s.meetings} />
        <Kpi icon="mic" label="Audio submitted" value={s.submissionRate === null ? "-" : `${s.submissionRate}%`} hint={`${s.submitted} of ${s.meetings}`} tone={s.submissionRate !== null && s.submissionRate < 70 ? "bad" : "good"} />
        <Kpi icon="alert" label="No audio (24h+)" value={s.missing} tone={s.missing > 0 ? "bad" : "good"} />
        <Kpi icon="check" label="Analysed" value={s.scored} hint={`${s.processing} in progress, ${s.failed} failed`} />
        <Kpi icon="target" label="Average score" value={s.avgScore === null ? "-" : Math.round(s.avgScore)} tone={s.avgScore === null ? undefined : scoreTone(s.avgScore)} />
        <Kpi icon="shield" label="Compliance flags" value={s.compliance} tone={s.compliance > 0 ? "bad" : "good"} />
      </div>

      <div className="two">
        <Card title="Pipeline">
          <BarRow label="Logged" value={s.meetings} max={s.meetings} text={String(s.meetings)} />
          <BarRow label="Audio submitted" value={s.submitted} max={s.meetings} text={String(s.submitted)} />
          <BarRow label="Analysed" value={s.scored} max={s.meetings} text={String(s.scored)} tone="good" />
          <BarRow label="No audio (24h+)" value={s.missing} max={s.meetings} text={String(s.missing)} tone="bad" />
          <BarRow label="Failed" value={s.failed} max={s.meetings} text={String(s.failed)} tone="bad" />
        </Card>
        <Card title="Score distribution">
          <Donut parts={buckets.map((b) => ({ label: b.label, value: b.count, tone: b.tone }))} total={buckets.reduce((n, b) => n + b.count, 0)} centre="analysed" />
        </Card>
      </div>

      <div style={{ marginTop: 18 }}>
        <Card title="Rep comparison" action={<span className="muted small">Ranked by average score</span>} flush>
          {rows.length === 0 ? <Empty icon="users" title="No meetings in this period" /> : (
            <div className="tbl-wrap"><table>
              <thead><tr><th>Rep</th><th>Meetings</th><th>Audio submitted</th><th>No audio</th><th>Analysed</th><th>Avg score</th><th>Compliance</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.rep.id} className="link">
                    <td><Link className="cell" href={`/reps/${r.rep.id}?range=${range}`}><span className="person"><Avatar name={r.rep.name} size={30} />{r.rep.name}</span></Link></td>
                    <td className="num">{r.meetings}</td><td className="num">{r.submissionRate}%</td>
                    <td>{r.missing > 0 ? <Badge tone="bad">{r.missing}</Badge> : <span className="muted">0</span>}</td><td className="num">{r.scored}</td>
                    <td>{r.avgScore === null ? <span className="muted">-</span> : <span className={`scorepill ${scoreTone(r.avgScore)}`}>{Math.round(r.avgScore)}</span>}</td>
                    <td>{r.compliance > 0 ? <Badge tone="bad">{r.compliance}</Badge> : <span className="muted">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </Card>
      </div>

      <div className="two" style={{ marginTop: 18 }}>
        <Card title="Where the team is weakest" action={<span className="muted small">Weakest first</span>}>
          {areas.length === 0 && <Empty icon="chart" title="No analysed meetings yet" />}
          {areas.map((a) => <BarRow key={a.id} label={a.label} value={a.avg} max={10} text={`${a.avg}/10`} tone={scoreTone(a.avg * 10)} />)}
          {areas.length > 0 && <span className="muted small">Average checklist score across the team. A good place to focus coaching.</span>}
        </Card>
        <Card title="By project and meeting type" action={<span className="muted small">Meetings · avg score</span>}>
          {[...byProject.map((g) => ({ ...g, key: g.key })), ...byType.map((g) => ({ ...g, key: g.key }))].map((g, i) => (
            <BarRow key={`${i}-${g.key}`} label={g.key} value={g.meetings} max={s.meetings} text={`${g.meetings}${g.avgScore !== null ? ` · ${Math.round(g.avgScore)}` : ""}`} />
          ))}
        </Card>
      </div>

      <div style={{ marginTop: 18 }}>
        <Card title="Recent compliance flags">
          {flags.length === 0 && <Empty icon="shield" title="No compliance flags">Nothing risky was flagged in this period.</Empty>}
          {flags.map((f, i) => (
            <div className="flag compliance" key={i}>
              <div className="meta"><b>{repName.get(f.repId) ?? "Rep"}</b><span className="muted">{f.client ?? "Client"} · {formatIst(f.startedAt)} · {formatClock(f.timestamp)}</span><Link href={`/meetings/${f.meetingId}`}>Open meeting</Link></div>
              <div className="quote">“{f.quote}”</div><div className="note">{f.note}</div>
            </div>
          ))}
        </Card>
      </div>
    </Shell>
  );
}
