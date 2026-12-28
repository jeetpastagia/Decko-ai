"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

/**
 * A text field with a dropdown of suggestions (combobox). Replaces <datalist>, which
 * browsers filter by the text already typed — with "English" filled in it showed nothing,
 * so the dropdown looked broken. Opening it shows every suggestion; typing filters them;
 * any other value can still be typed.
 */
export function SuggestInput({ value, onChange, options, maxLength, label, className }: {
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  maxLength: number;
  /** Accessible name of the field. */
  label: string;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const query = value.trim().toLowerCase();
  // Just opened (or the value is one of the options): all of them. While typing: the ones that match.
  const shown = typed && query ? options.filter((o) => o.toLowerCase().includes(query)) : options;

  const choose = (option: string) => {
    onChange(option);
    setOpen(false);
    setTyped(false);
    setActive(-1);
  };

  return (
    <div className="relative">
      <input
        ref={input}
        className={`${className} pr-9`}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        value={value}
        maxLength={maxLength}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => { setOpen(false); setTyped(false); setActive(-1); }}
        onChange={(e) => { onChange(e.target.value); setTyped(true); setOpen(true); setActive(-1); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            if (!shown.length) return;
            setActive((i) => (e.key === "ArrowDown" ? (i + 1) % shown.length : (i <= 0 ? shown.length : i) - 1));
          } else if (e.key === "Enter" && open && active >= 0 && shown[active]) {
            e.preventDefault();
            choose(shown[active]);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            setOpen(false);
          }
        }}
      />
      <button type="button" tabIndex={-1} aria-label={`Show ${label.toLowerCase()} options`}
        // Keep focus in the field, so the list doesn't close and reopen.
        onMouseDown={(e) => { e.preventDefault(); setTyped(false); setOpen((o) => !o); input.current?.focus(); }}
        className="absolute inset-y-0 right-0 grid w-9 place-items-center border-0 bg-transparent text-[var(--ed-muted)] hover:text-[var(--ed-ink)]">
        <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && shown.length > 0 && (
        <ul id={listId} role="listbox" aria-label={label}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 m-0 max-h-60 list-none overflow-y-auto rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] p-1 shadow-lg">
          {shown.map((option, i) => {
            const selected = option.toLowerCase() === query;
            return (
              <li key={option} id={`${listId}-${i}`} role="option" aria-selected={selected}
                // mousedown, not click: it runs before the field loses focus.
                onMouseDown={(e) => { e.preventDefault(); choose(option); }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 text-[13px] text-[var(--ed-ink)] ${i === active ? "bg-[var(--ed-subtle)]" : ""} ${selected ? "font-semibold text-[var(--ed-accent)]" : ""}`}>
                {option}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
