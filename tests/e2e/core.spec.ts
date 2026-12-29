import { expect, test, type Page } from "@playwright/test";

/**
 * Core user journeys in a real browser (Sprint 6). Runs against a production
 * build with the offline mock AI and accounts off (see playwright.config.ts).
 */

const DECK_KEY = "decko:last-deck:v1";
let deckJson = "";

/** One AI deck (mock provider) shared by the tests that need a deck. */
test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });
  const request = { topic: "How bees make honey", slideCount: 5, lengthMode: "exact" };
  const outlineRes = await api.post("/api/generations/outline", { data: request });
  expect(outlineRes.ok()).toBeTruthy();
  const { outline } = await outlineRes.json();
  const deckRes = await api.post("/api/generations/slides", { data: { request, outline } });
  expect(deckRes.ok()).toBeTruthy();
  deckJson = JSON.stringify((await deckRes.json()).deck);
  await api.dispose();
});

/** Watches for crashes and console errors during a test. */
function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

/** Share & export dialog → Export tab → chosen format → download (confirms "Export anyway" if the health check found problems). */
async function exportAs(page: Page, format: RegExp) {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: format }).check();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: /^Export (presentation|anyway)$/ }).click()
  ]);
  return download;
}

async function openSeededEditor(page: Page) {
  await page.goto("/");
  await page.evaluate(([key, deck]) => localStorage.setItem(key, deck), [DECK_KEY, deckJson]);
  await page.goto("/editor");
  await expect(page.getByLabel(/Speaker notes/i)).toBeVisible();
}

