"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Loader2, Send } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { useAuth } from "@/features/auth/useAuth";
import { startGuest } from "@/features/auth/guest";
import { sendFeedback } from "@/features/feedback/client";
import { FEEDBACK_MAX, FEEDBACK_MIN, feedbackMessages, type FeedbackKind } from "@/features/feedback/schema";

const answers: { q: string; a: React.ReactNode }[] = [
  { q: "How do I make a presentation?", a: <>Choose <Link href="/create" className="font-semibold text-[var(--ed-accent)]">New presentation</Link>, describe your topic, check the outline (you can edit, add or remove slides), then create the deck. Everything stays editable in the editor.</> },
  { q: "How many can I make for free?", a: <>With a free account: 3 full decks, 25 outlines and 60 AI edits a day. A guest trial gets 1 deck a day. If Decko or the AI service fails, that try doesn&apos;t count. See your usage on <Link href="/account" className="font-semibold text-[var(--ed-accent)]">Account &amp; usage</Link>.</> },
  { q: "How do I download it?", a: <>In the editor, choose <b>Export</b>: PowerPoint (.pptx, editable, with speaker notes), PDF, or pictures (PNG/JPG). You can export all slides, the current one, or numbers like <i>1-3, 5</i>.</> },
  { q: "The AI changed something I didn't want.", a: <>Press <b>Ctrl+Z</b> to undo, or open <b>Versions</b> to go back to an earlier save. The AI Copilot shows every change before it is applied, so you can untick the ones you don&apos;t want.</> },
  { q: "Text doesn't fit its box.", a: <>Open the <b>Check</b> tab: it lists every slide with a problem. Click a tip to go to it, use the quick fix, or <b>Fix with Copilot</b>. Switching the slide&apos;s layout gives the text more room.</> },
  { q: "Who can see my presentations?", a: <>Only you, unless you turn on a share link. Read the <Link href="/privacy" className="font-semibold text-[var(--ed-accent)]">privacy page</Link> for what is stored and which services see your content.</> }
];

const kinds: { id: FeedbackKind; label: string }[] = [
  { id: "problem", label: "Something is broken" },
  { id: "idea", label: "An idea" },
  { id: "question", label: "A question" },
  { id: "other", label: "Something else" }
];

/** Help & feedback (v4 Sprint 21 part 2, D15): quick answers and a private feedback form. */
export function HelpPage() {
  return (
    <AppShell active="help" crumb="Help & feedback">
      <div className="mb-6">
        <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[28px] font-extrabold tracking-tight text-[var(--ed-ink)]">Help &amp; feedback</h1>
        <p className="m-0 mt-1 text-[13px] text-[var(--ed-muted)]">Quick answers, and a private way to tell us what went wrong or what you&apos;d like.</p>
      </div>
      <div className="grid max-w-[980px] gap-5 lg:grid-cols-[1fr_380px]">
        <section aria-labelledby="faq" className="panel p-5">
          <h2 id="faq" className="m-0 mb-3 text-[16px] font-extrabold text-[var(--ed-ink)]">Quick answers</h2>
          <div className="divide-y divide-[var(--ed-line-soft)]">
            {answers.map(({ q, a }) => (
              <details key={q} className="group py-2.5">
                <summary className="cursor-pointer list-none text-[13.5px] font-semibold text-[var(--ed-ink)] [&::-webkit-details-marker]:hidden">
                  <span aria-hidden className="mr-2 inline-block text-[var(--ed-accent)] transition-transform group-open:rotate-90">›</span>{q}
                </summary>
                <p className="m-0 mt-1.5 pl-4 text-[13px] leading-relaxed text-[var(--ed-ink2)]">{a}</p>
              </details>
            ))}
          </div>
        </section>
        <FeedbackForm />
      </div>
    </AppShell>
  );
}

