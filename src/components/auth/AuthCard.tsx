import { DeckoLogo } from "@/components/brand/DeckoLogo";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { AuthShowcase } from "./AuthShowcase";

export const authField = "w-full rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2.5 text-[14px] text-[var(--ed-ink)] transition-[border-color,box-shadow] focus:border-[var(--ed-focus)] focus:shadow-[0_0_0_3px_var(--ed-accent-soft)] focus:outline-none";
export const authLabel = "mb-1 block text-[12px] font-semibold text-[var(--ed-ink2)]";
export const authButton = "generate-button w-full justify-center text-[14px]! py-3!";

/**
 * Sign-in, sign-up, password and "check your email" screens (v3 redesign, UI PDF p1–p2):
 * the form on the left, real Decko slides floating on the right (wide screens).
 */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <main className="auth-split">
      <section className="auth-pane">
        <header className="flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 text-[17px] font-extrabold text-[var(--ed-ink)] no-underline">
            <DeckoLogo size={30} /> decko <span className="text-[var(--ed-accent)]">AI</span>
          </Link>
          <a href="/present?sample=demo" className="link-grow flex items-center gap-1 text-[13px] font-semibold text-[var(--ed-accent)]">Explore demo <ArrowRight size={14} className="nudge" /></a>
        </header>
        <div className="auth-form">
          <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[30px] font-extrabold tracking-tight text-[var(--ed-ink)]">{title}</h1>
          {subtitle && <p className="m-0 mt-1.5 text-[14px] text-[var(--ed-muted)]">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        <p className="m-0 text-center text-[11.5px] text-[var(--ed-faint)]">Decko AI · Ideas, beautifully presented.</p>
      </section>
      <AuthShowcase />
    </main>
  );
}
