// Measures what the first screen costs: bytes downloaded and time until the title screen is up (vite preview build,
// no cache). Run after `npm run build`: node e2e/perf.mjs
import { launch, startProcess } from "./lib.mjs";
const server = await startProcess("npx", ["vite", "preview", "--port", "4318", "--strictPort", "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const b = await launch();
try {
  for (const [tag, vp, net] of [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844 }], ["phone-4g", { width: 390, height: 844 }, true]]) {
    const ctx = await b.newContext({ viewport: vp, serviceWorkers: "block" }); // first visit, nothing cached
    await ctx.addInitScript(() => localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, settings: {}, avatar: null, ageGroup: "adult" })));
    const page = await ctx.newPage();
    if (net) {
      // a typical 4G connection: 9 Mbit/s down, 85 ms round trip (Chrome DevTools-style throttling)
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 85, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (2 * 1024 * 1024) / 8 });
    }
    let bytes = 0, files = 0;
    page.on("response", async (r) => { if (!r.url().startsWith("http")) return; try { const buf = await r.body(); bytes += buf.length; files++; } catch { /* redirects */ } }); // blob: URLs are the engine re-reading images
    const t0 = Date.now();
    await page.goto("http://localhost:4318/");
    await page.waitForFunction(() => window.__game?.scene?.isActive("Title"), null, { timeout: 180000 });
    const ms = Date.now() - t0;
    await page.waitForTimeout(500);
    console.log(`${tag}: title screen in ${ms} ms, ${files} files, ${(bytes / 1048576).toFixed(1)} MB`);
    // an adventure battle after that (what a stage costs on top)
    const before = bytes;
    await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Battle", { mode: "stage", stageId: "2-3", chapterId: "ch2" }); });
    await page.waitForFunction(() => window.__game.scene.isActive("Battle") && window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    console.log(`${tag}: + a chapter 2 stage: ${((bytes - before) / 1048576).toFixed(1)} MB more`);
    await ctx.close();
  }
} finally { await b.close(); server.kill(); }