function FeedbackForm() {
  const auth = useAuth();
  const [kind, setKind] = useState<FeedbackKind>("problem");
  const [message, setMessage] = useState("");
  const [canReply, setCanReply] = useState(false);
  const [state, setState] = useState<{ status: "idle" | "sending" | "sent" } | { status: "error"; text: string }>({ status: "idle" });
  const [guestBusy, setGuestBusy] = useState(false);
  const length = message.trim().length;
  const signedIn = auth.status === "signed-in";
  const hasEmail = signedIn && !auth.guest && auth.email !== "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (length < FEEDBACK_MIN) { setState({ status: "error", text: feedbackMessages.invalid }); return; }
    setState({ status: "sending" });
    const page = typeof document !== "undefined" && document.referrer ? safePath(document.referrer) : undefined;
    const result = await sendFeedback({ kind, message: message.trim(), page, canReply: hasEmail && canReply });
    if (result.ok) { setState({ status: "sent" }); setMessage(""); }
    else setState({ status: "error", text: feedbackMessages[result.reason] });
  }

  return (
    <section aria-labelledby="feedback" className="panel p-5">
      <h2 id="feedback" className="m-0 text-[16px] font-extrabold text-[var(--ed-ink)]">Send feedback</h2>
      <p className="m-0 mb-4 mt-0.5 text-[12.5px] text-[var(--ed-muted)]">Private: only the Decko team reads it. Please don&apos;t include passwords or personal details.</p>
      {auth.status === "disabled" ? (
        <p role="note" className="m-0 rounded-lg bg-[var(--ed-subtle)] px-3 py-2 text-[12.5px] text-[var(--ed-muted)]">Feedback isn&apos;t turned on on this site, because accounts aren&apos;t set up.</p>
      ) : auth.status === "signed-out" ? (
        <div className="space-y-2">
          <p className="m-0 text-[12.5px] text-[var(--ed-ink2)]">{feedbackMessages["signed-out"]}</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/login?next=%2Fhelp" className="generate-button no-underline">Sign in</Link>
            <button type="button" disabled={guestBusy} onClick={() => { setGuestBusy(true); void startGuest().then((r) => { setGuestBusy(false); if (!r.ok) setState({ status: "error", text: "Guest trial isn't available right now. Please sign in." }); }); }}
              className="rounded-[9px] border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3.5 text-[12px] font-semibold text-[var(--ed-ink)]">{guestBusy ? "Starting…" : "Continue as guest"}</button>
          </div>
          {state.status === "error" && <p role="alert" className="m-0 text-[12px] text-[var(--ed-bad)]">{state.text}</p>}
        </div>
      ) : state.status === "sent" ? (
        <div role="status" className="space-y-3">
          <p className="m-0 flex items-center gap-2 text-[13px] font-semibold text-[var(--ed-good)]"><Check size={16} /> Thank you, it&apos;s sent.</p>
          <button type="button" onClick={() => setState({ status: "idle" })} className="border-0 bg-transparent p-0 text-[12.5px] font-semibold text-[var(--ed-accent)] underline">Send another</button>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-3" aria-busy={state.status === "sending"}>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-1.5 text-[11px] font-bold tracking-wide text-[var(--ed-muted)]">WHAT IS IT ABOUT?</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {kinds.map((k) => (
                <label key={k.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-[12px] ${kind === k.id ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)] text-[var(--ed-ink)]" : "border-[var(--ed-line)] text-[var(--ed-ink2)]"}`}>
                  <input type="radio" name="feedback-kind" value={k.id} checked={kind === k.id} onChange={() => setKind(k.id)} className="accent-[var(--ed-accent)]" /> {k.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold tracking-wide text-[var(--ed-muted)]">YOUR MESSAGE</span>
            <textarea value={message} maxLength={FEEDBACK_MAX} onChange={(e) => setMessage(e.target.value)} required
              placeholder={kind === "problem" ? "What did you do, and what happened? (For example: exported a PDF and slide 3 was blank.)" : "Tell us in a few words."}
              className="min-h-[130px] w-full resize-y rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 text-[13px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none" />
          </label>
          <span aria-hidden className="-mt-2 block text-right text-[10.5px] text-[var(--ed-faint)]">{message.length} / {FEEDBACK_MAX}</span>
          {hasEmail && (
            <label className="flex items-start gap-2 text-[12px] text-[var(--ed-ink2)]">
              <input type="checkbox" checked={canReply} onChange={(e) => setCanReply(e.target.checked)} className="mt-0.5 accent-[var(--ed-accent)]" />
              You may reply to my account email
            </label>
          )}
          {state.status === "error" && <p role="alert" className="m-0 text-[12px] text-[var(--ed-bad)]">{state.text}</p>}
          <button type="submit" disabled={state.status === "sending"} className="generate-button w-full justify-center">
            {state.status === "sending" ? <><Loader2 size={14} className="animate-spin" /> Sending…</> : <><Send size={14} /> Send feedback</>}
          </button>
        </form>
      )}
    </section>
  );
}

/** Only the path of a same-site page, so no query strings (which may hold ids) are sent. */
function safePath(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.origin !== window.location.origin) return undefined;
    return /^\/[A-Za-z0-9/_-]*$/.test(u.pathname) && u.pathname.length <= 200 ? u.pathname : undefined;
  } catch {
    return undefined;
  }
}