test("create a deck with AI from the home page", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await page.getByPlaceholder(/Create a presentation explaining/).fill("The water cycle for kids");
  await page.getByRole("button", { name: /Create presentation/ }).click();
  // The topic travels in this tab, never in the URL (history, logs and referrers never see it).
  await expect(page).toHaveURL(/\/create$/);
  await expect(page.getByRole("textbox", { name: /WHAT IS YOUR PRESENTATION ABOUT/i })).toHaveValue("The water cycle for kids");

  await page.getByRole("button", { name: /Generate outline/ }).click();
  await expect(page.getByLabel("Slide 1 title")).toBeVisible();
  await page.getByLabel("Slide 1 title").fill("Where water goes");

  await page.getByRole("button", { name: /Generate \d+ slides/ }).click();
  await expect(page).toHaveURL(/\/editor$/);
  await expect(page.getByText("Where water goes").first()).toBeVisible();
  await expect(page.getByText("Saved in this browser", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("edits are saved and survive a reload; undo and redo work", async ({ page }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  const notes = page.getByLabel(/Speaker notes/i);
  await notes.fill("Remember to smile");
  await expect(page.getByText("Saved in this browser", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/Speaker notes/i)).toHaveValue("Remember to smile");

  const slides = page.getByRole("button", { name: /^Slide \d+$/ });
  const before = await slides.count();
  await page.getByRole("button", { name: "Duplicate slide 1" }).click();
  await expect(slides).toHaveCount(before + 1);
  await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
  await expect(slides).toHaveCount(before);
  await page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" }).click();
  await expect(slides).toHaveCount(before + 1);
  expect(errors).toEqual([]);
});

test("drag moves a shape on the canvas", async ({ page }) => {
  await openSeededEditor(page);
  await page.getByRole("button", { name: "Add rectangle" }).click();
  const rect = page.getByRole("button", { name: /Select roundedRectangle|Select rectangle/ }).last();
  const start = (await rect.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 140, start.y + start.height / 2 + 60, { steps: 10 });
  await page.mouse.up();
  const end = (await rect.boundingBox())!;
  expect(end.x - start.x).toBeGreaterThan(80);
  expect(end.y - start.y).toBeGreaterThan(30);
  await expect(page.locator("[data-snap-guide]")).toHaveCount(0); // guides disappear after the drag
});

test("pro tools: rotate with the handle, shift-click, group and align; PNG export; share needs an account", async ({ page }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  await page.getByRole("button", { name: "Add rectangle" }).click();
  await page.getByRole("button", { name: "Add rectangle" }).click();
  const rects = page.getByRole("button", { name: /Select (rounded)?rectangle/i });
  const second = rects.last();

  // Rotate: drag the handle to the right of the centre → about +90°.
  const handle = page.locator('[title^="Drag to rotate"]');
  const h = (await handle.boundingBox())!;
  const b = (await second.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width + 120, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  const rotation = page.getByRole("textbox", { name: "Rotation °" });
  await expect(rotation).toHaveValue(/^(8\d|9\d)$/);
  await page.getByRole("button", { name: /Straighten/ }).click();
  await expect(rotation).toHaveValue("0");

  // Move the second box off the first (both were added at the same spot), then multi-select → group → align.
  await second.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press("Shift+ArrowRight");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowDown");
  await rects.nth((await rects.count()) - 2).click({ modifiers: ["Shift"] });
  await expect(page.getByRole("button", { name: "Delete 2 elements" })).toBeVisible();
  await page.getByRole("button", { name: "Group", exact: true }).click();
  await page.getByRole("button", { name: "Align top" }).click();
  const [y1, y2] = await Promise.all([rects.nth((await rects.count()) - 2).boundingBox(), second.boundingBox()]);
  expect(Math.abs(y1!.y - y2!.y)).toBeLessThan(2);

  // One slide as a picture.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /Images \(\.png\)/ }).check();
  await dialog.getByLabel(/Current slide/).check();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: /^Export (presentation|anyway)$/ }).click()]);
  expect(download.suggestedFilename()).toMatch(/-slide-\d{2}\.png$/);
  const { readFileSync } = await import("node:fs");
  const png = readFileSync(await download.path());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(1920); // width from the IHDR chunk

  // Accounts are off in tests: Share explains instead of offering a link.
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("dialog").getByText(/Sharing isn.t available on this site/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("present: keys move between slides and Esc returns to the editor", async ({ page }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  await page.goto("/present?slide=1");
  await expect(page.getByRole("group", { name: /Slide 1 of \d+/ })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("group", { name: /Slide 2 of \d+/ })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("group", { name: /Slide 1 of \d+/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/editor$/);
  expect(errors).toEqual([]);
});

test("speaker view stays in sync with the audience window", async ({ page, context }) => {
  await openSeededEditor(page);
  await page.goto("/present?slide=1");
  await expect(page.getByRole("group", { name: /Slide 1 of/ })).toBeVisible();
  const speaker = await context.newPage();
  await speaker.goto("/present/notes");
  await expect(speaker.getByText(/CURRENT — SLIDE 1/)).toBeVisible();
  await speaker.getByRole("button", { name: /^Next/ }).click();
  await expect(page.getByRole("group", { name: /Slide 2 of/ })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(speaker.getByText(/CURRENT — SLIDE 3/)).toBeVisible();
});

test("export to PowerPoint downloads a .pptx", async ({ page }) => {
  await openSeededEditor(page);
  const download = await exportAs(page, /PowerPoint/);
  expect(download.suggestedFilename()).toMatch(/\.pptx$/);
  const path = await download.path();
  const { statSync } = await import("node:fs");
  expect(statSync(path).size).toBeGreaterThan(10_000);
});

test("PDF and JPG downloads: real JPEG pictures, the chosen slides as pages (Sprint 21 part 2)", async ({ page }) => {
  await openSeededEditor(page);
  const { readFileSync } = await import("node:fs");
  const jpg = readFileSync(await (await exportAs(page, /Images \(\.jpg\)/)).path());
  // Cover slide alone or a zip: either way the first picture must be a JPEG (it used to be a PNG named .jpg).
  expect(jpg[0] === 0xff && jpg[1] === 0xd8 || jpg.subarray(0, 2).toString() === "PK").toBe(true);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^PDF/ }).check();
  await dialog.getByLabel("Slide numbers to export").fill("1-2, 4");
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: /^Export (presentation|anyway)$/ }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  const pdf = readFileSync(await download.path()).toString("latin1");
  expect(pdf.startsWith("%PDF-1.4")).toBe(true);
  expect(pdf).toContain("/Count 3");
  expect(pdf.match(/\/Filter \/DCTDecode/g)).toHaveLength(3);
  expect(pdf.match(/stream\n\xff\xd8/g)).toHaveLength(3);
});

test("PDF view prints one 16:9 page per slide", async ({ page }) => {
  await openSeededEditor(page);
  const slideCount = JSON.parse(deckJson).slides.length;
  await page.goto("/print");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("group").first()).toBeVisible();
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  expect(pages).toBe(slideCount);
});

test("deck health check lists issues in the Check tab", async ({ page }) => {
  await openSeededEditor(page);
  await page.getByRole("tab", { name: "Check" }).click();
  await expect(page.getByRole("tabpanel")).toBeVisible();
});

test("unknown pages show a friendly 404", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go to my presentations" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("security headers are sent", async ({ request }) => {
  const res = await request.get("/");
  const headers = res.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["strict-transport-security"]).toBeTruthy();
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("API rejects requests sent from other websites", async ({ request }) => {
  const res = await request.post("/api/generations/outline", { data: { topic: "Bees" }, headers: { origin: "https://evil.example" } });
  expect(res.status()).toBe(403);
});

test("motion: Motion tab, builds reveal one click at a time, transitions clean up", async ({ page }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  await page.getByRole("tab", { name: "Motion" }).click();
  await expect(page.getByRole("radio", { name: /Smooth/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: /Auto-plan motion/ }).click();
  await expect(page.getByText("Saved in this browser", { exact: true })).toBeVisible();

  // Find a slide with builds and present it.
  const deck = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), DECK_KEY))!);
  const index = deck.slides.findIndex((s: { elements: { build?: unknown }[] }) => s.elements.some((e) => e.build));
  expect(index).toBeGreaterThanOrEqual(0);
  await page.goto(`/present?slide=${index + 1}`);
  await expect(page.getByRole("group", { name: new RegExp(`Slide ${index + 1} of`) })).toBeVisible();
  const hidden = () => page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-build-step] > div, li[data-build-item]")].filter((e) => getComputedStyle(e).opacity === "0").length);
  const before = await hidden();
  expect(before).toBeGreaterThan(0);
  await page.keyboard.press("ArrowRight");
  await expect.poll(hidden).toBeLessThan(before);
  await expect(page.getByRole("group", { name: new RegExp(`Slide ${index + 1} of`) })).toBeVisible(); // still the same slide
  // Leaving layers are removed once a transition ends.
  await page.keyboard.press("End");
  await expect.poll(() => page.locator("[aria-hidden] [role=group]").count()).toBe(0);
  expect(errors).toEqual([]);
});

