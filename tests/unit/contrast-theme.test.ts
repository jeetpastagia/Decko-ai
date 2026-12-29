import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/slide-engine/validation/contrast";

/**
 * v4 Sprint 21 part 2 (D14): every editor text colour must be readable (WCAG AA, 4.5:1 for
 * small text) on every background it is used on, in light and dark mode. Measured from
 * the real values in globals.css, so a colour change that breaks it fails here.
 */
const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const vars = (re: RegExp) => {
  const body = re.exec(css)?.[1] ?? "";
  const long = (hex: string) => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex);
  return Object.fromEntries([...body.matchAll(/--ed-([a-z0-9-]+):(#[0-9a-f]{6}|#[0-9a-f]{3})(?![0-9a-f])/gi)].map((m) => [m[1], long(m[2])]));
};
const themes = {
  light: vars(/:root[^{]*\{([^}]*--ed-app[^}]*)\}/),
  dark: vars(/html\[data-ed-theme="dark"\]\{([^}]*--ed-app[^}]*)\}/)
};

const pairs: [string, string[]][] = [
  ["ink", ["surface", "subtle", "app", "hover"]],
  ["ink2", ["surface", "subtle", "app", "hover"]],
  ["muted", ["surface", "subtle", "app", "hover", "accent-soft"]],
  ["faint", ["surface", "subtle", "app", "hover"]],
  ["accent", ["surface", "subtle", "app", "accent-soft"]],
  ["accent-ink", ["accent-soft"]],
  ["on-accent", ["accent", "accent-hover"]],
  ["warn", ["warn-bg", "surface"]],
  ["bad", ["bad-bg", "surface"]],
  ["bad-ink", ["bad-bg"]],
  ["good", ["good-bg", "surface"]]
];

describe("editor text contrast (D14)", () => {
  for (const [mode, t] of Object.entries(themes)) {
    it(`${mode} mode: secondary text, accents and alerts are at least 4.5:1`, () => {
      expect(Object.keys(t).length).toBeGreaterThan(20);
      const low: string[] = [];
      for (const [fg, bgs] of pairs) for (const bg of bgs) {
        expect(t[fg], `--ed-${fg}`).toBeDefined();
        expect(t[bg], `--ed-${bg}`).toBeDefined();
        const r = contrastRatio(t[fg], t[bg]);
        if (r < 4.5) low.push(`${fg} on ${bg}: ${r.toFixed(2)}`);
      }
      expect(low).toEqual([]);
    });
  }

  it("keeps faint text quieter than muted text, so the order still reads", () => {
    for (const t of Object.values(themes)) expect(contrastRatio(t.faint, t.surface)).toBeLessThan(contrastRatio(t.muted, t.surface));
  });
});
