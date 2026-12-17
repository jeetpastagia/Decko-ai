/**
 * Presentation state shared by the audience window (/present) and the
 * speaker's window (/present/notes). Pure, so it is unit-tested; the two
 * windows keep each other in sync over a BroadcastChannel.
 */

/** `index === total` is the "end of presentation" screen. */
export type PresentState = { index: number; black: boolean };

export type PresentAction =
  | { type: "next" }
  | { type: "prev" }
  | { type: "first" }
  | { type: "last" }
  | { type: "goto"; index: number }
  | { type: "toggle_black" };

export function presentReducer(state: PresentState, action: PresentAction, total: number): PresentState {
  const clamp = (i: number) => Math.max(0, Math.min(total, i));
  switch (action.type) {
    case "next": return state.black ? { ...state, black: false } : { ...state, index: clamp(state.index + 1) };
    case "prev": return state.black ? { ...state, black: false } : { ...state, index: clamp(state.index - 1) };
    case "first": return { index: 0, black: false };
    case "last": return { index: Math.max(0, total - 1), black: false };
    case "goto": return { index: clamp(Math.min(action.index, total - 1)), black: false };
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
  const d = data as { type?: unknown; state?: { index?: unknown; black?: unknown } };
  if (d.type === "hello") return true;
  return d.type === "state" && typeof d.state?.index === "number" && Number.isInteger(d.state.index) && typeof d.state.black === "boolean";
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
