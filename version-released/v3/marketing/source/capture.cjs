// Records real stills and footage of Decko AI 3.0 for the launch photos and the Reel.
//   NODE_PATH=node_modules node version-released/v3/marketing/source/capture.cjs http://localhost:3123 <out folder> [names]
// Stills go to <out>/shots/*.png, footage to <out>/<clip>/ (JPEG frames + frames.json, CDP screencast).
// The deck is Decko's own Quarterly Report sample plus a chart and a timeline slide (showcase-deck.json).
const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const [, , base, outDir, only] = process.argv;
const W = 1600, H = 900;
const deck = JSON.parse(fs.readFileSync(path.join(__dirname, "showcase-deck.json"), "utf8"));
const want = (name) => !only || only.split(",").includes(name);
const wait = (page, ms) => page.waitForTimeout(ms);

async function open(browser, { theme = "light", motion = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await ctx.addInitScript(([d, t, m]) => {
    localStorage.setItem("decko:last-deck:v1", d);
    localStorage.setItem("decko:appearance:v1", t);
    if (!m) localStorage.setItem("decko:ui-motion:v1", "reduced");
  }, [JSON.stringify(deck), theme, motion]);
  return { ctx, page: await ctx.newPage() };
}

async function still(browser, name, theme, url, act) {
  if (!want(name)) return;
  const { ctx, page } = await open(browser, { theme });
  await page.goto(base + url, { waitUntil: "networkidle" });
  await wait(page, 900);
  if (act) await act(page);
  await page.mouse.move(W - 4, 4);
  await wait(page, 500);
  fs.mkdirSync(path.join(outDir, "shots"), { recursive: true });
  await page.screenshot({ path: path.join(outDir, "shots", `${name}.png`) });
  console.log("still", name);
  await ctx.close();
}

async function record(browser, name, theme, url, act, warm = 1500) {
  if (!want(name)) return;
  const { ctx, page } = await open(browser, { theme });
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

async function samplePptx() {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = "Community Garden Report";
  pptx.addSlide().addText("Community Garden Report", { x: 0.5, y: 0.5, w: 12, h: 1, fontSize: 40 });
  const list = pptx.addSlide();
  list.addText("What we did this year", { x: 0.5, y: 0.3, w: 12, h: 1 });
  list.addText(["Built 24 new raised beds", "Ran 12 weekend workshops", "Shared 900 kg of produce", "Welcomed 60 new volunteers"].map((text) => ({ text, options: { bullet: true, breakLine: true } })), { x: 0.5, y: 1.5, w: 12, h: 5 });
  list.addNotes("Thank the volunteers first.");
  const chart = pptx.addSlide();
  chart.addText("Volunteers per season", { x: 0.5, y: 0.3, w: 12, h: 1 });
  chart.addChart(pptx.ChartType.bar, [{ name: "Volunteers", labels: ["Spring", "Summer", "Autumn"], values: [38, 61, 47] }], { x: 0.5, y: 1.4, w: 12, h: 5, barDir: "col" });
  return Buffer.from(await pptx.write({ outputType: "arraybuffer" }));
}

(async () => {
  const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });

  // ---- stills (photos)
  await still(browser, "home-dark", "dark", "/");
  await still(browser, "editor-chart", "light", "/editor", async (p) => { await slide(p, 3); await wait(p, 800); });
  await still(browser, "editor-copilot", "light", "/editor", async (p) => {
    await slide(p, 3);
    await p.getByRole("button", { name: "AI assist" }).click();
    await wait(p, 600);
    await p.getByLabel("What should change?").fill("Make slide 3 more persuasive for investors, half the text");
    await wait(p, 400);
  });
  await still(browser, "editor-check", "dark", "/editor", async (p) => {
    await slide(p, 5);
    await p.getByRole("tab", { name: /^Check/ }).click();
    await wait(p, 800);
  });
  await still(browser, "templates", "light", "/templates");
  await still(browser, "presenter", "dark", "/present/notes", async (p) => { await p.keyboard.press("ArrowRight"); await p.keyboard.press("ArrowRight"); await wait(p, 1200); });
  await still(browser, "research", "light", "/create", async (p) => {
    await p.getByRole("textbox", { name: /WHAT IS YOUR PRESENTATION ABOUT/i }).fill("Solar energy for schools: costs, savings and how to start");
    await p.getByRole("checkbox", { name: /Research the web/ }).check();
    await wait(p, 500);
  });
  await still(browser, "settings-dark", "dark", "/settings");

  // ---- footage (Reel)
  await record(browser, "present-chart", "dark", "/present?slide=3", async (p) => {
    await wait(p, 2600); await p.keyboard.press("PageDown"); await wait(p, 2200); await p.keyboard.press("PageDown"); await wait(p, 2400);
  }, 3500);

  await record(browser, "copilot", "light", "/editor", async (p) => {
    await slide(p, 3); await wait(p, 500);
    await p.getByRole("button", { name: "AI assist" }).click(); await wait(p, 900);
    const box = p.getByLabel("What should change?");
    await box.click();
    await box.pressSequentially("Make this slide more persuasive for investors", { delay: 45 });
    await wait(p, 700);
    await p.getByLabel("Translate the deck").selectOption("Hindi"); await wait(p, 1600);
  });

  await record(browser, "redesign", "light", "/redesign", async (p) => {
    await wait(p, 600);
    await p.getByLabel("PowerPoint file").setInputFiles({ name: "garden-report.pptx", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", buffer: await samplePptx() });
    await wait(p, 2200);
    await p.getByLabel("3D WORLD").selectOption("orbit"); await wait(p, 800);
    await p.mouse.wheel(0, 400); await wait(p, 1400);
  });

  await record(browser, "dark-mode", "light", "/settings", async (p) => {
    await wait(p, 700);
    await p.getByRole("radiogroup", { name: "Appearance" }).getByRole("radio", { name: /^Dark/ }).click(); await wait(p, 1300);
    await p.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Home" }).click(); await wait(p, 2300);
  });

  await browser.close();
})();
