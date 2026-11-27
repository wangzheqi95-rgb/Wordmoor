// E2E: fresh visitor -> language select -> placement (skip) -> offline battle vs monster -> result -> review list.
import { mkdirSync } from "node:fs";
import { assert, clickText, launch, playBattle, sceneTexts, startProcess, waitScene, enterGame } from "./lib.mjs";

const PORT = 4311;
const outDir = new URL("../e2e-output/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });

const server = await startProcess("npx", ["vite", "preview", "--port", String(PORT), "--strictPort", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const browser = await launch();
let failed = false;
try {
  const ctx = await browser.newContext({ locale: "zh-TW", viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${PORT}/`);
  await waitScene(page, "Title");
  assert((await sceneTexts(page)).includes("開始冒險"), "title page first, localised");
  await page.screenshot({ path: `${outDir}/0-title.png` });
  await enterGame(page);
  await waitScene(page, "Language");
  let texts = await sceneTexts(page);
  assert(texts.includes("字原鎮"), "title shown in Traditional Chinese (locale zh-TW)");
  assert(texts.includes("選擇你的語言"), "native-language prompt localised");
  await page.screenshot({ path: `${outDir}/1-language.png` });

  // Real mouse clicks: switch UI to Japanese and back, pick English, continue, start placement.
  await clickText(page, "日本語");
  texts = await sceneTexts(page);
  assert(texts.includes("ワードムーア"), "UI switches to Japanese (real click)");
  await clickText(page, "繁體中文");
  await clickText(page, "英文");
  await clickText(page, "繼續");
  await waitScene(page, "Avatar");
  assert((await sceneTexts(page)).includes("打造你的角色"), "make-your-look page after languages");
  await clickText(page, "完成");
  await waitScene(page, "Placement");
  const look = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).avatar);
  assert(look && look.hair && look.colors, "look saved");
  await clickText(page, "開始");
  texts = await sceneTexts(page);
  assert(texts.some((t) => t.startsWith("第 1/8 題")), "placement question 1 shown");
  // answer all placement questions with option 0
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => {
      const s = window.__game.scene.getScene("Placement");
      s.choose(0, s.children.list.length ? [0, 1, 2, 3].map(() => ({ setTint() {} })) : []);
    });
    await page.waitForTimeout(800);
  }
  await waitScene(page, "Menu", 10000);
  const band = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).bands.en);
  assert(["A1", "A2", "B1"].includes(band), `placement stored a CEFR band (${band})`);
  await page.screenshot({ path: `${outDir}/2-menu.png` });

  await page.evaluate(() => window.__game.scene.getScene("Menu").scene.start("Battle", { mode: "ai" }));
  await waitScene(page, "Battle");
  await page.waitForFunction(() => window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/3-battle.png` });
  texts = await sceneTexts(page);
  assert(texts.some((t) => t.startsWith("第 1/10 回合")), "battle round 1 shown");
  assert(texts.filter((t) => /^[1-4]\. /.test(t)).length === 4, "four answer options shown");
  await page.keyboard.press("2");
  const chosen = await page.evaluate(() => window.__game.scene.getScene("Battle").chosen);
  assert(chosen === 1, "keyboard key 2 answers with option 2 (real input)");
  await playBattle(page, "random");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/4-result.png` });
  texts = await sceneTexts(page);
  assert(texts.some((t) => ["勝利！", "落敗…", "平手"].includes(t)), "result screen shows an outcome");
  assert(texts.includes("離線練習：不會獲得金幣與積分"), "offline battle marked as practice");
  const review = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).review.en ?? []);
  console.log(`  info - review list has ${review.length} item(s)`);
  await page.evaluate(() => window.__game.scene.getScene("Result").scene.start("Review"));
  await waitScene(page, "Review");
  await page.screenshot({ path: `${outDir}/5-review.png` });
  if (review.length > 0) {
    await clickText(page, "練習這些單字");
    await page.waitForFunction(() => window.__game.scene.isActive("Battle") && window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 10000 });
    const lemma = await page.evaluate(() => window.__game.scene.getScene("Battle").lemma.text);
    const reviewLemmas = review.map((r) => r.entryId.split(":")[1]);
    assert(reviewLemmas.includes(lemma), `review drill asks a review-list word first (${lemma})`);
    await page.evaluate(() => window.__game.scene.getScene("Battle").scene.start("Review"));
    await waitScene(page, "Review");
  }
  // tile spelling (design doc §4.7): solve the first word through the scene's own pick()
  await page.evaluate(() => window.__game.scene.getScene("Review").scene.start("Spell"));
  await page.waitForFunction(() => window.__game.scene.isActive("Spell") && !!window.__game.scene.getScene("Spell").puzzle, null, { timeout: 10000 });
  const spelled = await page.evaluate(async () => {
    const s = window.__game.scene.getScene("Spell"); const p = s.puzzle; const used = new Set();
    for (const ch of p.answer) { const i = p.tiles.findIndex((x, j) => x === ch && !used.has(j)); used.add(i); s.pick(i); }
    return s.solved;
  });
  assert(spelled === 1, "tile spelling: building the word from tiles counts as solved");
  await page.screenshot({ path: `${outDir}/5b-spell.png` });
  await page.evaluate(() => window.__game.scene.getScene("Spell").scene.start("House"));
  await waitScene(page, "House");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/6-room.png` });

  // PWA: service worker precaches the game; with the network cut, a reload still boots into the menu.
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.ready.then(() => true), null, { timeout: 15000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // first controlled load
  await enterGame(page, 20000);
  await waitScene(page, "Menu", 20000);
  await ctx.setOffline(true);
  await page.reload();
  await enterGame(page, 20000);
  await waitScene(page, "Menu", 20000);
  assert(true, "game boots from the service-worker cache while offline");
  await page.evaluate(() => window.__game.scene.getScene("Menu").scene.start("Battle", { mode: "ai" }));
  await page.waitForFunction(() => window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 10000 });
  assert(true, "offline battle starts with the network disconnected");
  await ctx.setOffline(false);

  // Portrait / mobile layout smoke test
  const mobile = await browser.newContext({ locale: "es-ES", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await mobile.newPage();
  mp.on("pageerror", (e) => errors.push(String(e)));
  await mp.goto(`http://localhost:${PORT}/`);
  await enterGame(mp);
  await waitScene(mp, "Language");
  const w = await mp.evaluate(() => [window.__game.scale.width, window.__game.scale.height]);
  assert(w[0] === 540 && w[1] === Math.round(Math.min(1200, Math.max(960, 540 * 844 / 390))), `portrait virtual resolution follows the phone aspect (${w.join("x")})`);
  assert((await sceneTexts(mp)).includes("Elige tu idioma"), "Spanish UI on es-ES phone");
  await mp.screenshot({ path: `${outDir}/7-mobile-language.png` });

  assert(errors.length === 0, `no page errors (${errors.join(" | ")})`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
