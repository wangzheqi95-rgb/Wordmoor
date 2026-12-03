// Helpers for end-to-end runs (headless Chromium via playwright-core).
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

export function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const roots = [join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright"), "/opt/pw-browsers"];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const d of readdirSync(root).filter((n) => n.startsWith("chromium-")).sort().reverse()) {
      for (const rel of [
        "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
        "chrome-linux/chrome", "chrome-linux64/chrome",
      ]) {
        const p = join(root, d, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  throw new Error("No Chromium found; set CHROMIUM_PATH");
}

export async function launch() {
  // no speech API: headless Chromium has no voices and speechSynthesis.speak() stalled the page for ~10 s after
  // each answer (review test flaked, 2026-11-29); the game already handles a browser without speech
  return chromium.launch({ executablePath: findChromium(), headless: true, args: ["--no-sandbox", "--disable-speech-api"] });
}

/** Start a command and resolve once `readyText` appears in its output. */
export function startProcess(cmd, args, readyText, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const onData = (d) => {
      out += d.toString();
      if (out.includes(readyText)) resolve(child);
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => reject(new Error(`${cmd} exited ${code}\n${out}`)));
    setTimeout(() => reject(new Error(`timeout waiting for ${readyText}\n${out}`)), 60000);
  });
}

/** Wait until scene `key` is the active scene. */
export async function waitScene(page, key, timeout = 30000) {
  // The town is the home screen (lobby, 2026-11-28); tests written for the button menu ask for "Menu": when the
  // town shows up instead, open the menu from it (what the player does with the top-right menu button).
  await page.waitForFunction((k) => {
    const g = window.__game;
    if (!g) return false;
    const active = g.scene.getScenes(true).map((s) => s.scene.key);
    if (k === "Menu" && active.includes("Town")) { g.scene.getScene("Town").scene.start("Menu"); return false; }
    return active.includes(k);
  }, key, { timeout, polling: 200 });
}

/** All visible text objects of the active scenes (for assertions). */
export async function sceneTexts(page) {
  return page.evaluate(() => {
    const out = [];
    const walk = (list) => {
      for (const o of list) {
        if (!o.visible) continue;
        if (o.type === "Text") out.push(o.text);
        if (o.list) walk(o.list);
      }
    };
    for (const s of window.__game.scene.getScenes(true)) walk(s.children.list);
    return out;
  });
}

/** Auto-play a battle in page context: answer each round with a policy. Resolves at Result. */
export async function playBattle(page, policy = "first") {
  await page.evaluate((policy) => {
    const tick = () => {
      const s = window.__game.scene.getScene("Battle");
      if (!window.__game.scene.isActive("Battle")) return;
      if (s && s.answered === false && s.round > 0) {
        const n = policy === "random" ? Math.floor(Math.random() * 4) : 0;
        s.choose(n);
      }
      setTimeout(tick, 300);
    };
    tick();
  }, policy);
  await waitScene(page, "Result", 180000);
}

export function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT: ${msg}`);
  console.log(`  ok - ${msg}`);
}

/**
 * Real mouse click on the button whose label starts with `label` (searches text inside containers),
 * converting game coordinates to page coordinates through the canvas scale. Exercises Phaser's input.
 */
export async function clickText(page, label) {
  const pos = await page.evaluate((label) => {
    const game = window.__game;
    for (const s of game.scene.getScenes(true)) {
      for (const o of s.children.list) {
        if (o.type !== "Container") continue;
        const tx = o.name === label ? o : o.list.find((c) => c.type === "Text" && c.text.startsWith(label));
        if (tx) {
          const rect = game.canvas.getBoundingClientRect();
          const sx = rect.width / game.scale.width, sy = rect.height / game.scale.height;
          return { x: rect.left + o.x * sx, y: rect.top + o.y * sy };
        }
      }
    }
    return null;
  }, label);
  if (!pos) throw new Error(`no button "${label}"`);
  await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(150);
}

/** New opening: title page -> (character page if no look yet) -> next first-run step. */
export async function enterGame(page, timeout = 60000) {
  await waitScene(page, "Title", timeout);
  // the age check comes first (design doc §1.1): answer as an adult
  await page.evaluate(() => { const s = window.__game.scene.getScene("Title"); s.setAge(1995, 6); s.start(); });
  await page.waitForTimeout(300);
  const onAvatar = await page.evaluate(() => window.__game.scene.getScenes(true).some((s) => s.scene.key === "Avatar"));
  if (onAvatar) await page.evaluate(() => window.__game.scene.getScene("Avatar").done());
}
