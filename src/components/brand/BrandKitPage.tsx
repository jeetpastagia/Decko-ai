"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Trash2, Upload } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { brandTheme, getTheme, themes } from "@/slide-engine/themes";
import { buildSlide } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { fontIds, fonts, type FontId } from "@/slide-engine/fonts";
import { contrastRatio } from "@/slide-engine/validation/contrast";
import { getTemplate, templates } from "@/features/templates/catalog";
import { brandFromKit, prepareLogo, useBrandKit, type BrandKit } from "@/features/brand/kit";

const card = "rounded-2xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-4";
const h2 = "m-0 text-[14px] font-bold";
const hint = "m-0 mt-0.5 text-[11.5px] text-[var(--ed-muted)]";
const field = "w-full rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 py-2 text-[13px] text-[var(--ed-ink)] outline-none focus:border-[var(--ed-focus)]";
const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Brand Kit (v3 Sprint 14, UI design PDF page 8): logo, brand colours, fonts,
 * footer and default template, with a live preview. New decks get it
 * automatically; existing decks get it from the editor's Design tab.
 */
export function BrandKitPage() {
  const { kit: savedKit, ready, save, inAccount } = useBrandKit();
  const [draft, setDraft] = useState<BrandKit | null>(null);
  const kit = draft ?? savedKit;
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [previewTheme, setPreviewTheme] = useState<string | null>(null);
  const set = (patch: Partial<BrandKit>) => { setDraft({ ...kit, ...patch }); setStatus("idle"); };
  const dirty = draft !== null;

  // Leaving with unsaved changes: ask first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function onSave() {
    setStatus("saving");
    setError(null);
    try {
      await save(kit);
      setDraft(null);
      setStatus("saved");
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : "Couldn't save. Please try again.");
    }
  }

  const themeId = previewTheme ?? getTemplate(kit.defaultTemplateId)?.themeId ?? "paper-light";
  return (
    <AppShell active="brand" crumb="Brand kit">
      <div className="text-[var(--ed-ink)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[30px] font-extrabold tracking-tight">Brand kit</h1>
            <p className="m-0 mt-1 text-[13px] text-[var(--ed-muted)]">Your logo, colours and fonts, put on your presentations automatically.</p>
          </div>
          <div className="flex items-center gap-3">
            <span role="status" className="text-[12px] text-[var(--ed-muted)]">
              {status === "saved" ? <span className="flex items-center gap-1 text-[var(--ed-good)]"><Check size={14} /> Saved{inAccount ? " to your account" : " in this browser"}</span>
                : dirty ? "Unsaved changes" : !ready ? "Loading…" : inAccount ? "Saved to your account" : "Saved in this browser"}
            </span>
            <button type="button" onClick={() => void onSave()} disabled={!dirty || status === "saving"}
              className="flex items-center gap-1.5 rounded-lg border-0 bg-[var(--ed-accent)] px-4 py-2 text-[13px] font-semibold text-[var(--ed-on-accent)] hover:bg-[var(--ed-accent-hover)] disabled:opacity-50">
              {status === "saving" && <Loader2 size={14} className="animate-spin" />} Save changes
            </button>
          </div>
        </div>
        {error && <p role="alert" className="m-0 mt-3 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[12px] text-[var(--ed-bad-ink)]">{error}</p>}

        <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
          <div className="min-w-0 space-y-3">
            <LogoCard kit={kit} onChange={set} />
            <section className={card} aria-labelledby="colours-h">
              <h2 id="colours-h" className={h2}>Brand colours</h2>
              <p className={hint}>Used for accents: headings&apos; details, numbers, charts and shapes. Your theme keeps the background and text colours.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <ColourField label="Main colour" value={kit.accent} onChange={(accent) => set({ accent })} />
                <ColourField label="Second colour" value={kit.accent2} onChange={(accent2) => set({ accent2 })} />
              </div>
              <ContrastNote colour={kit.accent} />
            </section>
            <div className="grid gap-3 sm:grid-cols-2">
              <FontCard id="heading-font" title="Heading font" hint="Slide titles and section headings." value={kit.headingFont} onChange={(headingFont) => set({ headingFont })} />
              <FontCard id="body-font" title="Body font" hint="Body text, lists and captions." value={kit.bodyFont} onChange={(bodyFont) => set({ bodyFont })} />
            </div>
            <section className={card}>
              <label htmlFor="default-template" className={h2}>Default template</label>
              <p className={hint}>New AI presentations start from this template (you can change it each time).</p>
              <select id="default-template" className={`${field} mt-2`} value={kit.defaultTemplateId ?? ""} onChange={(e) => set({ defaultTemplateId: (e.target.value || undefined) as BrandKit["defaultTemplateId"] })}>
                <option value="">None: choose each time</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.motionLabel}</option>)}
              </select>
            </section>
            <section className={card}>
              <label htmlFor="slide-footer" className={h2}>Slide footer</label>
              <p className={hint}>A short line at the bottom of every slide, e.g. your company name or &ldquo;Confidential&rdquo;.</p>
              <div className="relative mt-2">
                <input id="slide-footer" className={`${field} pr-14`} maxLength={80} value={kit.footer ?? ""} onChange={(e) => set({ footer: e.target.value })} placeholder="e.g. Your company · Confidential" />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[var(--ed-faint)]">{(kit.footer ?? "").length}/80</span>
              </div>
            </section>
            <section className={card}>
              <label className="flex items-start gap-2.5">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--ed-accent)]" checked={kit.applyToNew !== false} onChange={(e) => set({ applyToNew: e.target.checked })} />
                <span><span className="block text-[13px] font-bold">Put my brand on new presentations</span>
                  <span className="block text-[11.5px] text-[var(--ed-muted)]">For decks you already have, open one and use <b>Apply my brand kit</b> in the Design tab.</span></span>
              </label>
            </section>
          </div>

          <aside className="min-w-0 space-y-3 xl:sticky xl:top-4 xl:self-start" aria-label="Brand preview">
            <section className={card}>
              <div className="flex items-center justify-between gap-2">
                <h2 className={h2}>Brand preview</h2>
                <label className="text-[11px] text-[var(--ed-muted)]"><span className="sr-only">Preview theme</span>
                  <select value={themeId} onChange={(e) => setPreviewTheme(e.target.value)} className="rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-1.5 py-1 text-[11px] text-[var(--ed-ink)]">
                    {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
              </div>
              <p className={hint}>How your brand looks on a slide.</p>
              <BrandPreview kit={kit} themeId={themeId} />
            </section>
            <section className={card}>
              <h2 className={h2}>Typography</h2>
              <p className={hint}>Your fonts in action.</p>
              <div className="mt-3" style={{ color: "var(--ed-ink)" }}>
                <p className="m-0 text-[26px] font-extrabold leading-tight" style={{ fontFamily: kit.headingFont ? fonts[kit.headingFont].css : "var(--font-manrope)" }}>This is a heading</p>
                <p className="m-0 mt-2 text-[14px]" style={{ fontFamily: kit.bodyFont ? fonts[kit.bodyFont].css : "var(--font-dm-sans)" }}>This is body text. It shows how your content reads in your fonts and colours.</p>
                <ul className="m-0 mt-2 space-y-1 pl-5 text-[13px]" style={{ fontFamily: kit.bodyFont ? fonts[kit.bodyFont].css : "var(--font-dm-sans)" }}>
                  {["Key point one", "Key point two", "Key point three"].map((k) => <li key={k} style={{ color: "var(--ed-ink)" }}><span style={{ color: kit.accent ?? "var(--ed-accent)" }}>●</span> {k}</li>)}
                </ul>
              </div>
            </section>
            <p className="m-0 px-1 text-[11px] text-[var(--ed-faint)]">Light or dark editor: the ⋯ menu in the editor. It never changes your slides.</p>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}

