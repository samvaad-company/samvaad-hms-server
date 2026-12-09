"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BadgeIndianRupee, Building2, House, LogOut, ScrollText, ShieldCheck, Zap, type LucideIcon } from "lucide-react";
import { get, post } from "@/lib/api";
import type { Admin } from "@/lib/types";
import { useLoad } from "@/components/ui";

const NAV: { group: string; items: { href: string; label: string; icon: LucideIcon }[] }[] = [
  { group: "Overview", items: [{ href: "/", label: "Home", icon: House }] },
  { group: "Platform", items: [
    { href: "/hospitals", label: "Hospitals & modules", icon: Building2 },
    { href: "/billing", label: "Billing & renewals", icon: BadgeIndianRupee },
    { href: "/ai-usage", label: "AI usage", icon: Zap },
  ] },
  { group: "Admin", items: [
    { href: "/audit", label: "Audit log", icon: ScrollText },
    { href: "/security", label: "Security", icon: ShieldCheck },
  ] },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { data: me } = useLoad(() => get<Admin>("/auth/me"));
  const on = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  async function logout() { await post("/auth/logout").catch(() => null); window.location.href = "/login"; }
  const initials = (me?.name ?? "R").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand"><img src="/favicon.svg" alt="" />Samvaad <b>HMS</b></div>
        {NAV.map((g) => (
          <div key={g.group}>
            <div className="grp">{g.group}</div>
            {g.items.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={`nav ${on(href) ? "on" : ""}`}><Icon aria-hidden />{label}</Link>)}
          </div>
        ))}
        <div className="spacer" />
        <a href="#" className="nav" onClick={(e) => { e.preventDefault(); void logout(); }}><LogOut aria-hidden />Sign out</a>
        <div className="who">{me ? `${me.name} · ${me.email}` : ""}</div>
      </nav>
      <div className="content">
        <header className="topbar"><span className="pill"><span className="dot" />Root admin</span><span className="avatar" title={me?.email}>{initials}</span></header>
        <main className="main">{children}</main>
      </div>
    </div>
  );
}
