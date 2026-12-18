import { SpeakerRoute } from "@/components/present/routes";

type Props = { searchParams: Promise<{ id?: string }> };

/** Speaker's window: notes, next slide and timer, synced with /present. */
export default async function SpeakerNotesPage({ searchParams }: Props) {
  const { id } = await searchParams;
  return <SpeakerRoute id={typeof id === "string" && id ? id : undefined} />;
}
