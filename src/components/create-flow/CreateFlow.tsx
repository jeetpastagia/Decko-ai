"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Globe2, LayoutTemplate, LogIn, Loader2, RotateCcw, ShieldCheck, Sparkles, WandSparkles } from "lucide-react";
import { GenerationClientError, requestDeck, requestOutline } from "@/features/generation/client";
import { MAX_SLIDES, MIN_SLIDES, type GenerationRequest, type Outline } from "@/features/generation/schemas";
import { saveGenerationContext, saveLocalDeck } from "@/features/presentations/local-store";
import { cloud } from "@/features/presentations/cloud-client";
import { useAuth } from "@/features/auth/useAuth";
import { useAiUsage } from "@/components/account/UsageMeter";
import { defaultThemeId, themes } from "@/slide-engine/themes";
import { cleanOutline, OutlineEditor } from "./OutlineEditor";
import { SlideLengthPicker } from "./SlideLengthPicker";
import { ResearchSources } from "./ResearchSources";
import { AttachButton, AttachmentChips, useAttachments } from "@/components/attachments/Attachments";
import { clearPendingAttachments, peekPendingAttachments } from "@/features/attachments/handoff";
import { startGuest } from "@/features/auth/guest";
import { FREE_DECKS_PER_DAY } from "@/features/usage/limits";
import { clearTopicDraft, readTopicDraft, saveTopicDraft } from "@/features/generation/topic-draft";
import { getTemplate, type TemplateId } from "@/features/templates/catalog";
import { readTemplateChoice, saveTemplateChoice } from "@/features/templates/choice";
import { loadBrandKit, withBrandKit } from "@/features/brand/kit";

type Step = "details" | "outline";

const DEFAULT_FILES_TOPIC = "Make a clear presentation of the main content of the attached files.";
type Busy = null | "outline" | "slides";

