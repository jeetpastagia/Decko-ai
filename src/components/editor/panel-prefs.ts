/**
 * Small editor preferences kept in this browser (v4 Sprint 21 part 2, D12): which
 * properties sections are folded, and the canvas zoom. No deck content is stored here.
 */

const SECTIONS_KEY = "decko:panel-sections:v1";
const ZOOM_KEY = "decko:canvas-zoom:v1";

/** Zoom steps in percent of the canvas area's width; 100 = fit. */
export const ZOOM_STEPS = [50, 67, 75, 90, 100, 125, 150, 200] as const;
export const FIT_ZOOM = 100;

function read<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const value: unknown = JSON.parse(raw);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: not remembered */ }
}

const isFolds = (v: unknown): v is Record<string, boolean> =>
  typeof v === "object" && v !== null && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "boolean");

/** Whether a section is open: the user's last choice, else its default. */
export function sectionOpen(id: string, byDefault: boolean): boolean {
  const folds = read(SECTIONS_KEY, {}, isFolds);
  return id in folds ? folds[id] : byDefault;
}

export function rememberSection(id: string, open: boolean) {
  const folds = read(SECTIONS_KEY, {}, isFolds);
  folds[id] = open;
  write(SECTIONS_KEY, folds);
}

const isZoom = (v: unknown): v is number => typeof v === "number" && (ZOOM_STEPS as readonly number[]).includes(v);

export function savedZoom(): number {
  return read(ZOOM_KEY, FIT_ZOOM, isZoom);
}

export function rememberZoom(zoom: number) {
  if (isZoom(zoom)) write(ZOOM_KEY, zoom);
}

/** The next zoom step in or out from the current one. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const steps = ZOOM_STEPS as readonly number[];
  const i = steps.indexOf(zoom);
  if (i < 0) return FIT_ZOOM;
  return steps[Math.min(steps.length - 1, Math.max(0, i + direction))];
}
