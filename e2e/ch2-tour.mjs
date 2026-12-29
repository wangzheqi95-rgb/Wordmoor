// Chapter 2 from start to end (chapter 1 already beaten), numbered screenshots for review (desktop 1280x720, phone 390x844):
// town -> map -> every stage card, practice and battle -> one lost battle -> the boss's three phases -> chapter ending
// (fog lifts, 老墨水) -> next fog tier -> chapter 3 coming soon -> back in town -> the school bell set out in the house.
// Run: npx tsx e2e/ch2-tour.mjs [out dir]   (default e2e-output/ch2-full)
import { mkdirSync } from "node:fs";
import { assert, launch, startProcess, waitScene } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const OUT = process.argv[2] ?? new URL("../e2e-output/ch2-full/", import.meta.url).pathname;
const PORT = 5198;
const game = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const client = await startProcess("npx", ["vite", "--port", String(PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${game.port}` });
const browser = await launch();
let failed = false;

async function tour(tag, viewport) {
  const dir = `${OUT}/${tag}`;
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ locale: "zh-TW", viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  let n = 0;
  const shot = async (name) => { n++; await page.screenshot({ path: `${dir}/${String(n).padStart(2, "0")}-${name}.png` }); };
  const scene = (k) => `window.__game.scene.getScene("${k}")`;
  const wait = (ms) => page.waitForTimeout(ms);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const ch1 = { "1-1": 3, "1-2": 3, "1-3": 3, "1-4": 3, "1-5": 3, "1-6": 3, "ch1-boss": 3 };
    localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, avatar: null, ageGroup: "adult", introDone: true, adventure: { en: ch1 } }));
  });
  await page.goto(`http://localhost:${PORT}/?time=day`);
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 60000 });
  await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Town", {}); });
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town")?.me, null, { timeout: 30000 });
  await wait(1500);
  await shot("town");
  // chapter 1 is behind this player: tell the server too (it checks every clear against the earlier ones)
  const uid = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).account.userId);
  { const u = await game.context.repo.getUser(uid); u.adventure = { en: { "1-1": 3, "1-2": 3, "1-3": 3, "1-4": 3, "1-5": 3, "1-6": 3, "ch1-boss": 3 } }; await game.context.repo.saveUser(u); }

  await page.evaluate(() => window.__game.scene.getScene("Town").scene.start("Adventure", { chapterId: "ch2" }));
  await waitScene(page, "Adventure");
  await wait(900);
  await shot("map-light-fog");

  /** Answer the battle: right answers (dodging every attack), or wrong ones; shots at round 3 and as it ends. */
  async function battle(name, right = true) {
    await waitScene(page, "Battle", 30000);
    await wait(1800);
    let midShot = false;
    const phases = new Set();
    for (let k = 0; k < 600; k++) {
      const st = await page.evaluate(([right]) => {
        const g = window.__game, s = g.scene.getScene("Battle");
        if (!g.scene.isActive("Battle")) return { gone: true };
        if (s.qte && !s.qte.done && g.loop.now) { if (right) s.tryDodge(); }
        const q = s.driver?.session?.question, round = s.round;
        const phase = /(\d)/.exec(s.bossText?.text ?? "")?.[1];
        if (q && !s.answered && s.buttons?.length && s.buttons[0].container.visible) {
          s.choose(right ? q.correctIndex : (q.correctIndex + 1) % 4);
          return { round, phase, answered: true };
        }
        return { round, phase };
      }, [right]);
      if (st.gone) break;
      if (st.phase && !phases.has(st.phase)) { phases.add(st.phase); await wait(700); await shot(`${name}-boss-phase${st.phase}`); }
      if (!midShot && st.round >= 3) { midShot = true; await wait(500); await shot(`${name}-battle`); }
      const over = await page.evaluate(() => !!window.__game.scene.getScene("Battle").ended).catch(() => false);
      if (over) break;
      await wait(st.answered ? 350 : 120);
    }
    // the monster wakes up (win) or the hero falls (loss), then the result
    await page.waitForFunction(() => !window.__game.scene.isActive("Battle") || window.__game.scene.getScene("Battle").ended, null, { timeout: 20000 });
    await wait(1000);
    if (await page.evaluate(() => window.__game.scene.isActive("Battle"))) await shot(`${name}-${right ? "awake" : "lost"}`);
    await waitScene(page, "Result", 30000);
    await wait(900);
    await shot(`${name}-result`);
  }

  // practice (required the first time: the ★ words), then the fight
  async function practice(name) {
    await waitScene(page, "Practice", 20000);
    await wait(600);
    await shot(`${name}-practice-list`);
    await page.evaluate((s) => { const p = eval(s); p.drill(p.nextRound()); }, scene("Practice"));
    let asked = 0;
    for (let k = 0; k < 80; k++) {
      const ph = await page.evaluate((s) => eval(s).phase, scene("Practice"));
      if (ph === "done") break;
      if (ph === "drill") {
        if (asked === 0) { await wait(300); await shot(`${name}-practice-drill`); }
        await page.evaluate((s) => { const p = eval(s); if (p.answerIndex >= 0) p.answer(p.answerIndex); }, scene("Practice"));
        asked++;
      }
      await wait(700);
    }
    await wait(400);
    await shot(`${name}-practice-done`);
    console.log(`  ${tag} ${name}: practice asked ${asked}`);
    await page.evaluate((s) => eval(s).fight(), scene("Practice"));
  }

  const back = async () => { await page.evaluate(() => window.__game.scene.getScene("Result").scene.start("Adventure", { chapterId: "ch2", tier: 0 })); await waitScene(page, "Adventure"); await wait(700); };

  for (let i = 0; i < 6; i++) {
    const id = `2-${i + 1}`;
    await page.evaluate(([s, i]) => eval(s).openStage(i), [scene("Adventure"), i]);
    await wait(500);
    await shot(`${id}-card`);
    await page.evaluate(([s, i]) => eval(s).startStage(i), [scene("Adventure"), i]);
    const act = await page.evaluate(() => window.__game.scene.getScenes(true).map((s) => s.scene.key));
    if (act.includes("Practice") || (await page.waitForFunction(() => window.__game.scene.isActive("Practice") || window.__game.scene.isActive("Battle"), null, { timeout: 20000 }).then(() => page.evaluate(() => window.__game.scene.isActive("Practice"))))) await practice(id);
    if (i === 0) {
      // lose 2-1 once first (the loss screen), then win it
      await battle(`${id}-lose`, false);
      await page.evaluate(() => window.__game.scene.getScene("Result").scene.start("Battle", { mode: "stage", stageId: "2-1" }));
    }
    await battle(id, true);
    const stars = await page.evaluate((id) => JSON.parse(localStorage.getItem("wordmoor.state.v1")).adventure?.en?.[id] ?? 0, id);
    assert(stars >= 1, `${tag}: ${id} cleared (${stars} stars)`);
    await back();
    if (i === 0) { await page.evaluate(([s]) => eval(s).openStage(0), [scene("Adventure")]); await wait(500); await shot(`${id}-card-after-win`); await page.evaluate((s) => eval(s).closeOverlay(), scene("Adventure")); }
  }
  await shot("map-before-boss");
  await page.evaluate((s) => eval(s).openBoss(), scene("Adventure"));
  await wait(500);
  await shot("boss-card");
  await page.evaluate(() => window.__game.scene.getScene("Adventure").scene.start("Battle", { mode: "boss", chapterId: "ch2" }));
  await battle("boss", true);
  const boss = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).adventure?.en?.["ch2-boss"] ?? 0);
  assert(boss >= 1, `${tag}: the boss 鐘樓守衛 beaten`);
  // the result's map button: the chapter ending plays on the map
  await page.keyboard.press("Enter");
  await waitScene(page, "Adventure");
  await wait(700);
  await shot("ending-fog-lifts");
  await wait(1400);
  await shot("ending-oldink");
  const lines = await page.evaluate(() => { const out = []; const w = (l) => l.forEach((o) => { if (o.type === "Text" && o.visible) out.push(o.text); if (o.list) w(o.list); }); w(window.__game.scene.getScene("Adventure").children.list); return out.join(" | "); });
  assert(/學校的鐘/.test(lines) && /濃霧/.test(lines), `${tag}: 老墨水 names the furniture and the next fog tier`);
  await page.keyboard.press("Enter");
  await wait(1000);
  await shot("map-thick-fog");
  await page.evaluate(() => window.__game.scene.getScene("Adventure").scene.restart({ chapterId: "ch3" }));
  await wait(900);
  await shot("chapter3-coming-soon");
  await page.evaluate(() => window.__game.scene.getScene("Adventure").scene.start("Town", {}));
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town")?.me, null, { timeout: 30000 });
  await wait(1500);
  await shot("town-after");
  // the boss's furniture (學校的鐘) waits in the house: set it out on the floor
  await page.evaluate(() => window.__game.scene.getScene("Town").scene.start("House"));
  await waitScene(page, "House", 20000);
  await page.waitForFunction(() => window.__game.scene.getScene("House").house.items.some((i) => i.itemId === "school_bell"), null, { timeout: 20000 });
  await page.evaluate(() => { const s = window.__game.scene.getScene("House"); s.edit = true; s.draw(); });
  await wait(800);
  await shot("house-bell-in-box");
  const placed = await page.evaluate(async () => {
    const s = window.__game.scene.getScene("House"), it = s.house.items.find((i) => i.itemId === "school_bell");
    for (const [x, y] of [[2, 2], [3, 2], [1, 3], [4, 3], [2, 4], [5, 2], [1, 1]]) {
      await s.apply(it.uid, { x, y });
      if (s.house.items.find((i) => i.uid === it.uid)?.at) return true;
    }
    return false;
  });
  assert(placed, `${tag}: 學校的鐘 set out in the house`);
  await page.evaluate(() => { const s = window.__game.scene.getScene("House"); s.edit = false; s.draw(); });
  await wait(800);
  await shot("house-bell-placed");
  assert(errors.length === 0, `${tag}: no page errors ${errors.join(" | ")}`);
  await ctx.close();
}

try {
  for (const [tag, vp] of [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844 }]]) {
    if (process.env.ONLY && process.env.ONLY !== tag) continue;
    await tour(tag, vp);
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  client.kill();
  await game.close();
}
process.exit(failed ? 1 : 0);
