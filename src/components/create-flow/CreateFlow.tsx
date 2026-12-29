"use client";

import { SuggestInput } from "./SuggestInput";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Circle, Globe2, History, LayoutTemplate, LogIn, Loader2, RotateCcw, ShieldCheck, Sparkles, WandSparkles } from "lucide-react";
import { GenerationClientError, requestDeck, requestOutline } from "@/features/generation/client";
import { MAX_SLIDES, MIN_SLIDES, type GenerationRequest, type Outline } from "@/features/generation/schemas";
import { saveGenerationContext, saveLocalDeck, useLocalDeck } from "@/features/presentations/local-store";
import { cloud } from "@/features/presentations/cloud-client";
import { useAuth } from "@/features/auth/useAuth";
import { useAiUsage } from "@/components/account/UsageMeter";
import { defaultThemeId, themes } from "@/slide-engine/themes";
import { cleanOutline, OutlineEditor } from "./OutlineEditor";
import { SlideLengthPicker } from "./SlideLengthPicker";
import { describePromptRules, readPromptRules } from "@/features/generation/prompt-rules";
import { ResearchSources } from "./ResearchSources";
import { OutlinePlan } from "./OutlinePlan";
import { AppShell } from "@/components/shell/AppShell";
import { AttachButton, AttachmentChips, useAttachments } from "@/components/attachments/Attachments";
import { clearPendingAttachments, peekPendingAttachments } from "@/features/attachments/handoff";
import { startGuest } from "@/features/auth/guest";
import { FREE_DECKS_PER_DAY } from "@/features/usage/limits";
import { clearTopicDraft, readTopicDraft, saveTopicDraft } from "@/features/generation/topic-draft";
import { getTemplate, type TemplateId } from "@/features/templates/catalog";
import { readTemplateChoice, saveTemplateChoice } from "@/features/templates/choice";
import { loadBrandKit, withBrandKit } from "@/features/brand/kit";
import { clearCreateDraft, fallbackNotice, readCreateDraft, saveCreateDraft, saveDeckNotice } from "@/features/generation/create-draft";
import { stageLabel, stepsFor, type GenerationStage } from "@/features/generation/stages";

type Step = "details" | "outline";

const DEFAULT_FILES_TOPIC = "Make a clear presentation of the main content of the attached files.";
type Busy = null | "outline" | "slides";

const tones = [
  "Clear and professional", "Friendly and simple", "Inspiring", "Academic", "Persuasive",
  "Storytelling", "Conversational", "Technical and detailed", "Executive and concise", "Motivational", "Formal", "Light-hearted and fun"
];
const audienceSuggestions = ["General audience", "Students", "Teachers", "Executives", "Investors", "Customers", "Team members", "New employees", "Conference audience", "Kids", "Engineers", "Healthcare professionals"];
const languageSuggestions = ["English", "Hindi", "Gujarati", "Marathi", "Tamil", "Telugu", "Bengali", "Spanish", "French", "German", "Portuguese", "Arabic", "Japanese", "Chinese (Simplified)"];
const field = "w-full rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 text-[13px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";
const label = "mb-1 block text-[11px] font-bold tracking-wide text-[var(--ed-muted)]";

function useElapsed(active: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - started) / 1000)), 500);
    return () => {
      clearInterval(timer);
      setSeconds(0);
    };
  }, [active]);
  return seconds;
}

