import { z } from "zod";

/** Request bodies for /api/presentations. The deck itself is validated by the repository with the full slide schema. */
export const MAX_DOCUMENT_BYTES = 1_500_000;
export const CreatePresentationBody = z.object({ document: z.unknown() });
export const SavePresentationBody = z.object({ document: z.unknown(), baseRevision: z.number().int().min(1) });
export const CreateVersionBody = z.object({ summary: z.string().trim().min(1).max(200) });
export const RestoreVersionBody = z.object({ baseRevision: z.number().int().min(1) });
