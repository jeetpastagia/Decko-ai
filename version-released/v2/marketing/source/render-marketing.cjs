/**
 * Renders the Decko AI 2.0 "Motion" marketing assets into version-released/v2/marketing/:
 * the photos (PNG, 2×) and the Instagram Reel (MP4, 30 fps, H.264). LinkedIn gets the photo only
 * (owner's choice); video.html?format=square still works if a square video is ever needed.
 *
 * The videos show real footage of the app. Record it first with capture.cjs (it needs the
 * app running), then pass the footage folder here:
 *   NODE_PATH=node_modules node version-released/v2/marketing/source/capture.cjs http://localhost:3000 <deck.json> <footage folder>
 *   NODE_PATH=node_modules node version-released/v2/marketing/source/render-marketing.cjs <footage folder>
 *
 * Needs: Playwright (in the project's node_modules) and Python's imageio-ffmpeg
 * (`python -m pip install imageio-ffmpeg`).
 */
const { chromium } = require("@playwright/test");
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const OUT = path.resolve(__dirname, "..");
const fileUrl = (p) => "file:///" + path.resolve(p).replace(/\\/g, "/");
const SRC = fileUrl(__dirname);
const FPS = 30;
const footage = process.argv[2];
const only = process.argv[3]; // optional: "photos" or "videos"

async function ready(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}

function clipIndex() {
  const clips = {};
  for (const name of fs.readdirSync(footage)) {
    const list = path.join(footage, name, "frames.json");
    if (fs.existsSync(list)) clips[name] = JSON.parse(fs.readFileSync(list, "utf8"));
  }
  return clips;
}

async function video(browser, ffmpeg, format, height, file) {
  const page = await browser.newPage({ viewport: { width: 1080, height } });
  await page.addInitScript((clips) => { window.CLIPS = clips; }, clipIndex());
  await page.goto(`${SRC}/video.html?format=${format}&clips=${encodeURIComponent(fileUrl(footage))}`);
  await ready(page);
  const duration = await page.evaluate(() => window.DURATION);
  const enc = spawn(ffmpeg, ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p", "-c:v", "libx264", "-color_range", "tv", "-crf", "18", "-preset", "slow", "-movflags", "+faststart", path.join(OUT, file)], { stdio: ["pipe", "inherit", "inherit"] });
  const frames = Math.round(duration * FPS);
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.render(t), i / FPS);
    const jpg = await page.screenshot({ type: "jpeg", quality: 95 });
    if (!enc.stdin.write(jpg)) await new Promise((r) => enc.stdin.once("drain", r));
  }
  enc.stdin.end();
  await new Promise((resolve, reject) => enc.on("close", (code) => (code === 0 ? resolve() : reject(new Error("ffmpeg failed")))));
  await page.close();
  console.log("saved", file, `(${frames} frames)`);
}

(async () => {
  const browser = await chromium.launch();
  if (only !== "videos") {
    for (const [size, w, h, file] of [["post", 1080, 1350, "decko-ai-v2-instagram-post-1080x1350.png"], ["wide", 1200, 627, "decko-ai-v2-linkedin-post-1200x627.png"]]) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
      await page.goto(`${SRC}/poster.html?size=${size}`);
      await ready(page);
      await page.screenshot({ path: path.join(OUT, file) });
      await page.close();
      console.log("saved", file);
    }
  }
  if (only !== "photos") {
    if (!footage) throw new Error("Pass the footage folder recorded by capture.cjs");
    const ffmpeg = execFileSync("python", ["-c", "import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())"]).toString().trim();
    await video(browser, ffmpeg, "vertical", 1920, "decko-ai-v2-instagram-reel-1080x1920.mp4");
  }
  await browser.close();
})();
