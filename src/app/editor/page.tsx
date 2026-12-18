import { EditorRoute } from "@/components/editor/EditorRoute";

type Props = { searchParams: Promise<{ id?: string }> };

/** /editor?id=<uuid> — a deck from your account; /editor — the deck saved in this browser. */
export default async function EditorPage({ searchParams }: Props) {
  const { id } = await searchParams;
  return <EditorRoute id={typeof id === "string" && id ? id : undefined} />;
}
