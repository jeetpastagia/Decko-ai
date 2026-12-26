import type { ReactNode } from "react";
import Link from "next/link";
import { AppShell } from "@/components/shell/AppShell";

/** Plain-language policy page (v4 Sprint 17, D09): one readable column inside the app shell. */
export function LegalPage({ title, updated, intro, children }: { title: string; updated: string; intro: string; children: ReactNode }) {
  return (
    <AppShell active="legal" crumb={title}>
      <article className="legal-page mx-auto max-w-[760px] pb-10">
        <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[28px] font-extrabold tracking-[-0.6px] text-[var(--ed-ink)]">{title}</h1>
        <p className="mt-1 text-[12px] text-[var(--ed-faint)]">Last updated {updated}</p>
        <p className="mt-4 text-[14px] leading-relaxed text-[var(--ed-muted)]">{intro}</p>
        {children}
        <p className="mt-8 border-t border-[var(--ed-line)] pt-4 text-[12px] text-[var(--ed-faint)]">
          See also <Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms of use</Link>
        </p>
      </article>
    </AppShell>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="m-0 font-[family-name:var(--font-manrope)] text-[17px] font-extrabold text-[var(--ed-ink)]">{title}</h2>
      <div className="mt-2 space-y-2 text-[13.5px] leading-relaxed text-[var(--ed-muted)]">{children}</div>
    </section>
  );
}
