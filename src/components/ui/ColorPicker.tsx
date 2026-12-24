"use client";

import { useState } from "react";
import { Check, Pipette } from "lucide-react";
import { colorTokens, type ColorToken } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";

export const tokenLabels: Record<ColorToken, string> = {
  background: "Background", surface: "Surface", text: "Text", muted: "Muted", accent: "Accent", accent2: "Accent 2", onAccent: "On accent"
};

export type ColorValue = { token?: ColorToken; custom?: string };

type Props = {
  label: string;
  theme: Theme;
  value: ColorValue;
  onChange: (value: ColorValue) => void;
  /** Offer "no colour" (transparent fill / no border). */
  allowNone?: boolean;
};

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Returns black or white, whichever reads better on the swatch. */
function checkColor(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? "#1b1830" : "#ffffff";
}

/**
 * Theme colours first (they follow theme changes), then a custom colour
 * (fixed hex: stays the same when the theme changes).
 */
export function ColorPicker({ label, theme, value, onChange, allowNone }: Props) {
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const isNone = !value.token && !value.custom;
  const current = value.custom ?? (value.token ? theme.colors[value.token] : "#ffffff");

  const swatch = (selected: boolean) =>
    `relative grid h-6 w-6 shrink-0 place-items-center rounded-full border p-0 ${selected ? "border-transparent ring-2 ring-[var(--ed-accent)] ring-offset-2 ring-offset-[var(--ed-surface)]" : "border-[var(--ed-line)] hover:ring-2 hover:ring-[var(--ed-accent-line)] hover:ring-offset-1"}`;

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1.5 block text-[10px] font-bold tracking-wide text-[var(--ed-muted)]">{label}</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        {allowNone && (
          <button type="button" title="None" aria-label="No colour" aria-pressed={isNone} onClick={() => onChange({})}
            className={`${swatch(isNone)} bg-[linear-gradient(135deg,#fff_44%,#e2335a_44%,#e2335a_56%,#fff_56%)]`} />
        )}
        {colorTokens.map((t, i) => {
          const selected = !value.custom && value.token === t;
          // Themes may reuse a colour for two tokens; show it once unless selected.
          const duplicate = colorTokens.slice(0, i).some((u) => theme.colors[u].toLowerCase() === theme.colors[t].toLowerCase());
          if (duplicate && !selected) return null;
          return (
            <button key={t} type="button" title={`${tokenLabels[t]} (theme)`} aria-label={`${tokenLabels[t]} theme colour`} aria-pressed={selected}
              onClick={() => onChange({ token: t })} className={swatch(selected)} style={{ background: theme.colors[t] }}>
              {selected && <Check size={12} strokeWidth={3} color={checkColor(theme.colors[t])} />}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex items-center gap-2">
        <label title="Pick a custom colour" className={`${swatch(Boolean(value.custom))} cursor-pointer overflow-hidden`} style={{ background: value.custom ?? "conic-gradient(#f43f5e,#f59e0b,#84cc16,#06b6d4,#8b5cf6,#f43f5e)" }}>
          <span className="sr-only">Custom colour</span>
          {value.custom ? <Check size={12} strokeWidth={3} color={checkColor(value.custom)} /> : <Pipette size={12} color="#fff" />}
          <input type="color" value={HEX.test(current) ? current : "#7c5cff"} onChange={(e) => onChange({ token: value.token, custom: e.target.value })}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <input
          aria-label={`${label} hex code`}
          placeholder="#RRGGBB"
          maxLength={7}
          value={hexDraft ?? (value.custom ?? "")}
          onChange={(e) => {
            const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            setHexDraft(e.target.value);
            if (HEX.test(v)) onChange({ token: value.token, custom: v.toLowerCase() });
          }}
          onBlur={() => setHexDraft(null)}
          className="w-[92px] rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1 font-mono text-[11px] uppercase focus:border-[var(--ed-focus)] focus:outline-none"
        />
        {value.custom && <span className="text-[10px] text-[var(--ed-faint)]">Custom · stays fixed when the theme changes</span>}
      </div>
    </fieldset>
  );
}
