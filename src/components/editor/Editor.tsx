"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowRight as ArrowIcon, Check, Circle, CloudOff, Download, Keyboard, Loader2, Minus, Play, Redo2, Square, Star, Stethoscope, Triangle, Type, Undo2 } from "lucide-react";
import { historyReducer, initHistory } from "@/features/editing/history";
import { cloneElement, newShapeElement, newTextElement, type Operation } from "@/features/editing/operations";
import { checkDeck, shrunkFontSize, worstBySlide, type Issue } from "@/features/quality/health-check";
import { saveLocalDeck } from "@/features/presentations/local-store";
import { getTheme, themes } from "@/slide-engine/themes";
import type { PresentationDocument, ShapeElement, SlideElement, TextElement } from "@/slide-engine/schema";
import { EditorCanvas } from "./EditorCanvas";
import { HealthPanel } from "./HealthPanel";
import { OverflowProbe } from "./OverflowProbe";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { PropertiesPanel } from "./PropertiesPanel";
import { SlideRail } from "./SlideRail";

type SaveState = "saved" | "saving" | "error";
const AUTOSAVE_DELAY_MS = 600;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

export function Editor({ initialDeck }: { initialDeck: PresentationDocument }) {
  const [history, send] = useReducer(historyReducer, initialDeck, initHistory);
  const doc = history.doc;
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [sideTab, setSideTab] = useState<"design" | "check">("design");
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [overflow, setOverflow] = useState<Map<string, number>>(() => new Map());
  const clipboardRef = useRef<SlideElement | null>(null);

  const index = Math.min(activeIndex, doc.slides.length - 1);
  const slide = doc.slides[index];
  const theme = getTheme(doc.themeId);
  const selected = slide.elements.find((e) => e.id === selectedId) ?? null;

  const dispatch = useCallback((op: Operation) => send({ type: "apply", op }), []);

  // --- Health check -----------------------------------------------------------
  const issues = useMemo(() => checkDeck(doc, theme, overflow), [doc, theme, overflow]);
  const slideFlags = useMemo(() => worstBySlide(issues.filter((i) => i.severity !== "tip")), [issues]);
  const problemCount = issues.filter((i) => i.severity !== "tip").length;
  const overflowIds = useMemo(() => new Set(overflow.keys()), [overflow]);

  function goToIssue(issue: Issue) {
    setActiveIndex(issue.slideIndex);
    setSelectedId(issue.elementId ?? null);
  }
  function fixIssue(issue: Issue) {
    const target = doc.slides[issue.slideIndex];
    const el = target?.elements.find((e) => e.id === issue.elementId);
    if (!target || !el) return;
    if (issue.fix === "shrink_text" && el.type === "text") {
      const fontSize = shrunkFontSize((el as TextElement).style.fontSize, overflow.get(el.id) ?? 1.1);
      dispatch({ type: "update_text_style", slideId: target.id, elementId: el.id, style: { fontSize } });
    } else if (issue.fix === "delete_element") {
      dispatch({ type: "delete_element", slideId: target.id, elementId: el.id });
    }
    setActiveIndex(issue.slideIndex);
  }

  // --- Element clipboard --------------------------------------------------------
  const pasteElement = useCallback((el: SlideElement) => {
    const copy = cloneElement(el);
    dispatch({ type: "add_element", slideId: slide.id, element: copy });
    setSelectedId(copy.id);
    clipboardRef.current = copy; // next paste cascades instead of stacking
  }, [dispatch, slide.id]);
  const activate = useCallback((i: number) => {
    setActiveIndex(i);
    setSelectedId(null);
  }, []);

  // --- Autosave (debounced) -------------------------------------------------
  const firstRender = useRef(true);
  const pendingRef = useRef(false);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    pendingRef.current = true;
    setSaveState("saving");
    const timer = setTimeout(() => {
      const ok = saveLocalDeck(doc);
      pendingRef.current = !ok;
      setSaveState(ok ? "saved" : "error");
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [doc]);

  const retrySave = () => setSaveState(saveLocalDeck(doc) ? "saved" : "error");

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingRef.current) {
        saveLocalDeck(doc);
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [doc]);

  // --- Keyboard shortcuts ---------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !isTyping(e.target)) {
        const key = e.key.toLowerCase();
        const selectedEl = slide.elements.find((el) => el.id === selectedId);
        if (key === "z" && !e.shiftKey) { e.preventDefault(); send({ type: "undo" }); }
        else if ((key === "z" && e.shiftKey) || key === "y") { e.preventDefault(); send({ type: "redo" }); }
        else if (key === "c" && selectedEl) { e.preventDefault(); clipboardRef.current = selectedEl; }
        else if (key === "x" && selectedEl) { e.preventDefault(); clipboardRef.current = selectedEl; dispatch({ type: "delete_element", slideId: slide.id, elementId: selectedEl.id }); setSelectedId(null); }
        else if (key === "v" && clipboardRef.current) { e.preventDefault(); pasteElement(clipboardRef.current); }
        else if (key === "d" && selectedEl) { e.preventDefault(); pasteElement(selectedEl); }
        else if (key === "d" && !selectedEl) { e.preventDefault(); dispatch({ type: "duplicate_slide", slideId: slide.id }); setActiveIndex(index + 1); }
      } else if (!isTyping(e.target) && e.key === "?") {
        e.preventDefault();
        setShowShortcuts(true);
      } else if (!isTyping(e.target) && !mod && selectedId === null) {
        if (e.key === "PageDown") { e.preventDefault(); activate(Math.min(doc.slides.length - 1, index + 1)); }
        if (e.key === "PageUp") { e.preventDefault(); activate(Math.max(0, index - 1)); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activate, dispatch, doc.slides.length, index, pasteElement, selectedId, slide.elements, slide.id]);

  function addText() {
    const el = newTextElement();
    dispatch({ type: "add_element", slideId: slide.id, element: el });
    setSelectedId(el.id);
  }
  function addShape(shape: ShapeElement["shape"]) {
    const el = newShapeElement(shape);
    dispatch({ type: "add_element", slideId: slide.id, element: el });
    setSelectedId(el.id);
  }

  const toolButton = "grid h-8 w-8 place-items-center rounded-md border border-[#e4e1ee] bg-white text-[#3b3950] hover:text-[#6246dc] disabled:opacity-35";

  return (
    <div className="flex h-screen flex-col bg-[#f4f3f9]">
      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-2 border-b border-[#e9e6f2] bg-white px-3 py-2">
        <Link href="/" aria-label="Back to home" className={toolButton}><ArrowLeft size={15} /></Link>
        <label className="min-w-[160px] flex-1">
          <span className="sr-only">Presentation title</span>
          <input value={doc.title} maxLength={200} onChange={(e) => dispatch({ type: "rename_deck", title: e.target.value })}
            className="w-full max-w-[420px] rounded-md border border-transparent bg-transparent px-2 py-1 font-[family-name:var(--font-manrope)] text-[15px] font-bold text-[#25233a] hover:border-[#e4e1ee] focus:border-[#8c72ff] focus:outline-none" />
        </label>

        <div className="flex items-center gap-1" role="group" aria-label="History">
          <button type="button" className={toolButton} aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" disabled={history.past.length === 0} onClick={() => send({ type: "undo" })}><Undo2 size={15} /></button>
          <button type="button" className={toolButton} aria-label="Redo (Ctrl+Shift+Z)" title="Redo (Ctrl+Shift+Z)" disabled={history.future.length === 0} onClick={() => send({ type: "redo" })}><Redo2 size={15} /></button>
        </div>

        <div className="flex items-center gap-1" role="group" aria-label="Insert">
          <button type="button" className={toolButton} aria-label="Add text box" title="Add text box" onClick={addText}><Type size={15} /></button>
          <button type="button" className={toolButton} aria-label="Add rectangle" title="Add rectangle" onClick={() => addShape("roundedRectangle")}><Square size={15} /></button>
          <button type="button" className={toolButton} aria-label="Add ellipse" title="Add ellipse" onClick={() => addShape("ellipse")}><Circle size={15} /></button>
          <button type="button" className={toolButton} aria-label="Add line" title="Add line" onClick={() => addShape("line")}><Minus size={15} /></button>
          <button type="button" className={toolButton} aria-label="Add arrow" title="Add arrow" onClick={() => addShape("arrow")}><ArrowIcon size={15} /></button>
          <button type="button" className={toolButton} aria-label="Add triangle" title="Add triangle" onClick={() => addShape("triangle")}><Triangle size={15} /></button>
          <button type="button" className={toolButton} aria-label="Add star" title="Add star (more shapes in the Shape menu)" onClick={() => addShape("star")}><Star size={15} /></button>
        </div>

        <label className="flex items-center gap-1.5">
          <span className="sr-only">Theme</span>
          <span aria-hidden className="h-5 w-5 rounded-full" style={{ background: `linear-gradient(135deg, ${theme.colors.background} 50%, ${theme.colors.accent} 50%)`, boxShadow: "inset 0 0 0 1px #0002" }} />
          <select value={doc.themeId} onChange={(e) => dispatch({ type: "change_theme", themeId: e.target.value })} className="rounded-md border border-[#e4e1ee] bg-white px-2 py-1.5 text-[12px]">
            {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>

        <span role="status" className="flex min-w-[92px] items-center gap-1 text-[11px] text-[#6e6c80]">
          {saveState === "saving" && <><Loader2 size={12} className="animate-spin" /> Saving…</>}
          {saveState === "saved" && <><Check size={12} className="text-[#2f7d4a]" /> Saved</>}
          {saveState === "error" && <><CloudOff size={12} className="text-[#a3123a]" /> Not saved <button type="button" onClick={retrySave} className="underline">Retry</button></>}
        </span>

        <button type="button" className={toolButton} aria-label="Keyboard shortcuts (?)" title="Keyboard shortcuts (?)" onClick={() => setShowShortcuts(true)}><Keyboard size={15} /></button>
        <button type="button" disabled title="Presenter mode arrives in Sprint 4" className="flex items-center gap-1 rounded-md border border-[#e4e1ee] bg-white px-2.5 py-1.5 text-[12px] opacity-50"><Play size={13} /> Present <span className="soon">Soon</span></button>
        <button type="button" disabled title="PPTX/PDF export arrives in Sprint 4" className="flex items-center gap-1 rounded-md border border-[#e4e1ee] bg-white px-2.5 py-1.5 text-[12px] opacity-50"><Download size={13} /> Export <span className="soon">Soon</span></button>
      </header>

      {history.error && (
        <div role="alert" className="flex items-center justify-between gap-2 bg-[#fff5f7] px-4 py-1.5 text-[12px] text-[#8a1f35]">
          <span className="flex items-center gap-1.5"><AlertTriangle size={13} /> {history.error}</span>
          <button type="button" onClick={() => send({ type: "clear_error" })} aria-label="Dismiss" className="border-0 bg-transparent text-[16px]">×</button>
        </div>
      )}

      {/* Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[170px_minmax(0,1fr)_290px]">
        <div className="hidden min-h-0 border-r border-[#e9e6f2] bg-white p-3 md:block">
          <SlideRail slides={doc.slides} activeIndex={index} theme={theme} onActivate={activate} dispatch={dispatch} flags={slideFlags} />
        </div>

        <main className="min-h-0 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto max-w-[960px]">
            <EditorCanvas slide={slide} slideIndex={index} total={doc.slides.length} theme={theme} selectedId={selectedId} onSelect={setSelectedId} dispatch={dispatch} overflowIds={overflowIds} />
            <div className="mt-3 flex items-center justify-between text-[11px] text-[#6e6c80] md:hidden">
              <button type="button" disabled={index === 0} onClick={() => activate(index - 1)} className="rounded-md border border-[#e4e1ee] bg-white px-2 py-1 disabled:opacity-40">Previous</button>
              <span>Slide {index + 1} / {doc.slides.length}</span>
              <button type="button" disabled={index === doc.slides.length - 1} onClick={() => activate(index + 1)} className="rounded-md border border-[#e4e1ee] bg-white px-2 py-1 disabled:opacity-40">Next</button>
            </div>
            <label className="mt-4 block">
              <span className="mb-1 block text-[11px] font-bold tracking-wide text-[#6e6c80]">SPEAKER NOTES — SLIDE {index + 1}</span>
              <textarea value={slide.speakerNotes} maxLength={10000} onChange={(e) => dispatch({ type: "update_notes", slideId: slide.id, speakerNotes: e.target.value })}
                placeholder="What will you say on this slide?" className="min-h-[90px] w-full resize-y rounded-lg border border-[#e4e1ee] bg-white px-3 py-2 text-[13px] focus:border-[#8c72ff] focus:outline-none" />
            </label>
            <p className="mt-2 text-[10px] text-[#8a88a0]">Saved in this browser only. Cloud saving arrives with accounts (Sprint 5). Press ? for keyboard shortcuts.</p>
          </div>
        </main>

        <div className="flex min-h-0 flex-col border-l border-[#e9e6f2] bg-white">
          <div role="tablist" aria-label="Side panel" className="flex shrink-0 border-b border-[#e9e6f2]">
            {([["design", "Design"], ["check", "Check"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={sideTab === id} onClick={() => setSideTab(id)}
                className={`flex flex-1 items-center justify-center gap-1.5 border-0 border-b-2 bg-transparent py-2 text-[12px] font-bold ${sideTab === id ? "border-[#6246dc] text-[#6246dc]" : "border-transparent text-[#6e6c80]"}`}>
                {id === "check" && <Stethoscope size={13} />}{label}
                {id === "check" && problemCount > 0 && <span className="rounded-full bg-[#e0455f] px-1.5 text-[10px] leading-4 text-white">{problemCount}</span>}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
            {sideTab === "design"
              ? <PropertiesPanel slide={slide} slideIndex={index} allSlides={doc.slides} deckTitle={doc.title} theme={theme} selected={selected} onSelect={setSelectedId} dispatch={dispatch} />
              : <HealthPanel issues={issues} activeSlideId={slide.id} onGo={goToIssue} onFix={fixIssue} />}
          </div>
        </div>
      </div>
      <OverflowProbe slides={doc.slides} theme={theme} onMeasure={setOverflow} />
      <ShortcutsDialog open={showShortcuts} onClose={() => setShowShortcuts(false)} />
    </div>
  );
}
