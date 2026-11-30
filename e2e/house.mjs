// E2E: walking in the house (play-test feedback item 4). Arrow keys move one cell at a time; furniture blocks;
// tapping the floor walks there; stepping onto the door step goes back to town, in front of the house.
// Screenshots: docs/screenshots/fb-house-*.png. Run: npm run build && node e2e/house.mjs
import { assert, launch, startProcess, waitScene } from "./lib.mjs";

const server = await startProcess("npx", ["vite", "preview", "--port", "4316", "--strictPort", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const browser = await launch();
let failed = false;
const at = (page) => page.evaluate(() => { const s = window.__game.scene.getScene("House"); return s.heroAt && { ...s.heroAt }; });
const press = async (page, key, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.down(key); await page.waitForTimeout(60); await page.keyboard.up(key); await page.waitForTimeout(260); } };
try {
  for (const [tag, vp] of [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 2 });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, settings: {}, avatar: null, ageGroup: "adult" })));
    await page.goto("http://localhost:4316/");
    await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 30000 });
    await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("House"); });
    await waitScene(page, "House");
    await page.waitForTimeout(1500); // offline: the profile fetch fails, the hut stays as drawn
    // furnish the hut like a player would have (bed top-left, table in the middle, rug by the door)
    // furnish relative to the door column D (the room picture decides where the door is)
    const D = await page.evaluate(() => window.__game.scene.getScene("House").doorCols()[0]);
    await page.evaluate((D) => {
      const s = window.__game.scene.getScene("House");
      s.house.items = [
        { uid: "a", itemId: "straw_bed", at: { x: 0, y: 0 } },
        { uid: "b", itemId: "plank_table", at: { x: D, y: 2 } },
        { uid: "c", itemId: "woven_rug", at: { x: D - 3, y: 3 } },
        { uid: "d", itemId: "potted_fern", at: { x: 7, y: 5 } },
      ];
      s.heroAt = null; s.draw();
    }, D);
    await page.waitForTimeout(300);
    const start = await at(page);
    assert(start && start.x === D && start.y === 5, `${tag}: hero starts just inside the door (${JSON.stringify(start)}, door column ${D})`);
    await page.screenshot({ path: `docs/screenshots/fb-house-start-${tag}.png` });
    // up 2 -> (3,3); one more is the table (3,2): blocked
    await press(page, "ArrowUp", 2);
    assert(JSON.stringify(await at(page)) === JSON.stringify({ x: D, y: 3 }), `${tag}: arrow keys move one cell per press`);
    await press(page, "ArrowUp");
    assert(JSON.stringify(await at(page)) === JSON.stringify({ x: D, y: 3 }), `${tag}: the table blocks the way`);
    // the rug is walkable
    await press(page, "ArrowLeft", 2);
    assert(JSON.stringify(await at(page)) === JSON.stringify({ x: D - 2, y: 3 }), `${tag}: walk onto the rug`);
    // tap a floor cell behind the table: the hero walks around it
    const tapAt = (c) => page.evaluate((c) => {
      const game = window.__game, s = game.scene.getScene("House"), p = s.cellCenter(c.x, c.y), r = game.canvas.getBoundingClientRect();
      return { x: r.left + p.x * r.width / game.scale.width, y: r.top + p.y * r.height / game.scale.height };
    }, c);
    let p = await tapAt({ x: D, y: 1 });
    await page.mouse.click(p.x, p.y);
    await page.waitForFunction((D) => { const s = window.__game.scene.getScene("House"); return s.heroAt.x === D && s.heroAt.y === 1; }, D, { timeout: 6000 });
    assert(true, `${tag}: tapping the floor walks there around the table`);
    // step out from behind the table so the screenshot shows the hero beside it
    await press(page, "ArrowLeft"); await press(page, "ArrowDown", 2);
    { const n = await at(page); assert(n.x === D - 1 && n.y === 3, `${tag}: next to the table (${JSON.stringify(n)})`); }
    await page.waitForTimeout(400);
    await page.screenshot({ path: `docs/screenshots/fb-house-walk-${tag}.png` });
    // tap the bed (blocked): walks next to it
    p = await tapAt({ x: 0, y: 0 });
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(2500);
    const nb = await at(page);
    assert(Math.abs(nb.x - 0) + Math.abs(nb.y - 1) <= 2 && !(nb.x <= 1 && nb.y <= 1 && nb.y === 0), `${tag}: tapping furniture walks next to it (${JSON.stringify(nb)})`);
    // out of the door: tap the door step
    p = await tapAt({ x: D, y: 6 });
    await page.mouse.click(p.x, p.y);
    await page.waitForFunction(() => window.__game.scene.isActive("Town"), null, { timeout: 8000 });
    const enter = await page.evaluate(() => window.__game.scene.getScene("Town").enterAt);
    assert(enter === "home", `${tag}: the door leads to town, entering at the house (${enter})`);
    // with the dev game server up, the town puts you in front of the house
    const me = await page.waitForFunction(() => { const s = window.__game.scene.getScene("Town"); return s.me ? { x: s.me.p.x, y: s.me.p.y } : null; }, null, { timeout: 6000 }).then((h) => h.jsonValue()).catch(() => null);
    if (me) {
      const home = { x: 20, y: 8 }; // TOWN_ENTRANCES.home on the D town
      assert(me.x === home.x && me.y === home.y, `${tag}: appears in front of the house in town (${JSON.stringify(me)})`);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `docs/screenshots/fb-house-out-${tag}.png` });
    } else console.log(`(${tag}: no game server running - town spawn not checked here)`);
    assert(errors.length === 0, `${tag}: no page errors ${errors.join(" | ")}`);
    await page.close();
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