export function CreateFlow({ initialTopic = "" }: { initialTopic?: string }) {
  const router = useRouter();
  const auth = useAuth();
  const [step, setStep] = useState<Step>("details");
  const [form, setForm] = useState<GenerationRequest>({
    topic: initialTopic.slice(0, 1000),
    audience: "General audience",
    tone: tones[0],
    language: "English",
    lengthMode: "auto",
    slideCount: 7,
    durationMinutes: 10,
    themeId: defaultThemeId,
    thankYouSlide: true,
    detail: "detailed",
    research: false
  });
  // Files attached on the home page arrive here; more can be added below the topic.
  const tray = useAttachments(peekPendingAttachments);
  useEffect(() => clearPendingAttachments(), []);
  // The topic from Home (or from before the sign-in detour) comes via sessionStorage, never the URL.
  useEffect(() => {
    const draft = readTopicDraft();
    if (draft) setForm((f) => (f.topic ? f : { ...f, topic: draft })); // eslint-disable-line react-hooks/set-state-in-effect -- read once after mount
    if (new URLSearchParams(window.location.search).has("topic")) window.history.replaceState(null, "", "/create");
  }, []);
  useEffect(() => saveTopicDraft(form.topic), [form.topic]);
  // A template picked in the gallery (v3 Sprint 14): its theme and length become the starting point.
  const chooseTemplate = (id: TemplateId | null) => {
    saveTemplateChoice(id);
    const t = getTemplate(id);
    setForm((f) => (t
      ? { ...f, templateId: t.id, themeId: t.themeId, lengthMode: "exact", slideCount: Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, t.slides.length)), thankYouSlide: false }
      : { ...f, templateId: undefined }));
  };
  useEffect(() => {
    const id = readTemplateChoice();
    if (id) chooseTemplate(id); // eslint-disable-line react-hooks/set-state-in-effect -- read once from sessionStorage after mount
    // Otherwise the Brand Kit's default template (if any).
    else void loadBrandKit().then((kit) => { if (kit.defaultTemplateId) chooseTemplate(kit.defaultTemplateId); });
  }, []);
  const template = getTemplate(form.templateId);
  const [outline, setOutline] = useState<Outline | null>(null);
  /** True when the outline came back from before a reload or a failed try (v4 Sprint 21). */
  const [restored, setRestored] = useState(false);
  const [stage, setStage] = useState<GenerationStage | null>(null);
  const draftReady = useRef(false);
  useEffect(() => {
    const draft = readCreateDraft();
    // A new topic from Home wins over an old draft.
    const fresh = readTopicDraft() || initialTopic;
    if (draft?.outline && (!fresh || fresh.trim() === draft.form.topic.trim())) {
      setForm(draft.form); // eslint-disable-line react-hooks/set-state-in-effect -- read once from sessionStorage after mount
      setOutline(draft.outline);
      setStep("outline");
      setRestored(true);
    }
    draftReady.current = true;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, after mount
  useEffect(() => {
    if (draftReady.current && outline) saveCreateDraft({ form, outline });
  }, [form, outline]);
  const [busy, setBusy] = useState<Busy>(null);
  // Guest sign-ins turned off in Supabase: fall back to "sign in to create".
  const [guestOff, setGuestOff] = useState(false);
  const localDeck = useLocalDeck();
  const [error, setError] = useState<GenerationClientError | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const elapsed = useElapsed(busy !== null);
  const usage = useAiUsage(auth.status === "signed-in");
  const signInHref = `/login?next=${encodeURIComponent("/create")}`; // the topic waits in sessionStorage

  const set = <K extends keyof GenerationRequest>(key: K, value: GenerationRequest[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function run<T>(kind: Exclude<Busy, null>, task: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(kind);
    setError(null);
    setStage(null);
    try {
      return await task(controller.signal);
    } catch (e) {
      const err = e instanceof GenerationClientError ? e : new GenerationClientError("Something went wrong.", "UNKNOWN", true);
      if (err.code !== "CANCELLED") setError(err);
      return undefined;
    } finally {
      if (abortRef.current === controller) setBusy(null);
      if (usage.status === "ready") usage.refresh();
    }
  }

  /** Plan the outline. `topic` replaces the prompt first (a clarification or a reframed topic). */
  async function makeOutline(topic?: string) {
    // Guest trial: no account needed. A guest session starts on the first "Create".
    if (auth.status === "signed-out") {
      setBusy("outline");
      const guest = await startGuest();
      setBusy(null);
      if (!guest.ok) {
        if (guest.reason === "off") setGuestOff(true);
        else setError(new GenerationClientError("Couldn't start your free try. Please try again.", "UNKNOWN", true));
        return;
      }
    }
    // With files attached, the text box is optional: the files are the content.
    const base = topic !== undefined ? { ...form, topic } : form;
    const request = tray.items.length && base.topic.trim().length < 3 ? { ...base, topic: DEFAULT_FILES_TOPIC } : base;
    if (request.topic.trim().length < 3) {
      setError(new GenerationClientError("Describe your topic in at least 3 characters, or attach a file.", "INVALID_REQUEST", false));
      return;
    }
    if (request !== form) setForm(request);
    const result = await run("outline", (signal) => requestOutline(request, signal, tray.items, setStage));
    if (result) {
      setOutline(result);
      setStep("outline");
      setRestored(false);
    }
  }

  async function makeSlides() {
    if (!outline) return;
    const cleaned = cleanOutline(outline);
    const made = await run("slides", (signal) => requestDeck({ ...form, lengthMode: "exact", slideCount: Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, cleaned.slides.length)) }, cleaned, signal, setStage));
    // Your Brand Kit goes on every new deck (v3 Sprint 14).
    const deck = made ? withBrandKit(made.deck, await loadBrandKit()) : undefined;
    if (deck) {
      saveGenerationContext({ topic: form.topic, audience: form.audience, tone: form.tone, language: form.language });
      const notice = fallbackNotice(made!.fallback);
      if (notice) saveDeckNotice(notice);
      clearTopicDraft();
      clearCreateDraft();
      saveTemplateChoice(null);
      // Signed in: save straight to the account. If that fails, fall back to this browser so nothing is lost.
      if (auth.status === "signed-in") {
        try {
          const created = await cloud.create(deck);
          router.push(`/editor?id=${created.id}`);
          return;
        } catch {
          /* fall through to the browser copy */
        }
      }
      if (!saveLocalDeck(deck)) {
        setError(new GenerationClientError("Your deck was created but couldn't be saved in this browser (storage full or blocked).", "STORAGE", false));
        return;
      }
      router.push("/editor");
    }
  }

  const cancel = () => abortRef.current?.abort();
  const startOver = () => {
    clearCreateDraft();
    setOutline(null);
    setRestored(false);
    setStep("details");
  };
  const retry = () => (step === "details" ? makeOutline() : makeSlides());
  // A clarification replaces any earlier one; both stay visible (and editable) in the prompt box.
  const withLine = (line: string) => {
    const kept = form.topic.replace(/\n?Clarification: .*$/u, "").trimEnd();
    return `${kept.slice(0, 1000 - line.length - 1)}\n${line}`;
  };
  const clarify = (answer: string) => makeOutline(withLine(`Clarification: ${answer}`));
  // Blocked topics: most are fine framed as education or awareness (v4 Sprint 19A).
  const REFRAME = "Treat it as an educational awareness presentation.";
  const reframe = () => makeOutline(form.topic.includes(REFRAME) ? form.topic : `${form.topic.trimEnd().slice(0, 1000 - REFRAME.length - 1)} ${REFRAME}`);
  const decksLeft = usage.status === "ready" ? Math.max(0, usage.usage.deck.limit - usage.usage.deck.used) : null;

  const promptRules = readPromptRules(form.topic);
  const promptRuleNote = describePromptRules(promptRules);

  // The topic box stays our big prompt box (owner's choice), in both steps.
  const promptBox = (compact: boolean) => (
    <>
      <label className="block">
        <span className={label}>WHAT IS YOUR PRESENTATION ABOUT?</span>
        <textarea className={`${field} ${compact ? "min-h-[96px]" : "min-h-[130px] text-[14px]"} resize-y`} value={form.topic} maxLength={1000} autoFocus={!compact} onChange={(e) => set("topic", e.target.value)} onPaste={tray.dropProps.onPaste}
          placeholder={tray.items.length ? "What should the presentation do with these files? e.g. Summarise this report for my team in 8 slides" : "e.g. How AI is changing education — benefits, risks and what teachers can do"} />
      </label>
      {promptRuleNote && <p className="mt-1.5 text-[11px] font-semibold text-[var(--ed-accent)]" role="status">{promptRuleNote}{promptRules.slides || promptRules.thankYouSlide !== undefined ? " This overrides the length settings." : ""}</p>}
      <div {...tray.dropProps} className="mt-2 rounded-lg">
        <div className="flex flex-wrap items-center gap-2">
          <AttachButton tray={tray} label={compact ? "Add source document" : "Attach files or photos"} />
          {!compact && <span className="text-[11px] text-[var(--ed-faint)]">PDF, Word, PowerPoint, text or photos · up to 5 files · drop or paste here</span>}
        </div>
        <AttachmentChips tray={tray} />
      </div>
    </>
  );

  const researchToggle = (
    <label className="choice flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-[var(--ed-line)] bg-[var(--ed-surface)] p-2.5">
      <input type="checkbox" checked={form.research} onChange={(e) => set("research", e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--ed-accent)]" />
      <span>
        <span className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--ed-ink)]"><Globe2 size={13} className="text-[var(--ed-accent)]" aria-hidden /> Research the web and cite sources</span>
        <span className="block text-[10.5px] text-[var(--ed-muted)]">Finds current facts with Google Search. Slides cite them, and the deck ends with clickable sources{tray.items.length ? " (your files are listed too)" : ""}.</span>
      </span>
    </label>
  );

  // Audience, tone, language and theme: the "presentation setup" panel (UI PDF p4).
  const setup = (
    <div className="space-y-4">
      <div><span className={label} aria-hidden>AUDIENCE</span><SuggestInput className={field} label="Audience" value={form.audience} maxLength={100} options={audienceSuggestions} onChange={(v) => set("audience", v)} /></div>
      <label className="block"><span className={label}>TONE</span>
        <select className={field} value={form.tone} onChange={(e) => set("tone", e.target.value)}>{tones.map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <div><span className={label} aria-hidden>LANGUAGE</span><SuggestInput className={field} label="Language" value={form.language} maxLength={40} options={languageSuggestions} onChange={(v) => set("language", v)} /></div>
      <fieldset className="m-0 border-0 p-0">
        <legend className={label}>THEME</legend>
        <div className="grid grid-cols-2 gap-2">
          {themes.map((t) => (
            <button key={t.id} type="button" aria-pressed={form.themeId === t.id} onClick={() => set("themeId", t.id)}
              className={`choice flex items-center gap-2 rounded-lg border-2 bg-[var(--ed-surface)] px-2 py-1.5 text-left text-[12px] ${form.themeId === t.id ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)] font-semibold" : "border-[var(--ed-line)]"}`}>
              <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: `linear-gradient(135deg, ${t.colors.background} 50%, ${t.colors.accent} 50%)`, boxShadow: "inset 0 0 0 1px #0002" }} />
              <span className="truncate">{t.name}</span>
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );

  const panelTitle = "m-0 font-[family-name:var(--font-manrope)] text-[16px] font-extrabold text-[var(--ed-ink)]";
  const panelHint = "m-0 mb-4 mt-0.5 text-[12px] text-[var(--ed-muted)]";

  return (
    <AppShell active="create" crumb="Create with AI">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--ed-accent-soft)] text-[var(--ed-accent)]"><WandSparkles size={20} /></div>
          <div>
            <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[26px] font-extrabold tracking-tight">Create with AI</h1>
            <p className="m-0 text-[12px] text-[var(--ed-muted)]">Step {step === "details" ? 1 : 2} of 2 · {step === "details" ? "Describe your presentation" : "Review and edit the outline"}</p>
          </div>
        </div>
        <ol className="stepper m-0 list-none p-0" aria-label="Steps">
          <li aria-current={step === "details" ? "step" : undefined} className={step === "outline" ? "done" : undefined}><span className="dot">1</span> Describe</li>
          <li aria-hidden><span className={`line${step === "outline" ? " done" : ""}`} /></li>
          <li aria-current={step === "outline" ? "step" : undefined}><span className="dot">2</span> Review outline</li>
        </ol>
      </div>

      {(auth.status === "signed-out" && !guestOff) || (auth.status === "signed-in" && auth.guest) ? (
        <p className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-4 py-3 text-[12px] text-[var(--ed-accent-ink)]">
          <Sparkles size={14} aria-hidden />
          <span><b>No account needed.</b> Try one deck free as a guest. A free account gives you {FREE_DECKS_PER_DAY} new decks a day and keeps your work.</span>
          <Link href={auth.status === "signed-in" ? `/login?mode=sign-up&next=${encodeURIComponent("/create")}` : signInHref} className="link-grow font-semibold text-[var(--ed-accent)]">{auth.status === "signed-in" ? "Save your work" : "Sign in"}</Link>
        </p>
      ) : null}

      {/* D08: say it before any work is done, not after the new deck has replaced the old one. */}
      {auth.status === "disabled" && localDeck && (
        <p role="note" className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-[var(--ed-warn-line)] bg-[var(--ed-warn-bg)] px-4 py-3 text-[12px] text-[var(--ed-warn)]">
          <AlertTriangle size={14} aria-hidden />
          <span>This browser keeps one deck. A new deck replaces <b>{localDeck.title}</b>, so export it first if you need it.</span>
          <Link href="/editor" className="link-grow font-semibold text-inherit">Open it to export</Link>
        </p>
      )}
      {auth.status === "signed-out" && guestOff && (
        <section className="panel p-6 text-center">
          <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-[var(--ed-accent-soft)] text-[var(--ed-accent)]"><LogIn size={20} /></div>
          <h2 className="m-0 text-[18px] font-extrabold text-[var(--ed-ink)]">Sign in to create with AI</h2>
          <p className="mx-auto mb-4 mt-1 max-w-[420px] text-[13px] text-[var(--ed-muted)]">It&apos;s free. Your presentations are saved to your account so you can open them on any device.</p>
          <Link href={signInHref} className="generate-button inline-flex no-underline" style={{ width: "auto" }}>Sign in or create an account <ArrowRight size={15} className="nudge" /></Link>
        </section>
      )}

      {!(auth.status === "signed-out" && guestOff) && (
      <div aria-busy={busy !== null}>
        {step === "details" && (
          <form className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]" onSubmit={(e) => { e.preventDefault(); makeOutline(); }}>
            <section className="panel space-y-5 p-5" aria-labelledby="describe-heading">
              <div>
                <h2 id="describe-heading" className={panelTitle}>Describe your presentation</h2>
                <p className={panelHint}>One idea is enough. Attach notes or a report and Decko builds from them.</p>
                {template && (
                  <div role="status" className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-3 py-2 text-[12px] text-[var(--ed-accent-ink)]">
                    <LayoutTemplate size={15} aria-hidden />
                    <span><b>Template: {template.name}</b> · {template.motionLabel}. The AI follows its structure.</span>
                    <Link href="/templates" className="link-grow ml-auto font-semibold text-[var(--ed-accent)]">Change</Link>
                    <button type="button" onClick={() => chooseTemplate(null)} className="border-0 bg-transparent p-0 font-semibold text-[var(--ed-accent)] underline">Remove</button>
                  </div>
                )}
                {promptBox(false)}
              </div>
              <div><SlideLengthPicker value={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <fieldset className="m-0 border-0 p-0">
                  <legend className={label}>HOW MUCH DETAIL?</legend>
                  <div role="radiogroup" aria-label="Detail level" className="grid grid-cols-2 gap-2">
                    {([["detailed", "Detailed", "Full, informative points"], ["concise", "Concise", "Short phrases"]] as const).map(([id, name, hint]) => (
                      <button key={id} type="button" role="radio" aria-checked={form.detail === id} onClick={() => set("detail", id)}
                        className={`choice rounded-xl border-2 bg-[var(--ed-surface)] p-2.5 text-left ${form.detail === id ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)]" : "border-[var(--ed-line)]"}`}>
                        <span className="block text-[12px] font-bold text-[var(--ed-ink)]">{name}</span>
                        <span className="block text-[10.5px] text-[var(--ed-muted)]">{hint}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="m-0 border-0 p-0">
                  <legend className={label}>ENDING</legend>
                  <label className="choice flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-[var(--ed-line)] bg-[var(--ed-surface)] p-2.5">
                    <input type="checkbox" checked={form.thankYouSlide} onChange={(e) => set("thankYouSlide", e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--ed-accent)]" />
                    <span><span className="block text-[12px] font-bold text-[var(--ed-ink)]">End with a &quot;Thank you&quot; slide</span><span className="block text-[10.5px] text-[var(--ed-muted)]">Adds one closing slide that invites questions</span></span>
                  </label>
                </fieldset>
              </div>
              <fieldset className="m-0 border-0 p-0">
                <legend className={label}>SOURCES</legend>
                {researchToggle}
              </fieldset>
            </section>

            <aside className="panel p-5 lg:sticky lg:top-[86px]" aria-labelledby="setup-heading">
              <h2 id="setup-heading" className={panelTitle}>Your presentation setup</h2>
              <p className={panelHint}>Who it&apos;s for and how it looks. You can change all of it later.</p>
              {setup}
              <div className="mt-5 space-y-3 border-t border-[var(--ed-line-soft)] pt-4">
                <button type="submit" disabled={busy !== null || tray.busy} className="generate-button w-full justify-center text-[13px]">{busy === "outline" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Generate outline <ArrowRight size={15} className="nudge" /></button>
                <p className="m-0 flex items-start gap-1.5 text-[11px] text-[var(--ed-muted)]"><ShieldCheck size={14} className="mt-px shrink-0" /> <span>Your topic{tray.items.length ? ", attached files" : ""} and outline are sent to Google Gemini to generate content{form.research ? ", and the topic is searched with Google Search" : ""}.</span></p>
              </div>
            </aside>
          </form>
        )}

        {step === "outline" && outline && (
          <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
            <aside className="panel p-5 lg:sticky lg:top-[86px]" aria-labelledby="setup-heading">
              <h2 id="setup-heading" className={panelTitle}>Your presentation setup</h2>
              <p className={panelHint}>Change anything here, then regenerate the outline.</p>
              <div className="space-y-4">
                <div>{promptBox(true)}</div>
                {setup}
                {researchToggle}
              </div>
            </aside>

            <section className="panel p-5" aria-labelledby="outline-heading">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="outline-heading" className={panelTitle}>Review your outline</h2>
                  <p className="m-0 mt-0.5 text-[12px] text-[var(--ed-muted)]">Edit, reorder or remove slides. Nothing is written until you generate.</p>
                </div>
                <button type="button" disabled={busy !== null} onClick={() => makeOutline()} className="soft-button"><RotateCcw size={14} /> Regenerate outline</button>
              </div>
              {restored && (
                <p role="status" className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--ed-accent-soft)] px-3 py-2 text-[12px] text-[var(--ed-accent-ink)]">
                  <History size={14} aria-hidden /> <span>Your outline from before is back, so nothing is lost.</span>
                  <button type="button" onClick={startOver} className="ml-auto border-0 bg-transparent p-0 font-semibold text-[var(--ed-accent)] underline">Start over</button>
                </p>
              )}
              <div className="space-y-4">
                {outline.plan && <OutlinePlan plan={outline.plan} disabled={busy !== null} onClarify={clarify} />}
                <ResearchSources outline={outline} />
                <OutlineEditor outline={outline} onChange={setOutline} />
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ed-line-soft)] pt-4">
                <button type="button" disabled={busy !== null} onClick={() => setStep("details")} className="soft-button"><ArrowLeft size={14} /> Back</button>
                <button type="button" disabled={busy !== null} onClick={makeSlides} className="generate-button text-[13px]" style={{ width: "auto" }}>{busy === "slides" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Generate {outline.slides.length} slides <ArrowRight size={15} className="nudge" /></button>
              </div>
            </section>
          </div>
        )}

        {busy && (
          <div role="status" aria-label="Progress" className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-xl bg-[var(--ed-accent-soft)] px-4 py-3 text-[12px] text-[var(--ed-accent-ink)]">
            <Progress busy={busy} stage={stage} research={form.research} elapsed={elapsed} />
            <button type="button" onClick={cancel} className="soft-button">Cancel</button>
          </div>
        )}

        {error && !busy && (
          <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ed-bad-line)] bg-[var(--ed-bad-bg)] px-4 py-3 text-[12px] text-[var(--ed-bad-ink)]">
            <span>
              {error.message}
              {step === "outline" && outline && error.code !== "CANCELLED" && <> Your outline is kept.</>}
              {error.refunded && <> This try didn&apos;t count toward today&apos;s limit.</>}
              {error.code === "AI_RATE_LIMITED" && error.retryAfterSeconds && <> Wait about {error.retryAfterSeconds} s before trying again.</>}
            </span>
            {error.retryable && <button type="button" onClick={retry} className="rounded-md border border-[var(--ed-bad-line)] bg-[var(--ed-surface)] px-2.5 py-1 text-[11px] font-semibold">Try again</button>}
            {error.code === "AI_BLOCKED" && !form.topic.includes(REFRAME) && <button type="button" onClick={reframe} className="rounded-md border border-[var(--ed-bad-line)] bg-[var(--ed-surface)] px-2.5 py-1 text-[11px] font-semibold">Try as an educational topic</button>}
            {error.code === "GUEST_QUOTA_EXCEEDED" && <Link href={`/login?mode=sign-up&next=${encodeURIComponent("/create")}`} className="rounded-md border border-[var(--ed-bad-line)] bg-[var(--ed-surface)] px-2.5 py-1 text-[11px] font-semibold text-inherit no-underline">Create free account</Link>}
            {error.code === "UNAUTHENTICATED" && <Link href={signInHref} className="rounded-md border border-[var(--ed-bad-line)] bg-[var(--ed-surface)] px-2.5 py-1 text-[11px] font-semibold text-inherit no-underline">Sign in</Link>}
          </div>
        )}

        {decksLeft !== null && (
          <p className="m-0 mt-4 text-right text-[11px] text-[var(--ed-faint)]">
            {decksLeft} of {usage.status === "ready" ? usage.usage.deck.limit : 0} new decks left today · <Link href="/account" className="link-grow text-[var(--ed-accent)]">Usage</Link>
          </p>
        )}
      </div>
      )}
    </AppShell>
  );
}

