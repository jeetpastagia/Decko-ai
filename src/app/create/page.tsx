import type { Metadata } from "next";
import { CreateFlow } from "@/components/create-flow/CreateFlow";

export const metadata: Metadata = { title: "Create with AI — Decko AI" };

export default async function CreatePage({ searchParams }: { searchParams: Promise<{ topic?: string | string[] }> }) {
  const { topic } = await searchParams;
  const initialTopic = typeof topic === "string" ? topic.slice(0, 1000) : "";
  return (
    <main className="min-h-screen bg-[#f8f8fc]">
      <CreateFlow initialTopic={initialTopic} />
    </main>
  );
}
