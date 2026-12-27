// E2E (run with tsx): a brand-new player's whole first session, driven by real clicks on the canvas, on a desktop
// (landscape) and a phone (portrait): title (guest) -> age -> languages -> make your look -> placement quiz ->
// menu -> town -> adventure chapter 1 stage 1 (new-word cards, a full battle) -> result -> map -> menu -> town.
import { mkdirSync } from "node:fs";
import { assert, launch, startProcess, waitScene } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const CLIENT_PORT = 5195;
const outDir = new URL("../e2e-output/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });

const server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const client = await startProcess("npx", ["vite", "--port", String(CLIENT_PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${server.port}` });
const browser = await launch();
let failed = false;

/** Screen position of the first visible text (in any active scene, inside containers too) equal to / starting with label. */
async function find(page, label, exact = true) {
  return page.evaluate(([label, exact]) => {
    const game = window.__game;
    const rect = game.canvas.getBoundingClientRect();
    const sx = rect.width / game.scale.width, sy = rect.height / game.scale.height;
    const scenes = game.scene.getScenes(true).slice().reverse(); // topmost first
    for (const s of scenes) {
      const all = [];
      const walk = (list) => { for (const o of list) { all.push(o); if (o.list) walk(o.list); } };
      walk(s.children.list);
      // overlays are drawn on top: prefer the deepest match
      // icon-only buttons (pixel icons, 2026-12-03) carry their emoji as the container's name
      const hits = all.filter((o) => (o.type === "Text" && o.visible && o.alpha > 0.5 && (exact ? o.text === label : o.text.startsWith(label))) || (o.type === "Container" && o.visible && o.name === label));
      if (!hits.length) continue;
      const o = hits[hits.length - 1];
      const b = o.getBounds();
      // the town draws its map (and the place signs) with the zoomed main camera, its buttons with a UI camera
      const inWorld = (s.worldObjs ?? []).some((w) => w === o || w === o.parentContainer);
      const cam = s.uiCam && !inWorld ? s.uiCam : s.cameras.main, v = cam.worldView;
      const x = (b.centerX - v.x) * cam.zoom + cam.x, y = (b.centerY - v.y) * cam.zoom + cam.y;
      return { x: rect.left + x * sx, y: rect.top + y * sy };
    }
    return null;
  }, [label, exact]);
}
async function tap(page, label, exact = true) {
  let pos = null;
  for (let i = 0; i < 40 && !pos; i++) { pos = await find(page, label, exact); if (!pos) await page.waitForTimeout(150); }
  if (!pos) {
    await page.screenshot({ path: "/tmp/wm-tapfail.png" }).catch(() => {});
    const scenes = await page.evaluate(() => window.__game.scene.getScenes(true).map((s) => s.scene.key)).catch(() => []);
    throw new Error(`nothing labelled "${label}" on screen (active: ${scenes.join(", ")}; screenshot /tmp/wm-tapfail.png)`);
  }
  await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(250);
}
const active = (page) => page.evaluate(() => window.__game.scene.getScenes(true).map((s) => s.scene.key));

async function journey(tag, viewport) {
  const ctx = await browser.newContext({ locale: "zh-TW", viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const shot = (name) => page.screenshot({ path: `${outDir}/journey-${tag}-${name}.png` });
  await page.goto(`http://localhost:${CLIENT_PORT}/`);
  await waitScene(page, "Title", 60000);
  await page.waitForTimeout(800);
  await shot("1-title");

  // title -> age check (HTML selects) -> languages
  await tap(page, "開始冒險");
  await page.waitForSelector("#wm-age-y");
  await page.selectOption("#wm-age-y", "1995");
  await page.selectOption("#wm-age-m", "6");
  await page.click("#wm-age-ok");
  await waitScene(page, "Language");
  await tap(page, "英文");
  await tap(page, "繼續");

  // make your look
  await waitScene(page, "Avatar");
  // style A is one fixed look: its pickers and "random" are hidden until outfits exist (2026-12-04)
  assert(!(await find(page, "隨機")), `${tag}: the look page hides pickers that would not change style A`);
  await shot("2-avatar");
  await tap(page, "完成");

  // placement quiz: answer every question correctly by clicking the right button
  await waitScene(page, "Placement");
  await tap(page, "開始");
  for (let i = 0; i < 12; i++) {
    const right = await page.evaluate(() => {
      const s = window.__game.scene.getScene("Placement");
      if (!window.__game.scene.isActive("Placement") || !s.q || s.locked) return null;
      return s.q.correctIndex;
    });
    if ((await active(page)).includes("Menu")) break;
    if (right === null) { await page.waitForTimeout(300); continue; }
    // options are drawn as buttons in order; tap the right one by its position in the scene
    const pos = await page.evaluate((idx) => {
      const game = window.__game, s = game.scene.getScene("Placement");
      const conts = s.children.list.filter((o) => o.type === "Container");
      const c = conts[idx];
      const rect = game.canvas.getBoundingClientRect();
      return c ? { x: rect.left + c.x * rect.width / game.scale.width, y: rect.top + c.y * rect.height / game.scale.height } : null;
    }, right);
    await page.mouse.click(pos.x, pos.y);
    await page.waitForTimeout(900);
  }
  // first run: 老墨水's intro on the chapter 1 map (2026-12-04); "look around town first" goes to the town
  await waitScene(page, "Adventure", 20000);
  await page.waitForTimeout(500);
  await shot("2b-intro");
  await tap(page, "先逛逛小鎮");
  assert(true, `${tag}: after the placement quiz 老墨水's intro opens the first monster's map`);
  // the town is the home screen (lobby): no button menu after the first-run steps
  await waitScene(page, "Town", 20000);
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town").me, null, { timeout: 20000 });
  const band = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).bands.en);
  assert(!!band, `${tag}: placement gave a level (${band})`);
  await page.waitForTimeout(800);
  await shot("3-town-lobby");
  assert(true, `${tag}: after the first-run steps the player lands in the town`);

  // lobby HUD (2026-11-30, re-laid out 2026-12-02): the player chip shows the new guest account (level, coins)
  await page.waitForFunction(() => { const c = window.__game.scene.getScene("Town").hudCard; return c && /^Lv/.test(c.level.text) && /^\d+$/.test(c.coins.text); }, null, { timeout: 15000 });
  assert(true, `${tag}: the lobby's player card shows the guest account (coins, level)`);
  // the full menu is one tap away (top right) and has a way back to the town
  await tap(page, "☰");
  await waitScene(page, "Menu", 15000);
  await shot("4-menu");
  assert(true, `${tag}: the menu shortcut opens the menu`);
  await tap(page, "← 返回小鎮");
  await waitScene(page, "Town", 20000);
  assert(true, `${tag}: the menu's back button returns to the town`);
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town").me, null, { timeout: 20000 });

  // adventure: tap the gate's sign in the town -> the character walks there and the gate opens
  const sign = await find(page, "🗺 冒險出口");
  const onScreen = sign && await page.evaluate(({ x, y }) => { const r = window.__game.canvas.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top + 40 && y < r.bottom - 60; }, sign);
  if (onScreen) await page.mouse.click(sign.x, sign.y);
  else await page.evaluate(() => window.__game.scene.getScene("Town").walkToSpot("gate")); // sign off screen: same as tapping it
  await waitScene(page, "Adventure", 40000);
  assert(true, `${tag}: walked to the adventure gate in the town and it opened`);
  await page.waitForTimeout(600);
  await tap(page, "1-1");
  await tap(page, "先練習");
  await waitScene(page, "Practice", 20000);
  await shot("5-card");
  // practice before the fight (小黑 12/24): each group's list, then its drill (answers clicked on the canvas)
  for (let n = 0; n < 120; n++) {
    const phase = await page.evaluate(() => window.__game.scene.isActive("Practice") ? window.__game.scene.getScene("Practice").phase : "gone");
    if (phase === "done" || phase === "gone") break;
    if (phase === "list") { await tap(page, "開始練習"); await page.waitForTimeout(300); continue; }
    const at = await page.evaluate(() => {
      const game = window.__game, s = game.scene.getScene("Practice");
      const label = `${s.answerIndex + 1}. `;
      const all = []; const walk = (l) => { for (const o of l) { all.push(o); if (o.list) walk(o.list); } }; walk(s.children.list);
      const o = all.find((x) => x.type === "Text" && x.text.startsWith(label));
      if (!o) return null;
      const b = o.getBounds(), r = game.canvas.getBoundingClientRect();
      return { x: r.left + b.centerX * r.width / game.scale.width, y: r.top + b.centerY * r.height / game.scale.height };
    });
    if (at) await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(600);
  }
  assert(await page.evaluate(() => window.__game.scene.getScene("Practice").phase === "done"), `${tag}: the stage's practice (word list + drill) was finished`);
  await tap(page, "去打怪！");
  await waitScene(page, "Battle", 20000);
  await page.waitForTimeout(1500);
  await shot("5b-battle");
  for (let n = 0; n < 400; n++) {
    if ((await active(page)).includes("Result")) break;
    const target = await page.evaluate(() => {
      const game = window.__game, s = game.scene.getScene("Battle");
      const q = s.driver?.session?.question;
      if (!game.scene.isActive("Battle") || !q || s.answered || !s.buttons?.length) return null;
      const c = s.buttons[q.correctIndex]?.container;
      if (!c || !c.visible) return null;
      const rect = game.canvas.getBoundingClientRect();
      return { x: rect.left + c.x * rect.width / game.scale.width, y: rect.top + c.y * rect.height / game.scale.height };
    });
    if (target) await page.mouse.click(target.x, target.y);
    await page.waitForTimeout(target ? 400 : 200);
  }
  await waitScene(page, "Result", 30000);
  await page.waitForTimeout(800);
  await shot("6-result");
  // the placement opens the fog tier that fits the level (小黑 12/27): 1-1 at that tier ("1-1@2" ...)
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")));
  const sid = Object.keys(st.adventure?.en ?? {}).find((k) => k.split("@")[0] === "1-1") ?? "1-1";
  const stars = st.adventure?.en?.[sid] ?? 0;
  const tierOk = sid === "1-1" ? st.bands.en === "A1" : Number(sid.split("@")[1]) === Math.min(4, ["A1", "A2", "B1", "B2", "C1", "C2"].indexOf(st.bands.en));
  assert(tierOk, `${tag}: the map opened at the fog tier for level ${st.bands.en} (${sid})`);
  assert(stars >= 1, `${tag}: stage ${sid} cleared with ${stars} star(s)`);
  const acct = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).account);
  await page.waitForTimeout(800);
  const u = await server.context.repo.getUser(acct.userId);
  assert((u.adventure?.en?.[sid] ?? 0) >= 1 && u.coins >= 50, `${tag}: the server kept the clear and paid the first-clear coins (${u.coins})`);

  // back to the map, then home (the town)
  await tap(page, "地圖");
  await waitScene(page, "Adventure");
  await tap(page, "返回");
  await waitScene(page, "Town", 20000);
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town").me, null, { timeout: 20000 });
  await shot("7-town-again");
  assert(true, `${tag}: back in the town after the battle`);
  assert(errors.length === 0, `${tag}: no page errors ${errors.join(" | ")}`);
  await ctx.close();
}

try {
  await journey("desktop", { width: 1280, height: 720 });
  await journey("phone", { width: 390, height: 844 });
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  client.kill();
  await server.close();
}
process.exit(failed ? 1 : 0);
