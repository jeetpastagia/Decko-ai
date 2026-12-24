import type { Metadata } from "next";
import { BrandKitPage } from "@/components/brand/BrandKitPage";

export const metadata: Metadata = { title: "Brand kit — Decko AI" };

export default function BrandPage() {
  return <BrandKitPage />;
}
