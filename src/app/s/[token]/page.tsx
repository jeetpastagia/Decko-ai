import type { Metadata } from "next";
import { SharedDeckRoute } from "@/components/share/SharedDeck";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ play?: string }> };

export const metadata: Metadata = {
  title: "Shared presentation · Decko AI",
  // Links are private by default: keep them out of search engines.
  robots: { index: false, follow: false }
};

/** Read-only shared deck (v3 Sprint 13): view and present, no account needed. */
export default async function SharedPage({ params, searchParams }: Props) {
  const { token } = await params;
  const { play } = await searchParams;
  return <SharedDeckRoute token={token} play={play === "1"} />;
}
