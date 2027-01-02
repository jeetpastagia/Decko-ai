// Records real stills and footage of Decko AI 4.0 for the launch photos and the Reel.
//   NODE_PATH=node_modules node version-released/v4/marketing/source/capture.cjs http://localhost:3123 <out folder> [names]
// Stills go to <out>/shots/*.png, footage to <out>/<clip>/ (JPEG frames + frames.json, CDP screencast).
// The deck (showcase-deck.json) is a real deck Decko made with the free Gemini model for
// "Chemical reactions and equations for class 10 science" (only the cover title was set by hand).
const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const [, , base, outDir, only] = process.argv;
const W = 1600, H = 900;
const deck = JSON.parse(fs.readFileSync(path.join(__dirname, "showcase-deck.json"), "utf8"));
const want = (name) => !only || only.split(",").includes(name);
const wait = (page, ms) => page.waitForTimeout(ms);
const PROMPT = "Chemical reactions and equations for class 10 science, 8 slides";

async function open(browser, { theme = "light", url = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  // The Create page is shown as a first visit (no saved deck, so no "replaces your deck" notice).
  const seed = url.startsWith("/create") ? "" : JSON.stringify(deck);
  await ctx.addInitScript(([d, t]) => {
    if (d) localStorage.setItem("decko:last-deck:v1", d);
    localStorage.setItem("decko:appearance:v1", t);
  }, [seed, theme]);
  return { ctx, page: await ctx.newPage() };
}

async function still(browser, name, theme, url, act) {
  if (!want(name)) return;
  const { ctx, page } = await open(browser, { theme, url });
  await page.goto(base + url, { waitUntil: "networkidle" });
  await wait(page, 1500);
  if (act) await act(page);
  await page.mouse.move(W - 4, 4);
  await wait(page, 700);
  fs.mkdirSync(path.join(outDir, "shots"), { recursive: true });
  await page.screenshot({ path: path.join(outDir, "shots", `${name}.png`) });
  console.log("still", name);
  await ctx.close();
}

async function record(browser, name, theme, url, act, warm = 1800) {
  if (!want(name)) return;
  const { ctx, page } = await open(browser, { theme, url });
  await page.goto(base + url, { waitUntil: "networkidle" });
  await wait(page, warm);
  await page.mouse.move(W - 4, 4);
  const dir = path.join(outDir, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let t0 = null;
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    if (t0 === null) t0 = metadata.timestamp;
    const file = `${String(frames.length).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(dir, file), Buffer.from(data, "base64"));
    frames.push({ t: +(metadata.timestamp - t0).toFixed(4), file });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await act(page);
  await cdp.send("Page.stopScreencast");
  await wait(page, 300);
  fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames));
  const span = frames.length ? frames.at(-1).t : 0;
  console.log("clip", name, frames.length, "frames", span.toFixed(2), "s");
  await ctx.close();
}

const slide = (page, n) => page.getByRole("navigation", { name: "Slides" }).getByRole("button", { name: `Slide ${n}`, exact: true }).click();
const prompt = (page) => page.getByRole("textbox", { name: /WHAT IS YOUR PRESENTATION ABOUT/i });

(async () => {
  const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });

  // ---- stills (photos)
  await still(browser, "editor-equation", "light", "/editor", async (p) => { await slide(p, 3); await wait(p, 900); });
  await still(browser, "editor-check", "dark", "/editor", async (p) => {
    await slide(p, 5);
    await p.getByRole("tab", { name: /^Check/ }).click();
    await wait(p, 900);
  });
  // Presenting builds points one by one: step through them all before the photo.
  const reveal = async (p, n) => { await wait(p, 1500); for (let i = 0; i < n; i++) { await p.keyboard.press("PageDown"); await wait(p, 700); } await wait(p, 1500); };
  await still(browser, "present-equation", "dark", "/present?slide=3", (p) => reveal(p, 0));
  await still(browser, "present-cards", "dark", "/present?slide=2", (p) => reveal(p, 4));
  await still(browser, "create", "light", "/create", async (p) => { await prompt(p).fill(PROMPT); await wait(p, 500); });

  // ---- footage (Reel)
  await record(browser, "create-typing", "light", "/create", async (p) => {
    const box = prompt(p);
    await box.click();
    await box.pressSequentially(PROMPT, { delay: 42 });
    await wait(p, 1200);
  });

  await record(browser, "present-equation", "dark", "/present?slide=3", async (p) => {
    await wait(p, 3200); await p.keyboard.press("PageDown"); await wait(p, 2600);
  }, 800);

  await record(browser, "present-cards", "dark", "/present?slide=2", async (p) => {
    await wait(p, 2800); await p.keyboard.press("PageDown"); await wait(p, 2000); await p.keyboard.press("PageDown"); await wait(p, 2400);
  }, 800);

  await record(browser, "check", "light", "/editor", async (p) => {
    await slide(p, 3); await wait(p, 700);
    await p.getByRole("tab", { name: /^Check/ }).click(); await wait(p, 1800);
    await slide(p, 4); await wait(p, 1200);
    await slide(p, 6); await wait(p, 1400);
  });

  await browser.close();
})();
