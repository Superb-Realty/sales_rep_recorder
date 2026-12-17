"use client";
import { useState, useTransition } from "react";
import { Card } from "@/components/ui";
import { setRepProjects } from "../actions";

export function RepProjects({ repId, projects, assigned }: { repId: string; projects: { id: string; name: string }[]; assigned: string[] }) {
  const [sel, setSel] = useState<Set<string>>(new Set(assigned));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const toggle = (id: string) => { setMsg(null); setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };
  const save = () => start(async () => { const r = await setRepProjects(repId, [...sel]); setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: "Saved. The rep sees this list the next time the app loads." }); });
  return (
    <Card title="Projects">
      <p className="muted" style={{ marginTop: 0 }}>The rep can log meetings only for the projects ticked here.</p>
      {projects.length === 0 ? <p className="muted">No projects yet. Add one on the Projects page.</p> : (
        <div className="projpick plain">{projects.map((p) => <label key={p.id} className="check"><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} />{p.name}</label>)}</div>
      )}
      {sel.size === 0 && projects.length > 0 && <p className="error" style={{ marginBottom: 0 }}>No project ticked: this rep will not be able to log a meeting.</p>}
      <div className="row" style={{ marginTop: 12 }}><button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save projects"}</button></div>
      {msg && <p className={msg.ok ? "muted" : "error"} role="status">{msg.text}</p>}
    </Card>
  );
}
