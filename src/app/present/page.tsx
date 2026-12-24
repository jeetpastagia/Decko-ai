import { PresentRoute } from "@/components/present/routes";
import { samples, type SampleId } from "@/slide-engine/fixtures/sample-decks";
import { getTemplate } from "@/features/templates/catalog";

type Props = { searchParams: Promise<{ id?: string; sample?: string; template?: string }> };

/**
 * Full-screen audience view. `?slide=N` starts at slide N; `?id=` opens a deck from your account;
 * `?sample=pitch` plays a sample deck; `?template=lesson` previews a template (back to /templates).
 */
export default async function PresentPage({ searchParams }: Props) {
  const { id, sample, template } = await searchParams;
  const sampleId = samples.find((s) => s.id === sample)?.id as SampleId | undefined;
  const templateId = getTemplate(typeof template === "string" ? template : undefined)?.id;
  return <PresentRoute id={typeof id === "string" && id ? id : undefined} sample={sampleId} template={templateId} />;
}
