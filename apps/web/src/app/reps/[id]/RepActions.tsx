"use client";
import { useState, useTransition } from "react";
import { Credentials } from "../AddRepForm";
import { resetPassword, setActive } from "../actions";

export function RepActions({ repId, name, email, active }: { repId: string; name: string; email: string | null; active: boolean }) {
  const [pending, start] = useTransition();
  const [pw, setPw] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => { if (!confirm(`Reset the password for ${name}? Their current password will stop working.`)) return;
    setError(null); start(async () => { const r = await resetPassword(repId); if (r.error) setError(r.error); else setPw(r.password ?? null); }); };
  const toggle = () => { if (active && !confirm(`Deactivate ${name}? They will not be able to sign in. Their past meetings stay.`)) return;
    setError(null); start(async () => { const r = await setActive(repId, !active); if (r.error) setError(r.error); }); };

  return (
    <div className="card">
      <h2>Login</h2>
      <p className="muted">{email ? <>Signs in with <b>{email}</b></> : "Login email not recorded."}</p>
      <div className="row">
        <button className="ghost" onClick={reset} disabled={pending}>Reset password</button>
        <button className={active ? "ghost danger" : ""} onClick={toggle} disabled={pending} style={active ? { color: "var(--low)" } : undefined}>{active ? "Deactivate" : "Reactivate"}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {pw && email && <div style={{ marginTop: 12 }}><Credentials email={email} password={pw} /></div>}
      {pw && !email && <p className="cred">New password: <code>{pw}</code> (shown once)</p>}
    </div>
  );
}
