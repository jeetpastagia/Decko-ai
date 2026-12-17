import { PrintRoute } from "@/components/present/routes";

type Props = { searchParams: Promise<{ id?: string; auto?: string }> };

/** Print / "Save as PDF" view. `?auto=1` opens the print dialog once fonts load. */
export default async function PrintPage({ searchParams }: Props) {
  const { id, auto } = await searchParams;
  return <PrintRoute id={typeof id === "string" && id ? id : undefined} autoPrint={auto === "1"} />;
}
