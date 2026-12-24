import { redirect } from "next/navigation";
import { AuthCard, authButton } from "@/components/auth/AuthCard";
import { safeNext } from "@/features/auth/safe-next";

type Props = { searchParams: Promise<{ token_hash?: string; type?: string; next?: string }> };

export const metadata = { robots: { index: false } };

/**
 * One tap before an email link is used (ADR-027). Email apps and safety
 * scanners open links but never press buttons, so the one-time link stays
 * valid until the person really continues.
 */
export default async function ContinuePage({ searchParams }: Props) {
  const { token_hash: tokenHash, type, next } = await searchParams;
  const recovery = type === "recovery";
  if (!tokenHash || !type) redirect(`/login?error=${recovery ? "reset" : "link"}`);
  const [title, subtitle, button] = recovery
    ? ["Reset your password", "Tap continue to choose a new password.", "Continue"]
    : ["Confirm your email", "Tap continue to finish signing in.", "Continue"];
  return (
    <AuthCard title={title} subtitle={subtitle}>
      <form method="post" action="/auth/confirm">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="next" value={safeNext(next, recovery ? "/account/password" : "/")} />
        <button type="submit" className={authButton}>{button}</button>
      </form>
    </AuthCard>
  );
}
