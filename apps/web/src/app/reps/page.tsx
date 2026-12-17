import Link from "next/link";
import { NotForReps, Shell } from "@/components/Shell";
import { Alert, Avatar, Badge, Card, Empty, Segmented } from "@/components/ui";
import { fetchFacts, fetchProjects, fetchReps } from "@/lib/data";
import { byRep, parseRange, RANGE_LABEL, RANGES, rangeStart } from "@/lib/reports";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { formatIst, scoreTone } from "@/lib/view";
import { AddRepForm } from "./AddRepForm";

export default async function RepsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const range = parseRange((await searchParams).range);
  const { db, userId } = await requireUser();
  const [{ data: prof }, reps, { facts, truncated, error }, projects] = await Promise.all([
    profileQuery(db, userId), fetchReps(db), fetchFacts(db, { since: rangeStart(range) }), fetchProjects(db),
  ]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <NotForReps name={me.name} />;
  const rows = byRep(facts, reps);
  const canManage = me.role === "sales_head" || me.role === "admin";

  return (
    <Shell name={me.name} role={me.role} title="Reps" subtitle={`${reps.length} rep${reps.length === 1 ? "" : "s"} · ${RANGE_LABEL[range]}`}
      actions={<Segmented current={range} items={RANGES.map((r) => ({ key: r, label: RANGE_LABEL[r], href: `/reps?range=${r}` }))} />}>
      {canManage && <div style={{ marginBottom: 18 }}><AddRepForm projects={projects} /></div>}
      {error && <Alert>Could not load meetings: {error}</Alert>}
      {truncated && <Alert tone="neutral">Showing the most recent 5,000 meetings only. Pick a shorter range for exact numbers.</Alert>}
      <Card flush>
        {rows.length === 0 ? <Empty icon="users" title="No reps yet">Add the first rep above and share the login with them.</Empty> : (
          <div className="tbl-wrap"><table>
            <thead><tr><th>Rep</th><th>Meetings</th><th>Audio submitted</th><th>No audio</th><th>Analysed</th><th>Avg score</th><th>Compliance</th><th>Last meeting</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.rep.id} className="link">
                  <td><Link className="cell" href={`/reps/${r.rep.id}?range=${range}`}><span className="person"><Avatar name={r.rep.name} />
                    <span><b>{r.rep.name}</b>{r.rep.email && <span className="muted small">{r.rep.email}</span>}</span></span></Link>{!r.rep.active && <Badge tone="neutral">Inactive</Badge>}</td>
                  <td className="num">{r.meetings}</td>
                  <td className="num">{r.submissionRate === null ? <span className="muted">-</span> : <>{r.submitted} <span className="muted">({r.submissionRate}%)</span></>}</td>
                  <td>{r.missing > 0 ? <Badge tone="bad">{r.missing}</Badge> : <span className="muted">0</span>}</td>
                  <td className="num">{r.scored}</td>
                  <td>{r.avgScore === null ? <span className="muted">-</span> : <span className={`scorepill ${scoreTone(r.avgScore)}`}>{Math.round(r.avgScore)}</span>}</td>
                  <td>{r.compliance > 0 ? <Badge tone="bad">{r.compliance}</Badge> : <span className="muted">0</span>}</td>
                  <td className="muted">{r.lastMeetingAt ? formatIst(r.lastMeetingAt) : "No meetings"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Card>
    </Shell>
  );
}
