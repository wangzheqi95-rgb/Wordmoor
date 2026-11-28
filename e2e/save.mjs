// E2E: the local save survives damage. A broken main save falls back to the backup copy (and is set aside, not lost);
// a save with a few bad fields keeps the good parts; every save carries a version and leaves a backup.
// Run: npm run build && node e2e/save.mjs
import { assert, launch, startProcess } from "./lib.mjs";

const server = await startProcess("npx", ["vite", "preview", "--port", "4316", "--strictPort", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const browser = await launch();
let failed = false;
const KEY = "wordmoor.state.v1";
const good = { native: "zh-Hant", learning: "en", bands: { en: "A2" }, review: {}, account: null, settings: {}, avatar: null, ageGroup: "adult", adventure: { en: { "1-1": 3, "1-2": 2 } } };

async function boot(init) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: "block" });
  await ctx.addInitScript(([k, init]) => { if (!sessionStorage.getItem("seeded")) { localStorage.clear(); for (const [kk, v] of Object.entries(init)) localStorage.setItem(k + kk, v); sessionStorage.setItem("seeded", "1"); } }, [KEY, init]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("http://localhost:4316/");
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 30000 });
  return { ctx, page, errors };
}
const read = (page, suffix = "") => page.evaluate((k) => localStorage.getItem(k), KEY + suffix);

try {
  // 1. main save is garbage, backup is good -> backup restored, the broken copy kept aside, menu says so
  {
    const { ctx, page, errors } = await boot({ "": "{\"native\":\"zh-Hant\",\"learn", ".bak": JSON.stringify(good) });
    const st = await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Menu"); return true; });
    await page.waitForTimeout(800);
    const texts = await page.evaluate(() => window.__game.scene.getScene("Menu").children.list.filter((o) => o.type === "Text").map((o) => o.text));
    assert(st && texts.includes("這台裝置上的存檔讀不出來，已改用上一份備份。"), "broken save: backup restored and the player is told");
    assert((await read(page, ".broken"))?.startsWith("{\"native\""), "the unreadable save is kept aside, not deleted");
    const adv = await page.evaluate(() => { const s = window.__game.scene.getScene("Menu"); return true; });
    await page.evaluate(() => window.__game.scene.getScene("Menu").scene.start("Adventure", { chapterId: "ch1" }));
    await page.waitForTimeout(600);
    const saved = JSON.parse(await read(page));
    assert(adv && saved.v === 2 && saved.adventure.en["1-1"] === 3 && saved.learning === "en", "progress from the backup is back (adventure stars, language) and saved as version 2");
    assert(errors.length === 0, `no page errors ${errors.join(" | ")}`);
    await ctx.close();
  }
  // 2. a v1 save (no version) with some bad fields: the bad parts are dropped, the rest kept
  {
    const dirty = { ...good, bands: { en: "Z9", ja: "A1" }, adventure: { en: { "1-1": 3, "1-2": 99, "1-3": "x" }, xx: {} }, review: { en: [{ entryId: "en:water:noun", box: 1, dueAt: 0, lapses: 0, lastSeenAt: 0 }, { nope: 1 }] }, settings: { timeScale: 7 } };
    const { ctx, page, errors } = await boot({ "": JSON.stringify(dirty) });
    await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Settings"); });
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__game.scene.getScene("Settings").scene.start("Menu"));
    await page.waitForTimeout(400);
    const st = await page.evaluate(() => { const s = window.__game.scene.getScene("Menu"); return s ? true : false; });
    // force a save and read it back
    await page.evaluate(() => window.__game.scene.getScene("Menu").scene.start("Adventure", { chapterId: "ch1" }));
    await page.waitForTimeout(500);
    const saved = JSON.parse(await read(page));
    assert(st && saved.v === 2, "old save (no version) loads and is saved as version 2");
    assert(JSON.stringify(saved.adventure) === JSON.stringify({ en: { "1-1": 3 } }), `bad adventure entries dropped, good kept (${JSON.stringify(saved.adventure)})`);
    assert(saved.review.en.length === 1 && saved.bands.ja === "A1" && !saved.bands.en && saved.settings.timeScale === 1, "bad review item, bad level and bad setting repaired");
    assert(!!(await read(page, ".bak")), "saving leaves a backup copy");
    assert(errors.length === 0, `no page errors ${errors.join(" | ")}`);
    await ctx.close();
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
