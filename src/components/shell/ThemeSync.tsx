"use client";

import { useAppearance } from "@/components/editor/appearance";
import { useUiMotion } from "@/features/settings/ui-motion";

/** Keeps the site's appearance (Light / Dark / System) and interface-motion choices applied on every page. */
export function ThemeSync() {
  useAppearance();
  useUiMotion();
  return null;
}
