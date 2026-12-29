// A stage's monster in its four frames (idle, attack, hurt, awake) on desktop and phone, for art review:
// npx tsx e2e/monster-shots.mjs <out dir> <stage id> [<stage id> ...]   (a chapter boss: boss:ch2)
import { mkdirSync } from "node:fs";
import { launch, startProcess, waitScene } from "./lib.mjs";

const [OUT, ...STAGES] = process.argv.slice(2);
const client = await startProcess("npx", ["vite", "--port", "5194", "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const browser = await launch();
mkdirSync(OUT, { recursive: true });
for (const [tag, viewport] of [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844 }]]) {
  for (const stageId of STAGES) {
  const page = await browser.newPage({ viewport });
  await page.addInitScript(() => localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, ageGroup: "adult", introDone: true })));
  await page.goto("http://localhost:5194/?time=day");
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 60000 });
  {
    await page.evaluate((stageId) => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Battle", stageId.startsWith("boss:") ? { mode: "boss", chapterId: stageId.slice(5) } : { mode: "stage", stageId }); }, stageId);
    await page.waitForTimeout(300); await waitScene(page, "Battle"); await page.waitForTimeout(2500);
    for (const [f, name] of [[0, "idle"], [1, "attack"], [2, "hurt"], [3, "awake"]]) {
      await page.evaluate((f) => { const s = window.__game.scene.getScene("Battle"); s.time.paused = true; s.oppSprite.setFrame(f); }, f);
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${OUT}/${stageId.replace(":", "-")}-${tag}-${name}.png` });
    }
  }
  await page.close();
  }
}
await browser.close(); client.kill(); process.exit(0);
