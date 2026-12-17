"use client";
import { useActionState } from "react";
import { Icon } from "@/components/icons";
import { signIn } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(signIn, undefined);
  return (
    <main className="login-page">
      <section className="login-art">
        <img className="lockup" src="/brand/lockup.png" alt="The future is Superb Realty" />
        <div>
          <h2>Know how every client meeting <em>really</em> went.</h2>
          <p>Every meeting logged, recorded and scored against your pitch checklist, with the proof one click away.</p>
          <ul>
            <li><span><Icon name="check" size={17} /></span>Scorecards with timestamped, quoted evidence</li>
            <li><span><Icon name="users" size={17} /></span>Per-rep reports and team-wide trends</li>
            <li><span><Icon name="alert" size={17} /></span>Missing recordings and compliance risks flagged</li>
          </ul>
        </div>
        <span style={{ fontSize: 13, color: "#c7cbff" }}>Superb Realty · Sales team</span>
      </section>
      <section className="login-form-wrap">
        <form action={action} className="login">
          <img className="mini" src="/brand/lockup.png" alt="Superb Realty" />
          <div><h1>Welcome back</h1><div className="gold-rule" /><p className="muted" style={{ margin: "10px 0 0" }}>Sign in to the sales dashboard</p></div>
          <label>Email<input name="email" type="email" autoComplete="username" placeholder="you@company.com" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Your password" required /></label>
          {state?.error && <p className="error" role="alert" style={{ margin: 0 }}>{state.error}</p>}
          <button disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
        </form>
      </section>
    </main>
  );
}
