/**
 * Title / sign-in page (first thing players see). A small sunny town corner, the player's own
 * character idling — left alone it sits down and dozes ("z" floating up); a tap wakes it with a
 * stretch and an "I'm awake!" bubble. Start continues the first-run steps; sign-in is not open yet
 * (accounts are a pending decision), so it explains that progress is kept on this device.
 */
import Phaser from "phaser";
import { music } from "../music";
import { paintGround, type GroundKind } from "../art/ground";
import { addShadow } from "../art/lighting";
import { loadBackdrop, sceneEntry } from "../art/backdrop";
import { defaultAvatar } from "../avatar/defaults";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { nextStep } from "../flow";
import { ageGroupFrom, type AgeGroup } from "@lingo/shared";
import { t } from "../i18n";
import { motionOK, save, state } from "../state";
import { button, text } from "../ui";
import { isSignedIn, loginAvailable, sendEmailLink, startGoogleLogin } from "../net/login";

const DOZE_AFTER_MS = 6000;

export class TitleScene extends Phaser.Scene {
  private hero!: AvatarSprite;
  private dozing = false;
  private idleSince = 0;
  private zTimer?: Phaser.Time.TimerEvent;
  private toastText?: Phaser.GameObjects.Text;

  constructor() { super("Title"); }

  /** C look (2026-11-28): the town backdrop and the style-A character; "classic" in the look page keeps the old one. */
  private useC(): boolean { return AvatarRenderer.useA(this) && !!sceneEntry(this, "town"); }

  /** Texture of the town backdrop in use (the D town when imported). */
  private townKey(): string { const e = sceneEntry(this, "town"); return e ? `scene_${e.name}` : "scene_town"; }

  preload(): void {
    const e = sceneEntry(this, "town");
    if (e && AvatarRenderer.useA(this)) loadBackdrop(this, e);
  }

  create(): void {
    music.play("title");
    if (this.useC() && this.textures.exists(this.townKey())) { this.createC(); return; }
    const W = this.scale.width, H = this.scale.height;
    const Z = 2, T = 16, cols = Math.ceil(W / (T * Z)) + 1, rows = Math.ceil(H / (T * Z)) + 1;
    const portrait = H > W;
    const pathRow = Math.floor(rows * (portrait ? 0.58 : 0.5));
    const ground = (x: number, y: number): GroundKind =>
      y === pathRow || y === pathRow + 1 ? "path" : x <= 3 && y >= pathRow + 3 && y <= pathRow + 5 ? "water" : "grass";
    const key = `title_ground_${cols}x${rows}`;
    if (!this.textures.exists(key)) {
      const c = document.createElement("canvas");
      c.width = cols * T; c.height = rows * T;
      paintGround(c.getContext("2d")!, cols, rows, ground, T, 7);
      this.textures.addCanvas(key, c);
    }
    this.add.image(0, 0, key).setOrigin(0).setScale(Z);
    // a few objects (real art when present), each with a small shadow
    const obj = (k: string, x: number, bottom: number) => {
      if (!this.textures.exists(k)) return;
      const img = this.add.image(x, bottom, k).setOrigin(0.5, 1).setScale(Z).setDepth(bottom);
      addShadow(this, x, bottom, img.width, Z).setDepth(bottom - 1);
    };
    const groundY = pathRow * T * Z;
    obj("obj_cottage", W * 0.8, groundY - 6);
    obj("obj_tree", W * 0.62, groundY - 10);
    obj("obj_tree", W * 0.1, groundY - 30);
    obj("obj_bush", W * 0.2, groundY - 8);
    obj("obj_lamp", W * 0.5 + 90, groundY - 4);

    // title
    const title = text(this, W / 2, H * 0.17, t("app.title"), 52, { origin: 0.5, color: "#fff6dc", bold: true });
    title.setStroke("#5c3220", 8).setShadow(0, 4, "#3e2838", 0, true, true);
    text(this, W / 2, H * 0.17 + 48, t("app.tagline"), 18, { origin: 0.5, color: "#5c3220", bold: true }).setStroke("#fff6dc", 4);
    if (motionOK()) this.tweens.add({ targets: title, y: title.y - 4, duration: 1600, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });

    // the player's character on the path
    const hx = W / 2, hy = groundY + T * Z * 1.7;
    addShadow(this, hx, hy, 16, 4).setDepth(hy - 1);
    this.hero = new AvatarSprite(this, new AvatarRenderer(this), state.avatar ?? defaultAvatar(), hx, hy, 4, "soft");
    this.hero.image.setDepth(hy).setInteractive({ useHandCursor: true }).on("pointerup", () => this.poke());
    this.idleSince = this.time.now;
    this.input.on("pointerdown", () => { this.idleSince = this.time.now; });

    // buttons
    const bw = Math.min(300, W - 60), by = Math.max(hy + 60, H - 118);
    const start = button(this, W / 2, by, bw, 56, t("title.start"), () => this.start(), 22);
    start.container.setDepth(1e5);
    const login = button(this, W / 2, by + 64, bw * 0.7, 40, t("title.login"), () => this.openLogin(), 16);
    login.container.setDepth(1e5);
    this.legalLinks();
  }

