// Records real footage of Decko AI 2.0 for the marketing video: CDP screencast frames with timestamps.
const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const [, , base, deckPath, outDir, only] = process.argv;
const W = 1600, H = 900;

const clone = (o) => JSON.parse(JSON.stringify(o));
const source = JSON.parse(fs.readFileSync(deckPath, "utf8"));
function deck({ theme, style = "cinematic", world, ambient, builds = false, mutate }) {
  const d = clone(source);
  d.themeId = theme;
  d.motion = { style, plannedBy: "director", ...(ambient ? { ambient } : {}), ...(world ? { world } : {}) };
  if (!builds) for (const s of d.slides) for (const e of s.elements) delete e.build;
  // Drop the photo slide's image (network) for clean, repeatable footage.
  for (const s of d.slides) s.elements = s.elements.filter((e) => e.type !== "image");
  mutate?.(d);
  return d;
}

async function record(browser, name, d, startPath, act, { warm = 3000 } = {}) {
  if (only && !only.split(",").includes(name)) return;
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await page.evaluate((x) => localStorage.setItem("decko:last-deck:v1", JSON.stringify(x)), d);
  await page.goto(`${base}${startPath}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(warm);
  await page.mouse.move(W - 2, H / 2); // keep the controls hidden
  await page.waitForTimeout(1200);
  const dir = path.join(outDir, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let t0 = null;
  cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
    const ts = metadata.timestamp;
    if (t0 === null) t0 = ts;
    const file = `${String(frames.length).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(dir, file), Buffer.from(data, "base64"));
    frames.push({ t: +(ts - t0).toFixed(4), file });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await act(page);
  await cdp.send("Page.stopScreencast");
  await page.waitForTimeout(300);
  fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames));
  const span = frames.length ? frames[frames.length - 1].t : 0;
  console.log(name, frames.length, "frames", span.toFixed(2), "s", (frames.length / Math.max(span, 0.01)).toFixed(1), "fps");
  await page.close();
}

const wait = (page, ms) => page.waitForTimeout(ms);
const next = async (page, ms) => { await page.keyboard.press("PageDown"); await wait(page, ms); };

(async () => {
  const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });

  await record(browser, "warp", deck({ theme: "midnight-violet", world: "space" }), "/present?slide=1", async (p) => {
    await wait(p, 600); await next(p, 2300); await next(p, 2300); await next(p, 1600);
  }, { warm: 4500 });

  await record(browser, "carousel", deck({ theme: "midnight-violet", world: "orbit" }), "/present?slide=1", async (p) => {
    await wait(p, 500); await next(p, 2600); await next(p, 2600);
  }, { warm: 4500 });

  await record(browser, "mosaic", deck({ theme: "paper-light", world: "path" }), "/present?slide=1", async (p) => {
    await wait(p, 500); await next(p, 2700); await p.keyboard.press("End"); await wait(p, 4200);
  }, { warm: 4500 });

  await record(browser, "morph", deck({ theme: "midnight-violet", style: "cinematic", ambient: "glow" }), "/present?slide=1", async (p) => {
    await wait(p, 500); await next(p, 1500); await next(p, 1500); await next(p, 1500);
  });

  const modelDeck = deck({
    theme: "midnight-violet", style: "smooth", mutate: (d) => {
      const s = d.slides[0];
      const title = s.elements.find((e) => e.morphKey === "title");
      const sub = s.elements.find((e) => e.type === "text" && e.morphKey !== "title");
      Object.assign(title, { content: "Our Restless Planet", x: 7, y: 30, width: 46, height: 24 });
      if (sub) Object.assign(sub, { content: "Plates, magma and 1,350 active volcanoes, explained.", x: 7, y: 58, width: 42, height: 14 });
      s.elements = s.elements.filter((e) => e.type !== "shape" || e.morphKey !== "accent-bar");
      s.elements.push({ id: "globe3d", type: "model", source: { kind: "library", model: "globe" }, x: 52, y: 6, width: 44, height: 88, altText: "A turning globe" });
    }
  });
  await record(browser, "model-present", modelDeck, "/present?slide=1", async (p) => {
    await wait(p, 1500);
    const box = await p.locator("[role=img][aria-label='A turning globe']").boundingBox();
    await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 4 });
    await p.mouse.down();
    for (let i = 1; i <= 24; i++) await p.mouse.move(box.x + box.width * 0.5 + i * 14, box.y + box.height * 0.5 - i * 3, { steps: 1 });
    await p.mouse.up();
    await wait(p, 2200);
  }, { warm: 3500 });

  await record(browser, "model-picker", deck({ theme: "midnight-violet", style: "smooth" }), "/editor", async (p) => {
    await wait(p, 400);
    await p.getByRole("button", { name: "Add 3D model" }).click();
    await wait(p, 2600);
    const tile = p.getByRole("button", { name: "Add Rocket" });
    const b = await tile.boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await wait(p, 700);
    await tile.click();
    await wait(p, 3200);
  }, { warm: 2500 });

  await browser.close();
})();