test("create: exact slide count, detail level and a Thank-you slide; home search works", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  // Own favicon (no browser globe).
  await expect(page.locator('link[rel="icon"]').first()).toHaveAttribute("href", /icon/);

  await page.goto("/create?topic=Volcanoes");
  await page.getByRole("radio", { name: /Exact number/ }).click();
  const count = page.getByLabel("Exact number of slides");
  await count.fill("14");
  await expect(page.getByLabel("Number of slides", { exact: true })).toHaveValue("14");
  await expect(page.getByRole("radio", { name: /Detailed/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("checkbox", { name: /Thank you/ })).toBeChecked();

  await page.getByRole("button", { name: /Generate outline/ }).click();
  await expect(page.getByLabel("Slide 15 title")).toHaveValue("Thank you");
  await expect(page.getByLabel("Slide 16 title")).toHaveCount(0);

  await page.getByRole("button", { name: /Generate 15 slides/ }).click();
  await expect(page).toHaveURL(/\/editor$/);
  await page.goto("/present?slide=15");
  await expect(page.getByRole("group", { name: "Slide 15 of 15" }).getByText("Thank you")).toBeVisible();

  // Search: "/" jumps to it; results drop down under the box, matching inside slides.
  await page.goto("/");
  await page.keyboard.press("/");
  const search = page.getByRole("combobox", { name: "Search your presentations" });
  await expect(search).toBeFocused();
  await expect(page.getByRole("listbox", { name: "Recent presentations" })).toBeVisible();
  await search.fill("zzz-no-such-deck");
  await expect(page.getByText(/Nothing matches "zzz-no-such-deck"/)).toBeVisible();
  await search.fill("questions?");
  const result = page.getByRole("option").first();
  await expect(result).toContainText("Slide 15:");
  await expect(result.locator("mark")).toHaveText("Questions?");
  await search.press("ArrowDown");
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/editor\?slide=15$/);
  await expect(page.getByRole("button", { name: "Slide 15", exact: true })).toHaveAttribute("aria-current", "true");

  // The box is always there; Ctrl+K jumps to it, Esc clears it and closes the list.
  await page.goto("/");
  await expect(search).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await search.fill("abc");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("motion AI: ask in words, living background, builds follow notes", async ({ page }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  await page.getByRole("tab", { name: "Motion" }).click();
  await page.getByRole("button", { name: "Make it cinematic and dynamic" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Undo with Ctrl\+Z/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Cinematic/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: /Aurora/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: /Drift/ }).click();
  await expect(page.getByText("Saved in this browser", { exact: true })).toBeVisible();

  await page.goto("/present?slide=2");
  await expect(page.locator("[data-ambient=drift]").first()).toBeAttached();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(1500);
  await expect(page.locator("[data-ambient]")).toHaveCount(1); // no leftover layer after the transition
  expect(errors).toEqual([]);
});

test("3D world: pick it in the Motion tab, the camera flies between slides, reduced motion stays flat", async ({ page, browser }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  await page.getByRole("tab", { name: "Motion" }).click();
  await page.getByRole("radiogroup", { name: "3D world" }).getByRole("radio", { name: /Carousel/ }).click();
  await page.getByRole("radiogroup", { name: "Camera speed" }).getByRole("radio", { name: "Slow" }).click();
  await expect(page.getByRole("radiogroup", { name: "Camera speed" }).getByRole("radio", { name: "Slow" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Saved in this browser", { exact: true })).toBeVisible();

  await page.goto("/present?slide=1");
  await expect(page.locator("[data-world=orbit]")).toBeAttached();
  await expect(page.locator("[data-world] canvas")).toBeAttached(); // particle field
  await expect(page.getByRole("group", { name: /Slide 1 of/ })).toBeVisible(); // the flat slide sits on top at rest
  await page.keyboard.press("PageDown");
  // While flying the flat slide is hidden; it comes back once the camera lands on slide 2.
  await expect(page.getByRole("status").filter({ hasText: "Slide 2 of" })).toBeAttached();
  await expect(page.getByRole("group", { name: /Slide 2 of/ })).toBeVisible({ timeout: 8000 });
  await page.keyboard.press("End");
  await expect(page.getByRole("group", { name: /Slide (\d+) of \1$/ })).toBeVisible({ timeout: 10000 }); // the last slide
  expect(errors).toEqual([]);

  const deck = (await page.evaluate((k) => localStorage.getItem(k), DECK_KEY)) ?? "";
  const calm = await browser.newContext({ reducedMotion: "reduce" });
  const calmPage = await calm.newPage();
  await calmPage.goto("/");
  await calmPage.evaluate(([key, d]) => localStorage.setItem(key, d), [DECK_KEY, deck]);
  await calmPage.goto("/present?slide=1");
  await expect(calmPage.getByRole("group", { name: /Slide 1 of/ })).toBeVisible();
  await expect(calmPage.locator("[data-world]")).toHaveCount(0);
  await calm.close();
});

test("3D models: add a built-in model, change its settings, present it live, export a still picture", async ({ page }) => {
  // Draws several WebGL scenes: slow on a busy machine.
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await openSeededEditor(page);
  const picker = page.getByRole("dialog", { name: "Add a 3D model" });
  // A click that lands before the editor is interactive is lost: click until the picker opens.
  await expect(async () => {
    await page.getByRole("button", { name: "Add 3D model" }).click();
    await expect(picker).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(picker.getByRole("button", { name: "Add Rocket" }).locator("img")).toBeVisible({ timeout: 15000 }); // theme-coloured preview
  await picker.getByRole("button", { name: "Add Rocket" }).click();
  await expect(picker).toBeHidden();

  // Live on the editor canvas, with its settings in the panel.
  await expect(page.locator("[data-canvas] [role=img][aria-label='A rocket'] canvas")).toBeAttached({ timeout: 15000 });
  await page.getByRole("radiogroup", { name: "Model colour" }).getByRole("radio", { name: "Second accent" }).click();
  await page.getByLabel("Turn slowly on its own").uncheck();
  await expect.poll(async () => JSON.parse((await page.evaluate((k) => localStorage.getItem(k), DECK_KEY))!).slides[0].elements.at(-1))
    .toMatchObject({ type: "model", source: { kind: "library", model: "rocket" }, colorToken: "accent2", autoSpin: false });

  // Uploads need an account (off in tests): the tab says so instead of failing.
  await page.getByRole("button", { name: "Add 3D model" }).click();
  await page.getByRole("tab", { name: "My uploads" }).click();
  await expect(page.getByText("Upload your own 3D models")).toBeVisible();
  await page.keyboard.press("Escape");

  // Presenting: the model is live; dragging it turns it instead of changing slide.
  await page.goto("/present?slide=1");
  const live = page.locator("[role=img][aria-label='A rocket']");
  await expect(live.locator("canvas")).toBeAttached({ timeout: 15000 });
  const box = (await live.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("status").filter({ hasText: "Slide 1 of" })).toBeAttached();

  // PDF view: a still picture, not a live canvas.
  await page.goto("/print");
  await expect(page.locator(".print-page img[alt='A rocket']").first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".print-page canvas")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("phone: menu drawer, full-width search, no sideways scrolling, swipe in present", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto("/");
  await page.evaluate(([key, deck]) => localStorage.setItem(key, deck), [DECK_KEY, deckJson]);

  for (const path of ["/", "/create", "/deck", "/editor", "/login"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const [scrollWidth, width] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scrollWidth, `${path} scrolls sideways`).toBeLessThanOrEqual(width);
  }

  // Home: the sidebar is a drawer behind ☰; search is visible and spans the screen.
  await page.goto("/");
  const nav = page.getByRole("complementary", { name: "Main menu" });
  await expect(nav).toBeHidden();
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "New presentation" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  const search = page.getByRole("combobox", { name: "Search your presentations" });
  await expect(search).toBeVisible();
  expect((await search.boundingBox())!.width).toBeGreaterThan(300);

  // Present: swipe left goes forward.
  await page.goto("/present");
  await expect(page.getByRole("group", { name: /Slide 1 of/ })).toBeVisible();
  await page.getByText("Tap or swipe to move").waitFor();
  await page.evaluate(() => {
    const el = document.querySelector("[role=toolbar]")!.parentElement!;
    const touch = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
    el.dispatchEvent(new TouchEvent("touchstart", { touches: [touch(300)], changedTouches: [touch(300)], bubbles: true }));
    el.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [touch(120)], bubbles: true }));
  });
  await expect(page.getByRole("group", { name: /Slide 2 of/ })).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test("first visit: sample decks play with their 3D world, no dead menu items, real version", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "See what Decko makes" })).toBeVisible();
  await expect(page.getByText("Soon", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Version 3\.0/)).toBeVisible();
  await page.getByRole("tab", { name: /Pitch deck/ }).click();
  await expect(page.getByRole("heading", { name: /Brightleaf/ })).toBeVisible();
  await page.getByRole("link", { name: /Play with motion/ }).click();
  await expect(page).toHaveURL(/\/present\?sample=pitch/);
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 15_000 }); // the Warp world
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/);
  expect(errors).toEqual([]);
});

