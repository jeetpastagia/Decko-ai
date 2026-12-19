"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight, CircleHelp, X, Clock3, FilePlus2, FileText, LayoutDashboard, LogIn,
  MessageSquareText, Presentation, Search, Settings2, Sparkles, WandSparkles
} from "lucide-react";
import { DeckPreview } from "@/components/slides/DeckPreview";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { useLocalDeck } from "@/features/presentations/local-store";
import { signOut, useAuth } from "@/features/auth/useAuth";
import { Library } from "@/components/library/Library";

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
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const closeSearch = () => { setSearchOpen(false); setQuery(""); };
  const q = query.trim().toLowerCase();
  const localMatches = (deck: { title: string; slides: { elements: { type: string; content?: string }[] }[] }) =>
    !q || deck.title.toLowerCase().includes(q) || deck.slides.some((s) => s.elements.some((e) => e.type === "text" && (e.content ?? "").toLowerCase().includes(q)));

  // "/" or Ctrl/Cmd+K opens search (unless typing somewhere already).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const auth = useAuth();
  const initial = auth.status === "signed-in" ? (auth.email[0] ?? "D").toUpperCase() : "D";

  // After "Delete my account" the account page sends people here with ?deleted=1.
  const [deletedNotice, setDeletedNotice] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deleted") !== "1") return;
    setDeletedNotice(true); // eslint-disable-line react-hooks/set-state-in-effect -- read once from the URL after mount
    window.history.replaceState(null, "", "/");
  }, []);

  const openCreate = (topic = prompt) => router.push(topic.trim() ? `/create?topic=${encodeURIComponent(topic.trim().slice(0, 1000))}` : "/create");

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Sparkles size={19} /></div><span>decko<span className="brand-ai"> AI</span></span></div>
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
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><b>Home</b></div>
          <div className="top-actions">
            {searchOpen ? (
              <div role="search" className="flex h-[34px] items-center gap-2 rounded-[9px] border border-[#d8ceff] bg-white px-2.5 shadow-[0_0_0_3px_#efeaff]">
                <Search size={15} className="shrink-0 text-[#6246dc]" />
                <input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") closeSearch(); if (e.key === "Enter") document.getElementById("search-results")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                  placeholder="Search presentations…" aria-label="Search your presentations" maxLength={100}
                  className="w-[150px] border-0 bg-transparent text-[12px] text-[#25233a] outline-none sm:w-[220px]" />
                <button type="button" onClick={closeSearch} aria-label="Close search" className="grid h-5 w-5 place-items-center rounded border-0 bg-transparent p-0 text-[#8a88a0] hover:text-[#25233a]"><X size={14} /></button>
              </div>
            ) : (
              <button type="button" className="icon-button" onClick={() => setSearchOpen(true)} aria-label="Search your presentations" title="Search (/ or Ctrl+K)"><Search size={17} /></button>
            )}
            {auth.status === "signed-out" ? (
              <Link href="/login" className="generate-button no-underline" style={{ padding: "7px 14px" }}><LogIn size={15} /> Sign in</Link>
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
          <section className="welcome-row"><div><div className="eyebrow"><span className="live-dot" /> YOUR CREATIVE SPACE</div><h1>Good ideas look good <span>here.</span></h1><p>What will you bring to life today?</p></div><div className="welcome-sparkle"><Sparkles size={26} /></div></section>

          <section className="create-card">
            <div className="create-card-top"><div className="create-icon"><WandSparkles size={18} /></div><div><h2>Start with an idea</h2><p>One thought is all it takes to get started.</p></div><span className="ai-pill"><span /> AI POWERED</span></div>
            <label htmlFor="prompt-main" className="sr-only">Presentation topic</label>
            <textarea id="prompt-main" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. Create a presentation explaining how AI is changing education..." rows={3} maxLength={500} />
            <div className="prompt-bottom"><div className="prompt-hints"><span><FileText size={14} /> Topic or idea</span><span className="hint-divider">·</span><span>Next: refine audience, tone and outline</span></div><button className="generate-button" onClick={() => openCreate()}><Sparkles size={16} /> Create presentation <ArrowRight size={15} /></button></div>
          </section>

          <section className="quick-options">
            <button onClick={() => openCreate("Create a professional business pitch deck")}><div className="quick-icon purple"><Presentation size={18} /></div><span><b>Pitch deck</b><small>Tell your big story</small></span><ArrowRight size={15} /></button>
            <button onClick={() => openCreate("Create a clear educational presentation for beginners")}><div className="quick-icon blue"><FileText size={18} /></div><span><b>Education</b><small>Make learning click</small></span><ArrowRight size={15} /></button>
            <button onClick={() => openCreate("Create a visual report with key insights and charts")}><div className="quick-icon orange"><MessageSquareText size={18} /></div><span><b>Report</b><small>Make data make sense</small></span><ArrowRight size={15} /></button>
          </section>

          <div id="search-results" className="scroll-mt-20" />
          {auth.status === "signed-in" ? (
            <Library localDeck={savedDeck} query={query} />
          ) : q && !(savedDeck && localMatches(savedDeck)) ? (
            <p role="status" className="rounded-xl border border-dashed border-[#e0dcef] bg-white px-4 py-6 text-center text-[13px] text-[#6e6c80]">
              No presentations match &quot;{query.trim()}&quot;. <button type="button" onClick={closeSearch} className="border-0 bg-transparent p-0 font-semibold text-[#6246dc] underline">Clear search</button>
            </p>
          ) : savedDeck ? (
            <>
              <section className="projects-heading"><div><h2>Pick up where you left off</h2><p>Your latest AI deck, saved in this browser.{auth.status === "signed-out" && <> <Link href="/login?mode=sign-up" className="font-semibold text-[#7658e7]">Create a free account</Link> to keep it safe and open it anywhere.</>}</p></div><Link className="view-all no-underline" href="/editor">Edit <ArrowRight size={14} /></Link></section>
              <DeckPreview deck={savedDeck} badge="AI GENERATED" />
            </>
          ) : (
            <DeckPreview deck={demoDeck} badge="DEMO DECK" />
          )}

          <footer className="footer"><span>✳ DECKO AI</span><span>Ideas, beautifully presented.</span><span>Version 1.0</span></footer>
        </div>
      </section>

    </main>
  );
}
