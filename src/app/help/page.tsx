import type { Metadata } from "next";
import { HelpPage } from "@/components/help/HelpPage";

export const metadata: Metadata = { title: "Help & feedback — Decko AI", description: "Quick answers about Decko AI, and a private way to report a problem or share an idea." };

export default function Page() {
  return <HelpPage />;
}
