"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Settings, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { useAuth } from "@/features/auth/useAuth";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { AuthCard, authButton, authField, authLabel } from "@/components/auth/AuthCard";
import { UsageMeter, useAiUsage } from "@/components/account/UsageMeter";
import { GUEST_CONFIRM_WORD } from "@/features/auth/guest-words";
import { FREE_DECKS_PER_DAY } from "@/features/usage/limits";

/** Account settings: today's AI allowance, change password, delete account. */
export default function AccountPage() {
  const auth = useAuth();
  const router = useRouter();
  const usage = useAiUsage(auth.status === "signed-in");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once the account is deleted: signing out must then lead home, not to "please sign in".
  const deletedRef = useRef(false);

  useEffect(() => {
    if (auth.status === "signed-out" && !deletedRef.current) router.replace("/login?next=/account");
  }, [auth.status, router]);

  if (auth.status === "disabled") {
    return <AuthCard title="Accounts aren't set up" subtitle="This copy of Decko runs in this browser only."><Link className={`${authButton} no-underline`} href="/">Back to home</Link></AuthCard>;
  }
  if (auth.status !== "signed-in") return <AuthCard title="One moment…" />;

  const guest = auth.guest;
  const confirmWord = guest ? GUEST_CONFIRM_WORD : auth.email.toLowerCase();
  const matches = confirm.trim().toLowerCase() === confirmWord;

  async function remove(e: FormEvent) {
    e.preventDefault();
    if (!matches || busy) return;
    if (!window.confirm("Permanently delete your account, all presentations and uploaded 3D models? This can't be undone.")) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/account", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirmEmail: confirm }) });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.error?.message ?? "Couldn't delete the account. Please try again.");
      deletedRef.current = true;
      await getBrowserSupabase()?.auth.signOut().catch(() => undefined);
      router.replace("/?deleted=1");
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Network problem — check your connection and try again.");
      setBusy(false);
    }
  }

  const initial = (guest ? "G" : auth.email[0] ?? "D").toUpperCase();
  const cardTitle = "m-0 font-[family-name:var(--font-manrope)] text-[16px] font-extrabold text-[var(--ed-ink)]";

  return (
    <AppShell active="account" crumb="Account & usage">
      <div className="mb-6">
        <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[28px] font-extrabold tracking-tight text-[var(--ed-ink)]">{guest ? "Guest trial" : "Account & usage"}</h1>
        <p className="m-0 mt-1 text-[13px] text-[var(--ed-muted)]">{guest ? "You're trying Decko without an account." : "Your profile, today's AI allowance and account controls."}</p>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <section aria-labelledby="profile-h" className="panel p-5">
            <div className="flex flex-wrap items-center gap-4">
              <span className="top-avatar h-14 w-14 text-[20px]" aria-hidden>{initial}</span>
              <div className="min-w-0 flex-1">
                <h2 id="profile-h" className={cardTitle}>{guest ? "Guest" : auth.email.split("@")[0]}</h2>
                <p className="m-0 truncate text-[13px] text-[var(--ed-muted)]">{guest ? "Guest trial · work is kept in this account until you leave" : auth.email}</p>
                <span className="mt-1.5 inline-flex items-center rounded-full bg-[var(--ed-accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--ed-accent)]">{guest ? "Guest" : "Free plan"}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {!guest && <Link href="/account/password" className="soft-button no-underline"><KeyRound size={15} /> Change password</Link>}
                <Link href="/settings" className="soft-button no-underline"><Settings size={15} /> Settings</Link>
              </div>
            </div>
            {guest && (
              <div className="mt-5 rounded-xl border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] p-4 text-[12.5px] text-[var(--ed-accent-ink)]">
                <p className="m-0 font-semibold text-[var(--ed-ink)]">Keep what you made</p>
                <p className="m-0 mt-1">Add an email and password: your guest decks stay, and you get {FREE_DECKS_PER_DAY} new decks a day.</p>
                <Link href="/login?mode=sign-up&next=%2Faccount" className="generate-button mt-3 inline-flex no-underline" style={{ width: "auto" }}>Save your work</Link>
              </div>
            )}
          </section>

          <section aria-labelledby="usage-h" className="panel space-y-3 p-5">
            <div>
              <h2 id="usage-h" className={cardTitle}>AI use today</h2>
              <p className="m-0 mt-0.5 text-[12.5px] text-[var(--ed-muted)]">Resets every day. Exports, editing and presenting are unlimited.</p>
            </div>
            <UsageMeter state={usage} />
          </section>
        </div>

        <form onSubmit={remove} className="panel space-y-3 border-[var(--ed-bad-line)] p-5" aria-labelledby="delete-h">
          <h2 id="delete-h" className="m-0 flex items-center gap-2 text-[15px] font-extrabold text-[var(--ed-bad-ink)]"><Trash2 size={15} /> Delete account</h2>
          <p className="m-0 text-[12.5px] leading-relaxed text-[var(--ed-muted)]">Permanently deletes your account, every presentation, all version history and your uploaded 3D models. Download anything you want to keep first (Export → PowerPoint).</p>
          <label className="block"><span className={authLabel}>{guest ? `Type "${GUEST_CONFIRM_WORD}" to confirm` : "Type your email to confirm"}</span>
            <input className={authField} type={guest ? "text" : "email"} autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={guest ? GUEST_CONFIRM_WORD : auth.email} />
          </label>
          {error && <p role="alert" className="m-0 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[13px] text-[var(--ed-bad-ink)]">{error}</p>}
          <button type="submit" disabled={!matches || busy} className="flex w-full items-center justify-center gap-2 rounded-lg border-0 bg-[#b4233f] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#9c1d36] disabled:opacity-50">
            {busy && <Loader2 size={15} className="animate-spin" />} Delete my account
          </button>
        </form>
      </div>
    </AppShell>
  );
}
