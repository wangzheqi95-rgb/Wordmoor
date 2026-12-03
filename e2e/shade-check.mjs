// Tree-shade self-check (2026-12-02, 小黑 "四張還是沒有變化"): same crop round the big tree at dawn / day / dusk and
// with the shade layer hidden; reports how much each time differs from "no shade" and from each other, and saves a
// 4-up picture. Usage: node e2e/shade-check.mjs <base url> <out.png>
import { launch, enterGame, waitScene } from "./lib.mjs";
const BASE = process.argv[2] ?? "http://127.0.0.1:5291", OUT = process.argv[3] ?? "/tmp/shade-check.png";
const browser = await launch();
const shots = {};
for (const t of ["dawn", "day", "dusk", "off"]) {
  const ctx = await browser.newContext({ locale: "zh-TW", viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem("wordmoor.state.v1")) localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null }));
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?time=${t === "off" ? "day" : t}`);
  await enterGame(page);
  await waitScene(page, "Menu", 60000);
  await page.evaluate(() => { if (!window.__game.scene.isActive("Town")) window.__game.scene.getScene("Menu").scene.start("Town"); });
  await waitScene(page, "Town", 60000);
  await page.waitForTimeout(2500);
  await page.evaluate((off) => {
    const s = window.__game.scene.getScene("Town");
    if (off && s.shadeImg) s.shadeImg.setVisible(false);
    // park the player away from the crop and put the tree area mid-screen
    if (s.me?.sprite) { s.me.sprite.setVisible(false); s.me.shadow?.setVisible(false); s.me.label?.setVisible(false); }
    s.cameras.main.stopFollow(); s.cameras.main.centerOn(1060, 330);
  }, t === "off");
  await page.waitForTimeout(800);
  shots[t] = await page.screenshot({ clip: { x: 240, y: 110, width: 800, height: 500 } });
  await page.close();
}
// compare in a page canvas
const page = await browser.newPage({ viewport: { width: 1700, height: 1100 } });
const res = await page.evaluate(async (s) => {
  const load = (b) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/png;base64," + b; });
  const imgs = {}; for (const k of Object.keys(s)) imgs[k] = await load(s[k]);
  const data = (i) => { const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
  const d = {}; for (const k in imgs) d[k] = data(imgs[k]);
  const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return +(n / (a.length / 4) * 100).toFixed(1); };
  // shade only: take away the whole-picture colour grade (mean RGB shift) first, then count pixels that still differ
  const shadeOnly = (a, b) => {
    const m = [0, 0, 0], N = a.length / 4;
    for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) m[c] += (a[i + c] - b[i + c]) / N;
    let n = 0; for (let i = 0; i < a.length; i += 4) { let s = 0; for (let c = 0; c < 3; c++) s += Math.abs(a[i + c] - b[i + c] - m[c]); if (s > 40) n++; }
    return +(n / N * 100).toFixed(1);
  };
  const out = { shadeOnly: { dawn: shadeOnly(d.dawn, d.off), day: shadeOnly(d.day, d.off), dusk: shadeOnly(d.dusk, d.off), dawn_vs_dusk: shadeOnly(d.dawn, d.dusk) }, dawn_vs_off: diff(d.dawn, d.off), day_vs_off: diff(d.day, d.off), dusk_vs_off: diff(d.dusk, d.off), dawn_vs_dusk: diff(d.dawn, d.dusk), dawn_vs_day: diff(d.dawn, d.day), day_vs_dusk: diff(d.day, d.dusk) };
  const c = document.createElement("canvas"); const w = imgs.dawn.width, h = imgs.dawn.height; c.width = w * 2 + 10; c.height = (h + 40) * 2; const g = c.getContext("2d");
  g.fillStyle = "#111"; g.fillRect(0, 0, c.width, c.height); g.font = "bold 26px sans-serif"; g.fillStyle = "#fff";
  [["dawn", "早上"], ["day", "中午"], ["dusk", "傍晚"], ["off", "沒有光影層"]].forEach(([k, label], n) => { const x = (n % 2) * (w + 10), y = Math.floor(n / 2) * (h + 40); g.fillText(label, x + 8, y + 30); g.drawImage(imgs[k], x, y + 40); });
  out.png = c.toDataURL("image/png").split(",")[1];
  return out;
}, Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, v.toString("base64")])));
const { writeFileSync } = await import("node:fs");
writeFileSync(OUT, Buffer.from(res.png, "base64")); delete res.png;
console.log(JSON.stringify(res));
await browser.close();
