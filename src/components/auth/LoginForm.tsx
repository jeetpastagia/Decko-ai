"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Loader2, MailCheck } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { authErrorMessage, safeNext } from "@/features/auth/safe-next";
import { sendResetEmail } from "@/features/auth/recovery";
import { saveGuestAccount } from "@/features/auth/guest";
import { useAuth } from "@/features/auth/useAuth";
import { AuthCard, authButton, authField, authLabel } from "./AuthCard";
import { PasswordInput } from "./PasswordInput";

type Mode = "sign-in" | "sign-up" | "forgot";
const MIN_PASSWORD = 8;
/** Supabase's free email sender allows only a few emails per hour. */
const RESEND_WAIT = 60;

const LINK_ERRORS = {
  link: "We couldn't sign you in from that link — it may have expired, or it was opened in a different browser. If you just confirmed your email, it worked: simply sign in below.",
  reset: "That password reset link has expired or was already used. Enter your email below and we'll send you a new one."
} as const;

/** Email + password sign in, sign up and "forgot password" (agreed: email/password only for now). */
export function LoginForm({ initialMode = "sign-in", next = "/", linkError = null }: { initialMode?: Mode; next?: string; linkError?: keyof typeof LINK_ERRORS | null }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(linkError ? LINK_ERRORS[linkError] : null);
  const [sent, setSentState] = useState<null | "confirm" | "reset">(null);
  const [wait, setWait] = useState(0); // seconds until "Send again" works
  const [resent, setResent] = useState(false);
  const supabase = getBrowserSupabase();
  const target = safeNext(next);
  const auth = useAuth();
  const isGuest = auth.status === "signed-in" && auth.guest;

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const setSent = (kind: null | "confirm" | "reset") => { setSentState(kind); setResent(false); setWait(kind ? RESEND_WAIT : 0); };
  const callback = (to: string) => `${window.location.origin}/auth/confirm?next=${encodeURIComponent(to)}`;

  if (!supabase) {
    return (
      <AuthCard title="Accounts aren't set up yet" subtitle="This copy of Decko AI runs without accounts: your work is saved in this browser.">
        <Link href="/" className={`${authButton} no-underline`}>Back to home</Link>
      </AuthCard>
    );
  }

  const switchTo = (m: Mode) => { setMode(m); setError(null); setSent(null); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError(null);
    if (mode !== "forgot" && password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`);
    setBusy(true);
    try {
      if (mode === "sign-in") {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) return setError(authErrorMessage(err.message));
        window.location.assign(target);
      } else if (mode === "sign-up" && isGuest) {
        // Save your work: the guest account gets an email and password, so its decks stay.
        const saved = await saveGuestAccount(email, password);
        if (!saved.ok) return setError(authErrorMessage(saved.message));
        if (saved.confirm) setSent("confirm");
        else window.location.assign(target);
      } else if (mode === "sign-up") {
        const { data, error: err } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: callback(target) } });
        if (err) return setError(authErrorMessage(err.message));
        if (data.session) window.location.assign(target); // email confirmation turned off
        else setSent("confirm");
      } else {
        const { error: err } = await sendResetEmail(email);
        if (err) return setError(authErrorMessage(err.message));
        setSent("reset"); // same message whether or not the account exists
      }
    } catch {
      setError(authErrorMessage("network"));
    } finally {
      setBusy(false);
    }
  }

  async function sendAgain() {
    if (!supabase || !sent || wait > 0) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = sent === "reset"
        ? await sendResetEmail(email)
        : await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: callback(target) } });
      if (err) return setError(authErrorMessage(err.message));
      setResent(true);
      setWait(RESEND_WAIT);
    } catch {
      setError(authErrorMessage("network"));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AuthCard title="Check your email">
        <p className="m-0 flex gap-2.5 rounded-lg bg-[var(--ed-accent-soft)] p-3 text-[13px] text-[var(--ed-ink2)]">
          <MailCheck size={18} className="shrink-0 text-[var(--ed-accent)]" />
          {sent === "confirm"
            ? <span>We sent a confirmation link to <b>{email}</b>. Open it to finish creating your account.</span>
            : <span>If an account exists for <b>{email}</b>, we sent a link to set a new password.</span>}
        </p>
        <p className="m-0 mt-3 text-[12px] text-[var(--ed-muted)]">
          {resent ? "Sent again. Use the newest email: older links stop working." : "No email? Check spam, or wait a minute and send it again."}
        </p>
        {error && <p role="alert" className="m-0 mt-3 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[13px] text-[var(--ed-bad-ink)]">{error}</p>}
        <button type="button" onClick={sendAgain} disabled={busy || wait > 0} className={`${authButton} mt-4`}>
          {busy && <Loader2 size={15} className="animate-spin" />}
          {wait > 0 ? `Send again in ${wait}s` : sent === "reset" ? "Send reset link again" : "Send confirmation again"}
        </button>
        <div className="mt-4 flex flex-wrap justify-between gap-2 text-[13px]">
          <button type="button" onClick={() => switchTo("sign-in")} className="border-0 bg-transparent p-0 font-semibold text-[var(--ed-accent)]">Back to sign in</button>
          <button type="button" onClick={() => setSent(null)} className="border-0 bg-transparent p-0 text-[var(--ed-muted)]">Use a different email</button>
        </div>
      </AuthCard>
    );
  }

  const titles = { "sign-in": ["Welcome back", "Sign in to see your presentations."], "sign-up": isGuest ? ["Save your work", "Add an email and password: everything you made as a guest stays."] : ["Create your account", "Save your presentations and open them anywhere."], forgot: ["Reset your password", "We'll email you a link to choose a new one."] } as const;

  return (
    <AuthCard title={titles[mode][0]} subtitle={titles[mode][1]}>
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <label className="block"><span className={authLabel}>Email</span>
          <input className={authField} type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} />
        </label>
        {mode !== "forgot" && (
          <PasswordInput label="Password" hint={mode === "sign-up" ? `At least ${MIN_PASSWORD} characters.` : undefined} autoComplete={mode === "sign-up" ? "new-password" : "current-password"} required minLength={MIN_PASSWORD} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} />
        )}
        {isGuest && mode === "sign-in" && (
          <p className="m-0 rounded-lg bg-[var(--ed-warn-bg)] px-3 py-2 text-[12px] text-[var(--ed-warn)]">
            You&apos;re using Decko as a guest. Signing in to another account leaves your guest decks behind. To keep them, <button type="button" onClick={() => switchTo("sign-up")} className="border-0 bg-transparent p-0 font-semibold text-inherit underline">create an account</button> instead.
          </p>
        )}
        {error && <p role="alert" className="m-0 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[13px] text-[var(--ed-bad-ink)]">{error}</p>}
        <button type="submit" disabled={busy || !email} className={authButton}>
          {busy && <Loader2 size={15} className="animate-spin" />}
          {mode === "sign-in" ? "Sign in" : mode === "sign-up" ? "Create account" : "Send reset link"}
        </button>
        {mode === "sign-up" && <p className="m-0 text-center text-[11.5px] text-[var(--ed-faint)]">By creating an account you agree to the <Link href="/terms" className="font-semibold text-[var(--ed-accent)]">Terms</Link> and <Link href="/privacy" className="font-semibold text-[var(--ed-accent)]">Privacy</Link> policy.</p>}
      </form>
      {mode === "sign-in" && (
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={() => switchTo("forgot")} className="link-grow border-0 bg-transparent p-0 text-[13px] font-semibold text-[var(--ed-accent)]">Forgot password?</button>
        </div>
      )}
      <p className="m-0 mt-6 border-t border-[var(--ed-line-soft)] pt-5 text-center text-[13px] text-[var(--ed-muted)]">
        {mode === "sign-in" ? (
          <>New to Decko AI? <button type="button" onClick={() => switchTo("sign-up")} className="link-grow border-0 bg-transparent p-0 font-semibold text-[var(--ed-accent)]">Create an account</button></>
        ) : (
          <>Already have an account? <button type="button" onClick={() => switchTo("sign-in")} className="link-grow border-0 bg-transparent p-0 font-semibold text-[var(--ed-accent)]">Sign in</button></>
        )}
      </p>
    </AuthCard>
  );
}
