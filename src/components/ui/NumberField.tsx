"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Show −/+ buttons. */
  stepper?: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
};

const round = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Numeric input that keeps its own draft text while you type, so clearing the
 * box or typing "4" on the way to "48" never snaps to a clamped value.
 * Valid in-range values apply live; anything else is reverted on blur.
 */
export function NumberField({ label, value, min, max, step = 1, stepper, disabled, onChange }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(round(value));

  function type(text: string) {
    if (!/^-?\d*([.,]\d*)?$/.test(text)) return; // ignore letters etc.
    setDraft(text);
    const n = Number(text.replace(",", "."));
    if (text.trim() !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(round(n));
  }

  function commit() {
    if (draft === null) return;
    const n = Number(draft.replace(",", "."));
    if (draft.trim() !== "" && Number.isFinite(n)) onChange(round(clamp(n, min, max)));
    setDraft(null);
  }

  const bump = (dir: 1 | -1) => onChange(round(clamp(value + dir * step, min, max)));

  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[10px] font-bold tracking-wide text-[var(--ed-muted)]">{label}</span>
      <span className="flex min-w-0 items-stretch overflow-hidden rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] focus-within:border-[var(--ed-focus)]">
        {stepper && (
          <button type="button" tabIndex={-1} aria-label={`Decrease ${label}`} disabled={disabled || value <= min} onClick={() => bump(-1)}
            className="grid w-7 shrink-0 place-items-center border-0 border-r border-[var(--ed-line)] bg-[var(--ed-subtle)] text-[var(--ed-ink2)] disabled:opacity-35"><Minus size={12} /></button>
        )}
        <input
          type="text"
          inputMode="decimal"
          aria-label={label}
          disabled={disabled}
          value={shown}
          onChange={(e) => type(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            else if (e.key === "Escape") { setDraft(null); (e.target as HTMLInputElement).blur(); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setDraft(null); bump(1); }
            else if (e.key === "ArrowDown") { e.preventDefault(); setDraft(null); bump(-1); }
          }}
          className="w-full min-w-0 border-0 bg-transparent px-2 py-1.5 text-[12px] text-[var(--ed-ink)] tabular-nums outline-none disabled:opacity-50"
        />
        {stepper && (
          <button type="button" tabIndex={-1} aria-label={`Increase ${label}`} disabled={disabled || value >= max} onClick={() => bump(1)}
            className="grid w-7 shrink-0 place-items-center border-0 border-l border-[var(--ed-line)] bg-[var(--ed-subtle)] text-[var(--ed-ink2)] disabled:opacity-35"><Plus size={12} /></button>
        )}
      </span>
    </label>
  );
}
