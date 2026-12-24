"use client";

import Link from "next/link";
import { useAuth } from "@/features/auth/useAuth";

/** Top-bar account circle: initial of the signed-in user, linking to Account. Nothing when signed out or accounts are off. */
export function AccountBadge() {
  const auth = useAuth();
  if (auth.status !== "signed-in") return null;
  const label = auth.guest ? "Guest — save your work" : `Account (${auth.email})`;
  const initial = auth.guest ? "G" : (auth.email.trim()[0] ?? "?").toUpperCase();
  return (
    <Link href="/account" aria-label={label} title={label}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--ed-accent-soft)] text-[12px] font-bold text-[var(--ed-accent)] no-underline ring-1 ring-[var(--ed-accent-line)] hover:ring-[var(--ed-accent)]">
      {initial}
    </Link>
  );
}
