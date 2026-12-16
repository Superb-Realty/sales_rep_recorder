import { signOut } from "@/app/login/actions";
import { Nav } from "./Nav";

export function Shell({ name, title, subtitle, children }: { name: string | null; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="shell">
      <div className="top">
        <Nav />
        <form action={signOut} className="row"><span className="muted">{name ?? "Signed in"}</span><button className="ghost">Sign out</button></form>
      </div>
      <div style={{ marginBottom: 16 }}><h1>{title}</h1>{subtitle && <span className="muted">{subtitle}</span>}</div>
      {children}
    </div>
  );
}

export function NotForReps({ name }: { name: string | null }) {
  return <Shell name={name} title="Not available"><div className="card">This dashboard is for sales heads. Reps use the mobile app.</div></Shell>;
}
