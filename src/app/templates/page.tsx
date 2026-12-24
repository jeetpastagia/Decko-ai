import type { Metadata } from "next";
import { TemplatesGallery } from "@/components/templates/TemplatesGallery";

export const metadata: Metadata = { title: "Templates — Decko AI" };

export default function TemplatesPage() {
  return <TemplatesGallery />;
}
