import { PresentRoute } from "@/components/present/routes";
import { samples, type SampleId } from "@/slide-engine/fixtures/sample-decks";

type Props = { searchParams: Promise<{ id?: string; sample?: string }> };

/** Full-screen audience view. `?slide=N` starts at slide N; `?id=` opens a deck from your account; `?sample=pitch` plays a sample deck. */
export default async function PresentPage({ searchParams }: Props) {
  const { id, sample } = await searchParams;
  const sampleId = samples.find((s) => s.id === sample)?.id as SampleId | undefined;
  return <PresentRoute id={typeof id === "string" && id ? id : undefined} sample={sampleId} />;
}