/**
 * The steps of the current request (v4 Sprint 21): done ones ticked, the current one
 * spinning, with live counts ("Writing slides (4 of 9)"). Before the first step arrives
 * (or from a server that doesn't stream) the first step is shown as current.
 */
function Progress({ busy, stage, research, elapsed }: { busy: "outline" | "slides"; stage: GenerationStage | null; research: boolean; elapsed: number }) {
  const steps = stepsFor(busy, { research });
  const current = stage && steps.includes(stage.stage) ? steps.indexOf(stage.stage) : 0;
  return (
    <div className="min-w-0">
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0" aria-label="Steps">
        {steps.map((name, i) => (
          <li key={name} aria-current={i === current ? "step" : undefined} className={`flex items-center gap-1.5 ${i > current ? "text-[var(--ed-muted)]" : "font-semibold"}`}>
            {i < current ? <Check size={14} aria-label="done" /> : i === current ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Circle size={10} aria-hidden />}
            {i === current && stage?.stage === name ? stageLabel(stage) : stageLabel(name)}
          </li>
        ))}
      </ol>
      <p className="m-0 mt-1 text-[11px] text-[var(--ed-muted)]">{elapsed}s{elapsed > 25 ? " — the AI is busy, still working" : ""}</p>
    </div>
  );
}
