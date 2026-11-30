// E2E: walk around every cut-out object in the town (notice board, street lamp, bench) and check the hero is
// always visible: in front, beside, and behind (behind = the object fades, the hero still shows).
// For each walkable cell around an object: screenshot with the hero, again with the hero hidden; the difference in
// the hero's box must be at least 80% of the hero's own pixels (its opaque frame pixels at screen size). Writes docs/screenshots/fb8-walkaround-<object>.png (red frame = failed).
// Run: npm run build && node e2e/walkaround.mjs
import { writeFileSync } from "node:fs";
import { assert, launch, startProcess } from "./lib.mjs";

const OBJECTS = [
  { name: "board", cells: { x0: 26, x1: 33, y0: 9, y1: 17 } },
  { name: "lamp", cells: { x0: 29, x1: 34, y0: 4, y1: 12 } },
  { name: "bench", cells: { x0: 33, x1: 41, y0: 7, y1: 13 } },
];
const server = await startProcess("npx", ["vite", "preview", "--port", "4327", "--strictPort", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const browser = await launch();
let failed = false;
const report = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(() => { if (sessionStorage.getItem("s")) return; sessionStorage.setItem("s", "1"); localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, settings: { reduceMotion: true }, avatar: null, ageGroup: "adult" })); localStorage.setItem("wordmoor.townPos.v1", JSON.stringify({ x: 25, y: 15, facing: "down", flip: false })); });
  await page.goto("http://localhost:4327/?time=day");
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 30000 });
  await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Town", {}); });
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town")?.me, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const { PNG } = await import("pngjs").catch(() => ({ PNG: null }));
  for (const ob of OBJECTS) {
    const shots = [];
    let fails = 0, total = 0;
    for (let y = ob.cells.y0; y <= ob.cells.y1; y++) for (let x = ob.cells.x0; x <= ob.cells.x1; x++) {
      const ok = await page.evaluate(([x, y]) => window.__lingoWalkable ? window.__lingoWalkable(x, y) : window.__game.scene.getScene("Town").isWalkableCell?.(x, y), [x, y]);
      if (!ok) continue;
      // client-side placement (the server is not asked: this only checks drawing)
      await page.evaluate(([x, y]) => { const s = window.__game.scene.getScene("Town"); s.moveAvatar(s.me, x, y, true); s.me.label.setVisible(false); }, [x, y]);
      await page.waitForTimeout(260);
      const area = await page.evaluate(() => {
        const s = window.__game.scene.getScene("Town"), sp = s.me.sprite, f = sp.frame, src = f.source.image;
        const c = document.createElement("canvas"); c.width = f.cutWidth; c.height = f.cutHeight;
        const g = c.getContext("2d"); g.drawImage(src, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
        const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
        const k = sp.scaleX * s.cameras.main.zoom * (1280 / 960);
        return n * k * k;
      });
      const box = await page.evaluate(() => { const s = window.__game.scene.getScene("Town"), cam = s.cameras.main, sp = s.me.sprite, b = sp.getBounds(); const k = 1280 / 960; return { x: Math.round((b.x - cam.worldView.x) * cam.zoom * k), y: Math.round((b.y - cam.worldView.y) * cam.zoom * k), w: Math.round(b.width * cam.zoom * k), h: Math.round(b.height * cam.zoom * k) }; });
      const clip = { x: Math.max(0, box.x - 30), y: Math.max(0, box.y - 20), width: box.w + 60, height: box.h + 30 };
      const withHero = await page.screenshot({ clip });
      await page.evaluate(() => { const s = window.__game.scene.getScene("Town"); s.me.sprite.setVisible(false); s.me.shadow?.setVisible(false); });
      await page.waitForTimeout(60);
      const without = await page.screenshot({ clip });
      await page.evaluate(() => { const s = window.__game.scene.getScene("Town"); s.me.sprite.setVisible(true); s.me.shadow?.setVisible(true); });
      const diff = await page.evaluate(async ([a, b]) => {
        const load = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/png;base64," + src; });
        const [ia, ib] = await Promise.all([load(a), load(b)]);
        const c = document.createElement("canvas"); c.width = ia.width; c.height = ia.height;
        const g = c.getContext("2d"); g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, c.width, c.height).data;
        g.clearRect(0, 0, c.width, c.height); g.drawImage(ib, 0, 0); const db = g.getImageData(0, 0, c.width, c.height).data;
        let n = 0; for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 30) n++; // any visible change (dark hair on a dark trunk changes little)
        return n;
      }, [withHero.toString("base64"), without.toString("base64")]);
      const share = diff / Math.max(1, area);
      const visible = share >= 0.8; // at least 80% of the hero's pixels show (in front, beside, or through a faded object)
      total++; if (!visible) fails++;
      shots.push({ x, y, png: withHero.toString("base64"), visible, diff, share: Math.round(share * 100) });
    }
    // contact sheet
    const sheet = await page.evaluate(async (shots) => {
      const load = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/png;base64," + src; });
      const ims = await Promise.all(shots.map((s) => load(s.png)));
      const cw = 150, ch = 140, cols = 8, rows = Math.ceil(ims.length / cols);
      const c = document.createElement("canvas"); c.width = cw * cols; c.height = (ch + 16) * rows;
      const g = c.getContext("2d"); g.fillStyle = "#1a1423"; g.fillRect(0, 0, c.width, c.height);
      ims.forEach((im, i) => {
        const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + 16);
        g.drawImage(im, 0, 0, im.width, im.height, x + 2, y + 2, cw - 4, ch - 4);
        g.strokeStyle = shots[i].visible ? "#8cb33f" : "#ff3030"; g.lineWidth = 3; g.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
        g.fillStyle = "#fff6dc"; g.font = "12px sans-serif"; g.fillText(`(${shots[i].x},${shots[i].y}) ${shots[i].share}% ${shots[i].visible ? "OK" : "被遮"}`, x + 4, y + ch + 12);
      });
      return c.toDataURL("image/png").split(",")[1];
    }, shots.map((s) => ({ x: s.x, y: s.y, png: s.png, visible: s.visible, share: s.share })));
    writeFileSync(`docs/screenshots/fb8-walkaround-${ob.name}.png`, Buffer.from(sheet, "base64"));
    report.push({ object: ob.name, points: total, hidden: fails, minVisible: Math.min(...shots.map((s) => s.share)), hiddenAt: shots.filter((s) => !s.visible).map((s) => `(${s.x},${s.y}) ${s.share}%`) });
    assert(fails === 0, `${ob.name}: hero visible at all ${total} points around it${fails ? ` - hidden at ${shots.filter((s) => !s.visible).map((s) => `(${s.x},${s.y})`).join(" ")}` : ""}`);
  }
  assert(errors.length === 0, `no page errors ${errors.join(" | ")}`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  writeFileSync("docs/screenshots/fb8-walkaround-report.json", JSON.stringify(report, null, 1) + "\n");
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
