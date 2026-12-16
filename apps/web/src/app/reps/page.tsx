import Link from "next/link";
import { NotForReps, Shell } from "@/components/Shell";
import { Badge } from "@/components/ui";
import { fetchFacts, fetchReps } from "@/lib/data";
import { byRep, parseRange, RANGE_LABEL, RANGES, rangeStart } from "@/lib/reports";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { formatIst, scoreTone } from "@/lib/view";
import { AddRepForm } from "./AddRepForm";

export default async function RepsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const range = parseRange((await searchParams).range);
  const { db, userId } = await requireUser();
  const [{ data: prof }, reps, { facts, truncated, error }] = await Promise.all([
    profileQuery(db, userId), fetchReps(db), fetchFacts(db, { since: rangeStart(range) }),
  ]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <NotForReps name={me.name} />;
  const rows = byRep(facts, reps);
  const canManage = me.role === "sales_head" || me.role === "admin";

  return (
    <Shell name={me.name} title="Reps" subtitle={`${reps.length} rep${reps.length === 1 ? "" : "s"} · ${RANGE_LABEL[range]}`}>
      {canManage && <AddRepForm />}
      <div className="row tabs">{RANGES.map((r) => <a key={r} href={`/reps?range=${r}`} className={r === range ? "on" : ""}>{RANGE_LABEL[r]}</a>)}</div>
      {error && <p className="error">Could not load meetings: {error}</p>}
      {truncated && <p className="muted">Showing the most recent 5,000 meetings only. Pick a shorter range for exact numbers.</p>}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead><tr><th>Rep</th><th>Meetings</th><th>Audio submitted</th><th>No audio</th><th>Analysed</th><th>Avg score</th><th>Compliance flags</th><th>Last meeting</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rep.id} className="link">
                <td><Link href={`/reps/${r.rep.id}?range=${range}`}><b>{r.rep.name}</b></Link>{!r.rep.active && <> <Badge tone="neutral">Inactive</Badge></>}
                  {r.rep.email && <div className="muted small">{r.rep.email}</div>}</td>
                <td>{r.meetings}</td>
                <td>{r.submissionRate === null ? <span className="muted">-</span> : `${r.submitted} (${r.submissionRate}%)`}</td>
                <td>{r.missing > 0 ? <Badge tone="bad">{r.missing}</Badge> : <span className="muted">0</span>}</td>
                <td>{r.scored}</td>
                <td>{r.avgScore === null ? <span className="muted">-</span> : <span className={`score ${scoreTone(r.avgScore)}`}>{Math.round(r.avgScore)}</span>}</td>
                <td>{r.compliance > 0 ? <Badge tone="bad">{r.compliance}</Badge> : <span className="muted">0</span>}</td>
                <td>{r.lastMeetingAt ? formatIst(r.lastMeetingAt) : <span className="muted">No meetings</span>}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="muted" style={{ padding: 24 }}>No reps yet. Add the first one above.</td></tr>}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
