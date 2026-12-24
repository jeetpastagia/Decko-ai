"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { authErrorMessage } from "@/features/auth/safe-next";
import { useAuth } from "@/features/auth/useAuth";
import { applyRecoveryLink } from "@/features/auth/recovery";
import { AuthCard, authButton, authField, authLabel } from "@/components/auth/AuthCard";

/** Choose a new password (reached from the reset email, or while signed in). */
export default function NewPasswordPage() {
  const auth = useAuth();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // "reading": a reset link's sign-in is in the URL fragment and is being applied.
  const [link, setLink] = useState<"reading" | "failed" | "ready">("reading");
  const [linkEmail, setLinkEmail] = useState<string | null>(null); // signed in by the link, before useAuth catches up

  useEffect(() => {
    let live = true;
    applyRecoveryLink().then((result) => {
      if (!live) return;
      if (result.kind === "signed-in") setLinkEmail(result.email);
      setLink(result.kind === "failed" ? "failed" : "ready");
    });
    return () => { live = false; };
  }, []);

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

  const email = auth.status === "signed-in" ? auth.email : linkEmail;
  if (link === "reading" || (email === null && auth.status === "loading")) return <AuthCard title="One moment…" />;
  if (link === "failed" || email === null) {
    return (
      <AuthCard title="Link expired" subtitle="This reset link has expired or was already used. Get a new one: it only takes a moment.">
        <Link className={`${authButton} no-underline`} href="/login?error=reset">Send a new reset link</Link>
      </AuthCard>
    );
  }
  if (done) return <AuthCard title="Password updated" subtitle="You're signed in."><Link className={`${authButton} no-underline`} href="/">Go to my presentations</Link></AuthCard>;
  return (
    <AuthCard title="Choose a new password" subtitle={email}>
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
