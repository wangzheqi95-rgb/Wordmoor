// E2E: missed words come back. Words in the review list that are due show up as "Today's review (n)" on the menu;
// it starts a review battle that asks those words; the result screen records learned words (menu count).
// Run: npm run build && node e2e/review.mjs
import { assert, launch, startProcess, waitScene } from "./lib.mjs";

const server = await startProcess("npx", ["vite", "preview", "--port", "4315", "--strictPort", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const browser = await launch();
let failed = false;
const due = ["en:water:noun", "en:apple:noun", "en:dog:noun"];
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript((due) => { if (sessionStorage.getItem("seeded")) return; sessionStorage.setItem("seeded", "1"); localStorage.setItem("wordmoor.state.v1", JSON.stringify({
    native: "zh-Hant", learning: "en", bands: { en: "A1" }, account: null, avatar: null, ageGroup: "adult", settings: {},
    review: { en: due.map((entryId) => ({ entryId, dueAt: 0, lapses: 1, lastSeenAt: 0, s: 2, d: 5, reps: 2, st: 2, lr: 0, sd: 1, day: 0 })) },
  })); }, due);
  await page.goto("http://localhost:4315/");
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 30000 });
  await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Menu"); });
  await waitScene(page, "Menu");
  await page.waitForTimeout(500);
  const texts = await page.evaluate(() => window.__game.scene.getScene("Menu").children.list.flatMap((o) => (o.list ?? [o])).filter((o) => o.type === "Text").map((o) => o.text));
  assert(texts.includes("今日複習（3）"), "menu shows today's review with 3 due words");
  assert(texts.some((x) => x.includes("已學 0 字")), "menu shows the learned-words count");
  // start it like a player: click the button
  const pos = await page.evaluate(() => {
    const game = window.__game, s = game.scene.getScene("Menu");
    const c = s.children.list.find((o) => o.type === "Container" && o.list.some((x) => x.type === "Text" && x.text === "今日複習（3）"));
    const r = game.canvas.getBoundingClientRect();
    return { x: r.left + c.x * r.width / game.scale.width, y: r.top + c.y * r.height / game.scale.height };
  });
  await page.mouse.click(pos.x, pos.y);
  await waitScene(page, "Battle");
  const asked = new Set();
  for (let n = 0; n < 400; n++) {
    if (await page.evaluate(() => window.__game.scene.isActive("Result"))) break;
    const q = await page.evaluate(() => { const s = window.__game.scene.getScene("Battle"); const q = s.driver?.session?.question; return q && !s.answered ? [q.promptId, q.correctIndex, s.round] : null; });
    if (q) { asked.add(q[0]); await page.waitForTimeout(1200); await page.keyboard.press(String(q[1] + 1)); } // a human-speed answer (very fast ones do not count as learning)
    await page.waitForTimeout(q ? 300 : 150);
  }
  await waitScene(page, "Result", 30000);
  const hit = due.filter((d) => asked.has(d));
  assert(hit.length === due.length, `the review battle asked all due words (${hit.length}/${due.length})`);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")));
  assert((saved.learned?.en ?? []).length >= 3, `correct answers counted as learned (${saved.learned?.en?.length})`);
  const promoted = saved.review.en.filter((r) => due.includes(r.entryId) && r.dueAt > Date.now()).length;
  assert(promoted === 3, "answered review words get their next review date (FSRS)");
  assert(errors.length === 0, `no page errors ${errors.join(" | ")}`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
