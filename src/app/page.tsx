"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, FileText, LayoutTemplate, MessageSquareText, Play, Presentation, Sparkles } from "lucide-react";
import { DeckPreview } from "@/components/slides/DeckPreview";
import { samples, type SampleId } from "@/slide-engine/fixtures/sample-decks";
import { useLocalDeck } from "@/features/presentations/local-store";
import { useAuth } from "@/features/auth/useAuth";
import { AppShell } from "@/components/shell/AppShell";
import { Library } from "@/components/library/Library";
import { SearchBox } from "@/components/search/SearchBox";
import { DeckoLogo } from "@/components/brand/DeckoLogo";
import { UserCount } from "@/components/stats/UserCount";
import { AttachButton, AttachmentChips, useAttachments } from "@/components/attachments/Attachments";
import { setPendingAttachments } from "@/features/attachments/handoff";
import { saveTopicDraft } from "@/features/generation/topic-draft";
import { FREE_DECKS_PER_DAY, GUEST_DECKS_PER_DAY } from "@/features/usage/limits";

/** "2.0.0" → "2.0"; patch releases show in full ("2.0.1"). */
const appVersion = (process.env.NEXT_PUBLIC_APP_VERSION ?? "").replace(/^(\d+\.\d+)\.0$/, "$1") || "2.0";


/** Sample decks for first-time visitors (owner review, item 03), each playable with its motion and 3D world. */
function SampleGallery() {
  const [current, setCurrent] = useState<SampleId>("demo");
  const sample = samples.find((s) => s.id === current) ?? samples[0];
  const deck = useMemo(() => sample.deck(), [sample]);
  return (
    <section aria-labelledby="samples-heading" className="samples">
      <div className="samples-head">
        <div><h2 id="samples-heading">See what Decko makes</h2><p>Sample decks. Press play to see the motion and 3D worlds.</p></div>
        <a className="generate-button no-underline" style={{ width: "auto" }} href={`/present?sample=${sample.id}`}><Play size={15} /> Play with motion</a>
      </div>
      <div className="samples-tabs" role="tablist" aria-label="Sample decks">
        {samples.map((s) => (
          <button key={s.id} type="button" role="tab" className="choice" aria-selected={s.id === current} onClick={() => setCurrent(s.id)}>
            <b>{s.label}</b><small>{s.blurb}</small>
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={sample.label}><DeckPreview key={sample.id} deck={deck} badge="SAMPLE" /></div>
    </section>
  );
}

export default function Home() {
  const router = useRouter();
  const savedDeck = useLocalDeck();
  const [prompt, setPrompt] = useState("");

  const auth = useAuth();
  const guest = auth.status === "signed-in" && auth.guest;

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
    saveTopicDraft(topic); // not in the URL: history, logs and referrers never see it
    router.push("/create");
  };

  return (
    <AppShell active="home" crumb="Home" search={<SearchBox source={auth.status === "signed-in" ? { kind: "cloud" } : { kind: "local", deck: savedDeck }} />}>
          {deletedNotice && (
            <p role="status" className="mb-4 rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] px-4 py-3 text-[13px] text-[var(--ed-ink2)]">
              Your account and all its presentations have been deleted. Thanks for trying Decko.
            </p>
          )}
          <section className="home-hero" aria-labelledby="home-title">
            <div className="eyebrow justify-center"><span className="live-dot" /> YOUR CREATIVE SPACE</div>
            <h1 id="home-title">Good ideas look good <span>here.</span></h1>
            <p>Describe your presentation, attach your notes, or start from a template.</p>
            <div className="home-prompt" {...tray.dropProps}>
              <label htmlFor="prompt-main" className="sr-only">Presentation topic</label>
              <textarea id="prompt-main" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. Create a presentation explaining how AI is changing education... or attach a PDF, notes or photos and say what to make" rows={3} maxLength={500}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openCreate(); } }} />
              <AttachmentChips tray={tray} />
              <div className="prompt-bottom">
                <div className="prompt-hints"><AttachButton tray={tray} /><span>PDF, Word, photos… · Next: audience, tone and outline</span></div>
                <button className="generate-button" disabled={tray.busy} onClick={() => openCreate()}><Sparkles size={16} /> Create presentation <ArrowRight size={15} className="nudge" /></button>
              </div>
            </div>
            <p className="plan-note" data-testid="plan-note">
              {guest
                ? <>Guest trial: {GUEST_DECKS_PER_DAY} free deck today. <Link href="/login?mode=sign-up">Save your work</Link> for {FREE_DECKS_PER_DAY} a day.</>
                : auth.status === "signed-in"
                  ? <>Free plan: {FREE_DECKS_PER_DAY} new AI decks a day · PowerPoint &amp; PDF export · all motion and 3D · <Link href="/account">Your usage</Link></>
                  : <>Free: try {GUEST_DECKS_PER_DAY} deck without an account, or {FREE_DECKS_PER_DAY} a day with a free account · PowerPoint &amp; PDF export · all motion and 3D</>}
            </p>
            <div className="or-divider" aria-hidden>or</div>
            <Link href="/templates" className="soft-button no-underline"><LayoutTemplate size={15} /> Start from a template</Link>
            <div className="mt-3 flex justify-center"><UserCount /></div>
          </section>

          <section className="category-grid" aria-label="Quick starts">
            <button className="category-card lift" onClick={() => openCreate("Create a professional business pitch deck")}><span className="quick-icon purple"><Presentation size={19} /></span><span className="min-w-0 flex-1"><b>Pitch deck</b><small>Present your idea, product or startup</small></span><ArrowRight size={16} className="nudge text-[var(--ed-faint)]" /></button>
            <button className="category-card lift" onClick={() => openCreate("Create a visual report with key insights and charts")}><span className="quick-icon orange"><MessageSquareText size={19} /></span><span className="min-w-0 flex-1"><b>Report</b><small>Turn data and insights into a clear story</small></span><ArrowRight size={16} className="nudge text-[var(--ed-faint)]" /></button>
            <button className="category-card lift" onClick={() => openCreate("Create a clear educational presentation for beginners")}><span className="quick-icon blue"><FileText size={19} /></span><span className="min-w-0 flex-1"><b>Education</b><small>Lessons that make learning click</small></span><ArrowRight size={16} className="nudge text-[var(--ed-faint)]" /></button>
          </section>

          {auth.status === "signed-in" ? (
            <div className="mt-8"><Library localDeck={savedDeck} /></div>
          ) : savedDeck ? (
            <>
              <section className="home-section-head"><div><h2>Pick up where you left off</h2><p>Your latest AI deck, saved in this browser.{auth.status === "signed-out" && <> <Link href="/login?mode=sign-up" className="link-grow font-semibold text-[var(--ed-accent)]">Create a free account</Link> to keep it safe and open it anywhere.</>}</p></div><Link className="view-all no-underline" href="/editor">Edit <ArrowRight size={14} className="nudge" /></Link></section>
              <DeckPreview deck={savedDeck} badge="AI GENERATED" />
            </>
          ) : (
            <div className="mt-8"><SampleGallery /></div>
          )}

          <div className="sample-row">
            <a href="/present?sample=demo" className="no-underline"><span className="play-chip"><Play size={14} /></span>Try a sample deck</a>
            <span>See how Decko turns one idea into a deck with motion and 3D.</span>
          </div>

          <footer className="footer"><span className="inline-flex items-center gap-1.5"><DeckoLogo size={14} /> DECKO AI</span><span>Ideas, beautifully presented.</span><span>Version {appVersion}</span></footer>
    </AppShell>
  );
}
