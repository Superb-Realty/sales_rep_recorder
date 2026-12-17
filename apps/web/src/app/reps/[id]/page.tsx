import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Icon } from "@/components/icons";
import { NotForReps, Shell } from "@/components/Shell";
import { Alert, Avatar, Badge, BarRow, Card, Empty, Kpi, LocationLink, Segmented } from "@/components/ui";
import { fetchAssignments, fetchFacts, fetchProjects, fetchReps } from "@/lib/data";
import { areaAverages, formPairs, parseRange, RANGE_LABEL, RANGES, rangeStart, recordingState, summarize, trend, type Fact } from "@/lib/reports";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { formatIst, scoreTone, statusInfo } from "@/lib/view";
import { RepActions } from "./RepActions";
import { RepProjects } from "./RepProjects";

const TYPE: Record<string, string> = { site_visit: "Site visit", sample_flat: "Sample flat", office: "Office" };

export default async function RepReport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string }> }) {
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();
  const range = parseRange((await searchParams).range);
  const { db, userId } = await requireUser();
  const [{ data: prof }, reps, { facts, truncated, error }, projects, assignments] = await Promise.all([
    profileQuery(db, userId), fetchReps(db, id), fetchFacts(db, { since: rangeStart(range), repId: id }), fetchProjects(db), fetchAssignments(db, id),
  ]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <NotForReps name={me.name} />;
  const rep = reps[0];
  if (!rep) notFound();                                          // missing or outside this head's scope: same answer

  const s = summarize(facts), areas = areaAverages(facts), t = trend(facts);
  const canManage = me.role === "sales_head" || me.role === "admin";

  return (
    <Shell name={me.name} role={me.role} title={rep.name} subtitle={`${rep.active ? "Active" : "Inactive"} · ${rep.email ?? "no login email"} · ${RANGE_LABEL[range]}`}
      actions={<Segmented current={range} items={RANGES.map((r) => ({ key: r, label: RANGE_LABEL[r], href: `/reps/${id}?range=${r}` }))} />}>
      <Link href={`/reps?range=${range}`} className="crumb"><Icon name="arrow" size={15} />All reps</Link>
      {error && <Alert>Could not load meetings: {error}</Alert>}
      {truncated && <Alert tone="neutral">Showing the most recent 5,000 meetings only.</Alert>}

      <div className="kpis">
        <Kpi icon="calendar" label="Meetings" value={s.meetings} />
        <Kpi icon="mic" label="Audio submitted" value={s.submissionRate === null ? "-" : `${s.submissionRate}%`} hint={`${s.submitted} of ${s.meetings}`} tone={s.submissionRate !== null && s.submissionRate < 70 ? "bad" : "good"} />
        <Kpi icon="alert" label="No audio (24h+)" value={s.missing} tone={s.missing > 0 ? "bad" : "good"} />
        <Kpi icon="check" label="Analysed" value={s.scored} hint={s.processing ? `${s.processing} in progress` : undefined} />
        <Kpi icon="target" label="Average score" value={s.avgScore === null ? "-" : Math.round(s.avgScore)} tone={s.avgScore === null ? undefined : scoreTone(s.avgScore)} />
        <Kpi icon="shield" label="Compliance flags" value={s.compliance} tone={s.compliance > 0 ? "bad" : "good"} />
      </div>

      <div className="grid">
        <div className="stack">
          {(t.length > 1 || areas.length > 0) && (
            <div className={t.length > 1 && areas.length > 0 ? "two" : "stack"}>
              {t.length > 1 && (
                <Card title="Score trend">
                  <div className="trend" aria-label="Recent scores, oldest to newest">{t.map((p) => <i key={p.id} className={scoreTone(p.overall)} style={{ height: `${Math.max(4, p.overall)}%` }} title={`${Math.round(p.overall)} · ${formatIst(p.at)}`} />)}</div>
                  <span className="muted small">Last {t.length} analysed meetings, oldest to newest</span>
                </Card>
              )}
              {areas.length > 0 && (
                <Card title="Strengths and gaps">
                  {areas.map((a) => <BarRow key={a.id} label={a.label} value={a.avg} max={10} text={`${a.avg}/10`} tone={scoreTone(a.avg * 10)} />)}
                  <span className="muted small">Average of {s.scored} analysed meeting{s.scored === 1 ? "" : "s"}, weakest first</span>
                </Card>
              )}
            </div>
          )}

          <h2 style={{ fontSize: 17, margin: "6px 0 -6px" }}>Meetings</h2>
          {facts.length === 0 && <Card><Empty icon="calendar" title="No meetings in this period" /></Card>}
          <div>{facts.map((f) => <MeetingCard key={f.id} f={f} />)}</div>
        </div>
        <div className="stack">
          {canManage && <RepActions repId={id} name={rep.name} email={rep.email} active={rep.active} />}
          {canManage && <RepProjects repId={id} projects={projects} assigned={assignments.get(id) ?? []} />}
        </div>
      </div>
    </Shell>
  );
}

function MeetingCard({ f }: { f: Fact }) {
  const rec = recordingState(f), st = statusInfo(f.status, f.missing), form = formPairs(f.form);
  return (
    <div className="mcard">
      <div className="row between">
        <div className="person"><Avatar name={f.client ?? "Client"} size={38} /><span><b>{f.client ?? "Client"}</b><span className="muted small">{f.project ?? "-"} · {TYPE[f.type] ?? f.type} · {formatIst(f.startedAt)}</span></span></div>
        {f.score ? <span className={`scorepill ${scoreTone(f.score.overall)}`}>{Math.round(f.score.overall)}</span> : <Badge tone={st.tone}>{st.label}</Badge>}
      </div>
      <dl className="kv" style={{ marginTop: 14 }}>
        <dt>Recording</dt><dd><Badge tone={rec.tone}>{rec.label}</Badge></dd>
        <dt>Location</dt><dd><LocationLink lat={f.lat} lng={f.lng} place={f.place} /></dd>
        <dt>Form</dt><dd>{form.length ? form.map((p) => <span className="pill" key={p.label}><b>{p.label}:</b> {p.value}</span>) : <span className="muted">Not filled</span>}</dd>
      </dl>
      {f.score ? (
        <details style={{ marginTop: 14 }}>
          <summary>View analysis</summary>
          {f.score.summary && <p style={{ marginTop: 0 }}>{f.score.summary}</p>}
          {f.score.areas.map((a) => <BarRow key={a.id} label={a.label} value={a.score} max={10} text={`${a.score}/10`} tone={scoreTone(a.score * 10)} />)}
          {f.score.flags.filter((x) => x.kind === "compliance").map((x, i) => <div key={i} className="flag compliance"><div className="meta"><b>Compliance risk</b><span className="muted">{Math.floor(x.timestamp / 60)}:{String(Math.floor(x.timestamp % 60)).padStart(2, "0")}</span></div><div className="quote">“{x.quote}”</div></div>)}
          <p style={{ marginBottom: 0 }}><Link href={`/meetings/${f.id}`}>Open full scorecard with audio clips →</Link></p>
        </details>
      ) : f.submitted ? <p style={{ marginBottom: 0 }}><Link href={`/meetings/${f.id}`}>Open meeting →</Link></p> : null}
    </div>
  );
}
