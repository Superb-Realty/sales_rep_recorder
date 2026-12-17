"use client";
import { useActionState, useState } from "react";
import { Icon } from "@/components/icons";
import { Card } from "@/components/ui";
import { createRep } from "./actions";

export function Credentials({ email, password, name }: { email: string; password: string; name?: string }) {
  const [copied, setCopied] = useState(false);
  const text = `Login for the Sales Recorder app\nEmail: ${email}\nPassword: ${password}`;
  return (
    <div className="cred" role="status">
      <div className="row between"><b><Icon name="key" size={15} /> {name ? `Login for ${name}` : "New password"}</b>
        <button type="button" className="ghost" onClick={() => { void navigator.clipboard.writeText(text).then(() => setCopied(true)); }}><Icon name="copy" size={14} />{copied ? "Copied" : "Copy both"}</button></div>
      <p style={{ margin: "10px 0 4px" }}>Email: <code>{email}</code></p>
      <p style={{ margin: "0 0 8px" }}>Password: <code>{password}</code></p>
      <span className="muted small">Shown only once. Share it with the rep and ask them to keep it private.</span>
    </div>
  );
}

export function AddRepForm({ projects }: { projects: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createRep, undefined);
  return (
    <Card title="Add a rep" className="add-rep">
      <form action={action} className="inline">
        <label>Name<input name="name" required minLength={2} maxLength={80} placeholder="Asha Rao" /></label>
        <label>Login email<input name="email" type="email" required placeholder="asha@company.com" /></label>
        <label>Password <span className="muted small">(blank = auto-generate)</span><input name="password" type="text" minLength={8} maxLength={72} autoComplete="off" /></label>
        <button disabled={pending}><Icon name="plus" size={16} />{pending ? "Creating…" : "Create login"}</button>
        <fieldset className="projpick">
          <legend>Projects this rep can log meetings for</legend>
          {projects.length === 0 ? <span className="muted small">No projects yet. Add one on the Projects page first.</span> :
            projects.map((p) => <label key={p.id} className="check"><input type="checkbox" name="project" value={p.id} defaultChecked />{p.name}</label>)}
        </fieldset>
      </form>
      {state?.warning && <p className="error" role="alert" style={{ marginBottom: 0 }}>{state.warning}</p>}
      {state?.error && <p className="error" role="alert" style={{ marginBottom: 0 }}>{state.error}</p>}
      {state?.created && <div style={{ marginTop: 14 }}><Credentials {...state.created} /></div>}
    </Card>
  );
}
