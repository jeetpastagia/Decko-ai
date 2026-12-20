"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight, CircleHelp, Clock3, FilePlus2, FileText, LayoutDashboard, LogIn,
  Menu, MessageSquareText, Presentation, Settings2, Sparkles, WandSparkles, X
} from "lucide-react";
import { DeckPreview } from "@/components/slides/DeckPreview";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { useLocalDeck } from "@/features/presentations/local-store";
import { signOut, useAuth } from "@/features/auth/useAuth";
import { Library } from "@/components/library/Library";
import { SearchBox } from "@/components/search/SearchBox";
import { DeckoLogo } from "@/components/brand/DeckoLogo";
import { UserCount } from "@/components/stats/UserCount";
import { AttachButton, AttachmentChips, useAttachments } from "@/components/attachments/Attachments";
import { setPendingAttachments } from "@/features/attachments/handoff";

/** Navigation entry that is not built yet: visibly disabled, never a dead click. */
function SoonItem({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <button className="nav-item" disabled aria-disabled="true" title="Coming in a later sprint" style={{ opacity: 0.55, cursor: "not-allowed" }}>
      {icon}{label} <span className="soon">Soon</span>
    </button>
  );
}

export default function Home() {
  const router = useRouter();
  const demoDeck = useMemo(() => createDemoDeck(), []);
  const savedDeck = useLocalDeck();
  const [prompt, setPrompt] = useState("");
  // Phones and small tablets: the sidebar is a drawer opened from the ☰ button.
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  const auth = useAuth();
  const initial = auth.status === "signed-in" ? (auth.email[0] ?? "D").toUpperCase() : "D";

  // After "Delete my account" the account page sends people here with ?deleted=1.
  const [deletedNotice, setDeletedNotice] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deleted") !== "1") return;
    setDeletedNotice(true); // eslint-disable-line react-hooks/set-state-in-effect -- read once from the URL after mount
    window.history.replaceState(null, "", "/");
  }, []);

  const tray = useAttachments();
  const openCreate = (topic = prompt) => {
    // Attached files ride along to the create page (client-side navigation keeps them in memory).
    setPendingAttachments(tray.items);
    router.push(topic.trim() ? `/create?topic=${encodeURIComponent(topic.trim().slice(0, 1000))}` : "/create");
  };

  return (
    <main className="app-shell">
      {navOpen && <button type="button" className="nav-backdrop" aria-label="Close menu" onClick={() => setNavOpen(false)} />}
      <aside id="main-nav" className={`sidebar${navOpen ? " open" : ""}`} aria-label="Main menu" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setNavOpen(false); }}>
        <button type="button" className="nav-close" aria-label="Close menu" onClick={() => setNavOpen(false)}><X size={18} /></button>
        <div className="brand"><DeckoLogo size={32} className="logo-mark" title="Decko AI" /><span>decko<span className="brand-ai"> AI</span></span></div>
        <div className="workspace-select"><div className="workspace-avatar">A</div><span><b>Personal workspace</b><small>Free plan</small></span></div>
        <div className="nav-label">WORKSPACE</div>
        <button className="nav-item active" aria-current="page"><LayoutDashboard size={17} />Home <span className="nav-dot" /></button>
        <Link className="nav-item no-underline" href="/deck"><FilePlus2 size={17} />Latest deck</Link>
        <SoonItem icon={<Clock3 size={17} />} label="Recent" />
        <div className="nav-label nav-label-spaced">CREATE</div>
        <Link className="nav-item no-underline" href="/create"><WandSparkles size={17} />AI presentation</Link>
        <SoonItem icon={<Presentation size={17} />} label="Templates" />
        <div className="sidebar-bottom">
          <SoonItem icon={<CircleHelp size={17} />} label="Help & feedback" />
          {auth.status === "signed-in"
            ? <Link className="nav-item no-underline" href="/account"><Settings2 size={17} />Account &amp; usage</Link>
            : <SoonItem icon={<Settings2 size={17} />} label="Settings" />}
          {auth.status === "signed-in" ? (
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
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><b>Home</b></div>
          <div className="top-actions">
            <div className="search-slot"><SearchBox source={auth.status === "signed-in" ? { kind: "cloud" } : { kind: "local", deck: savedDeck }} /></div>
            {auth.status === "signed-out" ? (
              <Link href="/login" className="generate-button topbar-signin no-underline" style={{ padding: "7px 14px" }}><LogIn size={15} /> Sign in</Link>
            ) : (
              auth.status === "signed-in"
                ? <Link href="/account" className="top-avatar no-underline" aria-label="Your account" title="Your account">{initial}</Link>
                : <div className="top-avatar" aria-hidden>{initial}</div>
            )}
          </div>
        </header>
        <div className="page-content">
          {deletedNotice && (
            <p role="status" className="mb-4 rounded-xl border border-[#e9e6f2] bg-white px-4 py-3 text-[13px] text-[#4a4860]">
              Your account and all its presentations have been deleted. Thanks for trying Decko.
            </p>
          )}
          <section className="welcome-row"><div><div className="eyebrow"><span className="live-dot" /> YOUR CREATIVE SPACE</div><h1>Good ideas look good <span>here.</span></h1><p>What will you bring to life today?</p><UserCount /></div><div className="welcome-sparkle"><Sparkles size={26} /></div></section>

          <section className="create-card" {...tray.dropProps}>
            <div className="create-card-top"><div className="create-icon"><WandSparkles size={18} /></div><div><h2>Start with an idea</h2><p>One thought is all it takes to get started.</p></div><span className="ai-pill"><span /> AI POWERED</span></div>
            <label htmlFor="prompt-main" className="sr-only">Presentation topic</label>
            <textarea id="prompt-main" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. Create a presentation explaining how AI is changing education... or attach a PDF, notes or photos and say what to make" rows={3} maxLength={500} />
            <AttachmentChips tray={tray} />
            <div className="prompt-bottom"><div className="prompt-hints"><AttachButton tray={tray} /><span>PDF, Word, photos… · Next: refine audience, tone and outline</span></div><button className="generate-button" disabled={tray.busy} onClick={() => openCreate()}><Sparkles size={16} /> Create presentation <ArrowRight size={15} /></button></div>
          </section>

          <section className="quick-options">
            <button onClick={() => openCreate("Create a professional business pitch deck")}><div className="quick-icon purple"><Presentation size={18} /></div><span><b>Pitch deck</b><small>Tell your big story</small></span><ArrowRight size={15} /></button>
            <button onClick={() => openCreate("Create a clear educational presentation for beginners")}><div className="quick-icon blue"><FileText size={18} /></div><span><b>Education</b><small>Make learning click</small></span><ArrowRight size={15} /></button>
            <button onClick={() => openCreate("Create a visual report with key insights and charts")}><div className="quick-icon orange"><MessageSquareText size={18} /></div><span><b>Report</b><small>Make data make sense</small></span><ArrowRight size={15} /></button>
          </section>

          {auth.status === "signed-in" ? (
            <Library localDeck={savedDeck} />
          ) : savedDeck ? (
            <>
              <section className="projects-heading"><div><h2>Pick up where you left off</h2><p>Your latest AI deck, saved in this browser.{auth.status === "signed-out" && <> <Link href="/login?mode=sign-up" className="font-semibold text-[#7658e7]">Create a free account</Link> to keep it safe and open it anywhere.</>}</p></div><Link className="view-all no-underline" href="/editor">Edit <ArrowRight size={14} /></Link></section>
              <DeckPreview deck={savedDeck} badge="AI GENERATED" />
            </>
          ) : (
            <DeckPreview deck={demoDeck} badge="DEMO DECK" />
          )}

          <footer className="footer"><span className="inline-flex items-center gap-1.5"><DeckoLogo size={14} /> DECKO AI</span><span>Ideas, beautifully presented.</span><span>Version 1.0</span></footer>
        </div>
      </section>

    </main>
  );
}