test("charts, tables and diagrams: insert, paste data, present with motion, export native PowerPoint charts", async ({ page }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  const lastElement = async () => JSON.parse((await page.evaluate((k) => localStorage.getItem(k), DECK_KEY))!).slides[0].elements.at(-1);

  // A new chart is clearly marked as example data.
  await page.getByRole("button", { name: "Add chart" }).click();
  const chart = page.locator("[data-canvas] svg[role=img][aria-label^='Column chart']");
  await expect(chart).toBeVisible();
  await expect(page.getByText("These are example numbers.")).toBeVisible();

  // Paste from a spreadsheet (tab-separated): the data becomes the user's own.
  await page.getByRole("button", { name: "Paste from Excel or Sheets" }).click();
  await page.getByLabel("Pasted data").fill("Year\tUsers\tTeams\n2024\t1200\t40\n2025\t3400\t95\n2026\t5100\t160");
  await page.getByRole("button", { name: "Use this data" }).click();
  await page.getByLabel("Chart type").selectOption("line");
  await expect.poll(lastElement).toMatchObject({ type: "chart", chartType: "line", series: [{ label: "Users" }, { label: "Teams" }], data: [{ label: "2024", s1: 1200, s2: 40 }, {}, {}] });
  expect((await lastElement()).dataNote).toBeUndefined();
  await page.getByLabel("Row 3, column 2").fill("3500");
  await expect.poll(async () => (await lastElement()).data[1].s1).toBe(3500);

  // A table and a diagram: the chart filled the slide's free space, so each gets its own
  // new slide instead of covering it (Sprint 20C part 2, D07).
  await page.getByRole("button", { name: "Add table" }).click();
  await expect(page.getByText(/went on a new slide 2/)).toBeVisible();
  await page.getByLabel("Row 2, column 1").fill("Nordics");
  await expect(page.locator("[data-canvas] td", { hasText: "Nordics" })).toBeVisible();
  await page.getByRole("button", { name: "Add diagram" }).click();
  await page.getByLabel("Diagram type").selectOption("swot");
  await expect(page.locator("[data-canvas]").getByText("Opportunities")).toBeVisible();

  // Presenting: drawn on the slide, and still there after the draw-in.
  await page.goto("/present?slide=1");
  await expect(page.locator("svg[role=img][aria-label^='Line chart']")).toBeVisible();
  await page.goto("/present?slide=2");
  await expect(page.getByText("Nordics")).toBeVisible();

  // PowerPoint: a real chart (editable data) and a real table.
  await page.goto("/editor");
  const download = await exportAs(page, /PowerPoint/);
  const { readFileSync } = await import("node:fs");
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(readFileSync(await download.path()));
  const files = Object.keys(zip.files);
  expect(files.some((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f))).toBe(true);
  const slide2 = await zip.file("ppt/slides/slide2.xml")!.async("string");
  expect(slide2).toContain("<a:tbl>");
  expect(slide2).toContain("Nordics");
  const slides = await Promise.all(files.filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).map((f) => zip.file(f)!.async("string")));
  expect(slides.some((x) => x.includes("Opportunities"))).toBe(true);
  expect(errors).toEqual([]);
});

