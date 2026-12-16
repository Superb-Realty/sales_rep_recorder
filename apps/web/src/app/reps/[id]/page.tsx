import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { NotForReps, Shell } from "@/components/Shell";
import { Badge, BarRow, Kpi } from "@/components/ui";
import { fetchFacts, fetchReps } from "@/lib/data";
import { areaAverages, formatCoords, formPairs, mapsLink, parseRange, RANGE_LABEL, RANGES, rangeStart, recordingState, summarize, trend, type Fact } from "@/lib/reports";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { formatIst, scoreTone, statusInfo } from "@/lib/view";
import { RepActions } from "./RepActions";

const TYPE: Record<string, string> = { site_visit: "Site visit", sample_flat: "Sample flat", office: "Office" };

export default async function RepReport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string }> }) {
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();
  const range = parseRange((await searchParams).range);
  const { db, userId } = await requireUser();
  const [{ data: prof }, reps, { facts, truncated, error }] = await Promise.all([
    profileQuery(db, userId), fetchReps(db, id), fetchFacts(db, { since: rangeStart(range), repId: id }),
  ]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <NotForReps name={me.name} />;
  const rep = reps[0];
  if (!rep) notFound();                                          // missing or outside this head's scope: same answer

  const s = summarize(facts), areas = areaAverages(facts), t = trend(facts);
  const canManage = me.role === "sales_head" || me.role === "admin";

  return (
    <Shell name={me.name} title={rep.name} subtitle={`${rep.active ? "Active" : "Inactive"} · ${RANGE_LABEL[range]}`}>
      <p><Link href={`/reps?range=${range}`}>← All reps</Link></p>
      <div className="row tabs">{RANGES.map((r) => <a key={r} href={`/reps/${id}?range=${r}`} className={r === range ? "on" : ""}>{RANGE_LABEL[r]}</a>)}</div>
      {error && <p className="error">Could not load meetings: {error}</p>}
      {truncated && <p className="muted">Showing the most recent 5,000 meetings only.</p>}

      <div className="kpis" style={{ marginBottom: 16 }}>
        <Kpi label="Meetings" value={s.meetings} />
        <Kpi label="Audio submitted" value={s.submissionRate === null ? "-" : `${s.submissionRate}%`} hint={`${s.submitted} of ${s.meetings}`} tone={s.submissionRate !== null && s.submissionRate < 70 ? "low" : undefined} />
        <Kpi label="No audio (24h+)" value={s.missing} tone={s.missing > 0 ? "bad" : undefined} />
        <Kpi label="Analysed" value={s.scored} hint={s.processing ? `${s.processing} in progress` : undefined} />
        <Kpi label="Average score" value={s.avgScore === null ? "-" : Math.round(s.avgScore)} tone={s.avgScore === null ? undefined : scoreTone(s.avgScore)} />
        <Kpi label="Compliance flags" value={s.compliance} tone={s.compliance > 0 ? "bad" : undefined} />
      </div>

      <div className="grid">
        <div className="stack">
          {t.length > 1 && (
            <div className="card"><h2>Score trend</h2>
              <div className="trend" aria-label="Recent scores, oldest to newest">{t.map((p) => <i key={p.id} className={scoreTone(p.overall)} style={{ height: `${Math.max(3, p.overall)}%` }} title={`${Math.round(p.overall)} · ${formatIst(p.at)}`} />)}</div>
              <span className="muted small">Last {t.length} analysed meetings, oldest to newest</span></div>
          )}
          {areas.length > 0 && (
            <div className="card"><h2>Checklist strengths and gaps</h2>
              {areas.map((a) => <BarRow key={a.id} label={a.label} value={a.avg} max={10} text={`${a.avg}/10`} tone={scoreTone(a.avg * 10)} />)}
              <span className="muted small">Average across {s.scored} analysed meeting{s.scored === 1 ? "" : "s"}. Weakest first.</span></div>
          )}

          <h2 style={{ margin: "8px 0 0" }}>Meetings</h2>
          {facts.length === 0 && <div className="card muted">No meetings in this period.</div>}
          {facts.map((f) => <MeetingCard key={f.id} f={f} />)}
        </div>
        <div className="stack">
          {canManage && <RepActions repId={id} name={rep.name} email={rep.email} active={rep.active} />}
        </div>
      </div>
    </Shell>
  );
}

function MeetingCard({ f }: { f: Fact }) {
  const rec = recordingState(f), st = statusInfo(f.status, f.missing), link = mapsLink(f.lat, f.lng), form = formPairs(f.form);
  return (
    <div className="mcard">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div><b>{f.client ?? "Client"}</b> <span className="muted">· {f.project ?? "-"} · {TYPE[f.type] ?? f.type} · {formatIst(f.startedAt)}</span></div>
        {f.score ? <span className={`score ${scoreTone(f.score.overall)}`}>{Math.round(f.score.overall)}/100</span> : <Badge tone={st.tone}>{st.label}</Badge>}
      </div>
      <dl className="kv" style={{ marginTop: 10 }}>
        <dt>Recording</dt><dd><Badge tone={rec.tone}>{rec.label}</Badge></dd>
        <dt>Location</dt><dd>{link && f.lat !== null && f.lng !== null ? <a href={link} target="_blank" rel="noopener noreferrer">{formatCoords(f.lat, f.lng)} (open in Maps)</a> : <span className="muted">Not captured</span>}</dd>
        <dt>Form</dt><dd>{form.length ? form.map((p) => <span className="pill" key={p.label}><b>{p.label}:</b> {p.value}</span>) : <span className="muted">Not filled</span>}</dd>
      </dl>
      {f.score ? (
        <details style={{ marginTop: 10 }}>
          <summary>Analysis</summary>
          {f.score.summary && <p>{f.score.summary}</p>}
          {f.score.areas.map((a) => <BarRow key={a.id} label={a.label} value={a.score} max={10} text={`${a.score}/10`} tone={scoreTone(a.score * 10)} />)}
          {f.score.flags.filter((x) => x.kind === "compliance").map((x, i) => <p key={i} className="error">Compliance risk: “{x.quote}” <span className="muted">({Math.floor(x.timestamp / 60)}:{String(Math.floor(x.timestamp % 60)).padStart(2, "0")})</span></p>)}
          <Link href={`/meetings/${f.id}`}>Open full scorecard with audio clips →</Link>
        </details>
      ) : f.submitted ? <p style={{ marginBottom: 0 }}><Link href={`/meetings/${f.id}`}>Open meeting →</Link></p> : null}
    </div>
  );
}