function LogoCard({ kit, onChange }: { kit: BrandKit; onChange: (patch: Partial<BrandKit>) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await prepareLogo(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "This file couldn't be used.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={card} aria-labelledby="logo-h">
      <h2 id="logo-h" className={h2}>Logo</h2>
      <p className={hint}>PNG, JPG, WebP or SVG, up to 10 MB. A transparent PNG looks best. Shown small in the bottom-right corner of each slide.</p>
      <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" aria-label="Upload logo" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="mt-3 grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
        <button type="button" disabled={busy} onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-3 py-5 text-[var(--ed-accent)] disabled:opacity-60">
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
          <span className="text-[13px] font-semibold">{kit.logo ? "Replace logo" : "Upload logo"}</span>
          <span className="text-[11px] text-[var(--ed-muted)]">or drag and drop</span>
        </button>
        <div className="flex min-h-[92px] items-center justify-center gap-3 rounded-xl border border-[var(--ed-line)] bg-[var(--ed-subtle)] p-3">
          {kit.logo ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL */}
              <img src={kit.logo} alt="Your logo" className="max-h-16 max-w-[70%] object-contain" />
              <button type="button" aria-label="Remove logo" title="Remove logo" onClick={() => onChange({ logo: undefined, logoWidth: undefined, logoHeight: undefined })}
                className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-muted)] hover:text-[var(--ed-bad)]"><Trash2 size={14} /></button>
            </>
          ) : <span className="text-[12px] text-[var(--ed-muted)]">No logo yet</span>}
        </div>
      </div>
      {error && <p role="alert" className="m-0 mt-2 text-[12px] text-[var(--ed-bad)]">{error}</p>}
    </section>
  );
}

