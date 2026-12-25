import type { Metadata } from "next";
import { RedesignFlow } from "@/components/redesign/RedesignFlow";

export const metadata: Metadata = { title: "Redesign a PowerPoint — Decko AI" };

export default function RedesignPage() {
  return <RedesignFlow />;
}
