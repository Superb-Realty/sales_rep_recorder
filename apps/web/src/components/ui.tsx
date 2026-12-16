import type { Tone } from "@/lib/view";

export const Badge = ({ tone, children }: { tone: Tone; children: React.ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;

export function Kpi({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: Tone }) {
  return (<div className="kpi"><div className="muted">{label}</div><div className={`kpi-v ${tone ?? ""}`}>{value}</div>{hint && <div className="muted small">{hint}</div>}</div>);
}

export function BarRow({ label, value, max, text, tone }: { label: React.ReactNode; value: number; max: number; text: string; tone?: Tone }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="barrow">
      <div className="barlabel">{label}</div>
      <div className="bar"><i className={tone ?? ""} style={{ width: `${pct}%` }} /></div>
      <div className="bartext">{text}</div>
    </div>
  );
}

export function RangeTabs({ base, current, ranges }: { base: string; current: string; ranges: { value: string; label: string }[] }) {
  return (
    <div className="row tabs">
      {ranges.map((r) => <a key={r.value} href={`${base}?range=${r.value}`} className={r.value === current ? "on" : ""}>{r.label}</a>)}
    </div>
  );
}
