/**
 * Undo/redo history around `applyOperation`.
 * Rapid edits to the same thing (typing in one text box, dragging one element)
 * are merged into a single undo step.
 */
import { applyOperation, OperationError, type Operation } from "./operations";
import type { PresentationDocument } from "@/slide-engine/schema";

export const HISTORY_LIMIT = 100;
const MERGE_WINDOW_MS = 1200;

export type HistoryState = {
  doc: PresentationDocument;
  past: PresentationDocument[];
  future: PresentationDocument[];
  /** Key + time of the last operation, for merging. */
  lastKey: string | null;
  lastAt: number;
  /** Last rejected operation, shown to the user. */
  error: string | null;
};

export type HistoryAction =
  | { type: "apply"; op: Operation; now?: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset"; doc: PresentationDocument }
  | { type: "clear_error" };

export function initHistory(doc: PresentationDocument): HistoryState {
  return { doc, past: [], future: [], lastKey: null, lastAt: 0, error: null };
}

/** Operations that may merge with an identical-key predecessor. */
function mergeKey(op: Operation): string | null {
  switch (op.type) {
    case "update_text":
    case "update_text_style":
    case "update_shape":
    case "move_element":
    case "resize_element":
      return `${op.type}:${op.slideId}:${op.elementId}`;
    case "set_rotation":
    case "update_chart":
    case "update_table":
    case "update_diagram":
      return `${op.type}:${op.slideId}:${op.elementId}`;
    case "move_elements":
      return `move_elements:${op.slideId}:${op.moves.map((m) => m.elementId).sort().join(",")}`;
    case "update_notes":
      return `notes:${op.slideId}`;
    case "rename_deck":
      return "rename";
    case "batch": {
      // A batch of mergeable edits (dragging a left or top resize handle moves and resizes) merges too.
      const keys = op.ops.map(mergeKey);
      return keys.length && keys.every((k) => k !== null) ? `batch:${keys.join("|")}` : null;
    }
    default:
      return null;
  }
}

export function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case "apply": {
      let next: PresentationDocument;
      try {
        next = applyOperation(state.doc, action.op);
      } catch (error) {
        if (error instanceof OperationError) return { ...state, error: error.message };
        throw error;
      }
      if (next === state.doc) return state;
      const now = action.now ?? Date.now();
      const key = mergeKey(action.op);
      const merge = key !== null && key === state.lastKey && now - state.lastAt < MERGE_WINDOW_MS;
      return {
        doc: next,
        past: merge ? state.past : [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: [],
        lastKey: key,
        lastAt: now,
        error: null
      };
    }
    case "undo": {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return { ...state, doc: previous, past: state.past.slice(0, -1), future: [state.doc, ...state.future], lastKey: null, error: null };
    }
    case "redo": {
      const [next, ...rest] = state.future;
      if (!next) return state;
      return { ...state, doc: next, past: [...state.past, state.doc], future: rest, lastKey: null, error: null };
    }
    case "reset":
      return initHistory(action.doc);
    case "clear_error":
      return { ...state, error: null };
  }
}
