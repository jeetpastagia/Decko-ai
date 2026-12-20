"use client";

/**
 * Your own 3D models (Sprint 10, ADR-026): .glb files in a private Supabase
 * Storage bucket, one folder per user ("<user id>/…"). Row-level policies
 * (migration 0005) let people read, add and delete only their own folder, cap
 * the number of files, and the bucket itself caps the size. Files are checked
 * here before upload and again before drawing (see glb.ts).
 */
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { MODEL_PATH, type ModelSource } from "@/slide-engine/schema";
import { checkGlb, MAX_MODEL_BYTES, modelDisplayName, modelSlug } from "./glb";

export const MODELS_BUCKET = "models";
/** Must match public.model_upload_limit() in migration 0005. */
export const MAX_MODELS_PER_USER = 20;

export class ModelUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModelUploadError";
  }
}

export type MyModel = { path: string; name: string; size: number; createdAt: string | null };

async function signedIn() {
  const supabase = getBrowserSupabase();
  if (!supabase) throw new ModelUploadError("Sign in to upload your own 3D models.");
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new ModelUploadError("Sign in to upload your own 3D models.");
  return { supabase, uid: data.user.id };
}

/** Readable message for a Storage error (never shows raw server text). */
function storageMessage(error: { message?: string; statusCode?: string | number } | null, action: string): string {
  const text = `${error?.message ?? ""}`.toLowerCase();
  if (text.includes("bucket not found")) return "3D model uploads aren't switched on yet for this site.";
  if (text.includes("row-level security") || text.includes("unauthorized") || String(error?.statusCode) === "403") {
    return action === "upload" ? `You can keep up to ${MAX_MODELS_PER_USER} models. Delete one you don't need, then try again.` : "You don't have access to that model.";
  }
  if (text.includes("maximum allowed size") || text.includes("too large") || String(error?.statusCode) === "413") return `3D models can be up to ${MAX_MODEL_BYTES / 1048576} MB.`;
  if (text.includes("mime")) return "Only .glb 3D files can be uploaded.";
  return action === "upload" ? "The upload didn't go through. Please try again." : "Couldn't reach your models. Please try again.";
}

const displayName = (fileName: string) => {
  const m = /__([a-z0-9-]+)\.glb$/.exec(fileName);
  return m ? m[1].replace(/-/g, " ") : "3D model";
};

export async function listMyModels(): Promise<MyModel[]> {
  const { supabase, uid } = await signedIn();
  const { data, error } = await supabase.storage.from(MODELS_BUCKET).list(uid, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw new ModelUploadError(storageMessage(error, "list"));
  return (data ?? [])
    .filter((f) => f.name.endsWith(".glb"))
    .map((f) => ({ path: `${uid}/${f.name}`, name: displayName(f.name), size: Number((f.metadata as { size?: number } | null)?.size ?? 0), createdAt: f.created_at ?? null }))
    .filter((m) => MODEL_PATH.test(m.path));
}

/** Check, then upload a .glb. Returns the slide source for it. */
export async function uploadModel(file: File): Promise<Extract<ModelSource, { kind: "upload" }>> {
  if (!/\.glb$/i.test(file.name)) throw new ModelUploadError("Choose a .glb file (glTF Binary). In Blender: File → Export → glTF 2.0 → “glTF Binary (.glb)”.");
  if (file.size > MAX_MODEL_BYTES) throw new ModelUploadError(`This file is ${(file.size / 1048576).toFixed(1)} MB. 3D models can be up to ${MAX_MODEL_BYTES / 1048576} MB.`);
  const check = checkGlb(await file.arrayBuffer());
  if (!check.ok) throw new ModelUploadError(check.reason);
  const { supabase, uid } = await signedIn();
  const path = `${uid}/${crypto.randomUUID()}__${modelSlug(file.name)}.glb`;
  if (!MODEL_PATH.test(path)) throw new ModelUploadError("The upload didn't go through. Please try again.");
  const { error } = await supabase.storage.from(MODELS_BUCKET).upload(path, file, { contentType: "model/gltf-binary", upsert: false, cacheControl: "31536000" });
  if (error) throw new ModelUploadError(storageMessage(error, "upload"));
  return { kind: "upload", path, name: modelDisplayName(file.name) };
}

export async function deleteMyModel(path: string): Promise<void> {
  const { supabase, uid } = await signedIn();
  if (!MODEL_PATH.test(path) || !path.startsWith(`${uid}/`)) throw new ModelUploadError("You don't have access to that model.");
  const { error } = await supabase.storage.from(MODELS_BUCKET).remove([path]);
  if (error) throw new ModelUploadError(storageMessage(error, "delete"));
}

/** Download an uploaded model's bytes (only works for the owner, by the storage policies). */
export async function downloadModel(path: string): Promise<ArrayBuffer> {
  if (!MODEL_PATH.test(path)) throw new ModelUploadError("That 3D model can't be used.");
  const supabase = getBrowserSupabase();
  if (!supabase) throw new ModelUploadError("Sign in to see this 3D model.");
  const { data, error } = await supabase.storage.from(MODELS_BUCKET).download(path);
  if (error || !data) throw new ModelUploadError(String((error as { statusCode?: unknown } | null)?.statusCode) === "400" || String((error as { statusCode?: unknown } | null)?.statusCode) === "404" ? "This 3D model was deleted or belongs to another account." : storageMessage(error, "download"));
  const buffer = await data.arrayBuffer();
  const check = checkGlb(buffer);
  if (!check.ok) throw new ModelUploadError(check.reason);
  return buffer;
}
