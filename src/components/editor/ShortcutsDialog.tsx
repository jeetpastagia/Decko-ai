"use client";

import { useEffect, useRef } from "react";

export const shortcuts: [string, string][] = [
  ["Ctrl + Z", "Undo"],
  ["Ctrl + Shift + Z  /  Ctrl + Y", "Redo"],
  ["Ctrl + C / X / V", "Copy, cut, paste the selected element"],
  ["Ctrl + D", "Duplicate the selected element (or the slide if nothing is selected)"],
  ["Delete / Backspace", "Remove the selected element"],
  ["Arrow keys", "Nudge the selection (Shift = bigger steps)"],
  ["Enter / double-click", "Edit text in place"],
  ["Escape", "Stop editing / clear the selection"],
  ["Alt while dragging", "Turn off snapping"],
  ["Page Up / Page Down", "Previous / next slide"],
  ["?", "Show this list"]
];

/** Modal list of keyboard shortcuts (opened with "?"). Uses the native <dialog> for focus handling. */
export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close?.();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="shortcuts-title"
      className="m-auto w-[min(480px,92vw)] rounded-xl border border-[#e4e1ee] p-0 shadow-2xl backdrop:bg-[#1b173c]/40">
      <div className="px-5 py-4">
        <div className="flex items-center justify-between">
          <h2 id="shortcuts-title" className="m-0 text-[15px] font-bold text-[#25233a]">Keyboard shortcuts</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="border-0 bg-transparent text-[20px] leading-none text-[#6e6c80]">×</button>
        </div>
        <dl className="m-0 mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          {shortcuts.map(([keys, what]) => (
            <div key={keys} className="contents">
              <dt className="text-[12px] whitespace-nowrap"><kbd className="rounded border border-[#d9d6e6] bg-[#f7f6fb] px-1.5 py-0.5 font-mono text-[11px] text-[#3b3950]">{keys}</kbd></dt>
              <dd className="m-0 text-[12px] text-[#4a4860]">{what}</dd>
            </div>
          ))}
        </dl>
        <p className="mb-0 mt-3 text-[11px] text-[#8a88a0]">On a Mac, use ⌘ instead of Ctrl.</p>
      </div>
    </dialog>
  );
}
