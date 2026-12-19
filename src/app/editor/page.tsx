import { EditorRoute } from "@/components/editor/EditorRoute";

type Props = { searchParams: Promise<{ id?: string; slide?: string }> };

/**
 * /editor?id=<uuid> — a deck from your account; /editor — the deck saved in
 * this browser. Optional &slide=N (1-based) opens at that slide (search results).
 */
export default async function EditorPage({ searchParams }: Props) {
  const { id, slide } = await searchParams;
  const n = typeof slide === "string" && /^\d{1,3}$/.test(slide) ? Number(slide) : 0;
  return <EditorRoute id={typeof id === "string" && id ? id : undefined} initialSlide={n > 0 ? n - 1 : 0} />;
}
