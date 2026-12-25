"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AuthCard, authButton } from "@/components/auth/AuthCard";

/**
 * Shown when a page crashes while rendering. Work saved to the account or this
 * browser is not affected; "Try again" re-renders the page.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Name and digest only: never log deck content or user text.
    console.error("[ui] page error", error.name, error.digest ?? "");
  }, [error]);

  return (
    <AuthCard title="Something went wrong" subtitle="This page hit an unexpected problem. Your saved presentations are safe.">
      <div className="space-y-2.5">
        <button type="button" className={authButton} onClick={reset}>Try again</button>
        <Link href="/" className="block text-center text-[13px] text-[var(--ed-accent)]">Go to my presentations</Link>
        {error.digest && <p className="m-0 text-center text-[11px] text-[var(--ed-faint)]">Reference: {error.digest}</p>}
      </div>
    </AuthCard>
  );
}
