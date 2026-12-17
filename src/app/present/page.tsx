import { PresentRoute } from "@/components/present/routes";

type Props = { searchParams: Promise<{ id?: string }> };

/** Full-screen audience view. `?slide=N` starts at slide N; `?id=` opens a deck from your account. */
export default async function PresentPage({ searchParams }: Props) {
  const { id } = await searchParams;
  return <PresentRoute id={typeof id === "string" && id ? id : undefined} />;
}
