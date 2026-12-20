import type { Attachment } from "./schema";

/**
 * Hands attachments from the home page's prompt box to the create page. Both are
 * client-side routes, so a module variable survives the navigation; a full page
 * reload simply drops them (the user can attach again). Cleared once the create
 * page has picked them up.
 */
let pending: Attachment[] = [];

export function setPendingAttachments(list: Attachment[]) {
  pending = list;
}

/** Read without clearing (safe to call during render, including React's double render in dev). */
export function peekPendingAttachments(): Attachment[] {
  return pending;
}

export function clearPendingAttachments() {
  pending = [];
}
