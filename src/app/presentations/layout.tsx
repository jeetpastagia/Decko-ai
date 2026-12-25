import type { Metadata } from "next";

export const metadata: Metadata = { title: "My presentations — Decko AI" };

export default function PresentationsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
