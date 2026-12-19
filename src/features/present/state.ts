/**
 * Presentation state shared by the audience window (/present) and the
 * speaker's window (/present/notes). Pure, so it is unit-tested; the two
 * windows keep each other in sync over a BroadcastChannel.
 */

/**
 * `index === total` is the "end of presentation" screen.
 * `step` is how many build clicks have happened on the current slide (v2 motion).
 */
export type PresentState = { index: number; step: number; black: boolean };

export type PresentAction =
  | { type: "next" }
  | { type: "prev" }
  | { type: "first" }
  | { type: "last" }
  | { type: "goto"; index: number }
  | { type: "toggle_black" };

/**
 * `steps[i]` = build clicks on slide i (0 = none); a plain number means "that
 * many slides, no builds". Next reveals the next build before moving on; going
 * back to a previous slide shows it complete, like PowerPoint and Keynote.
 */
export function presentReducer(state: PresentState, action: PresentAction, stepsOrTotal: number[] | number): PresentState {
  const steps = typeof stepsOrTotal === "number" ? new Array<number>(stepsOrTotal).fill(0) : stepsOrTotal;
  const total = steps.length;
  const clamp = (i: number) => Math.max(0, Math.min(total, i));
  const stepsAt = (i: number) => steps[i] ?? 0;
  switch (action.type) {
    case "next":
      if (state.black) return { ...state, black: false };
      if (state.index < total && state.step < stepsAt(state.index)) return { ...state, step: state.step + 1 };
      return { index: clamp(state.index + 1), step: 0, black: false };
    case "prev": {
      if (state.black) return { ...state, black: false };
      if (state.index < total && state.step > 0) return { ...state, step: state.step - 1 };
      const index = clamp(state.index - 1);
      return index === state.index ? state : { index, step: stepsAt(index), black: false };
    }
    case "first": return { index: 0, step: 0, black: false };
    case "last": return { index: Math.max(0, total - 1), step: 0, black: false };
    case "goto": return { index: clamp(Math.min(action.index, total - 1)), step: 0, black: false };
    case "toggle_black": return { ...state, black: !state.black };
  }
}

/** Keyboard → action, following PowerPoint/Keynote conventions. */
export function keyToAction(key: string): PresentAction | null {
  switch (key) {
    case "ArrowRight": case "ArrowDown": case "PageDown": case " ": case "Enter": case "n": case "N":
      return { type: "next" };
    case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": case "p": case "P":
      return { type: "prev" };
    case "Home": return { type: "first" };
    case "End": return { type: "last" };
    case "b": case "B": case ".": return { type: "toggle_black" };
    default: return null;
  }
}

/** Reads `?slide=N` (1-based) into a 0-based index. */
export function startIndexFromSearch(search: string, total: number): number {
  const n = Number(new URLSearchParams(search).get("slide"));
  return Number.isInteger(n) && n >= 1 ? Math.min(n, total) - 1 : 0;
}

// --- Window sync ------------------------------------------------------------
export const CHANNEL = "decko-present";
export type SyncMessage = { type: "state"; state: PresentState } | { type: "hello" };

export function isSyncMessage(data: unknown): data is SyncMessage {
  if (!data || typeof data !== "object") return false;
  const d = data as { type?: unknown; state?: { index?: unknown; step?: unknown; black?: unknown } };
  if (d.type === "hello") return true;
  const intOk = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;
  return d.type === "state" && intOk(d.state?.index) && (d.state?.step === undefined || intOk(d.state.step)) && typeof d.state?.black === "boolean";
}

/** mm:ss, or h:mm:ss past an hour. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