const tones = [
  "Clear and professional", "Friendly and simple", "Inspiring", "Academic", "Persuasive",
  "Storytelling", "Conversational", "Technical and detailed", "Executive and concise", "Motivational", "Formal", "Light-hearted and fun"
];
const audienceSuggestions = ["General audience", "Students", "Teachers", "Executives", "Investors", "Customers", "Team members", "New employees", "Conference audience", "Kids", "Engineers", "Healthcare professionals"];
const languageSuggestions = ["English", "Hindi", "Gujarati", "Marathi", "Tamil", "Telugu", "Bengali", "Spanish", "French", "German", "Portuguese", "Arabic", "Japanese", "Chinese (Simplified)"];
const field = "w-full rounded-lg border border-[#e4e1ee] bg-white px-3 py-2 text-[13px] text-[#25233a] focus:border-[#8c72ff] focus:outline-none";
const label = "mb-1 block text-[11px] font-bold tracking-wide text-[#6e6c80]";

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
  const [busy, setBusy] = useState<Busy>(null);
  // Guest sign-ins turned off in Supabase: fall back to "sign in to create".
  const [guestOff, setGuestOff] = useState(false);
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

  async function makeOutline() {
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
    const request = tray.items.length && form.topic.trim().length < 3 ? { ...form, topic: DEFAULT_FILES_TOPIC } : form;
    if (request.topic.trim().length < 3) {
      setError(new GenerationClientError("Describe your topic in at least 3 characters, or attach a file.", "INVALID_REQUEST", false));
      return;
    }
    if (request !== form) setForm(request);
    const result = await run("outline", (signal) => requestOutline(request, signal, tray.items));
    if (result) {
      setOutline(result);
      setStep("outline");
    }
  }

  async function makeSlides() {
    if (!outline) return;
    const cleaned = cleanOutline(outline);
    const made = await run("slides", (signal) => requestDeck({ ...form, lengthMode: "exact", slideCount: Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, cleaned.slides.length)) }, cleaned, signal));
    // Your Brand Kit goes on every new deck (v3 Sprint 14).
    const deck = made ? withBrandKit(made, await loadBrandKit()) : undefined;
    if (deck) {
      saveGenerationContext({ topic: form.topic, audience: form.audience, tone: form.tone, language: form.language });
      clearTopicDraft();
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
  const retry = () => (step === "details" ? makeOutline() : makeSlides());
  const decksLeft = usage.status === "ready" ? Math.max(0, usage.usage.deck.limit - usage.usage.deck.used) : null;

  return (
    <div className="mx-auto max-w-[760px] px-5 py-8">
      <Link href="/" className="mb-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#6e6c80] no-underline hover:text-[#6246dc]"><ArrowLeft size={14} /> Back to home</Link>

      <div className="mb-6 flex items-center gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#efeaff] text-[#6246dc]"><WandSparkles size={20} /></div>
        <div>
          <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[24px] font-extrabold tracking-tight">Create with AI</h1>
          <p className="m-0 text-[12px] text-[#6e6c80]">Step {step === "details" ? 1 : 2} of 2 · {step === "details" ? "Describe your presentation" : "Review and edit the outline"}</p>
        </div>
      </div>

      {(auth.status === "signed-out" && !guestOff) || (auth.status === "signed-in" && auth.guest) ? (
        <p className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-[#e4dcff] bg-[#f6f3ff] px-4 py-3 text-[12px] text-[#4b3aa8]">
          <Sparkles size={14} aria-hidden />
          <span><b>No account needed.</b> Try one deck free as a guest. A free account gives you {FREE_DECKS_PER_DAY} new decks a day and keeps your work.</span>
          <Link href={auth.status === "signed-in" ? `/login?mode=sign-up&next=${encodeURIComponent("/create")}` : signInHref} className="font-semibold text-[#6246dc]">{auth.status === "signed-in" ? "Save your work" : "Sign in"}</Link>
        </p>
      ) : null}

      {auth.status === "signed-out" && guestOff && (
        <section className="rounded-2xl border border-[#e9e6f2] bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-[#efeaff] text-[#6246dc]"><LogIn size={20} /></div>
          <h2 className="m-0 text-[18px] font-extrabold text-[#25233a]">Sign in to create with AI</h2>
          <p className="mx-auto mb-4 mt-1 max-w-[420px] text-[13px] text-[#6e6c80]">It&apos;s free. Your presentations are saved to your account so you can open them on any device.</p>
          <Link href={signInHref} className="generate-button inline-flex no-underline">Sign in or create an account <ArrowRight size={15} /></Link>
        </section>
      )}

      {!(auth.status === "signed-out" && guestOff) && (
      <section className="rounded-2xl border border-[#e9e6f2] bg-white p-5 shadow-sm" aria-busy={busy !== null}>
        {step === "details" && (
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); makeOutline(); }}>
            {template && (
              <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e4dcff] bg-[#f6f3ff] px-3 py-2 text-[12px] text-[#4b3aa8]">
                <LayoutTemplate size={15} aria-hidden />
                <span><b>Template: {template.name}</b> · {template.motionLabel}. The AI follows its structure.</span>
                <Link href="/templates" className="ml-auto font-semibold text-[#6246dc]">Change</Link>
                <button type="button" onClick={() => chooseTemplate(null)} className="border-0 bg-transparent p-0 font-semibold text-[#6246dc] underline">Remove</button>
              </div>
            )}
            <label className="block">
              <span className={label}>WHAT IS YOUR PRESENTATION ABOUT?</span>
              <textarea className={`${field} min-h-[110px] resize-y`} value={form.topic} maxLength={1000} autoFocus onChange={(e) => set("topic", e.target.value)} onPaste={tray.dropProps.onPaste}
                placeholder={tray.items.length ? "What should the presentation do with these files? e.g. Summarise this report for my team in 8 slides" : "e.g. How AI is changing education — benefits, risks and what teachers can do"} />
            </label>
            <div {...tray.dropProps} className="-mt-3 rounded-lg">
              <div className="flex flex-wrap items-center gap-2">
                <AttachButton tray={tray} label="Attach files or photos" />
                <span className="text-[11px] text-[#8a88a0]">PDF, Word, PowerPoint, text or photos · up to 5 files · drop or paste here</span>
              </div>
              <AttachmentChips tray={tray} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className={label}>AUDIENCE</span><input className={field} list="audience-suggestions" value={form.audience} maxLength={100} onChange={(e) => set("audience", e.target.value)} /><datalist id="audience-suggestions">{audienceSuggestions.map((a) => <option key={a} value={a} />)}</datalist></label>
              <label className="block"><span className={label}>TONE</span>
                <select className={field} value={form.tone} onChange={(e) => set("tone", e.target.value)}>{tones.map((t) => <option key={t}>{t}</option>)}</select>
              </label>
              <label className="block"><span className={label}>LANGUAGE</span><input className={field} list="language-suggestions" value={form.language} maxLength={40} onChange={(e) => set("language", e.target.value)} /><datalist id="language-suggestions">{languageSuggestions.map((l) => <option key={l} value={l} />)}</datalist></label>
            </div>
            <SlideLengthPicker value={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />
            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset className="m-0 border-0 p-0">
                <legend className={label}>HOW MUCH DETAIL?</legend>
                <div role="radiogroup" aria-label="Detail level" className="grid grid-cols-2 gap-2">
                  {([["detailed", "Detailed", "Full, informative points"], ["concise", "Concise", "Short phrases"]] as const).map(([id, name, hint]) => (
                    <button key={id} type="button" role="radio" aria-checked={form.detail === id} onClick={() => set("detail", id)}
                      className={`rounded-xl border-2 bg-white p-2.5 text-left ${form.detail === id ? "border-[#6a4ee6] bg-[#faf8ff]" : "border-[#eae9f1] hover:border-[#d8ceff]"}`}>
                      <span className="block text-[12px] font-bold text-[#25233a]">{name}</span>
                      <span className="block text-[10.5px] text-[#6e6c80]">{hint}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="m-0 border-0 p-0">
                <legend className={label}>ENDING</legend>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-[#eae9f1] bg-white p-2.5">
                  <input type="checkbox" checked={form.thankYouSlide} onChange={(e) => set("thankYouSlide", e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#6a4ee6]" />
                  <span><span className="block text-[12px] font-bold text-[#25233a]">End with a &quot;Thank you&quot; slide</span><span className="block text-[10.5px] text-[#6e6c80]">Adds one closing slide that invites questions</span></span>
                </label>
              </fieldset>
            </div>
            <fieldset className="m-0 border-0 p-0">
              <legend className={label}>SOURCES</legend>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-[#eae9f1] bg-white p-2.5">
                <input type="checkbox" checked={form.research} onChange={(e) => set("research", e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#6a4ee6]" />
                <span>
                  <span className="flex items-center gap-1.5 text-[12px] font-bold text-[#25233a]"><Globe2 size={13} className="text-[#6246dc]" aria-hidden /> Research the web and cite sources</span>
                  <span className="block text-[10.5px] text-[#6e6c80]">Finds current facts with Google Search. Slides cite them, and the deck ends with clickable sources{tray.items.length ? " (your files are listed too)" : ""}.</span>
                </span>
              </label>
            </fieldset>
            <fieldset className="m-0 border-0 p-0">
              <legend className={label}>THEME</legend>
              <div className="flex flex-wrap gap-2">
                {themes.map((t) => (
                  <button key={t.id} type="button" aria-pressed={form.themeId === t.id} onClick={() => set("themeId", t.id)}
                    className={`flex items-center gap-2 rounded-lg border-2 bg-white px-2 py-1.5 text-[12px] ${form.themeId === t.id ? "border-[#6a4ee6]" : "border-[#eae9f1]"}`}>
                    <span className="h-4 w-4 rounded-full" style={{ background: `linear-gradient(135deg, ${t.colors.background} 50%, ${t.colors.accent} 50%)`, boxShadow: "inset 0 0 0 1px #0002" }} />
                    {t.name}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="m-0 flex items-center gap-1.5 text-[11px] text-[#6e6c80]"><ShieldCheck size={14} /> Your topic{tray.items.length ? ", attached files" : ""} and outline are sent to Google Gemini to generate content{form.research ? ", and the topic is searched with Google Search" : ""}.</p>
              <button type="submit" disabled={busy !== null || tray.busy} className="generate-button">{busy === "outline" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Generate outline <ArrowRight size={15} /></button>
            </div>
          </form>
        )}

        {step === "outline" && outline && (
          <div className="space-y-4">
            <ResearchSources outline={outline} />
            <OutlineEditor outline={outline} onChange={setOutline} />
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0eef6] pt-4">
              <div className="flex gap-2">
                <button type="button" disabled={busy !== null} onClick={() => setStep("details")} className="flex items-center gap-1.5 rounded-lg border border-[#eae9f1] bg-white px-3 py-2 text-[12px] font-semibold"><ArrowLeft size={14} /> Edit details</button>
                <button type="button" disabled={busy !== null} onClick={makeOutline} className="flex items-center gap-1.5 rounded-lg border border-[#eae9f1] bg-white px-3 py-2 text-[12px] font-semibold"><RotateCcw size={14} /> New outline</button>
              </div>
              <button type="button" disabled={busy !== null} onClick={makeSlides} className="generate-button">{busy === "slides" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Generate {outline.slides.length} slides <ArrowRight size={15} /></button>
            </div>
          </div>
        )}

        {busy && (
          <div role="status" className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-[#f6f3ff] px-4 py-3 text-[12px] text-[#4b3aa8]">
            <span className="flex items-center gap-2"><Loader2 size={15} className="animate-spin" />
              {busy === "outline" ? (form.research ? "Researching the web and planning your story…" : "Planning your story…") : "Writing and designing your slides…"} {elapsed}s
              {elapsed > 25 && <span className="text-[#6e6c80]"> — the AI is busy, still working</span>}
            </span>
            <button type="button" onClick={cancel} className="rounded-md border border-[#d8ceff] bg-white px-2.5 py-1 text-[11px] font-semibold">Cancel</button>
          </div>
        )}

        {error && !busy && (
          <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f3c9d1] bg-[#fff5f7] px-4 py-3 text-[12px] text-[#8a1f35]">
            <span>{error.message}</span>
            {error.retryable && <button type="button" onClick={retry} className="rounded-md border border-[#f3c9d1] bg-white px-2.5 py-1 text-[11px] font-semibold">Try again</button>}
            {error.code === "GUEST_QUOTA_EXCEEDED" && <Link href={`/login?mode=sign-up&next=${encodeURIComponent("/create")}`} className="rounded-md border border-[#f3c9d1] bg-white px-2.5 py-1 text-[11px] font-semibold text-inherit no-underline">Create free account</Link>}
            {error.code === "UNAUTHENTICATED" && <Link href={signInHref} className="rounded-md border border-[#f3c9d1] bg-white px-2.5 py-1 text-[11px] font-semibold text-inherit no-underline">Sign in</Link>}
          </div>
        )}

        {decksLeft !== null && (
          <p className="m-0 mt-4 text-right text-[11px] text-[#8a889c]">
            {decksLeft} of {usage.status === "ready" ? usage.usage.deck.limit : 0} new decks left today · <Link href="/account" className="text-[#6246dc]">Usage</Link>
          </p>
        )}
      </section>
      )}
    </div>
  );
}
