"use client";

/**
 * Your own photos (v3 Sprint 14, ADR-033). Resized in the browser (longest side
 * 2400 px, JPEG, or PNG when the picture has transparency), then stored in the
 * private "photos" bucket, one folder per user (migration 0008). Viewers of a
 * shared deck can read the photos it uses; nobody else can.
 */
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { PHOTO_PATH, type UploadedPhoto } from "@/slide-engine/schema";

export const PHOTOS_BUCKET = "photos";
/** Must match public.photo_upload_limit() in migration 0008. */
export const MAX_PHOTOS_PER_USER = 200;
/** What people may pick (before resizing). */
export const MAX_PHOTO_INPUT_BYTES = 25 * 1048576;
/** The bucket's limit (after resizing). */
export const MAX_PHOTO_BYTES = 5 * 1048576;
export const MAX_PHOTO_SIDE = 2400;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export class PhotoUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhotoUploadError";
  }
}

export type MyPhoto = UploadedPhoto & { createdAt: string | null };

async function signedIn() {
  const supabase = getBrowserSupabase();
  if (!supabase) throw new PhotoUploadError("Sign in to upload your own photos.");
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new PhotoUploadError("Sign in to upload your own photos.");
  return { supabase, uid: data.user.id };
}

function storageMessage(error: { message?: string; statusCode?: string | number } | null, action: "upload" | "list" | "delete" | "download"): string {
  const text = `${error?.message ?? ""}`.toLowerCase();
  if (text.includes("bucket not found")) return "Photo uploads aren't switched on yet for this site (database migration 0008).";
  if (text.includes("row-level security") || text.includes("unauthorized") || String(error?.statusCode) === "403") {
    return action === "upload" ? `You can keep up to ${MAX_PHOTOS_PER_USER} photos. Delete some you don't need, then try again.` : "You don't have access to that photo.";
  }
  if (text.includes("maximum allowed size") || String(error?.statusCode) === "413") return "That photo is too large.";
  return action === "upload" ? "The upload didn't go through. Please try again." : "Couldn't reach your photos. Please try again.";
}

/** Draws the picture smaller (if needed) and encodes it. Exported for tests. */
export async function preparePhoto(file: File): Promise<{ blob: Blob; ext: "jpg" | "png"; width: number; height: number }> {
  if (!TYPES.includes(file.type)) throw new PhotoUploadError("Choose a photo (JPG, PNG, WebP, GIF or AVIF).");
  if (file.size > MAX_PHOTO_INPUT_BYTES) throw new PhotoUploadError(`This file is ${(file.size / 1048576).toFixed(0)} MB. Photos can be up to ${MAX_PHOTO_INPUT_BYTES / 1048576} MB.`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoUploadError("This picture couldn't be opened. Try a JPG or PNG.");
  }
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoUploadError("This picture couldn't be opened. Try a JPG or PNG.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const keepPng = file.type === "image/png" && hasTransparency(ctx, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, keepPng ? "image/png" : "image/jpeg", 0.86));
  if (!blob) throw new PhotoUploadError("This picture couldn't be opened. Try a JPG or PNG.");
  if (blob.size > MAX_PHOTO_BYTES) throw new PhotoUploadError("This picture is too detailed to upload. Try a JPG.");
  return { blob, ext: keepPng ? "png" : "jpg", width, height };
}

function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  // Sample a grid: enough to tell a logo-style PNG from a photo saved as PNG.
  const step = Math.max(1, Math.floor(Math.max(width, height) / 64));
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) if (data[(y * width + x) * 4 + 3] < 250) return true;
  return false;
}

export async function uploadPhoto(file: File): Promise<UploadedPhoto> {
  const prepared = await preparePhoto(file);
  const { supabase, uid } = await signedIn();
  const path = `${uid}/${crypto.randomUUID()}_${prepared.width}x${prepared.height}.${prepared.ext}`;
  if (!PHOTO_PATH.test(path)) throw new PhotoUploadError("The upload didn't go through. Please try again.");
  const { error } = await supabase.storage.from(PHOTOS_BUCKET).upload(path, prepared.blob, {
    contentType: prepared.ext === "png" ? "image/png" : "image/jpeg", upsert: false, cacheControl: "31536000"
  });
  if (error) throw new PhotoUploadError(storageMessage(error, "upload"));
  return { path, width: prepared.width, height: prepared.height };
}

export async function listMyPhotos(): Promise<MyPhoto[]> {
  const { supabase, uid } = await signedIn();
  const { data, error } = await supabase.storage.from(PHOTOS_BUCKET).list(uid, { limit: MAX_PHOTOS_PER_USER, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw new PhotoUploadError(storageMessage(error, "list"));
  return (data ?? [])
    .map((f) => ({ path: `${uid}/${f.name}`, createdAt: f.created_at ?? null }))
    .filter((p) => PHOTO_PATH.test(p.path))
    .map((p) => ({ ...p, ...photoSize(p.path) }));
}

/** Width and height from the file name ("…_1600x1200.jpg"). */
export function photoSize(path: string): { width: number; height: number } {
  const m = /_(\d+)x(\d+)\.\w+$/.exec(path);
  return { width: Number(m?.[1]) || 1600, height: Number(m?.[2]) || 1200 };
}

export async function deleteMyPhoto(path: string): Promise<void> {
  const { supabase, uid } = await signedIn();
  if (!PHOTO_PATH.test(path) || !path.startsWith(`${uid}/`)) throw new PhotoUploadError("You don't have access to that photo.");
  const { error } = await supabase.storage.from(PHOTOS_BUCKET).remove([path]);
  if (error) throw new PhotoUploadError(storageMessage(error, "delete"));
  const cached = urls.get(path);
  urls.delete(path);
  void cached?.then((u) => URL.revokeObjectURL(u)).catch(() => {});
}

/** Downloaded photos, kept as object URLs for this page (owner, or a viewer of a shared deck). */
const urls = new Map<string, Promise<string>>();

export function photoUrl(path: string): Promise<string> {
  if (!PHOTO_PATH.test(path)) return Promise.reject(new PhotoUploadError("That photo can't be used."));
  let found = urls.get(path);
  if (!found) {
    found = (async () => {
      const supabase = getBrowserSupabase();
      if (!supabase) throw new PhotoUploadError("Sign in to see this photo.");
      const { data, error } = await supabase.storage.from(PHOTOS_BUCKET).download(path);
      if (error || !data) throw new PhotoUploadError(storageMessage(error, "download"));
      return URL.createObjectURL(data);
    })();
    found.catch(() => urls.delete(path)); // try again next time
    urls.set(path, found);
  }
  return found;
}

/** The photo as a data URL (for the PowerPoint file). */
export async function photoDataUrl(path: string): Promise<string> {
  const blob = await (await fetch(await photoUrl(path))).blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new PhotoUploadError("Couldn't read the photo."));
    reader.readAsDataURL(blob);
  });
}
