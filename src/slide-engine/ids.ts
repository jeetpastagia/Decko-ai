/** Stable, unique IDs for presentations, slides and elements. */
export function newId(prefix = "id"): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

/** Deterministic ID generator for fixtures and tests. */
export function sequentialIds(prefix = "e") {
  let n = 0;
  return () => `${prefix}${++n}`;
}
