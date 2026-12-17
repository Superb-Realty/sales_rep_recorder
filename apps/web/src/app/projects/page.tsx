import Link from "next/link";
import { NotForReps, Shell } from "@/components/Shell";
import { Card, Empty } from "@/components/ui";
import { fetchAssignments, fetchProjects, fetchReps } from "@/lib/data";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { AddProjectForm } from "./AddProjectForm";

export default async function ProjectsPage() {
  const { db, userId } = await requireUser();
  const [{ data: prof }, projects, reps, assignments] = await Promise.all([profileQuery(db, userId), fetchProjects(db), fetchReps(db), fetchAssignments(db)]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <NotForReps name={me.name} />;
  const canManage = me.role === "sales_head" || me.role === "admin";
  const repById = new Map(reps.map((r) => [r.id, r]));
  const repsOf = (pid: string) => [...assignments.entries()].filter(([, ps]) => ps.includes(pid)).map(([rid]) => repById.get(rid)).filter((r) => r !== undefined);

  return (
    <Shell name={me.name} role={me.role} title="Projects" subtitle={`${projects.length} project${projects.length === 1 ? "" : "s"}`}>
      {canManage && <div style={{ marginBottom: 18 }}><AddProjectForm /></div>}
      <Card flush>
        {projects.length === 0 ? <Empty icon="building" title="No projects yet">Add the first project above, then assign it to your reps.</Empty> : (
          <div className="tbl-wrap"><table>
            <thead><tr><th>Project</th><th>Reps assigned</th></tr></thead>
            <tbody>{projects.map((p) => {
              const rs = repsOf(p.id);
              return <tr key={p.id}><td><b>{p.name}</b></td>
                <td>{rs.length === 0 ? <span className="muted">No reps yet</span> : rs.map((r, i) => <span key={r.id}>{i > 0 && ", "}<Link href={`/reps/${r.id}`}>{r.name}</Link></span>)}</td></tr>;
            })}</tbody>
          </table></div>
        )}
      </Card>
      {canManage && <p className="muted small" style={{ marginTop: 12 }}>To change which projects a rep can use, open the rep from the Reps page.</p>}
    </Shell>
  );
}
