// A chapter map at fog tiers 0, 2 and 4 (desktop + phone) for art review: npx tsx e2e/map-shots.mjs <chapter> <out dir>
// Opens the chapter with the dev-only ?preview=<chapter> even while it is still "coming soon".
import { mkdirSync } from "node:fs";
import { launch, startProcess, waitScene } from "./lib.mjs";

const CH = process.argv[2] ?? "ch2", OUT = process.argv[3] ?? new URL(`../e2e-output/map-${CH}/`, import.meta.url).pathname;
const PORT = 5195;
const client = await startProcess("npx", ["vite", "--port", String(PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const browser = await launch();
mkdirSync(OUT, { recursive: true });
for (const [tag, viewport] of [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ locale: "zh-TW", viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  // C1 opens every fog tier from the start; the previous chapter's boss is beaten so this one is open
  await page.addInitScript((ch) => localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "C1" }, review: {}, account: null, avatar: null, ageGroup: "adult", introDone: true, adventure: { en: { [`ch${Number(ch.slice(2)) - 1}-boss`]: 1 } } })), CH);
  await page.goto(`http://localhost:${PORT}/?time=day&preview=${CH}`);
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 60000 });
  for (const tier of [0, 2, 4]) {
    await page.evaluate(([ch, tier]) => { const g = window.__game; if (g.scene.isActive("Adventure")) g.scene.getScene("Adventure").scene.restart({ chapterId: ch, tier }); else { for (const s of g.scene.getScenes(true)) s.scene.stop(); g.scene.start("Adventure", { chapterId: ch, tier }); } }, [CH, tier]);
    await page.waitForTimeout(500); await waitScene(page, "Adventure"); await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${tag}-tier${tier}.png` });
  }
  await ctx.close();
}
await browser.close(); client.kill(); process.exit(0);
