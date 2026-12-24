"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Trash2 } from "lucide-react";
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

  return (
    <AuthCard title={guest ? "Guest trial" : "Your account"} subtitle={guest ? "You're trying Decko without an account." : auth.email}>
      {guest && (
        <div className="mb-5 rounded-xl border border-[#e4dcff] bg-[#f6f3ff] p-4 text-[12.5px] text-[#4b3aa8]">
          <p className="m-0 font-semibold text-[#25233a]">Keep what you made</p>
          <p className="m-0 mt-1">Add an email and password: your guest decks stay, and you get {FREE_DECKS_PER_DAY} new decks a day.</p>
          <Link href="/login?mode=sign-up&next=%2Faccount" className={`${authButton} mt-3 no-underline`}>Save your work</Link>
        </div>
      )}
      <section aria-labelledby="usage-h" className="space-y-2">
        <h2 id="usage-h" className="m-0 text-[13px] font-bold text-[#25233a]">AI use today</h2>
        <UsageMeter state={usage} />
      </section>

      {!guest && <Link href="/account/password" className="mt-5 flex items-center gap-2 rounded-lg border border-[#e4e1ee] px-3 py-2.5 text-[13px] font-semibold text-[#25233a] no-underline hover:bg-[#f7f6fb]">
        <KeyRound size={15} /> Change password
      </Link>}

      <form onSubmit={remove} className="mt-6 space-y-3 rounded-xl border border-[#f3c9d1] bg-[#fff8f9] p-4" aria-labelledby="delete-h">
        <h2 id="delete-h" className="m-0 flex items-center gap-2 text-[13px] font-bold text-[#8a1f35]"><Trash2 size={14} /> Delete account</h2>
        <p className="m-0 text-[12.5px] leading-relaxed text-[#6e4a52]">Permanently deletes your account, every presentation, all version history and your uploaded 3D models. Download anything you want to keep first (Export → PowerPoint).</p>
        <label className="block"><span className={authLabel}>{guest ? `Type "${GUEST_CONFIRM_WORD}" to confirm` : "Type your email to confirm"}</span>
          <input className={authField} type={guest ? "text" : "email"} autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={guest ? GUEST_CONFIRM_WORD : auth.email} />
        </label>
        {error && <p role="alert" className="m-0 rounded-lg bg-white px-3 py-2 text-[13px] text-[#8a1f35]">{error}</p>}
        <button type="submit" disabled={!matches || busy} className="flex w-full items-center justify-center gap-2 rounded-lg border-0 bg-[#b4233f] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#9c1d36] disabled:opacity-50">
          {busy && <Loader2 size={15} className="animate-spin" />} Delete my account
        </button>
      </form>

      <Link href="/" className="mt-5 block text-center text-[13px] text-[#6246dc]">Back to my presentations</Link>
    </AuthCard>
  );
}