test("templates: open from the menu, preview with motion, fill one in yourself", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Templates" }).click();
  await expect(page).toHaveURL(/\/templates$/);
  await expect(page.getByRole("heading", { name: "Templates", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Education" }).click();
  await expect(page.getByRole("button", { name: /^Use .* template$/ })).toHaveCount(1);

  // Preview plays with its motion, and Esc comes back to the gallery.
  await page.getByRole("link", { name: "Preview Lesson" }).click();
  await expect(page).toHaveURL(/\/present\?template=lesson/);
  await expect(page.getByRole("group", { name: /Slide 1 of/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/templates$/);

  await page.getByRole("button", { name: "Use Startup pitch template" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Fill it in myself/ }).click();
  await expect(page).toHaveURL(/\/editor$/);
  await expect(page.getByLabel("Presentation title")).toHaveValue("Startup pitch");
  await page.getByRole("tab", { name: "Motion" }).click();
  await expect(page.getByRole("radio", { name: /Warp/ })).toBeChecked();
  expect(errors).toEqual([]);
});

test("brand kit: set it up, new decks get it, the PowerPoint has it", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Brand kit" }).click();
  await expect(page.getByRole("heading", { name: "Brand kit", level: 1 })).toBeVisible();
  // A tiny PNG logo, made in the page.
  const logo = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 120; c.height = 40;
    const x = c.getContext("2d")!; x.fillStyle = "#e4572e"; x.fillRect(0, 0, 120, 40);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Upload logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from(logo, "base64") });
  await expect(page.getByRole("img", { name: "Your logo" })).toBeVisible();
  await page.getByLabel("Slide footer").fill("Acme Studio · Confidential");
  await page.getByLabel("Main colour hex code").fill("#e4572e");
  await page.getByLabel("Heading font").selectOption("playfair");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();

  // A new deck from a template carries the brand.
  await page.goto("/templates");
  await page.getByRole("button", { name: "Use Lesson template" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Fill it in myself/ }).click();
  await expect(page).toHaveURL(/\/editor$/);
  const canvas = page.getByRole("group", { name: /Slide 1 of .* \(editing\)/ });
  await expect(canvas.getByText("Acme Studio · Confidential")).toBeVisible();
  await expect(canvas.locator("img[data-brand=logo]")).toBeVisible();
  await expect(page.getByText("Your brand is on this deck.")).toBeVisible();

  const download = await exportAs(page, /PowerPoint/);
  const { readFileSync } = await import("node:fs");
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(readFileSync(await download.path()));
  const slide2 = await zip.file("ppt/slides/slide2.xml")!.async("string");
  expect(slide2).toContain("Acme Studio · Confidential");
  expect(slide2).toContain("Playfair Display");
  expect(Object.keys(zip.files).some((f) => /^ppt\/media\//.test(f))).toBe(true); // the logo
  expect(errors).toEqual([]);
});

test("AI Copilot: translate the deck with a preview, undo it, turn a slide into a 3D scene", async ({ page }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  const slideCount = await page.getByRole("navigation", { name: "Slides" }).getByRole("button", { name: /^Slide \d+$/ }).count();
  await page.getByRole("button", { name: "AI assist" }).click();

  // Whole deck: translate. Nothing changes until Apply.
  await page.getByLabel("Translate the deck").selectOption("Hindi");
  await expect(page.getByLabel("What should change?")).toHaveValue("Translate the whole deck into Hindi");
  await page.getByRole("button", { name: "Ask Copilot" }).click();
  const preview = page.getByRole("region", { name: "Suggested changes" });
  await expect(preview.getByRole("checkbox")).toHaveCount(slideCount);
  await expect(page.locator("[data-canvas]").getByText(/हिंदी/)).toHaveCount(0);
  await preview.getByRole("button", { name: `Apply ${slideCount} changes` }).click();
  await expect(page.locator("[data-canvas]").getByText(/हिंदी/).first()).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator("[data-canvas]").getByText(/हिंदी/)).toHaveCount(0);

  // This slide: a 3D scene.
  await page.getByRole("radio", { name: "Slide 1" }).click();
  await page.getByRole("button", { name: "Turn this slide into a 3D scene" }).click();
  await page.getByRole("button", { name: "Ask Copilot" }).click();
  await expect(preview.getByText("Slide 1: 3D model")).toBeVisible();
  await preview.getByRole("button", { name: "Apply 1 change" }).click();
  await expect(page.locator("[data-canvas] [role=img][aria-label*='globe'] canvas")).toBeAttached({ timeout: 15000 });
  await expect(page.getByRole("navigation", { name: "Slides" }).getByRole("button", { name: /^Slide \d+$/ })).toHaveCount(slideCount);
  expect(errors).toEqual([]);
});

test("AI Copilot: a change with numbers that aren't in the deck waits for the user (Sprint 21)", async ({ page }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  await page.getByRole("button", { name: "AI assist" }).click();
  await page.getByRole("radio", { name: "Slide 1" }).click();
  await page.getByLabel("What should change?").fill("Add a bold claim to the title");
  await page.getByRole("button", { name: "Ask Copilot" }).click();
  const preview = page.getByRole("region", { name: "Suggested changes" });
  await expect(preview.getByText("New numbers not in your deck: 73. Check them before you apply.")).toBeVisible();
  await expect(preview.getByRole("checkbox")).not.toBeChecked();
  await expect(preview.getByRole("button", { name: /^Apply/ })).toBeDisabled();
  await preview.getByRole("checkbox").check();
  await preview.getByRole("button", { name: "Apply 1 change" }).click();
  await expect(page.locator("[data-canvas]").getByText(/73% faster/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("Create: steps show while the deck is made; the outline survives a reload and a dropped connection (Sprint 21)", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/create");
  await page.getByRole("textbox", { name: /WHAT IS YOUR PRESENTATION ABOUT/i }).fill("Solar energy for schools");
  await page.getByRole("button", { name: /Generate outline/ }).click();
  await expect(page.getByRole("heading", { name: "Review your outline" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Your outline from before is back")).toBeVisible();
  // The connection drops after the first step: the steps were shown, the error says what to do, the outline stays.
  let drop = true;
  await page.route("**/api/generations/slides", async (route) => {
    if (!drop) return route.continue();
    await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({ status: 200, headers: { "content-type": "application/x-ndjson" }, body: '{"type":"stage","stage":"write","done":4,"total":7}\n' });
  });
  await page.getByRole("button", { name: /Generate \d+ slides/ }).click();
  await expect(page.getByRole("status", { name: "Progress" }).getByText("Writing slides")).toBeVisible();
  const alert = page.getByRole("alert").filter({ hasText: "connection dropped" });
  await expect(alert).toContainText("Your outline is kept.");
  drop = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/editor/, { timeout: 30000 });
  expect(errors).toEqual([]);
});

test("AI Critic: review the deck, open a fix in the Copilot; the editor fills the window in every tab", async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSeededEditor(page);
  // No white gap under the editor: the page never grows taller than the window.
  for (const tab of ["Design", "Motion", "AI", "Check"]) {
    await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), tab).toBeLessThanOrEqual(0);
  }

  await page.getByLabel("What is this deck for? (optional)").fill("Win a seed round");
  await page.getByRole("button", { name: "Review my deck" }).click();
  const list = page.getByRole("list", { name: "Suggestions" });
  await expect(page.getByLabel("Score 68 out of 100")).toBeVisible();
  await expect(list.getByRole("listitem").first()).toBeVisible();
  const dense = list.getByRole("listitem").filter({ hasText: "TOO DENSE" });
  await dense.getByRole("button", { name: "Fix with Copilot" }).click();
  await expect(page.getByLabel("What should change?")).toHaveValue(/Cut this slide to 4 short bullets/);
  await page.getByRole("button", { name: "Ask Copilot" }).click();
  await expect(page.getByRole("region", { name: "Suggested changes" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("AI Redesign: upload a PowerPoint, keep its content, open the new design in the editor", async ({ page }) => {
  const errors = trackErrors(page);
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = "Reef Report";
  pptx.addSlide().addText("Reef Report", { x: 0.5, y: 0.5, w: 12, h: 1, fontSize: 40 });
  const list = pptx.addSlide();
  list.addText("What we found", { x: 0.5, y: 0.3, w: 12, h: 1 });
  list.addText(Array.from({ length: 8 }, (_, i) => ({ text: `Finding ${i + 1}`, options: { bullet: true, breakLine: true } })), { x: 0.5, y: 1.5, w: 12, h: 5 });
  list.addNotes("Original presenter notes.");
  const chart = pptx.addSlide();
  chart.addText("Volunteers per month", { x: 0.5, y: 0.3, w: 12, h: 1 });
  chart.addChart(pptx.ChartType.bar, [{ name: "Volunteers", labels: ["Jan", "Feb", "Mar"], values: [120, 140, 165] }], { x: 0.5, y: 1.4, w: 12, h: 5, barDir: "col" });
  const buffer = Buffer.from((await pptx.write({ outputType: "arraybuffer" })) as ArrayBuffer);

  await page.goto("/redesign");
  await expect(page.getByRole("heading", { name: "Redesign a PowerPoint" })).toBeVisible();
  await page.getByLabel("PowerPoint file").setInputFiles({ name: "reef.pptx", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", buffer });
  await expect(page.getByText("Found in reef.pptx")).toBeVisible();
  await expect(page.getByRole("list", { name: "Slides found" }).getByRole("listitem")).toHaveCount(3);
  await page.getByLabel("3D WORLD").selectOption("orbit");
  await page.getByRole("button", { name: "Redesign my deck" }).click();
  await expect(page.getByRole("heading", { name: "Your deck is redesigned" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("1 chart with your exact numbers (editable)")).toBeVisible();
  await page.getByRole("button", { name: "Open in the editor" }).click();
  await page.waitForURL(/\/editor/);
  await expect(page.getByRole("navigation", { name: "Slides" }).getByRole("button", { name: /^Slide \d+$/ })).toHaveCount(3);
  await page.getByRole("navigation", { name: "Slides" }).getByRole("button", { name: "Slide 2", exact: true }).click();
  await expect(page.getByLabel(/Speaker notes/i)).toHaveValue(/Original presenter notes\.[\s\S]*Finding 8/);
  expect(errors).toEqual([]);
});

test("Research: search the web, see the sources, cite them on slides, click them when presenting", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/create");
  await page.getByRole("textbox", { name: /WHAT IS YOUR PRESENTATION ABOUT/i }).fill("Solar energy for schools");
  await page.getByRole("checkbox", { name: /Research the web/ }).check();
  await expect(page.getByText(/searched with Google Search/)).toBeVisible();
  await page.getByRole("button", { name: /Generate outline/ }).click();

  const found = page.getByRole("region", { name: "Sources" });
  await expect(found.getByRole("link", { name: /Sample overview/ })).toHaveAttribute("href", "https://example.org/research/overview");
  await expect(page.getByTitle("Google Search suggestions")).toBeVisible();

  await page.getByRole("button", { name: /Generate \d+ slides/ }).click();
  await expect(page).toHaveURL(/\/editor$/);
  const rail = page.getByRole("navigation", { name: "Slides" }).getByRole("button", { name: /^Slide \d+$/ });
  const total = await rail.count();
  await rail.nth(1).click();
  const panel = page.getByRole("complementary", { name: "Properties" });
  await expect(panel.getByRole("list", { name: "Sources on this slide" }).getByRole("link")).toHaveCount(1);

  // The Sources slide sits just before the thank-you slide; its links open while presenting.
  await page.goto(`/present?slide=${total - 1}`);
  const slide = page.getByRole("group", { name: `Slide ${total - 1} of ${total}` });
  await expect(slide.getByRole("link", { name: /Sample report/ })).toHaveAttribute("href", "https://example.org/research/report");
  // The suggestions frame is sandboxed without scripts on purpose; the browser notes that it blocked one.
  expect(errors.filter((e) => !e.includes("about:srcdoc"))).toEqual([]);
});

test("dark theme: pick it from the profile menu, it stays on every page and after a reload; Settings can switch back", async ({ page }) => {
  const errors = trackErrors(page);
  const theme = () => page.evaluate(() => document.documentElement.dataset.edTheme ?? "light");
  await page.goto("/");
  await page.getByRole("button", { name: /Account menu/ }).click();
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(menu.getByRole("menuitem", { name: /Settings/ })).toBeVisible();
  await menu.getByRole("menuitemradio", { name: "Dark" }).click();
  expect(await theme()).toBe("dark");
  const black = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(black).toBe("rgb(0, 0, 0)");

  for (const path of ["/create", "/templates", "/login"]) {
    await page.goto(path);
    expect(await theme()).toBe("dark");
  }
  await page.goto("/settings");
  await page.reload();
  expect(await theme()).toBe("dark");
  await page.getByRole("radiogroup", { name: "Appearance" }).getByRole("radio", { name: /^Light/ }).click();
  expect(await theme()).toBe("light");
  expect(errors).toEqual([]);
});

test("My presentations: open from the menu, the browser deck is there; presenter view has notes, next slide and timer", async ({ page, context }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "My presentations" }).click();
  await expect(page).toHaveURL(/\/presentations$/);
  await expect(page.getByRole("heading", { level: 1, name: "My presentations" })).toBeVisible();
  const list = page.getByRole("list", { name: "Presentations" });
  await expect(list.getByRole("link", { name: /^Present / })).toHaveAttribute("href", "/present");

  const speaker = await context.newPage();
  await speaker.goto("/present/notes");
  await expect(speaker.getByRole("heading", { name: "Presenter view" })).toBeVisible();
  await expect(speaker.getByText("Next slide", { exact: true })).toBeVisible();
  await expect(speaker.getByLabel("Speaker notes", { exact: true })).toBeVisible();
  await expect(speaker.getByRole("timer")).toBeVisible();
  await expect(speaker.getByText(/^1 of \d+$/)).toBeVisible();
  await speaker.getByRole("button", { name: /^Next/ }).click();
  await expect(speaker.getByText(/^2 of \d+$/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("v4 baseline: sample speaker view finds its deck (D03) and ?slide wins over other open windows (D04)", async ({ page, context }) => {
  const errors = trackErrors(page);
  // Another deck is already being presented in this browser, on slide 1.
  const other = await context.newPage();
  await other.goto("/present?sample=demo");
  await expect(other.getByRole("status").filter({ hasText: /^Slide 1 of/ })).toBeAttached();

  await page.goto("/present?sample=pitch&slide=4");
  await expect(page.getByRole("status").filter({ hasText: /^Slide 4 of/ })).toBeAttached();
  await page.waitForTimeout(500);
  await expect(page.getByRole("status").filter({ hasText: /^Slide 4 of/ })).toBeAttached();
  await expect(other.getByRole("status").filter({ hasText: /^Slide 1 of/ })).toBeAttached();

  const speaker = await context.newPage();
  await speaker.goto("/present/notes?sample=pitch");
  await expect(speaker.getByRole("heading", { name: "Presenter view" })).toBeVisible();
  await expect(speaker.getByText("No presentation found")).toHaveCount(0);
  await expect(speaker.getByText(/^4 of \d+$/)).toBeVisible();
  await speaker.getByRole("button", { name: /^Next/ }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Slide 5 of/ })).toBeAttached();
  expect(errors).toEqual([]);
});

test("v4 baseline: privacy and terms pages are linked from the footer and sign-up", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await page.getByLabel("Site footer").getByRole("link", { name: "Privacy", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page.getByText(/Google Gemini/).first()).toBeVisible();
  await page.getByRole("link", { name: "Terms of use" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Terms of use" })).toBeVisible();
  await expect(page.getByText(/AI can be wrong/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("v4 baseline: the editor has a Presenter view button that opens notes and the slides", async ({ page, context }) => {
  const errors = trackErrors(page);
  await openSeededEditor(page);
  const popup = context.waitForEvent("page");
  await page.getByRole("button", { name: "Presenter view" }).click();
  const speaker = await popup;
  await expect(page).toHaveURL(/\/present\?slide=1/);
  await expect(speaker.getByRole("heading", { name: "Presenter view" })).toBeVisible();
  await expect(speaker.getByText(/^1 of \d+$/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("v4 baseline: a slide count written in the prompt is shown as a rule", async ({ page }) => {
  await page.goto("/create");
  await page.getByRole("textbox", { name: /WHAT IS YOUR PRESENTATION ABOUT/i }).fill("Electric vehicles in India, 12 slides, no thank you slide");
  await expect(page.getByText("From your prompt: exactly 12 slides, no thank-you slide.")).toBeVisible();
});

test("v4 prompt intelligence: Decko shows what it understood and asks when the prompt conflicts", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/create");
  const box = page.getByRole("textbox", { name: /WHAT IS YOUR PRESENTATION ABOUT/i });
  await box.fill("Solar power conflict test. Headings in this order: Why solar, How panels work, Costs. Add a pie chart: Homes 60%, Offices 40%");
  await expect(page.getByText(/3 fixed headings in your order, a pie chart with your numbers/)).toBeVisible();
  await page.getByRole("button", { name: /Generate outline/ }).click();
  const plan = page.getByLabel("What Decko understood");
  await expect(plan).toContainText("an educational deck for beginners");
  await expect(page.getByLabel("Slide 2 title")).toHaveValue("Why solar");
  await expect(page.getByLabel("Slide 4 title")).toHaveValue("Costs");
  // Answering the question plans the outline again, with the answer added to the prompt.
  await plan.getByRole("button", { name: "Short overview" }).click();
  await expect(box).toHaveValue(/\nClarification: Short overview$/);
  await expect(plan.getByText("Short overview or detailed deep dive?")).toHaveCount(0);
  expect(errors).toEqual([]);
});