  /** Privacy policy and terms (launch checklist), in the two bottom corners: small, out of the buttons' way. */
  private legalLinks(): void {
    const W = this.scale.width, H = this.scale.height;
    const link = (x: number, label: string, url: string, ox: number) => {
      const l = text(this, x, H - 14, label, 14, { origin: [ox, 1], color: "#fff6dc" }).setStroke("#2b1d33", 4).setDepth(1e5);
      // a 44 px tall target even though the words are small (supervision: phone taps >= 44)
      const z = this.add.zone(ox === 0 ? x - 8 : x + 8 - (l.width + 16), H - 44, l.width + 16, 44).setOrigin(0).setDepth(1e5).setInteractive({ useHandCursor: true });
      z.on("pointerup", () => window.open(url, "_blank", "noopener"));
    };
    // Chinese UIs get the reference text, the others the English translation
    const sfx = state.native.startsWith("zh") ? "" : ".en";
    link(14, t("title.privacy"), `legal/privacy${sfx}.html`, 0);
    link(W - 14, t("title.terms"), `legal/terms${sfx}.html`, 1);
  }

  /**
   * C look: the town picture fills the screen (whole pixels kept crisp), centred on the plaza by the well, drifting
   * slowly; a soft vignette at the top and bottom keeps the title and buttons readable; the style-A hero stands on
   * the plaza and dozes / wakes like the classic one.
   */
  private createC(): void {
    const W = this.scale.width, H = this.scale.height, portrait = H > W;
    const d = AvatarRenderer.walkD(this) && this.townKey() !== "scene_town";
    // open plaza (picture pixels) where the hero stands: below the well on the C town, the dirt square on the D town
    const IW = 1376, IH = 768, FX = d ? 640 : 705, FY = d ? 470 : 500;
    // same pixel density as the hero (3 screen px per art pixel): the town's detail is ~1.5 picture px, so zoom 2
    // (it was ~0.9 with a 4.5x hero: the hero's pixels looked three times as big as the town's - 2026-11-28 play-test)
    const z = Math.max(W / IW, H / IH, 2);
    const bg = this.add.image(0, 0, this.townKey()).setOrigin(0).setScale(z);
    const clampX = (x: number) => Math.min(0, Math.max(W - IW * z, x)), clampY = (y: number) => Math.min(0, Math.max(H - IH * z, y));
    const hy = portrait ? H * 0.66 : H * 0.7;
    bg.setPosition(clampX(W / 2 - FX * z), clampY(hy - FY * z));
    if (motionOK()) this.tweens.add({ targets: bg, x: clampX(bg.x - 24), duration: 14000, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    const shade = this.add.graphics().setDepth(5);
    shade.fillGradientStyle(0x2b1d33, 0x2b1d33, 0x2b1d33, 0x2b1d33, 0.42, 0.42, 0, 0).fillRect(0, 0, W, H * 0.3);
    shade.fillGradientStyle(0x2b1d33, 0x2b1d33, 0x2b1d33, 0x2b1d33, 0, 0, 0.5, 0.5).fillRect(0, H * 0.68, W, H * 0.32);

    const ty = portrait ? H * 0.13 : H * 0.15;
    const title = text(this, W / 2, ty, t("app.title"), portrait ? 48 : 56, { origin: 0.5, color: "#fff6dc", bold: true }).setDepth(10);
    title.setStroke("#5c3220", 9).setShadow(0, 5, "#2b1d33", 0, true, true);
    text(this, W / 2, ty + (portrait ? 46 : 52), t("app.tagline"), 18, { origin: 0.5, color: "#5c3220", bold: true }).setStroke("#fff6dc", 5).setDepth(10);
    if (motionOK()) this.tweens.add({ targets: title, y: title.y - 4, duration: 1600, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });

    const hx = W / 2, S = 3;
    addShadow(this, hx, hy, 22, S * 0.9).setDepth(19);
    // D hero at the town's scale (64 town px tall x zoom); its other title poses (doze, cheer) are not drawn yet: it stands
    this.hero = d
      ? new AvatarSprite(this, new AvatarRenderer(this, "d"), state.avatar ?? defaultAvatar(), hx, hy, (64 * z) / (AvatarRenderer.dFrame(this).h * 0.8), "soft")
      : new AvatarSprite(this, new AvatarRenderer(this, "a"), state.avatar ?? defaultAvatar(), hx, hy, S, "soft");
    this.hero.image.setDepth(20).setInteractive({ useHandCursor: true }).on("pointerup", () => this.poke());
    this.idleSince = this.time.now;
    this.input.on("pointerdown", () => { this.idleSince = this.time.now; });

    const bw = Math.min(300, W - 60), by = portrait ? H - 150 : H - 112;
    button(this, W / 2, by, bw, 56, t("title.start"), () => this.start(), 22).container.setDepth(1e5);
    button(this, W / 2, by + 64, bw * 0.7, 40, t("title.login"), () => this.openLogin(), 16).container.setDepth(1e5);
    this.legalLinks();
  }

  /** Continue the first-run steps (also used by tests); the age check comes first (design doc §1.1). */
  start(): void {
    if (!state.ageGroup) { this.openAgeForm(); return; }
    nextStep(this);
  }

  /** Answer the age check (the form calls this; tests too). Returns the group, or null for an impossible date. */
  setAge(year: number, month: number): AgeGroup | null {
    const g = ageGroupFrom(year, month);
    if (!g) return null;
    state.ageGroup = g;
    state.ageSetAt = Date.now();
    save();
    return g;
  }

  /**
   * Birth year and month only, no preset values, nothing that hints at an age limit (design doc §1.1).
   * Plain HTML selects over the canvas: native pickers on phones, keyboard friendly.
   */
  /** Sign in (Google or an email link) so the progress is kept beyond this device (12/29). */
  private openLogin(): void {
    if (!loginAvailable()) { this.toast(t(state.ageGroup === "child" ? "login.childNo" : "title.loginSoon")); return; }
    if (isSignedIn()) { this.toast(t("login.linked")); return; }
    if (document.getElementById("wm-login")) return;
    const box = document.createElement("div");
    box.id = "wm-login";
    box.setAttribute("role", "dialog");
    Object.assign(box.style, {
      position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", zIndex: "1000",
      background: "#2F2718", color: "#EFE6C8", border: "3px solid #1a1423", boxShadow: "0 0 0 3px #8A6A3A inset",
      padding: "18px 20px", font: "16px system-ui, sans-serif", textAlign: "center", width: "min(340px, 88vw)",
    } as CSSStyleDeclaration);
    const btn = "font-size:17px;padding:10px 12px;margin:6px 0;width:100%;min-height:44px;border:2px solid #1a1423;cursor:pointer";
    box.innerHTML = `<div style="font-weight:bold;font-size:18px;margin-bottom:6px">${t("login.title")}</div>
      <div style="font-size:14px;margin-bottom:12px;opacity:.9">${t("login.why")}</div>
      <button id="wm-login-g" style="${btn};background:#EFE6C8;color:#1a1423">${t("login.google")}</button>
      <div style="margin:10px 0 4px;opacity:.6">—</div>
      <input id="wm-login-e" type="email" autocomplete="email" maxlength="254" placeholder="${t("login.email")}"
        style="font-size:17px;padding:9px;width:100%;box-sizing:border-box;min-height:44px;background:#EFE6C8;color:#1a1423;border:2px solid #1a1423">
      <button id="wm-login-s" style="${btn};background:#f5b453;color:#1a1423">${t("login.send")}</button>
      <div id="wm-login-msg" role="status" style="min-height:20px;color:#f5d28a;font-size:14px;margin:6px 0"></div>
      <button id="wm-login-x" style="font-size:15px;padding:6px 18px;min-height:44px;background:transparent;color:#EFE6C8;border:2px solid #8A6A3A;cursor:pointer">${t("login.close")}</button>`;
    document.body.appendChild(box);
    const close = () => box.remove();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, close);
    const $ = <T extends HTMLElement>(id: string) => box.querySelector(`#${id}`) as T;
    const msg = (s: string) => { $<HTMLDivElement>("wm-login-msg").textContent = s; };
    $<HTMLButtonElement>("wm-login-x").onclick = close;
    $<HTMLButtonElement>("wm-login-g").onclick = () => startGoogleLogin();
    const send = async () => {
      const b = $<HTMLButtonElement>("wm-login-s");
      b.disabled = true;
      const r = await sendEmailLink($<HTMLInputElement>("wm-login-e").value);
      b.disabled = false;
      msg(t(r === "sent" ? "login.sent" : r === "bad-email" ? "login.badEmail" : "login.failed"));
    };
    $<HTMLButtonElement>("wm-login-s").onclick = () => void send();
    $<HTMLInputElement>("wm-login-e").onkeydown = (e) => { if (e.key === "Enter") void send(); };
  }

  private openAgeForm(): void {
    if (document.getElementById("wm-age")) return;
    const box = document.createElement("div");
    box.id = "wm-age";
    Object.assign(box.style, {
      position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", zIndex: "1000",
      background: "#2b2238", color: "#f2ecf7", border: "3px solid #1a1423", boxShadow: "0 0 0 3px #a99bb5 inset",
      padding: "18px 20px", font: "16px system-ui, sans-serif", textAlign: "center", width: "min(320px, 86vw)",
    } as CSSStyleDeclaration);
    const now = new Date().getUTCFullYear();
    const opt = (v: string, label: string) => `<option value="${v}">${label}</option>`;
    const years = [opt("", "—"), ...Array.from({ length: 100 }, (_, i) => opt(String(now - 3 - i), String(now - 3 - i)))].join("");
    const months = [opt("", "—"), ...Array.from({ length: 12 }, (_, i) => opt(String(i + 1), String(i + 1)))].join("");
    const sel = "font-size:18px;padding:6px;margin:6px;background:#f2ecf7;color:#1a1423;border:2px solid #1a1423";
    box.innerHTML = `<div style="font-weight:bold;margin-bottom:10px">${t("age.title")}</div>
      <label>${t("age.year")} <select id="wm-age-y" style="${sel}">${years}</select></label>
      <label>${t("age.month")} <select id="wm-age-m" style="${sel}">${months}</select></label>
      <div id="wm-age-msg" style="min-height:20px;color:#f29bb8;font-size:13px;margin:6px 0"></div>
      <button id="wm-age-ok" style="font-size:17px;padding:8px 28px;background:#f5b453;border:2px solid #1a1423;cursor:pointer">${t("age.ok")}</button>`;
    document.body.appendChild(box);
    const close = () => box.remove();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, close);
    (box.querySelector("#wm-age-ok") as HTMLButtonElement).onclick = () => {
      const y = Number((box.querySelector("#wm-age-y") as HTMLSelectElement).value);
      const m = Number((box.querySelector("#wm-age-m") as HTMLSelectElement).value);
      const g = y && m ? this.setAge(y, m) : null;
      if (!g) { (box.querySelector("#wm-age-msg") as HTMLDivElement).textContent = t("age.pick"); return; }
      close();
      if (g === "child") this.toast(t("age.childNote"));
      this.time.delayedCall(g === "child" ? 1800 : 0, () => nextStep(this));
    };
  }

