"use client";

import { takeDeckNotice } from "@/features/generation/create-draft";
import { deckSource, openSpeakerView } from "@/components/present/speaker-link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowRight as ArrowIcon, BarChart3, Box, Check, Circle, CloudOff, Download, ImageIcon, Loader2, Minus, MonitorPlay, Pencil, Play, Redo2, Share2, Sparkles, Square, Star, Stethoscope, Table2, Wand2, Triangle, Type, Undo2, Workflow } from "lucide-react";
import { historyReducer, initHistory } from "@/features/editing/history";
import { cloneElement, newChartElement, newDiagramElement, newImageElement, newModelElement, newShapeElement, newTableElement, newTextElement, type Operation, type PhotoChoice } from "@/features/editing/operations";
import { fixDoubledWords } from "@/features/quality/content-checks";
import { checkDeck, insideSlide, matchingFont, shrinkStep, worstBySlide, type Issue } from "@/features/quality/health-check";
import { deckTheme, themes } from "@/slide-engine/themes";
import { newId } from "@/slide-engine/ids";
import type { ModelSource, PresentationDocument, ShapeElement, SlideElement, TextElement } from "@/slide-engine/schema";
import { EditorCanvas } from "./EditorCanvas";
import { ShareExportDialog, type DialogTab } from "./ShareExportDialog";
import { useDeckPersistence, type SaveTarget } from "./useDeckPersistence";
import { VersionsDialog } from "./VersionsDialog";
import { HealthPanel } from "./HealthPanel";
import { CriticPanel, type CritiqueState } from "./CriticPanel";
import { MotionPanel } from "./MotionPanel";
import { OverflowProbe } from "./OverflowProbe";
import { placeInFreeSpace } from "@/features/editing/placement";
import { buildSlide } from "@/slide-engine/layouts";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { PropertiesPanel } from "./PropertiesPanel";
import { PhotoPicker } from "./PhotoPicker";
import { ModelPicker } from "./ModelPicker";
import { SlideRail } from "./SlideRail";
import { InsertMenu, MoreMenu } from "./TopBarMenus";
import { AiPanel } from "./AiPanel";
import { CanvasZoom } from "./CanvasZoom";
import { FIT_ZOOM, rememberZoom, savedZoom } from "./panel-prefs";
import type { CopilotScope } from "@/features/copilot/plan";
import { AccountBadge } from "./AccountBadge";
import { useAppearance } from "./appearance";
import { DeckoLogo } from "@/components/brand/DeckoLogo";
import type { ChartElement, DiagramElement } from "@/slide-engine/schema";


