import { signOut } from "@/app/login/actions";
import { Icon } from "./icons";
import { Nav } from "./Nav";
import { Avatar } from "./ui";

const ROLE: Record<string, string> = { sales_head: "Sales head", regional_head: "Regional head", admin: "Admin", rep: "Rep" };

export function Shell({ name, role, title, subtitle, actions, children }: { name: string | null; role?: string; title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const display = name ?? "Signed in";
  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><img className="lockup" src="/brand/lockup.png" alt="The future is Superb Realty" /><span className="sub">Meeting Recorder</span></div>
        <Nav />
        <div className="userbox">
          <Avatar name={display} size={34} />
          <div className="who"><b>{display}</b><span>{ROLE[role ?? ""] ?? "Sales head"}</span></div>
          <form action={signOut}><button className="icon-btn" title="Sign out" aria-label="Sign out"><Icon name="logout" size={17} /></button></form>
        </div>
      </aside>
      <main className="main"><div className="main-in">
        <div className="page-h"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{actions}</div>
        {children}
      </div></main>
    </div>
  );
}

export function NotForReps({ name }: { name: string | null }) {
  return <Shell name={name} role="rep" title="Not available"><div className="card">This dashboard is for sales heads. Reps use the mobile app.</div></Shell>;
}
