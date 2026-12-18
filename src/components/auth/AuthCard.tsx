import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { ReactNode } from "react";

export const authField = "w-full rounded-lg border border-[#e4e1ee] bg-white px-3 py-2.5 text-[14px] text-[#25233a] focus:border-[#8c72ff] focus:outline-none";
export const authLabel = "mb-1 block text-[12px] font-semibold text-[#4a4860]";
export const authButton = "flex w-full items-center justify-center gap-2 rounded-lg border-0 bg-[#6246dc] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#5236c8] disabled:opacity-60";

/** Centered card used by the sign-in and password pages. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f4f3f9] p-5">
      <section className="w-full max-w-[400px] rounded-2xl border border-[#e9e6f2] bg-white p-7 shadow-[0_10px_40px_#1b173c14]">
        <Link href="/" className="mb-5 flex items-center gap-2 text-[16px] font-extrabold text-[#25233a] no-underline">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#6246dc] text-white"><Sparkles size={15} /></span> decko <span className="text-[#6246dc]">AI</span>
        </Link>
        <h1 className="m-0 text-[22px] font-extrabold text-[#25233a]">{title}</h1>
        {subtitle && <p className="m-0 mt-1 text-[13px] text-[#6e6c80]">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </section>
    </main>
  );
}
