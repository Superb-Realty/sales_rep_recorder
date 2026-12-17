"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: "/meetings", label: "Meetings", icon: "calendar" },
  { href: "/reps", label: "Reps", icon: "users" },
  { href: "/projects", label: "Projects", icon: "building" },
  { href: "/reports", label: "Overall report", icon: "chart" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      <div className="nav-label">Dashboard</div>
      {ITEMS.map((i) => <Link key={i.href} href={i.href} className={path === i.href || path.startsWith(i.href + "/") ? "on" : ""}><Icon name={i.icon} />{i.label}</Link>)}
    </nav>
  );
}
