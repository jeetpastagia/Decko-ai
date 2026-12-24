"use client";

/**
 * Brand Kit (v3 Sprint 14, ADR-033): logo, two brand colours, heading and body
 * fonts, a slide footer and a default template. Saved to the account
 * (brand_kits table, migration 0008) when signed in, otherwise in this browser.
 * New decks get a copy of it (deck.brand), so they look the same everywhere.
 */
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { Brand, MAX_LOGO_CHARS, type PresentationDocument } from "@/slide-engine/schema";
import { templateIds } from "@/features/templates/catalog";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { useAuth } from "@/features/auth/useAuth";

export const BrandKit = Brand.extend({
  /** New AI decks start from this template. */
  defaultTemplateId: z.enum(templateIds).optional(),
  /** Put the brand on new decks automatically. Omitted = yes. */
  applyToNew: z.boolean().optional()
});
export type BrandKit = z.infer<typeof BrandKit>;

const KEY = "decko:brand-kit:v1";

export class BrandKitError extends Error {}

function readLocal(): BrandKit {
  try {
    const parsed = BrandKit.safeParse(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function writeLocal(kit: BrandKit) {
  try {
    localStorage.setItem(KEY, JSON.stringify(kit));
  } catch {
    /* storage full or blocked: the account copy (if any) still has it */
  }
}

/** Clean empty values so "{}" means "no brand". */
export function tidyKit(kit: BrandKit): BrandKit {
  const out: BrandKit = { ...kit, footer: kit.footer?.trim() || undefined };
  if (!out.logo) { delete out.logoWidth; delete out.logoHeight; }
  for (const k of Object.keys(out) as (keyof BrandKit)[]) if (out[k] === undefined) delete out[k];
  return out;
}

/** The part of the kit that goes into a deck, or undefined when the kit has nothing to show. */
export function brandFromKit(kit: BrandKit): Brand | undefined {
  const { defaultTemplateId, applyToNew, ...brand } = tidyKit(kit);
  void defaultTemplateId; void applyToNew;
  const parsed = Brand.safeParse(brand);
  return parsed.success && Object.keys(parsed.data).some((k) => k !== "showLogo" && k !== "showFooter") ? parsed.data : undefined;
}

/** A new deck with the Brand Kit on it (if the kit says so). */
export function withBrandKit(deck: PresentationDocument, kit: BrandKit): PresentationDocument {
  if (kit.applyToNew === false) return deck;
  const brand = brandFromKit(kit);
  return brand ? { ...deck, brand } : deck;
}

async function accountClient() {
  const supabase = getBrowserSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ? { supabase, uid: data.user.id } : null;
}

function cloudMessage(code: string | undefined) {
  return code === "42P01" ? "Saving the Brand Kit to your account isn't set up yet (database migration 0008)." : "Couldn't reach your Brand Kit. Please try again.";
}

/** The current kit: the account's copy when signed in (cached here), else this browser's. */
export async function loadBrandKit(): Promise<BrandKit> {
  const account = await accountClient().catch(() => null);
  if (!account) return readLocal();
  const { data, error } = await account.supabase.from("brand_kits").select("kit").eq("owner_id", account.uid).maybeSingle();
  if (error) return readLocal(); // e.g. migration not run yet: fall back quietly
  const parsed = BrandKit.safeParse(data?.kit ?? {});
  const kit = parsed.success ? parsed.data : {};
  writeLocal(kit);
  return kit;
}

export async function saveBrandKit(kit: BrandKit): Promise<BrandKit> {
  const clean = BrandKit.parse(tidyKit(kit));
  const account = await accountClient().catch(() => null);
  if (account) {
    const { error } = await account.supabase.from("brand_kits").upsert({ owner_id: account.uid, kit: clean, updated_at: new Date().toISOString() }, { onConflict: "owner_id" });
    if (error) throw new BrandKitError(cloudMessage(error.code));
  }
  writeLocal(clean);
  return clean;
}

export function useBrandKit() {
  const auth = useAuth();
  const [state, setState] = useState<{ kit: BrandKit; ready: boolean }>({ kit: {}, ready: false });
  const ready = auth.status !== "loading";
  useEffect(() => {
    if (!ready) return;
    let live = true;
    loadBrandKit().then((kit) => live && setState({ kit, ready: true }));
    return () => { live = false; };
  }, [ready, auth.status]);
  const save = useCallback(async (kit: BrandKit) => {
    const saved = await saveBrandKit(kit);
    setState({ kit: saved, ready: true });
    return saved;
  }, []);
  return { ...state, save, inAccount: auth.status === "signed-in" };
}

const LOGO_MAX = { width: 600, height: 300 };

/**
 * Logo file → small PNG data URL. SVG is drawn into a picture first (an <img>
 * never runs scripts in an SVG), so decks only ever hold PNG.
 */
export async function prepareLogo(file: File): Promise<{ logo: string; logoWidth: number; logoHeight: number }> {
  if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(file.type)) throw new BrandKitError("Choose a PNG, JPG, WebP or SVG file.");
  if (file.size > 10 * 1048576) throw new BrandKitError("Logos can be up to 10 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new BrandKitError("This file couldn't be opened as a picture."));
      i.src = url;
    });
    const w0 = img.naturalWidth || 600;
    const h0 = img.naturalHeight || 300;
    let scale = Math.min(1, LOGO_MAX.width / w0, LOGO_MAX.height / h0);
    if (file.type === "image/svg+xml") scale = Math.min(LOGO_MAX.width / w0, LOGO_MAX.height / h0); // vector: draw at full size
    for (let attempt = 0; attempt < 4; attempt++) {
      const width = Math.max(1, Math.round(w0 * scale));
      const height = Math.max(1, Math.round(h0 * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.drawImage(img, 0, 0, width, height);
      const logo = canvas.toDataURL("image/png");
      if (logo.length <= MAX_LOGO_CHARS) return { logo, logoWidth: width, logoHeight: height };
      scale *= 0.7;
    }
    throw new BrandKitError("This logo is too detailed. Try a simpler PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
