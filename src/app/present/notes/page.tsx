import { SpeakerRoute } from "@/components/present/routes";
import { samples, type SampleId } from "@/slide-engine/fixtures/sample-decks";
import { getTemplate } from "@/features/templates/catalog";

type Props = { searchParams: Promise<{ id?: string; sample?: string; template?: string }> };

/** Speaker's window: notes, next slide and timer, synced with /present (same deck source). */
export default async function SpeakerNotesPage({ searchParams }: Props) {
  const { id, sample, template } = await searchParams;
  const sampleId = samples.find((s) => s.id === sample)?.id as SampleId | undefined;
  const templateId = getTemplate(typeof template === "string" ? template : undefined)?.id;
  return <SpeakerRoute id={typeof id === "string" && id ? id : undefined} sample={sampleId} template={templateId} />;
}