/** What "Refine with AI" suggests for the selected element; the user can change it before sending. */
function refineDraft(el: SlideElement): string {
  const quote = (t: string) => (t.length > 60 ? `${t.slice(0, 57).trim()}…` : t);
  switch (el.type) {
    case "text": return el.content.trim() ? `Improve the text "${quote(el.content.replace(/\s+/g, " ").trim())}": clearer and more specific` : "Write the text for this slide";
    case "chart": return "Explain what the chart shows in one clear takeaway";
    case "table": return "Make the table easier to compare";
    case "diagram": return "Make the diagram steps clearer and more specific";
    case "image": return "Make the text work better with the photo";
    default: return "Improve this slide";
  }
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

type EditorProps = {
  initialDeck: PresentationDocument;
  /** Slide to open at (0-based), e.g. the slide a search result matched. */
  initialSlide?: number;
  /** Where autosave writes: this browser (default) or the signed-in user's account. */
  target?: SaveTarget;
  /** Cloud decks: called after a version is restored, with the restored deck. */
  onRestored?: (deck: PresentationDocument, revision: number) => void;
  /** Browser-only decks of a signed-in user: move this deck into their account. */
  saveToAccount?: (deck: PresentationDocument) => Promise<void>;
  /** Browser-only decks when signed out: suggest signing in. */
  signInHint?: boolean;
};

const LOCAL: SaveTarget = { kind: "local" };

export function Editor({ initialDeck, initialSlide = 0, target = LOCAL, onRestored, saveToAccount, signInHint = false }: EditorProps) {
  const [history, send] = useReducer(historyReducer, initialDeck, initHistory);
  const doc = history.doc;
  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, Math.min(initialSlide, initialDeck.slides.length - 1)));
  const [selection, setSelection] = useState<string[]>([]);
  const setSelectedIds = useCallback((ids: string[]) => setSelection(ids), []);
  const setSelectedId = useCallback((id: string | null) => setSelection(id ? [id] : []), []);
  const [showVersions, setShowVersions] = useState(false);
  const [importState, setImportState] = useState<"idle" | "busy" | "error">("idle");
  const [zoom, setZoomState] = useState(savedZoom);
  const setZoom = (z: number) => { setZoomState(z); rememberZoom(z); };
  const [sideTab, setSideTab] = useState<"design" | "motion" | "ai" | "check">("design");
  /** What "Refine with AI" pre-fills in the AI panel; the key re-mounts it so the text is replaced. */
  const [aiDraft, setAiDraft] = useState<{ text: string; key: number; scope?: CopilotScope }>({ text: "", key: 0 });
  const { appearance, setAppearance } = useAppearance();
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [shareTab, setShareTab] = useState<DialogTab | null>(null);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [overflow, setOverflow] = useState<Map<string, number>>(() => new Map());
  const [placeNote, setPlaceNote] = useState<string | null>(null);
  // A note from the Create page about the new deck (Sprint 21: slides written from the outline).
  const [deckNotice, setDeckNotice] = useState<string | null>(null);
  useEffect(() => setDeckNotice(takeDeckNotice()), []); // eslint-disable-line react-hooks/set-state-in-effect -- read once from sessionStorage after mount
  // AI Critic review: kept here so it survives switching tabs.
  const [review, setReview] = useState<CritiqueState | null>(null);
  // Where the Copilot draws its large preview (over the canvas column).
  const [previewHost, setPreviewHost] = useState<HTMLDivElement | null>(null);
  const clipboardRef = useRef<SlideElement | null>(null);

  const index = Math.min(activeIndex, doc.slides.length - 1);
  const slide = doc.slides[index];
  const theme = deckTheme(doc);
  // Only ids still on this slide (after undo, delete or a slide change).
  const selectedIds = useMemo(() => selection.filter((id) => slide.elements.some((e) => e.id === id)), [selection, slide.elements]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const selected = slide.elements.find((e) => e.id === selectedId) ?? null;
  const selectedEls = slide.elements.filter((e) => selectedIds.includes(e.id));

  const dispatch = useCallback((op: Operation) => send({ type: "apply", op }), []);

  // --- Health check -----------------------------------------------------------
  const issues = useMemo(() => checkDeck(doc, theme, overflow), [doc, theme, overflow]);
  const slideFlags = useMemo(() => worstBySlide(issues.filter((i) => i.severity !== "tip")), [issues]);
  const problemCount = issues.filter((i) => i.severity !== "tip").length;
  const overflowIds = useMemo(() => new Set(overflow.keys()), [overflow]);

  // "Shrink text to fit" (D06): shrink, wait for the probe to measure, re-run the check,
  // repeat while the issue is still there, then say whether it's fixed or what's left.
  const repairRef = useRef<{ issue: Issue; fontSize: number; from: number; steps: number } | null>(null);
  const [repairNote, setRepairNote] = useState<{ ok: boolean; text: string } | null>(null);
  const latestRef = useRef({ doc, theme });
  useEffect(() => { latestRef.current = { doc, theme }; });
  const shrinkTo = useCallback((issue: Issue, fontSize: number, from: number, steps: number) => {
    repairRef.current = { issue, fontSize, from, steps };
    send({ type: "apply", op: { type: "update_text_style", slideId: issue.slideId, elementId: issue.elementId!, style: { fontSize } } });
  }, []);
  const onSettled = useCallback((measured: Map<string, number>) => {
    const repair = repairRef.current;
    if (!repair) return;
    const { doc: now, theme: nowTheme } = latestRef.current;
    const el = now.slides.find((s) => s.id === repair.issue.slideId)?.elements.find((e) => e.id === repair.issue.elementId);
    if (!el || el.type !== "text") { repairRef.current = null; return; }
    // A measurement of the slide before the shrink landed: wait for the next one.
    if (el.style.fontSize !== repair.fontSize) return;
    const stillThere = checkDeck(now, nowTheme, measured).some((i) => i.id === repair.issue.id);
    const step = shrinkStep(el.style.fontSize, stillThere, measured.get(el.id), repair.steps);
    const where = `Slide ${repair.issue.slideIndex + 1}`;
    if ("fontSize" in step) return shrinkTo(repair.issue, step.fontSize, repair.from, repair.steps + 1);
    repairRef.current = null;
    setRepairNote(step.done === "fixed"
      ? { ok: true, text: `${where}: fixed — the text now fits (text size ${repair.from} → ${el.style.fontSize}).` }
      : { ok: false, text: `${where}: shrunk to text size ${el.style.fontSize}, the smallest size that is still easy to read, and it still doesn't fit. Make the box bigger, split the slide or switch to a roomier layout.` });
  }, [shrinkTo]);

  function goToIssue(issue: Issue) {
    setActiveIndex(issue.slideIndex);
    setSelectedId(issue.elementId ?? null);
  }
  function fixIssue(issue: Issue) {
    const target = doc.slides[issue.slideIndex];
    const el = target?.elements.find((e) => e.id === issue.elementId);
    if (!target || !el) return;
    if (issue.fix === "shrink_text" && el.type === "text") {
      const from = (el as TextElement).style.fontSize;
      setRepairNote(null);
      const step = shrinkStep(from, true, overflow.get(el.id), 0);
      if ("fontSize" in step) shrinkTo(issue, step.fontSize, from, 1);
      else setRepairNote({ ok: false, text: `Slide ${issue.slideIndex + 1}: this text is already at the smallest size that is easy to read. Make the box bigger, split the slide or switch to a roomier layout.` });
    } else if (issue.fix === "delete_element") {
      dispatch({ type: "delete_element", slideId: target.id, elementId: el.id });
    } else if (issue.fix === "move_inside") {
      const to = insideSlide(el);
      dispatch({ type: "move_element", slideId: target.id, elementId: el.id, x: to.x, y: to.y });
    } else if (issue.fix === "match_font" && el.type === "text") {
      const style = matchingFont(doc, theme, el as TextElement);
      if (style) dispatch({ type: "update_text_style", slideId: target.id, elementId: el.id, style });
    } else if (issue.fix === "remove_doubled_word" && el.type === "text") {
      dispatch({ type: "update_text", slideId: target.id, elementId: el.id, content: fixDoubledWords((el as TextElement).content) });
    }
    setActiveIndex(issue.slideIndex);
  }

  // --- Element clipboard --------------------------------------------------------
  const pasteElement = useCallback((el: SlideElement) => {
    const copy = cloneElement(el);
    dispatch({ type: "add_element", slideId: slide.id, element: copy });
    setSelectedId(copy.id);
    clipboardRef.current = copy; // next paste cascades instead of stacking
  }, [dispatch, setSelectedId, slide.id]);
  /** Copies of the selection (a copied group stays a group), nudged and selected. */
  const duplicateMany = useCallback(() => {
    const groups = new Map<string, string>();
    const copies = slide.elements.filter((e) => selectedIds.includes(e.id)).map((e) => {
      const copy = cloneElement(e);
      if (e.groupId) copy.groupId = groups.get(e.groupId) ?? groups.set(e.groupId, newId("grp")).get(e.groupId);
      return copy;
    });
    for (const copy of copies) dispatch({ type: "add_element", slideId: slide.id, element: copy });
    setSelectedIds(copies.map((c) => c.id));
  }, [dispatch, selectedIds, setSelectedIds, slide.elements, slide.id]);
  const activate = useCallback((i: number) => {
    setActiveIndex(i);
    setSelectedId(null);
  }, [setSelectedId]);

  // --- Saving ------------------------------------------------------------------
  const persistence = useDeckPersistence(doc, target);
  const saveState = persistence.state;
  const cloudId = target.kind === "cloud" ? target.id : null;
  const idQuery = cloudId ? `&id=${encodeURIComponent(cloudId)}` : "";

  /** Save first (so the other page sees the latest), then go. */
  async function present(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    const href = e.currentTarget.href;
    await persistence.saveNow();
    window.location.assign(href);
  }

  /** Presenter view: the speaker window (notes, next slide, timer) plus the audience view from this slide. */
  async function presenterView() {
    // Open the pop-up first, inside the click, so the browser doesn't block it.
    openSpeakerView(deckSource({ cloudId: cloudId ?? undefined }));
    await persistence.saveNow();
    window.location.assign(new URL(`/present?slide=${index + 1}${idQuery}`, window.location.href).href);
  }

  /** Motion preview: start one slide earlier so this slide's transition plays. */
  async function previewMotion() {
    await persistence.saveNow();
    window.location.assign(new URL(`/present?slide=${Math.max(1, index)}${idQuery}`, window.location.href).href);
  }

  // --- Keyboard shortcuts ---------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !isTyping(e.target)) {
        const key = e.key.toLowerCase();
        const selectedEl = slide.elements.find((el) => el.id === selectedId);
        if (key === "a") { e.preventDefault(); setSelectedIds(slide.elements.map((el) => el.id)); return; }
        if (key === "g" && !e.shiftKey && selectedIds.length > 1) { e.preventDefault(); dispatch({ type: "group_elements", slideId: slide.id, elementIds: selectedIds }); return; }
        if (key === "g" && e.shiftKey && selectedIds.length) { e.preventDefault(); dispatch({ type: "ungroup_elements", slideId: slide.id, elementIds: selectedIds }); return; }
        if (key === "d" && selectedIds.length > 1) { e.preventDefault(); duplicateMany(); return; }
        if (key === "x" && selectedIds.length > 1) { e.preventDefault(); dispatch({ type: "delete_elements", slideId: slide.id, elementIds: selectedIds }); setSelectedId(null); return; }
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
      } else if (!isTyping(e.target) && !mod && !e.defaultPrevented && selectedIds.length && (e.key === "Delete" || e.key === "Backspace")) {
        // e.g. after Ctrl+A, when focus isn't on an element (the element's own handler runs first otherwise).
        e.preventDefault();
        dispatch({ type: "delete_elements", slideId: slide.id, elementIds: selectedIds });
        setSelectedId(null);
      } else if (!isTyping(e.target) && !mod && !e.defaultPrevented && selectedIds.length && e.key === "Escape") {
        setSelectedId(null);
      } else if (!isTyping(e.target) && !mod && selectedId === null) {
        if (e.key === "PageDown") { e.preventDefault(); activate(Math.min(doc.slides.length - 1, index + 1)); }
        if (e.key === "PageUp") { e.preventDefault(); activate(Math.max(0, index - 1)); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activate, dispatch, doc.slides.length, index, pasteElement, selectedId, selectedIds, setSelectedId, setSelectedIds, slide.elements, slide.id, duplicateMany]);

  /**
   * A new object goes into free space on the slide (D07), so it never covers the title or
   * points. A chart, table, diagram, photo or 3D model with no room gets its own new slide.
   */
  function addPlaced(el: SlideElement, ownSlide: boolean) {
    const placed = placeInFreeSpace(slide.elements, el);
    if (placed || !ownSlide) {
      const element = placed ?? el;
      dispatch({ type: "add_element", slideId: slide.id, element });
      setSelectedId(element.id);
      return;
    }
    const fresh = buildSlide("bullets", { title: "New slide" }, () => newId("el"));
    fresh.id = newId("sl");
    fresh.elements = fresh.elements.filter((e) => e.type !== "text" || e.content.trim());
    const element = placeInFreeSpace(fresh.elements, el) ?? el;
    fresh.elements.push(element);
    dispatch({ type: "insert_built_slide", afterSlideId: slide.id, slide: fresh });
    setActiveIndex(index + 1);
    setSelectedId(element.id);
    setPlaceNote(`Slide ${index + 1} had no free space, so it went on a new slide ${index + 2}. Drag it back, or switch slide ${index + 1} to a layout with room.`);
  }
  function addText() {
    addPlaced(newTextElement(), false);
  }
  function addPhoto(choice: PhotoChoice, altText: string) {
    addPlaced(newImageElement(choice, altText), true);
  }
  function addModel(source: ModelSource, altText: string) {
    addPlaced(newModelElement(source, altText), true);
  }
  function openAi(draft?: string, scope?: CopilotScope) {
    setSideTab("ai");
    if (draft !== undefined) setAiDraft((d) => ({ text: draft, key: d.key + 1, scope }));
  }
  function addVisual(kind: "chart" | "table" | "diagram", type?: string) {
    const el = kind === "chart" ? newChartElement(type as ChartElement["chartType"] | undefined) : kind === "table" ? newTableElement() : newDiagramElement(type as DiagramElement["diagramType"] | undefined);
    addPlaced(el, true);
  }
  function addShape(shape: ShapeElement["shape"]) {
    const el = newShapeElement(shape);
    dispatch({ type: "add_element", slideId: slide.id, element: el });
    setSelectedId(el.id);
  }

  const cardButton = "grid h-7 w-7 xl:h-8 xl:w-8 place-items-center rounded-lg border border-transparent bg-transparent text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:bg-[var(--ed-hover)] hover:text-[var(--ed-accent)]";
  const toolButton = "grid h-8 w-8 place-items-center rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)] disabled:opacity-35";

  return (
    <div className="ed-root flex h-screen flex-col overflow-hidden bg-[var(--ed-app)] text-[var(--ed-ink)]">
      {/* Top bar (owner review pages 4–5): brand, deck name, history, insert, theme | AI, Present, Export */}
      <header className="flex flex-wrap items-center gap-2 border-b border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2">
        <Link href="/" aria-label="Back to home" title="Leave the editor (your work is saved)"
          className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 text-[12px] font-semibold text-[var(--ed-ink2)] no-underline hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]">
          <ArrowLeft size={15} aria-hidden /> <span className="max-sm:sr-only">Back</span>
        </Link>
        <DeckoLogo size={30} className="hidden shrink-0 sm:block" />
        <div className="flex min-w-[150px] flex-1 items-center gap-1 md:flex-none">
          <label className="group flex min-w-0 items-center gap-1 rounded-lg border border-transparent px-1.5 hover:border-[var(--ed-line)] focus-within:border-[var(--ed-focus)]">
            <span className="sr-only">Presentation title</span>
            <input value={doc.title} maxLength={200} onChange={(e) => dispatch({ type: "rename_deck", title: e.target.value })} size={Math.min(40, Math.max(12, doc.title.length + 1))}
              className="min-w-0 border-0 bg-transparent py-1 font-[family-name:var(--font-manrope)] text-[15px] font-bold text-[var(--ed-ink)] focus:outline-none" />
            <Pencil size={13} aria-hidden className="shrink-0 text-[var(--ed-faint)] group-hover:text-[var(--ed-accent)]" />
          </label>
          <span role="status" className="flex shrink-0 items-center gap-1 text-[11px] text-[var(--ed-muted)]" title={saveState === "saved" ? (cloudId ? "Saved to your account" : "Saved in this browser") : undefined}>
            {saveState === "saving" && <><Loader2 size={12} className="animate-spin" /> Saving…</>}
            {saveState === "saved" && <><Check size={12} className="text-[var(--ed-good)]" /> <span className="hidden lg:inline">{cloudId ? "Saved to your account" : "Saved in this browser"}</span><span className="lg:hidden">Saved</span></>}
            {(saveState === "error" || saveState === "offline") && <><CloudOff size={12} className="text-[var(--ed-bad)]" /> {saveState === "offline" ? "Offline — not saved" : "Not saved"} <button type="button" onClick={persistence.retry} className="border-0 bg-transparent p-0 text-[var(--ed-accent)] underline">Retry</button></>}
            {(saveState === "conflict" || saveState === "signed-out") && <><AlertTriangle size={12} className="text-[var(--ed-bad)]" /> Not saved</>}
          </span>
        </div>

        <div className="flex items-center gap-0.5" role="group" aria-label="History">
          <button type="button" className={toolButton} aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" disabled={history.past.length === 0} onClick={() => send({ type: "undo" })}><Undo2 size={15} /></button>
          <button type="button" className={toolButton} aria-label="Redo (Ctrl+Shift+Z)" title="Redo (Ctrl+Shift+Z)" disabled={history.future.length === 0} onClick={() => send({ type: "redo" })}><Redo2 size={15} /></button>
        </div>
        <InsertMenu onText={addText} onPhoto={() => setPhotoPickerOpen(true)} onModel={() => setModelPickerOpen(true)} onShape={addShape}
          onChart={(t) => addVisual("chart", t)} onTable={() => addVisual("table")} onDiagram={(t) => addVisual("diagram", t)} />

        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={() => openAi()} aria-pressed={sideTab === "ai"} aria-label="AI assist" title="AI assist: ask the Copilot to change your deck"
            className={`flex h-8 items-center gap-1.5 rounded-lg border-0 px-2.5 text-[12px] font-semibold ${sideTab === "ai" ? "bg-[var(--ed-accent)] text-[var(--ed-on-accent)]" : "bg-[var(--ed-accent-soft)] text-[var(--ed-accent)] hover:bg-[var(--ed-hover)]"}`}>
            <Sparkles size={14} /> <span className="hidden sm:inline">AI assist</span>
          </button>
          <a href={`/present?slide=${index + 1}${idQuery}`} onClick={present} title="Present from this slide (opens full screen view)"
            className="flex h-8 items-center gap-1.5 rounded-lg border-0 bg-[var(--ed-accent)] px-3 text-[12px] font-semibold text-[var(--ed-on-accent)] no-underline hover:bg-[var(--ed-accent-hover)]"><Play size={13} /> Present</a>
          <button type="button" onClick={() => void presenterView()} aria-label="Presenter view" title="Presenter view: your notes, next slide and timer in a second window, the slides full screen here"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-2.5 text-[12px] font-semibold text-[var(--ed-accent)] hover:bg-[var(--ed-hover)]"><MonitorPlay size={13} /> <span className="hidden xl:inline">Presenter view</span></button>
          <button type="button" onClick={() => setShareTab("share")} title="Share a view-only link"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-2.5 text-[12px] font-semibold text-[var(--ed-accent)] hover:bg-[var(--ed-hover)]"><Share2 size={13} /> <span className="max-sm:sr-only">Share</span></button>
          <button type="button" onClick={() => setShareTab("export")} aria-haspopup="dialog" title="Download as PowerPoint, PDF or pictures"
            className="flex h-8 items-center gap-1 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 text-[12px] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]"><Download size={13} /> <span className="max-sm:sr-only">Export</span></button>
          <MoreMenu appearance={appearance} onAppearance={setAppearance} onShortcuts={() => setShowShortcuts(true)} onVersions={cloudId ? () => setShowVersions(true) : undefined} />
          <AccountBadge />
        </div>
      </header>

      {target.kind === "local" && (saveToAccount || signInHint) && (
        <div className="flex flex-wrap items-center gap-2 bg-[var(--ed-accent-soft)] px-4 py-1.5 text-[12px] text-[var(--ed-accent-ink)]">
          <CloudOff size={13} /> This presentation is only saved in this browser.
          {saveToAccount ? (
            <button type="button" disabled={importState === "busy"}
              onClick={() => { setImportState("busy"); saveToAccount(doc).catch(() => setImportState("error")); }}
              className="rounded-md border-0 bg-[var(--ed-accent)] px-2.5 py-0.5 font-semibold text-[var(--ed-on-accent)] disabled:opacity-60">
              {importState === "busy" ? "Saving…" : "Save to my account"}
            </button>
          ) : (
            <a href="/login?next=%2Feditor" className="font-semibold text-[var(--ed-accent)] underline">Sign in to save it to your account</a>
          )}
          {importState === "error" && <span className="text-[var(--ed-bad-ink)]">Couldn&apos;t save it — please try again.</span>}
        </div>
      )}
      {saveState === "conflict" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 bg-[var(--ed-warn-bg)] px-4 py-2 text-[12px] text-[var(--ed-warn)]">
          <AlertTriangle size={13} /> This presentation was changed in another tab or on another device. Autosave is paused so nothing is lost.
          <button type="button" onClick={() => window.location.reload()} className="rounded-md border border-[var(--ed-warn-line)] bg-[var(--ed-surface)] px-2 py-0.5">Load the latest version</button>
          <button type="button" onClick={() => void persistence.overwrite()} className="rounded-md border border-[var(--ed-warn-line)] bg-[var(--ed-surface)] px-2 py-0.5">Keep my version</button>
        </div>
      )}
      {saveState === "signed-out" && (
        <div role="alert" className="flex items-center gap-2 bg-[var(--ed-bad-bg)] px-4 py-2 text-[12px] text-[var(--ed-bad-ink)]">
          <AlertTriangle size={13} /> You&apos;ve been signed out, so changes aren&apos;t being saved.
          <a href={`/login?next=${encodeURIComponent(`/editor?id=${cloudId ?? ""}`)}`} target="_blank" rel="noopener" className="font-semibold underline">Sign in again</a>
          <span>then</span><button type="button" onClick={persistence.resume} className="rounded-md border border-[var(--ed-bad-line)] bg-[var(--ed-surface)] px-2 py-0.5">Retry saving</button>
        </div>
      )}
      {history.error && (
        <div role="alert" className="flex items-center justify-between gap-2 bg-[var(--ed-bad-bg)] px-4 py-1.5 text-[12px] text-[var(--ed-bad-ink)]">
          <span className="flex items-center gap-1.5"><AlertTriangle size={13} /> {history.error}</span>
          <button type="button" onClick={() => send({ type: "clear_error" })} aria-label="Dismiss" className="border-0 bg-transparent text-[16px]">×</button>
        </div>
      )}

      {deckNotice && (
        <div role="status" className="flex items-center justify-between gap-2 border-b border-[var(--ed-warn-line)] bg-[var(--ed-warn-bg)] px-4 py-1.5 text-[12px] text-[var(--ed-warn)]">
          <span>{deckNotice}</span>
          <button type="button" onClick={() => setDeckNotice(null)} aria-label="Dismiss" className="border-0 bg-transparent text-[16px] text-inherit">×</button>
        </div>
      )}

      {placeNote && (
        <div role="status" className="flex items-center justify-between gap-2 bg-[var(--ed-subtle)] px-4 py-1.5 text-[12px] text-[var(--ed-ink)]">
          <span>{placeNote}</span>
          <button type="button" onClick={() => setPlaceNote(null)} aria-label="Dismiss" className="border-0 bg-transparent text-[16px]">×</button>
        </div>
      )}

      {/* Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[190px_minmax(0,1fr)_300px]">
        <div className="hidden min-h-0 border-r border-[var(--ed-line)] bg-[var(--ed-surface)] p-3 md:block">
          <SlideRail slides={doc.slides} activeIndex={index} theme={theme} onActivate={activate} dispatch={dispatch} flags={slideFlags} />
        </div>

        {/* The canvas column; the Copilot's large before → after preview opens over it (previewHost). */}
        <div className="relative min-h-0">
        <main className="relative h-full min-h-0 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto max-w-[960px]">
            {/* Toolbar card (owner review page 5): quick inserts and the deck theme. Everything is also in Insert ▾. */}
            <div className="mb-3 hidden flex-nowrap items-center justify-center gap-1 rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 shadow-sm md:flex">
    <div className="flex items-center gap-0.5 xl:gap-1" role="group" aria-label="Quick insert">
              <button type="button" className={cardButton} aria-label="Add text box" title="Add text box" onClick={addText}><Type size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add photo" title="Add photo (yours or free photos from Unsplash)" onClick={() => setPhotoPickerOpen(true)}><ImageIcon size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add 3D model" title="Add 3D model (built-in or your own .glb)" onClick={() => setModelPickerOpen(true)}><Box size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add rectangle" title="Add rectangle" onClick={() => addShape("roundedRectangle")}><Square size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add ellipse" title="Add ellipse" onClick={() => addShape("ellipse")}><Circle size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add line" title="Add line" onClick={() => addShape("line")}><Minus size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add arrow" title="Add arrow" onClick={() => addShape("arrow")}><ArrowIcon size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add triangle" title="Add triangle" onClick={() => addShape("triangle")}><Triangle size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add star" title="Add star (more shapes in Insert)" onClick={() => addShape("star")}><Star size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add chart" title="Add chart (paste your data from Excel or Sheets)" onClick={() => addVisual("chart")}><BarChart3 size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add table" title="Add table" onClick={() => addVisual("table")}><Table2 size={15} /></button>
              <button type="button" className={cardButton} aria-label="Add diagram" title="Add diagram (process, timeline, SWOT, org chart…)" onClick={() => addVisual("diagram")}><Workflow size={15} /></button>
            </div>
              <span aria-hidden className="mx-1 h-6 w-px bg-[var(--ed-line)]" />
            <label className="flex items-center gap-1.5">
              <span className="sr-only">Theme</span>
              <span aria-hidden className="h-6 w-6 shrink-0 rounded-full" style={{ background: `linear-gradient(135deg, ${theme.colors.background} 50%, ${theme.colors.accent} 50%)`, boxShadow: "inset 0 0 0 1px #0002" }} />
              <select value={doc.themeId} onChange={(e) => dispatch({ type: "change_theme", themeId: e.target.value })} className="h-8 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 text-[12px] text-[var(--ed-ink)]">
                {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            </div>
            <div data-zoom={zoom} className={zoom > FIT_ZOOM ? "max-h-[75vh] overflow-auto rounded-lg pt-7" : ""}>
            <div className="mx-auto" style={zoom === FIT_ZOOM ? undefined : { width: `${zoom}%` }}>
            <EditorCanvas slide={slide} slideIndex={index} total={doc.slides.length} theme={theme} selectedIds={selectedIds} onSelectIds={setSelectedIds} dispatch={dispatch} overflowIds={overflowIds}
              onRefine={(el) => openAi(refineDraft(el), el.type === "text" && el.content.trim() ? "selection" : "slide")} onDuplicate={(el) => { const copy = cloneElement(el); dispatch({ type: "add_element", slideId: slide.id, element: copy }); setSelectedId(copy.id); }} />
            </div>
            </div>
            <div className="mt-2 hidden justify-end md:flex"><CanvasZoom zoom={zoom} onZoom={setZoom} /></div>
            <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--ed-muted)] md:hidden">
              <button type="button" disabled={index === 0} onClick={() => activate(index - 1)} className="rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1 disabled:opacity-40">Previous</button>
              <span>Slide {index + 1} / {doc.slides.length}</span>
              <button type="button" disabled={index === doc.slides.length - 1} onClick={() => activate(index + 1)} className="rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1 disabled:opacity-40">Next</button>
            </div>
            <label className="mt-4 block">
              <span className="mb-1 block text-[11px] font-bold tracking-wide text-[var(--ed-muted)]">SPEAKER NOTES — SLIDE {index + 1}</span>
              <textarea value={slide.speakerNotes} maxLength={10000} onChange={(e) => dispatch({ type: "update_notes", slideId: slide.id, speakerNotes: e.target.value })}
                placeholder="What will you say on this slide?" className="min-h-[90px] w-full resize-y rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 text-[13px] focus:border-[var(--ed-focus)] focus:outline-none" />
            </label>
            <p className="mt-2 text-[10px] text-[var(--ed-faint)]">{cloudId ? "Saved to your account automatically. " : "Saved in this browser only — sign in to keep it in your account. "}Press ? for keyboard shortcuts.</p>
          </div>
        </main>
        <div ref={setPreviewHost} />
        </div>

        <div className="flex min-h-0 flex-col border-l border-[var(--ed-line)] bg-[var(--ed-surface)]">
          <div role="tablist" aria-label="Side panel" className="flex shrink-0 border-b border-[var(--ed-line)]">
            {([["design", "Design"], ["motion", "Motion"], ["ai", "AI"], ["check", "Check"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={sideTab === id} onClick={() => setSideTab(id)}
                className={`flex flex-1 items-center justify-center gap-1.5 border-0 border-b-2 bg-transparent py-2 text-[12px] font-bold ${sideTab === id ? "border-[var(--ed-accent)] text-[var(--ed-accent)]" : "border-transparent text-[var(--ed-muted)]"}`}>
                {id === "check" && <Stethoscope size={13} />}{id === "motion" && <Wand2 size={13} />}{id === "ai" && <Sparkles size={13} />}{label}
                {id === "check" && problemCount > 0 && <span className="rounded-full bg-[#c9334f] px-1.5 text-[10px] leading-4 text-white">{problemCount}</span>}
              </button>
            ))}
          </div>
          <div className="relative min-h-0 flex-1 overflow-y-auto" role="tabpanel">
            {sideTab === "design" && <PropertiesPanel slide={slide} slideIndex={index} allSlides={doc.slides} deckTitle={doc.title} theme={theme} selected={selected} selection={selectedEls} onSelect={setSelectedId} dispatch={dispatch} brand={doc.brand} />}
            {sideTab === "motion" && <MotionPanel doc={doc} slideIndex={index} selectedId={selectedId} onSelect={setSelectedId} dispatch={dispatch} onPreview={() => void previewMotion()} />}
            {sideTab === "ai" && <AiPanel key={aiDraft.key} previewHost={previewHost} initialInstruction={aiDraft.text} initialScope={aiDraft.scope} doc={doc} slideIndex={index} selectedId={selectedId} theme={theme} dispatch={dispatch} onUndo={() => send({ type: "undo" })} onSelect={setSelectedId} />}
            {sideTab === "check" && (
              <>
                <CriticPanel doc={doc} review={review} onReview={setReview}
                  onGo={(id) => { const i = doc.slides.findIndex((s) => s.id === id); if (i >= 0) activate(i); }}
                  onFix={(instruction, id) => {
                    const i = id ? doc.slides.findIndex((s) => s.id === id) : -1;
                    if (i >= 0) activate(i);
                    openAi(instruction, i >= 0 ? "slide" : "deck");
                  }} />
                <HealthPanel issues={issues} activeSlideId={slide.id} onGo={goToIssue} onFix={fixIssue} note={repairNote}
                  onCopilot={(issue, instruction) => { goToIssue(issue); openAi(instruction, "slide"); }} />
              </>
            )}
          </div>
        </div>
      </div>
      <OverflowProbe slides={doc.slides} theme={theme} onMeasure={setOverflow} onSettled={onSettled} />
      {cloudId && showVersions && (
        <VersionsDialog presentationId={cloudId} onClose={() => setShowVersions(false)} beforeAction={persistence.saveNow} currentRevision={persistence.revision}
          onRestored={(deck, revision) => { setShowVersions(false); onRestored?.(deck, revision); }} />
      )}
      <ShortcutsDialog open={showShortcuts} onClose={() => setShowShortcuts(false)} />
      <ShareExportDialog open={shareTab !== null} tab={shareTab ?? "export"} onTab={setShareTab} onClose={() => setShareTab(null)}
        doc={doc} slideIndex={index} problemCount={issues.filter((i) => i.severity === "error").length} onReview={() => setSideTab("check")}
        prepare={persistence.saveNow} printQuery={idQuery} cloudId={cloudId} saveToAccount={saveToAccount} canSignIn={signInHint} />
      {modelPickerOpen && <ModelPicker theme={theme} onClose={() => setModelPickerOpen(false)} onPick={addModel} />}
      {photoPickerOpen && <PhotoPicker initialQuery="" onClose={() => setPhotoPickerOpen(false)} onPick={addPhoto} />}
    </div>
  );
}
