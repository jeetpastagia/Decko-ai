"use client";

import { useCallback, useEffect, useState } from "react";

type Entry = { used: number; limit: number };
export type UsageData = { outline: Entry; deck: Entry; slide: Entry; resets_at: string };
export type UsageState = { status: "off" } | { status: "loading" } | { status: "unavailable" } | { status: "ready"; usage: UsageData; refresh: () => void };

/** Today's AI allowance from /api/usage (only when signed in). */
export function useAiUsage(enabled: boolean): UsageState {
  const [state, setState] = useState<UsageState>(enabled ? { status: "loading" } : { status: "off" });
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch("/api/usage", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json: { usage: UsageData }) => alive && setState({ status: "ready", usage: json.usage, refresh }))
      .catch(() => alive && setState({ status: "unavailable" }));
    return () => {
      alive = false;
    };
  }, [enabled, tick, refresh]);

  return enabled ? state : { status: "off" };
}

const rows: { key: "deck" | "outline" | "slide"; label: string }[] = [
  { key: "deck", label: "New decks" },
  { key: "outline", label: "Outlines" },
  { key: "slide", label: "Slide rewrites" }
];

export function resetsIn(resetsAt: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((Date.parse(resetsAt) - now) / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
}

/** Three small bars: used / limit for decks, outlines and rewrites. */
export function UsageMeter({ state }: { state: UsageState }) {
  if (state.status === "off") return null;
  if (state.status === "loading") return <p className="m-0 text-[12.5px] text-[var(--ed-muted)]">Loading…</p>;
  if (state.status === "unavailable") return <p className="m-0 text-[12.5px] text-[var(--ed-muted)]">Usage isn&apos;t available right now.</p>;
  const { usage } = state;
  return (
    <div className="space-y-2">
      {rows.map(({ key, label }) => {
        const { used, limit } = usage[key];
        const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
        const full = used >= limit;
        return (
          <div key={key}>
            <div className="flex justify-between text-[12.5px]"><span className="text-[var(--ed-ink2)]">{label}</span><span className={full ? "font-semibold text-[var(--ed-bad-ink)]" : "text-[var(--ed-muted)]"}>{used} of {limit} used</span></div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--ed-subtle)]" role="progressbar" aria-label={`${label} used today`} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
              <div className={`h-full rounded-full ${full ? "bg-[#b4233f]" : "bg-[var(--ed-accent)]"}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
      <p className="m-0 text-[11.5px] text-[var(--ed-faint)]">Resets in {resetsIn(usage.resets_at)} (midnight UTC).</p>
    </div>
  );
}
