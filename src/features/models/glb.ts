/**
 * Checks an uploaded 3D file before it is stored or drawn (Sprint 10, ADR-026).
 * Pure: reads only the .glb header and its JSON chunk, never runs the file.
 *
 * Accepted: binary glTF 2.0 (.glb) with everything embedded. Rejected, with a
 * message a person can act on: other formats, files over the size limit,
 * files that point at other files or web addresses (the loader must never
 * fetch anything a deck names), and compression formats we don't ship a
 * decoder for (Draco, meshopt, Basis textures).
 */
export const MAX_MODEL_BYTES = 15 * 1024 * 1024;

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"

const UNSUPPORTED: Record<string, string> = {
  KHR_draco_mesh_compression: "Draco compression",
  EXT_meshopt_compression: "meshopt compression",
  KHR_meshopt_compression: "meshopt compression",
  KHR_texture_basisu: "Basis (KTX2) textures"
};

export type GlbCheck = { ok: true; json: GltfJson } | { ok: false; reason: string };

type GltfJson = {
  asset?: { version?: unknown };
  buffers?: { uri?: unknown }[];
  images?: { uri?: unknown }[];
  extensionsUsed?: unknown;
  extensionsRequired?: unknown;
  meshes?: unknown[];
};

const NOT_GLB = "This isn't a .glb 3D file. In Blender: File → Export → glTF 2.0, and choose the “glTF Binary (.glb)” format.";

export function checkGlb(data: ArrayBuffer): GlbCheck {
  if (data.byteLength > MAX_MODEL_BYTES) return { ok: false, reason: `This file is ${(data.byteLength / 1048576).toFixed(1)} MB. 3D models can be up to ${MAX_MODEL_BYTES / 1048576} MB.` };
  if (data.byteLength < 20) return { ok: false, reason: NOT_GLB };
  const view = new DataView(data);
  if (view.getUint32(0, true) !== GLB_MAGIC) return { ok: false, reason: NOT_GLB };
  if (view.getUint32(4, true) !== 2) return { ok: false, reason: "This .glb uses an old glTF version. Please export it again as glTF 2.0." };
  const declared = view.getUint32(8, true);
  if (declared > data.byteLength) return { ok: false, reason: "This .glb file is incomplete. Please export it again." };
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== CHUNK_JSON || 20 + jsonLength > data.byteLength) return { ok: false, reason: NOT_GLB };

  let json: GltfJson;
  try {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, jsonLength))) as GltfJson;
  } catch {
    return { ok: false, reason: "This .glb file is damaged. Please export it again." };
  }
  if (!json || typeof json !== "object") return { ok: false, reason: NOT_GLB };

  const used = [
    ...(Array.isArray(json.extensionsUsed) ? json.extensionsUsed : []),
    ...(Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [])
  ].filter((e): e is string => typeof e === "string");
  const unsupported = [...new Set(used.filter((e) => e in UNSUPPORTED).map((e) => UNSUPPORTED[e]))];
  if (unsupported.length) return { ok: false, reason: `This model uses ${unsupported.join(" and ")}, which Decko can't open yet. Export it again with compression turned off.` };

  const external = [...(json.buffers ?? []), ...(json.images ?? [])].some((item) => item && typeof item === "object" && item.uri !== undefined);
  if (external) return { ok: false, reason: "This model links to separate files (textures or data). Export it as a single .glb with everything embedded." };

  if (!Array.isArray(json.meshes) || json.meshes.length === 0) return { ok: false, reason: "This file has no 3D shapes in it." };
  return { ok: true, json };
}

/** File name → the readable part of a storage path ("My Rocket v2.glb" → "my-rocket-v2"). */
export function modelSlug(fileName: string): string {
  return fileName
    .replace(/\.glb$/i, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // drop accents: "é" → "e"
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "") || "model";
}

/** Display name for an upload, from the file name. */
export function modelDisplayName(fileName: string): string {
  return fileName.replace(/\.glb$/i, "").trim().slice(0, 120) || "3D model";
}
