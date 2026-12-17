import { Icon, type IconName } from "./icons";
import { formatCoords, mapsLink } from "@/lib/reports";
import { scoreTone, type Tone } from "@/lib/view";

export const Badge = ({ tone, children }: { tone: Tone; children: React.ReactNode }) => <span className={`badge ${tone}`}><i />{children}</span>;

const HUES = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316"];
export function Avatar({ name, size = 34 }: { name: string; size?: number }) {
  const parts = name.replace(/\([^)]*\)/g, " ").trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  const initials = ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1]![0]! : "")).toUpperCase();
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const color = HUES[h % HUES.length]!;
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4, background: `${color}1f`, color }}>{initials}</span>;
}

export function Kpi({ label, value, hint, tone, icon }: { label: string; value: React.ReactNode; hint?: string; tone?: Tone; icon?: IconName }) {
  return (
    <div className="kpi">
      <div className="kpi-top"><span className="muted">{label}</span>{icon && <span className={`chip ${tone ?? "accent"}`}><Icon name={icon} size={16} /></span>}</div>
      <div className="kpi-v">{value}</div>
      {hint && <div className="muted small">{hint}</div>}
    </div>
  );
}

export function Card({ title, action, children, flush, className }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={`card ${flush && !title && !action ? "p0" : ""} ${className ?? ""}`}>
      {(title || action) && <header className="card-h"><h2>{title}</h2>{action}</header>}
      <div className={flush ? "flush" : ""}>{children}</div>
    </section>
  );
}

export function BarRow({ label, value, max, text, tone }: { label: React.ReactNode; value: number; max: number; text: string; tone?: Tone }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="barrow">
      <div className="barlabel" title={typeof label === "string" ? label : undefined}>{label}</div>
      <div className="bar"><i className={tone ?? ""} style={{ width: `${pct}%` }} /></div>
      <div className="bartext">{text}</div>
    </div>
  );
}

/** Circular score gauge, 0-100. */
export function ScoreRing({ value, size = 120, label = "out of 100" }: { value: number; size?: number; label?: string }) {
  const r = 52, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value)), tone = scoreTone(v);
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={`Score ${Math.round(v)} out of 100`}>
        <circle cx="60" cy="60" r={r} className="ring-bg" />
        <circle cx="60" cy="60" r={r} className={`ring-fg ${tone}`} strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 60 60)" />
      </svg>
      <div className="ring-t"><b className={tone}>{Math.round(v)}</b><span>{label}</span></div>
    </div>
  );
}

/** Donut chart for a few categories, with a legend. */
export function Donut({ parts, total, centre }: { parts: { label: string; value: number; tone: Tone }[]; total: number; centre: string }) {
  const r = 46, c = 2 * Math.PI * r; let offset = 0;
  return (
    <div className="donut-wrap">
      <div className="ring" style={{ width: 132, height: 132 }}>
        <svg viewBox="0 0 120 120" width={132} height={132}>
          <circle cx="60" cy="60" r={r} className="ring-bg" />
          {total > 0 && parts.map((p) => {
            const len = (p.value / total) * c, el = p.value > 0 ? (
              <circle key={p.label} cx="60" cy="60" r={r} className={`ring-fg ${p.tone}`} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />) : null;
            offset += len; return el;
          })}
        </svg>
        <div className="ring-t"><b>{total}</b><span>{centre}</span></div>
      </div>
      <ul className="legend">{parts.map((p) => <li key={p.label}><i className={p.tone} /><span>{p.label}</span><b>{p.value}</b></li>)}</ul>
    </div>
  );
}

export function Segmented({ items, current }: { items: { href: string; label: string; key: string }[]; current: string }) {
  return <div className="seg-ctl">{items.map((i) => <a key={i.key} href={i.href} className={i.key === current ? "on" : ""}>{i.label}</a>)}</div>;
}

export function Empty({ icon = "inbox", title, children }: { icon?: IconName; title: string; children?: React.ReactNode }) {
  return <div className="empty"><span className="chip accent"><Icon name={icon} size={20} /></span><b>{title}</b>{children && <span className="muted">{children}</span>}</div>;
}

export function Alert({ tone = "bad", icon = "alert", children }: { tone?: Tone; icon?: IconName; children: React.ReactNode }) {
  return <div className={`alert ${tone}`}><Icon name={icon} size={18} /><div>{children}</div></div>;
}

/** Where the meeting was held: place name (or coordinates) linking to Google Maps. */
export function LocationLink({ lat, lng, place, compact }: { lat: number | null; lng: number | null; place: string | null; compact?: boolean }) {
  const href = mapsLink(lat, lng);
  if (!href || lat === null || lng === null) return <span className="muted">Not captured</span>;
  const text = place ?? formatCoords(lat, lng);
  return <a className="loc" href={href} target="_blank" rel="noopener noreferrer" title={`${text} · open in Maps`}><Icon name="pin" size={14} /><span>{text}</span>{!compact && place && <em>{formatCoords(lat, lng)}</em>}</a>;
}
