"use client";

import Link from "next/link";
import { Palette } from "lucide-react";
import type { Brand } from "@/slide-engine/schema";
import type { Operation } from "@/features/editing/operations";
import { brandFromKit, useBrandKit } from "@/features/brand/kit";

/** Design tab → Brand (v3 Sprint 14): put the Brand Kit on this deck, refresh it, show or hide the logo and footer. */
export function BrandPanel({ brand, dispatch }: { brand: Brand | undefined; dispatch: (op: Operation) => void }) {
  const { kit, ready } = useBrandKit();
  const fromKit = brandFromKit(kit);
  const btn = "rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)] disabled:opacity-40";
  const toggle = (key: "showLogo" | "showFooter", on: boolean) => brand && dispatch({ type: "set_brand", brand: { ...brand, [key]: on } });
  if (!brand) {
    return (
      <div className="space-y-2">
        <p className="m-0 text-[11.5px] text-[var(--ed-ink2)]">Put your logo, colours, fonts and footer on every slide of this deck.</p>
        {fromKit
          ? <button type="button" onClick={() => dispatch({ type: "set_brand", brand: fromKit })} className="generate-button w-full justify-center"><Palette size={14} /> Apply my brand kit</button>
          : <p className="m-0 text-[11.5px] text-[var(--ed-muted)]">{ready ? <>Your Brand Kit is empty. <Link href="/brand" className="font-semibold text-[var(--ed-accent)]">Set it up</Link></> : "Loading your Brand Kit…"}</p>}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="m-0 text-[11.5px] text-[var(--ed-ink2)]">Your brand is on this deck.</p>
      {brand.logo && (
        <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" className="accent-[var(--ed-accent)]" checked={brand.showLogo !== false} onChange={(e) => toggle("showLogo", e.target.checked)} /> Show logo</label>
      )}
      {brand.footer && (
        <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" className="accent-[var(--ed-accent)]" checked={brand.showFooter !== false} onChange={(e) => toggle("showFooter", e.target.checked)} /> Show footer: <span className="truncate text-[var(--ed-muted)]">{brand.footer}</span></label>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={btn} disabled={!fromKit} title="Use the latest Brand Kit" onClick={() => fromKit && dispatch({ type: "set_brand", brand: { ...fromKit, ...(brand.showLogo === false ? { showLogo: false } : {}), ...(brand.showFooter === false ? { showFooter: false } : {}) } })}>Update from Brand Kit</button>
        <button type="button" className={btn} onClick={() => dispatch({ type: "set_brand", brand: null })}>Remove brand</button>
      </div>
      <Link href="/brand" className="block text-[11px] font-semibold text-[var(--ed-accent)]">Edit Brand Kit</Link>
    </div>
  );
}