function ColourField({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? value ?? "";
  return (
    <div>
      <span className="mb-1 block text-[11px] font-bold text-[var(--ed-muted)]">{label}</span>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={`${label} picker`} value={value ?? "#6a4ee6"} onChange={(e) => { setText(null); onChange(e.target.value); }}
          className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] p-0.5" />
        <input aria-label={`${label} hex code`} className={`${field} font-mono`} maxLength={7} placeholder="Theme colour" value={shown}
          onChange={(e) => { const v = e.target.value.trim(); setText(v); if (HEX.test(v)) onChange(v.toLowerCase()); if (!v) onChange(undefined); }}
          onBlur={() => setText(null)} />
        {value && <button type="button" onClick={() => { setText(null); onChange(undefined); }} className="shrink-0 border-0 bg-transparent p-0 text-[11px] font-semibold text-[var(--ed-accent)] underline">Reset</button>}
      </div>
    </div>
  );
}

/** Accents also colour text (numbers, labels): warn when they'd be hard to read on light or dark themes. */
function ContrastNote({ colour }: { colour?: string }) {
  if (!colour) return null;
  const onLight = contrastRatio(colour, "#ffffff");
  const onDark = contrastRatio(colour, "#120f24");
  if (onLight >= 3 && onDark >= 3) return null;
  return <p className="m-0 mt-2 text-[11.5px] text-[var(--ed-warn)]">This colour is hard to read on {onLight < 3 ? "light" : "dark"} themes. It still works for shapes and charts; pick a {onLight < 3 ? "light" : "dark"}-friendly theme for the deck, or a {onLight < 3 ? "darker" : "lighter"} shade.</p>;
}

function FontCard({ id, title, hint: help, value, onChange }: { id: string; title: string; hint: string; value?: FontId; onChange: (v: FontId | undefined) => void }) {
  return (
    <section className={card}>
      <label htmlFor={id} className={h2}>{title}</label>
      <p className={hint}>{help}</p>
      <select id={id} className={`${field} mt-2`} value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as FontId | undefined)} style={value ? { fontFamily: fonts[value].css } : undefined}>
        <option value="">The theme&apos;s font</option>
        {fontIds.map((f) => <option key={f} value={f} style={{ fontFamily: fonts[f].css }}>{fonts[f].label}</option>)}
      </select>
    </section>
  );
}

function BrandPreview({ kit, themeId }: { kit: BrandKit; themeId: string }) {
  const slide = useMemo(() => buildSlide("title", { eyebrow: "Your presentation", title: "Your title here", subtitle: "A short line about what it covers." }, sequentialIds("brand_")), []);
  const theme = brandTheme(getTheme(themeId), brandFromKit({ ...kit, footer: kit.footer || "Your footer" }));
  return <div className="mt-3 overflow-hidden rounded-lg ring-1 ring-[var(--ed-line)]"><SlideRenderer slide={slide} theme={theme} label="Brand preview slide" /></div>;
}
