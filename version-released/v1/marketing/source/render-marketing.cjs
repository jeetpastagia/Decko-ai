/**
 * Renders the Decko AI 1.0 marketing assets into releases/v1/marketing/:
 * the poster PNGs and the promo videos (MP4, 30 fps, H.264).
 *
 * Needs: Playwright (in the project's node_modules) and Python's imageio-ffmpeg
 * (`python -m pip install imageio-ffmpeg`).
 * Run from the project folder:
 *   NODE_PATH=node_modules node releases/v1/marketing/source/render-marketing.cjs
 */
const { chromium } = require("@playwright/test");
const { execFileSync, spawn } = require("node:child_process");
const path = require("node:path");

const OUT = path.resolve(__dirname, "..");
const SRC = "file:///" + __dirname.replace(/\\/g, "/");
const FPS = 30;

async function ready(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}

async function video(browser, ffmpeg, format, height, file) {
  const page = await browser.newPage({ viewport: { width: 1080, height } });
  await page.goto(`${SRC}/video.html?format=${format}`);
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
  const ffmpeg = execFileSync("python", ["-c", "import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())"]).toString().trim();
  const browser = await chromium.launch();
  for (const [size, w, h, file] of [["post", 1080, 1350, "decko-ai-v1-post-1080x1350.png"], ["wide", 1200, 627, "decko-ai-v1-linkedin-1200x627.png"]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(`${SRC}/poster.html?size=${size}`);
    await ready(page);
    await page.screenshot({ path: path.join(OUT, file) });
    await page.close();
    console.log("saved", file);
  }
  await video(browser, ffmpeg, "square", 1080, "decko-ai-v1-video-square-1080x1080.mp4");
  await video(browser, ffmpeg, "vertical", 1920, "decko-ai-v1-video-reel-1080x1920.mp4");
  await browser.close();
})();
