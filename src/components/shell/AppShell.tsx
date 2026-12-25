"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CircleHelp, Clock3, FilePlus2, FileUp, LayoutDashboard, LayoutTemplate, LogIn, Menu, Palette, Settings2, WandSparkles, X } from "lucide-react";
import { signOut, useAuth } from "@/features/auth/useAuth";
import { DeckoLogo } from "@/components/brand/DeckoLogo";

/** Help & feedback: public issue tracker (no email address is published). */
export const FEEDBACK_URL = "https://github.com/jeetpastagia/Decko-ai/issues/new/choose";

type Page = "home" | "templates" | "brand" | "redesign";

/**
 * The app's frame: the left menu (a drawer on phones) and the top bar.
 * Shared by Home and Templates (v3 Sprint 14) so every screen has the same menu.
 */
export function AppShell({ active, crumb, actions, children }: { active: Page; crumb: string; actions?: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const auth = useAuth();
  const guest = auth.status === "signed-in" && auth.guest;
  const initial = auth.status === "signed-in" && !guest ? (auth.email[0] ?? "D").toUpperCase() : "G";
  // Phones and small tablets: the sidebar is a drawer opened from the ☰ button.
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  const item = (page: Page, href: string, icon: ReactNode, label: string) =>
    active === page
      ? <Link className="nav-item active no-underline" aria-current="page" href={href}>{icon}{label} <span className="nav-dot" /></Link>
      : <Link className="nav-item no-underline" href={href}>{icon}{label}</Link>;

  return (
    <main className="app-shell">
      {navOpen && <button type="button" className="nav-backdrop" aria-label="Close menu" onClick={() => setNavOpen(false)} />}
      <aside id="main-nav" className={`sidebar${navOpen ? " open" : ""}`} aria-label="Main menu" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setNavOpen(false); }}>
        <button type="button" className="nav-close" aria-label="Close menu" onClick={() => setNavOpen(false)}><X size={18} /></button>
        <div className="brand"><DeckoLogo size={32} className="logo-mark" title="Decko AI" /><span>decko<span className="brand-ai"> AI</span></span></div>
        <div className="workspace-select"><div className="workspace-avatar">A</div><span><b>Personal workspace</b><small>{guest ? "Guest trial" : "Free plan"}</small></span></div>
        <div className="nav-label">WORKSPACE</div>
        {item("home", "/", <LayoutDashboard size={17} />, "Home")}
        {auth.status === "signed-in"
          ? <Link className="nav-item no-underline" href="/#library-heading"><Clock3 size={17} />My presentations</Link>
          : <Link className="nav-item no-underline" href="/deck"><FilePlus2 size={17} />Latest deck</Link>}
        <div className="nav-label nav-label-spaced">CREATE</div>
        <Link className="nav-item no-underline" href="/create"><WandSparkles size={17} />AI presentation</Link>
        {item("redesign", "/redesign", <FileUp size={17} />, "Redesign a PowerPoint")}
        {item("templates", "/templates", <LayoutTemplate size={17} />, "Templates")}
        {item("brand", "/brand", <Palette size={17} />, "Brand kit")}
        <div className="sidebar-bottom">
          <a className="nav-item no-underline" href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer"><CircleHelp size={17} />Help &amp; feedback</a>
          {auth.status === "signed-in" && <Link className="nav-item no-underline" href="/account"><Settings2 size={17} />Account &amp; usage</Link>}
          {guest ? (
            <div className="profile">
              <div className="profile-avatar">G</div>
              <span><b>Guest</b><small><Link href="/login?mode=sign-up" className="text-inherit underline">Save your work</Link></small></span>
            </div>
          ) : auth.status === "signed-in" ? (
            <div className="profile">
              <div className="profile-avatar">{initial}</div>
              <span className="min-w-0"><b className="block truncate" title={auth.email}>{auth.email}</b><small><button type="button" onClick={() => void signOut().then(() => router.refresh())} className="border-0 bg-transparent p-0 text-inherit underline">Sign out</button></small></span>
            </div>
          ) : (
            <div className="profile">
              <div className="profile-avatar">D</div>
              <span><b>{auth.status === "disabled" ? "Decko Creator" : "Guest"}</b><small>{auth.status === "disabled" ? "Local preview · no accounts" : <Link href="/login" className="text-inherit underline">Sign in</Link>}</small></span>
            </div>
          )}
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <button type="button" className="menu-button" aria-label="Open menu" aria-expanded={navOpen} aria-controls="main-nav" onClick={() => setNavOpen(true)}><Menu size={19} /></button>
          <div className="topbar-brand" aria-hidden><DeckoLogo size={28} className="logo-mark" />decko</div>
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><b>{crumb}</b></div>
          <div className="top-actions">
            {actions}
            {auth.status === "signed-out" ? (
              <Link href="/login" className="generate-button topbar-signin no-underline" style={{ padding: "7px 14px" }}><LogIn size={15} /> Sign in</Link>
            ) : (
              auth.status === "signed-in"
                ? <Link href="/account" className="top-avatar no-underline" aria-label="Your account" title="Your account">{initial}</Link>
                : <div className="top-avatar" aria-hidden>{initial}</div>
            )}
          </div>
        </header>
        <div className="page-content">{children}</div>
      </section>
    </main>
  );
}