  update(time: number): void {
    if (!this.dozing && time - this.idleSince > DOZE_AFTER_MS) this.doze();
  }

  private doze(): void {
    this.dozing = true;
    this.hero.play("doze");
    this.zTimer = this.time.addEvent({ delay: 900, loop: true, callback: () => this.floatZ() });
  }

  /** Tap the character: wake up if dozing (stretch + bubble), otherwise a little cheer. */
  poke(): void {
    this.idleSince = this.time.now;
    if (!this.dozing) { this.hero.play("correct"); return; }
    this.dozing = false;
    this.zTimer?.remove();
    this.hero.play("stretch");
    this.bubble(t("title.awake"));
  }

  private floatZ(): void {
    const img = this.hero.image;
    const z = text(this, img.x + 26, img.y - img.displayHeight * 0.55, "z", 18 + Math.random() * 8, { origin: 0.5, color: "#ffffff", bold: true })
      .setStroke("#3e2838", 4).setDepth(1e4);
    this.tweens.add({ targets: z, x: z.x + 22, y: z.y - 46, alpha: 0, duration: 1800, onComplete: () => z.destroy() });
  }

  private bubble(msg: string): void {
    const img = this.hero.image;
    const label = text(this, 0, 0, msg, 16, { origin: 0.5, color: "#3e2838", bold: true });
    const w = label.width + 24, h = label.height + 14;
    const g = this.add.graphics();
    g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 10).lineStyle(3, 0x3e2838, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 10);
    g.fillStyle(0xffffff, 1).fillTriangle(-6, h / 2 - 1, 6, h / 2 - 1, 0, h / 2 + 9);
    const c = this.add.container(img.x, img.y - img.displayHeight - 22, [g, label]).setDepth(1e4).setScale(0.6);
    this.tweens.add({ targets: c, scale: 1, duration: 160, ease: "Back.easeOut" });
    this.time.delayedCall(1800, () => this.tweens.add({ targets: c, alpha: 0, duration: 300, onComplete: () => c.destroy() }));
  }

  private toast(msg: string): void {
    const W = this.scale.width;
    this.toastText?.destroy();
    this.toastText = text(this, W / 2, Math.min(this.scale.height - 24, this.hero.image.y + 150), msg, 15, { origin: 0.5, color: "#fff6dc", wrap: W - 60, align: "center", bold: true })
      .setStroke("#3e2838", 5).setDepth(1e5);
  }
}
