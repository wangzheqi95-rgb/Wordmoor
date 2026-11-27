// E2E: accessibility. A whole battle played with the keyboard only (1-4 answers, Enter leaves the result screen),
// the single-player answer-time setting (x2) and reduced motion (no hit blinking). Run: npm run build && node e2e/a11y.mjs
import { assert, launch, startProcess, waitScene } from "./lib.mjs";

const server = await startProcess("npx", ["vite", "preview", "--port", "4317", "--strictPort", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const browser = await launch();
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(() => localStorage.setItem("wordmoor.state.v1", JSON.stringify({
    native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, avatar: null, ageGroup: "adult",
    settings: { timeScale: 2, reduceMotion: true },
  })));
  await page.goto("http://localhost:4317/");
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 30000 });
  await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Battle", { mode: "ai" }); });
  await waitScene(page, "Battle");
  await page.waitForFunction(() => window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 15000 });
  const limit = await page.evaluate(() => window.__game.scene.getScene("Battle").driver.session.roundCfg.roundTimeMs);
  assert(limit === 14000, `answer time doubled in solo play (${limit} ms for a 7-second question)`);

  let keys = 0, blinks = 0;
  for (let n = 0; n < 400; n++) {
    if (await page.evaluate(() => window.__game.scene.isActive("Result"))) break;
    const [right, blink] = await page.evaluate(() => {
      const s = window.__game.scene.getScene("Battle");
      const q = s.driver?.session?.question;
      // the hit blink is an alpha tween that repeats; reduced motion must never start one
      const blink = s.tweens.getTweens().some((tw) => tw.data?.some((d) => d.key === "alpha") && tw.data?.some((d) => d.repeat >= 2));
      return [q && !s.answered ? q.correctIndex : null, blink];
    });
    if (blink) blinks++;
    if (right !== null) { await page.keyboard.press(String(right + 1)); keys++; }
    await page.waitForTimeout(right !== null ? 300 : 200);
  }
  await waitScene(page, "Result", 30000);
  assert(keys >= 3, `whole battle answered from the keyboard (${keys} key presses)`);
  assert(blinks === 0, "reduced motion: no hit blinking during the battle");
  await page.keyboard.press("Enter");
  await waitScene(page, "Menu");
  assert(true, "Enter on the result screen goes back to the menu");
  assert(errors.length === 0, `no page errors ${errors.join(" | ")}`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
