import Link from "next/link";
import { AuthCard, authButton } from "@/components/auth/AuthCard";

export const metadata = { title: "Page not found — Decko AI" };

/** 404 for any unknown address. */
export default function NotFound() {
  return (
    <AuthCard title="Page not found" subtitle="This page doesn't exist, or the link is incomplete.">
      <Link className={`${authButton} no-underline`} href="/">Go to my presentations</Link>
    </AuthCard>
  );
}
