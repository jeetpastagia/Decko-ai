/**
 * The template picked in the gallery, handed to /create (sessionStorage, like
 * the topic draft: never in the URL). Read once by the create flow.
 */
import { getTemplate, type TemplateId } from "./catalog";

const KEY = "decko:template-choice:v1";

export function saveTemplateChoice(id: TemplateId | null) {
  try {
    if (id) sessionStorage.setItem(KEY, id);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the create flow simply starts without a template */
  }
}

export function readTemplateChoice(): TemplateId | null {
  try {
    return getTemplate(sessionStorage.getItem(KEY))?.id ?? null;
  } catch {
    return null;
  }
}
