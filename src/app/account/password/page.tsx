"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { authErrorMessage } from "@/features/auth/safe-next";
import { useAuth } from "@/features/auth/useAuth";
import { AuthCard, authButton, authField, authLabel } from "@/components/auth/AuthCard";

/** Choose a new password (reached from the reset email, or while signed in). */
export default function NewPasswordPage() {
  const auth = useAuth();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    setBusy(true);
    setError(null);
    const { error: err } = (await getBrowserSupabase()?.auth.updateUser({ password })) ?? { error: { message: "network" } };
    setBusy(false);
    if (err) setError(authErrorMessage(err.message));
    else setDone(true);
  }

  if (auth.status === "loading") return <AuthCard title="One moment…" />;
  if (auth.status !== "signed-in") {
    return <AuthCard title="Link expired" subtitle="Please request a new password reset link."><Link className={`${authButton} no-underline`} href="/login">Go to sign in</Link></AuthCard>;
  }
  if (done) return <AuthCard title="Password updated" subtitle="You're signed in."><Link className={`${authButton} no-underline`} href="/">Go to my presentations</Link></AuthCard>;
  return (
    <AuthCard title="Choose a new password" subtitle={auth.email}>
      <form onSubmit={submit} className="space-y-3.5">
        <label className="block"><span className={authLabel}>New password</span>
          <input className={authField} type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p role="alert" className="m-0 rounded-lg bg-[#fff5f7] px-3 py-2 text-[13px] text-[#8a1f35]">{error}</p>}
        <button type="submit" disabled={busy} className={authButton}>{busy && <Loader2 size={15} className="animate-spin" />} Save password</button>
      </form>
    </AuthCard>
  );
}
