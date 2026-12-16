"use client";
import { useActionState, useState } from "react";
import { createRep } from "./actions";

export function Credentials({ email, password, name }: { email: string; password: string; name?: string }) {
  const [copied, setCopied] = useState(false);
  const text = `Login for the Sales Recorder app\nEmail: ${email}\nPassword: ${password}`;
  return (
    <div className="cred" role="status">
      <b>{name ? `Login for ${name}` : "New password"}</b> <span className="muted">Shown only once. Share it with the rep and ask them to keep it private.</span>
      <p style={{ margin: "10px 0" }}>Email: <code>{email}</code><br />Password: <code>{password}</code></p>
      <button type="button" className="ghost" onClick={() => { void navigator.clipboard.writeText(text).then(() => setCopied(true)); }}>{copied ? "Copied" : "Copy both"}</button>
    </div>
  );
}

export function AddRepForm() {
  const [state, action, pending] = useActionState(createRep, undefined);
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h2>Add a rep</h2>
      <form action={action} className="inline">
        <label>Name<input name="name" required minLength={2} maxLength={80} placeholder="Asha Rao" /></label>
        <label>Login email<input name="email" type="email" required placeholder="asha@company.com" /></label>
        <label>Password <span className="muted">(optional, auto-generated if empty)</span><input name="password" type="text" minLength={8} maxLength={72} autoComplete="off" /></label>
        <button disabled={pending}>{pending ? "Creating…" : "Create login"}</button>
      </form>
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.created && <div style={{ marginTop: 12 }}><Credentials {...state.created} /></div>}
    </div>
  );
}
