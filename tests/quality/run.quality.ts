/**
 * Decko quality benchmark runner (v4 Sprint 17, ADR-041).
 *
 *   npm run bench:quality                       all 108 cases, real Gemini from .env.local
 *   BENCH_LIMIT=10 npm run bench:quality        first 10 cases
 *   BENCH_CATEGORY=hindi,code npm run bench:quality
 *   BENCH_IDS=constraints-01 npm run bench:quality
 *   BENCH_HELDOUT=only|exclude                  held-out cases only / without them
 *   BENCH_GAP_MS=4000                           pause between decks (free-tier rate limits)
 *   AI_PROVIDER=mock npm run bench:quality      dry run, no AI calls
 *   BENCH_PROMPTS=path/to/cases.json            another list of cases (same format)
 *
 * Writes bench/results/<time>/results.json and report.md (git-ignored).
 * Prints only ids and scores; keys are never printed.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import nextEnv from "@next/env";
import { it } from "vitest";
import { GenerationRequest, MAX_SLIDES, MIN_SLIDES } from "@/features/generation/schemas";
import { generateDeck, generateOutline } from "@/lib/ai/orchestrator";
import { AIError } from "@/lib/ai/types";
import { PROMPT_VERSION } from "@/lib/ai/prompts";
import { reportMarkdown, scoreCase, summarize, type BenchCase, type BenchOutcome, type CaseScore } from "@/lib/bench/score";

// Under the test runner Next skips .env.local on purpose; the benchmark needs it (real keys).
try { process.loadEnvFile(join(process.cwd(), ".env.local")); } catch { /* no .env.local: mock or env vars */ }
nextEnv.loadEnvConfig(process.cwd());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function pickCases(all: BenchCase[]): BenchCase[] {
  const ids = process.env.BENCH_IDS?.split(",").map((s) => s.trim()).filter(Boolean);
  const cats = process.env.BENCH_CATEGORY?.split(",").map((s) => s.trim()).filter(Boolean);
  const held = process.env.BENCH_HELDOUT;
  let list = all.filter((c) => (!ids?.length || ids.includes(c.id)) && (!cats?.length || cats.includes(c.category)));
  if (held === "only") list = list.filter((c) => c.heldOut);
  if (held === "exclude") list = list.filter((c) => !c.heldOut);
  const limit = Number(process.env.BENCH_LIMIT);
  return limit > 0 ? list.slice(0, limit) : list;
}

async function runCase(test: BenchCase, timeoutMs: number): Promise<BenchOutcome> {
  const { getProvider } = await import("@/lib/ai/providers");
  const { photosEnabled, findSlidePhotos } = await import("@/lib/photos/unsplash");
  const provider = getProvider();
  const request = GenerationRequest.parse({ topic: test.prompt, ...test.options });
  const started = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      const outline = await generateOutline(provider, request, timeoutMs);
      // Same as the create screen: the approved outline's length becomes the exact count.
      const slideCount = Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, outline.slides.length));
      const deck = await generateDeck(provider, { ...request, lengthMode: "exact", slideCount }, outline, timeoutMs, photosEnabled() ? findSlidePhotos : undefined);
      return { status: "ok", outline, deck, ms: Date.now() - started };
    } catch (error) {
      const code = error instanceof AIError ? error.code : "UNKNOWN";
      if (code === "AI_RATE_LIMITED" && attempt < 4) {
        await sleep(((error as AIError).retryAfterSeconds ?? 30) * 1000 * attempt);
        continue;
      }
      return { status: code === "AI_BLOCKED" ? "blocked" : "failed", code, ms: Date.now() - started };
    }
  }
}

it("quality benchmark", async () => {
  const file = JSON.parse(readFileSync(process.env.BENCH_PROMPTS || join(process.cwd(), "bench/prompts.json"), "utf8")) as { version: string; cases: BenchCase[] };
  const cases = pickCases(file.cases);
  const { getServerEnv } = await import("@/lib/config/server-env");
  const env = getServerEnv();
  const model = env.AI_PROVIDER === "mock" ? "mock" : env.GEMINI_MODEL ?? "default";
  const gap = Number(process.env.BENCH_GAP_MS ?? (env.AI_PROVIDER === "mock" ? 0 : 4000));
  console.log(`[bench] ${cases.length} cases · model ${model} · prompts ${PROMPT_VERSION} · set ${file.version}`);

  const scores: CaseScore[] = [];
  const decks: Record<string, unknown> = {};
  for (const [i, test] of cases.entries()) {
    const outcome = await runCase(test, env.AI_TIMEOUT_MS);
    const score = scoreCase(test, outcome);
    scores.push(score);
    if (outcome.status === "ok") decks[test.id] = { outline: outcome.outline, layouts: outcome.deck.slides.map((s) => s.layoutId), deck: outcome.deck };
    const failed = score.checks.filter((c) => !c.pass).map((c) => c.name);
    console.log(`[bench] ${i + 1}/${cases.length} ${test.id} ${score.status} ${(score.ms / 1000).toFixed(1)}s${failed.length ? ` ✗ ${failed.join(", ")}` : " ✓"}`);
    if (gap && i < cases.length - 1) await sleep(gap);
  }

  const summary = summarize(scores);
  const date = new Date().toISOString();
  const dir = join(process.cwd(), "bench/results", date.replace(/[:.]/g, "-"));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "results.json"), JSON.stringify({ date, model, promptVersion: PROMPT_VERSION, set: file.version, summary, scores, decks }, null, 1));
  const report = reportMarkdown(summary, { model, date: date.slice(0, 10), promptVersion: PROMPT_VERSION });
  writeFileSync(join(dir, "report.md"), report);
  console.log(`\n${report}\n[bench] saved to ${dir}`);
});
