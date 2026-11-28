import Phaser from "phaser";
import { music } from "../music";
import {
  CHAT, dueCount, EMOTES, findPath, PRESET_PHRASES, TOWN_GRID, TOWN_H, TOWN_MSG, TOWN_W, validateChatText, isWalkable,
  type ChatBubble, type I18nKey, type InviteResult, type TownInitMsg, type TownPlayer,
} from "@lingo/shared";
import { buildOcclusion, gridToBools, loadBackdrop, sceneEntry, type CellGrid } from "../art/backdrop";
import { addShadow } from "../art/lighting";
import { UI } from "../art/palette";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { defaultAvatar } from "../avatar/defaults";
import { t } from "../i18n";
import { EMOTE_GLYPHS, TownClient } from "../net/townClient";
import { sound } from "../sound";
import { reviewList, state } from "../state";
import { button, drawFrame, fitSprite, isPortrait, text, type Button } from "../ui";
import { spotNear, TOWN_SPOTS, type TownSpot } from "../town/spots";

/**
 * The town is the C-style backdrop (1376x768 image, 48x26 square cells of ~28.7 px; walkable cells = TOWN_GRID,
 * shared with the server). World units are backdrop pixels. Characters: style A at 2 screen pixels per art
 * pixel (camera zoom 4/3 -> world scale 1.5), or the classic hero when the player switched back.
 */
const ZOOM = 4 / 3;
const A_SCREEN_PX = 2;
let CELL = 1376 / 48;


interface Avatar {
  p: TownPlayer;
  sprite: Phaser.GameObjects.Image;
  /** Style A character (animated); absent for the classic hero image. */
  av?: AvatarSprite;
  shadow?: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  bubble: Phaser.GameObjects.Container | null;
  lastBubbleId: string | null;
  lastText: string | null;
}

export class TownScene extends Phaser.Scene {
  private net: TownClient | null = null;
  private me: Avatar | null = null;
  private others = new Map<string, Avatar>();
  private worldObjs: Phaser.GameObjects.GameObject[] = [];
  private uiObjs: Phaser.GameObjects.GameObject[] = [];
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private path: { x: number; y: number }[] = [];
  private stepAt = 0;
  private panel: Phaser.GameObjects.Container | null = null;
  private toastText!: Phaser.GameObjects.Text;
  private friends: TownInitMsg["friends"] = [];
  private requests: TownInitMsg["requests"] = [];
  private blocked = new Set<string>();
  private friendsBtn: Button | null = null;
  private chatInput: HTMLInputElement | null = null;
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  /** The spot the player is standing at (prompt shown), and one they tapped from afar (opened on arrival). */
  private nearSpot: TownSpot | null = null;
  private pendingSpot: TownSpot | null = null;
  private prompt: { box: Phaser.GameObjects.Container; label: Phaser.GameObjects.Text } | null = null;

  /** Entrance to appear at (e.g. "home" when walking out of the house door); plaza otherwise. */
  private enterAt: string | undefined;

  constructor() { super("Town"); }

  init(data?: { at?: string }): void { this.enterAt = data?.at; }

  preload(): void {
    const e = sceneEntry(this, "town");
    if (e) loadBackdrop(this, e);
  }

  create(): void {
    music.play("town");
    this.others.clear();
    this.worldObjs = [];
    this.uiObjs = [];
    this.me = null;
    this.path = [];
    this.panel = null;
    const W = this.scale.width, H = this.scale.height;
    this.uiCam = this.cameras.add(0, 0, W, H);
    const e = sceneEntry(this, "town");
    CELL = e?.cell ?? CELL;
    const mapW = e?.width ?? TOWN_W * CELL, mapH = e?.height ?? TOWN_H * CELL;
    // tall phone screens: zoom in enough that the map fills the screen (no empty band under it)
    this.cameras.main.setZoom(Math.max(ZOOM, H / mapH, W / mapW)).setBounds(0, 0, mapW, mapH).setBackgroundColor(UI.bg);
    this.drawMap();
    this.toastText = this.ui(text(this, W / 2, 64, "", 16, { origin: 0.5, color: UI.accentText, wrap: W - 40, align: "center" })).setDepth(60);
    this.drawHud();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    if (this.input.keyboard) {
      const kb = this.input.keyboard;
      this.keys = kb.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D") as Record<string, Phaser.Input.Keyboard.Key>;
      kb.on("keydown-ENTER", () => { if (!this.chatInput) this.openChatInput(); });
      const use = () => { if (this.nearSpot && !this.panel && !this.chatInput) this.openSpot(this.nearSpot); };
      kb.on("keydown-SPACE", use);
      kb.on("keydown-E", use);
    }
    this.input.on("pointerup", (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length || this.panel || !this.me) return;
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      this.path = findPath(this.me.p, { x: Math.floor(wp.x / CELL), y: Math.floor(wp.y / CELL) });
    });
    void this.connect();
  }

  /** Objects drawn in world space (zoomed camera) vs. screen space (UI camera). */
  private world<T extends Phaser.GameObjects.GameObject>(o: T): T { this.worldObjs.push(o); this.uiCam.ignore(o); return o; }
  private ui<T extends Phaser.GameObjects.GameObject>(o: T): T { this.uiObjs.push(o); this.cameras.main.ignore(o); return o; }

  /** A floating sign over each place you can use (data: town/spots.ts); tap it to walk there and open it. */
  private drawSpots(): void {
    for (const sp of TOWN_SPOTS) {
      const label = text(this, 0, 0, `${sp.icon} ${t(sp.labelKey)}`, 11, { origin: 0.5, color: "#fff6dc", bold: true }).setStroke("#2b1d33", 4);
      const c = this.add.container(sp.at.x, sp.at.y, [label]).setDepth(5000).setSize(label.width + 10, label.height + 8);
      c.setInteractive({ useHandCursor: true }).on("pointerup", () => this.onSpotTap(sp));
      this.tweens.add({ targets: c, y: sp.at.y - 3, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.world(c);
    }
  }

  /** Walk to a place by its id and open it on arrival (sign taps; also used by tests). */
  walkToSpot(id: string): void {
    const sp = TOWN_SPOTS.find((x) => x.id === id);
    if (sp) this.onSpotTap(sp);
  }

  private onSpotTap(sp: TownSpot): void {
    if (!this.me || this.panel) return;
    if (spotNear(this.me.p)?.id === sp.id) { this.openSpot(sp); return; }
    this.pendingSpot = sp;
    this.path = findPath(this.me.p, sp.stand);
  }

  /** What each place does (TOWN_SPOTS action). */
  openSpot(sp: TownSpot): void {
    sound.play("click");
    this.pendingSpot = null;
    switch (sp.action) {
      case "adventure": this.scene.start("Adventure"); break;
      case "duel": this.scene.start("Battle", { mode: "online" }); break;
      case "shop": this.scene.start("Shop"); break;
      case "house": this.scene.start("House"); break;
      case "look": this.scene.start("Avatar", { fromMenu: true }); break;
      case "goals": this.scene.start("Menu", { open: "goals" }); break;
      case "review": {
        const due = dueCount(reviewList(state.learning!), Date.now());
        if (due > 0) this.scene.start("Battle", { mode: "ai", focusReview: true }); else this.scene.start("Review");
        break;
      }
      case "board":
        this.openList(t(sp.labelKey), [
          [t("menu.leaderboard"), () => this.scene.start("Leaderboard")],
          [t("friends.button"), () => this.scene.start("Menu", { open: "friends" })],
        ], 1);
        break;
    }
  }

  /** "Space: <place>" prompt at the bottom while standing at a spot (also a button for touch screens). */
  private updatePrompt(): void {
    const sp = this.me ? spotNear(this.me.p) : null;
    if (sp?.id === this.nearSpot?.id) return;
    this.nearSpot = sp;
    this.prompt?.box.destroy();
    this.prompt = null;
    if (!sp) return;
    const W = this.scale.width, H = this.scale.height;
    const b = button(this, W / 2, H - 84, Math.min(320, W - 40), 40, t("spot.prompt", { place: `${sp.icon} ${t(sp.labelKey)}` }), () => this.openSpot(sp), 16);
    this.ui(b.container);
    b.container.setDepth(60);
    this.prompt = { box: b.container, label: b.label };
  }

  private drawMap(): void {
    this.drawSpots();
    if (this.textures.exists("scene_town")) {
      this.world(this.add.image(0, 0, "scene_town").setOrigin(0).setDepth(-1));
      // roofs, tree crowns and cliff tops cover a character standing behind them
      const occ = this.cache.json.get("scene_town_occ") as CellGrid | undefined;
      for (const img of buildOcclusion(this, "scene_town", gridToBools(occ, TOWN_H * 2, TOWN_W * 2), 0, 0, CELL / 2)) this.world(img);
      return;
    }
    // no backdrop (should not happen in a build): show the walkable grid so the town still works
    const g = this.add.graphics();
    for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) {
      g.fillStyle(TOWN_GRID[y][x] === "1" ? 0xd9c38a : 0x5f9a4a, 1).fillRect(x * CELL, y * CELL, CELL, CELL);
    }
    this.world(g.setDepth(-1));
  }

  private drawHud(): void {
    const W = this.scale.width, H = this.scale.height;
    const bar = this.add.graphics();
    bar.fillStyle(UI.bg, 0.85).fillRect(0, H - 56, W, 56).fillRect(0, 0, W, isPortrait(this) ? 72 : 40); // portrait: the hint sits under the title
    this.ui(bar);
    this.ui(text(this, 12, 20, t("menu.town"), 18, { origin: [0, 0.5], color: UI.accentText, bold: true }));
    if (!isPortrait(this)) this.ui(text(this, W / 2, 20, t("town.hint"), 13, { origin: 0.5, color: UI.textDim }));
    else this.ui(text(this, W / 2, 54, t("town.hint"), 15, { origin: 0.5, color: UI.textDim, wrap: W - 30, align: "center" }));
    // the town is the lobby; the full menu stays one tap away (top right, 小黑 2026-11-28)
    const menu = button(this, W - 60, 20, 100, 30, `☰ ${t("town.menu")}`, () => this.scene.start("Menu"), 14);
    this.ui(menu.container);
    const items: [string, () => void][] = [
      [t("town.say"), () => this.openChatInput()],
      [t("town.emotes"), () => this.openEmotes()],
      [t("town.phrases"), () => this.openPhrases()],
      [t("town.friends", { n: 0 }), () => this.openFriends()],
    ];
    const bw = Math.min(170, (W - 50) / 4);
    items.forEach(([label, fn], i) => {
      const b = button(this, 10 + bw / 2 + i * (bw + 10), H - 28, bw, 38, label, fn, 15);
      this.ui(b.container);
      if (i === 3) this.friendsBtn = b;
    });
  }

  private async connect(): Promise<void> {
    this.toast(t("battle.connecting"), 0);
    try {
      this.net = new TownClient();
      const room = await this.net.join(state.learning!, state.native, this.enterAt);
      room.onMessage(TOWN_MSG.init, (m: TownInitMsg) => this.onInit(m));
      room.onMessage(TOWN_MSG.joined, (p: TownPlayer) => this.addAvatar(p));
      room.onMessage(TOWN_MSG.left, (m: { id: string }) => this.removeAvatar(m.id));
      room.onMessage(TOWN_MSG.moved, (m: { id: string; x: number; y: number }) => this.moveAvatar(this.others.get(m.id), m.x, m.y));
      room.onMessage(TOWN_MSG.moveRejected, (m: { x: number; y: number }) => { this.path = []; if (this.me) this.moveAvatar(this.me, m.x, m.y, true); });
      room.onMessage(TOWN_MSG.bubble, (b: ChatBubble) => this.onBubble(b));
      room.onMessage(TOWN_MSG.chatRejected, (m: { reason: string }) => this.onChatRejected(m.reason));
      room.onMessage(TOWN_MSG.friendUpdate, (m: { id: string; name: string; online?: boolean; friend?: boolean; request?: boolean }) => this.onFriendUpdate(m));
      room.onMessage(TOWN_MSG.invited, (m: { fromId: string; fromName: string }) => this.onInvited(m));
      room.onMessage(TOWN_MSG.inviteResult, (m: InviteResult) => this.onInviteResult(m));
      room.onMessage(TOWN_MSG.matched, (m: { reservation: unknown }) => {
        sound.play("start");
        this.scene.start("Battle", { mode: "friendly", reservation: m.reservation });
      });
      room.onLeave((code) => { if (code !== 1000 && this.scene.isActive()) this.toast(t("town.offline"), 0); });
    } catch (err) {
      console.warn(err);
      // no server (offline play): the menu is the home screen instead
      this.toast(t("town.offline"), 0);
      this.time.delayedCall(1500, () => { if (this.scene.isActive()) this.scene.start("Menu"); });
    }
  }

  private onInit(m: TownInitMsg): void {
    if (!this.scene.isActive()) return;
    this.toast("");
    this.friends = m.friends;
    this.requests = m.requests;
    this.blocked = new Set(m.blocked);
    this.me = this.addAvatar(m.you, true);
    for (const p of m.players) this.addAvatar(p);
    this.cameras.main.startFollow(this.me.sprite, true, 0.2, 0.2);
    this.refreshFriendsButton();
    for (const r of this.requests) this.toast(t("town.friendRequest", { name: r.name }));
  }

  private addAvatar(p: TownPlayer, isMe = false): Avatar {
    this.removeAvatar(p.id);
    let av: AvatarSprite | undefined;
    let sprite: Phaser.GameObjects.Image;
    if (AvatarRenderer.useA(this)) {
      // style A is one finished look for now, so everyone shares it (name tags tell players apart)
      av = new AvatarSprite(this, new AvatarRenderer(this, "a"), state.avatar ?? defaultAvatar(), 0, 0, A_SCREEN_PX / this.cameras.main.zoom, "soft");
      av.play("idleDown");
      sprite = this.world(av.image);
    } else {
      sprite = this.world(this.add.image(0, 0, "hero_town").setOrigin(0.5, 1));
      fitSprite(sprite, CELL * 2);
      if (!isMe) sprite.setTint(0xf29bb8);
    }
    if (!isMe) sprite.setInteractive({ useHandCursor: true }).on("pointerup", () => this.openPlayerMenu(p.id));
    const label = this.world(text(this, 0, 0, p.name, 9, { origin: [0.5, 0], color: isMe ? UI.accentText : "#ffffff", bold: true }).setResolution(4).setStroke("#1a1423", 3));
    const shadow = this.world(addShadow(this, 0, 0, 16, 1.6));
    const a: Avatar = { p: { ...p }, sprite, av, shadow, label, bubble: null, lastBubbleId: null, lastText: null };
    this.moveAvatar(a, p.x, p.y, true);
    if (!isMe) this.others.set(p.id, a);
    return a;
  }

  private removeAvatar(id: string): void {
    const a = this.others.get(id);
    if (!a) return;
    if (a.av) a.av.destroy(); else a.sprite.destroy();
    a.shadow?.destroy(); a.label.destroy(); a.bubble?.destroy();
    this.others.delete(id);
  }

  private moveAvatar(a: Avatar | undefined | null, x: number, y: number, instant = false): void {
    if (!a) return;
    const dx = x - a.p.x, dy = y - a.p.y;
    a.p.x = x; a.p.y = y;
    // feet a little above the cell's bottom edge, so a character stands inside its cell
    const px = (x + 0.5) * CELL, py = (y + 0.85) * CELL;
    if (instant) a.sprite.setPosition(px, py);
    else {
      if (a.av && (dx || dy)) {
        const anim = dy < 0 ? "walkUp" : dy > 0 ? "walkDown" : "walkSide";
        if (a.av.action !== anim) a.av.play(anim);
        a.av.image.setFlipX(dx < 0);
      }
      this.tweens.add({
        targets: a.sprite, x: px, y: py, duration: 140,
        onComplete: () => { if (a.av && a.p.x === x && a.p.y === y) this.time.delayedCall(90, () => { if (a.p.x === x && a.p.y === y && a.av?.action.startsWith("walk")) a.av.play("idleDown"); }); },
      });
    }
    a.sprite.setDepth(py);
  }

  update(time: number): void {
    for (const a of [this.me, ...this.others.values()]) {
      if (!a) continue;
      a.label.setPosition(a.sprite.x, a.sprite.y + 2).setDepth(a.sprite.depth + 1);
      a.shadow?.setPosition(Math.round(a.sprite.x), Math.round(a.sprite.y)).setDepth(a.sprite.depth - 0.5);
      a.bubble?.setPosition(a.sprite.x, a.sprite.y - a.sprite.displayHeight - 2);
    }
    if (this.me) {
      this.updatePrompt();
      // tapped a place from afar: open it once we get there
      if (this.pendingSpot && this.path.length === 0 && spotNear(this.me.p)?.id === this.pendingSpot.id && !this.panel) this.openSpot(this.pendingSpot);
    }
    if (!this.me || this.panel || this.chatInput || time < this.stepAt) return;
    let dx = 0, dy = 0;
    const k = this.keys;
    if (k.LEFT?.isDown || k.A?.isDown) dx = -1; else if (k.RIGHT?.isDown || k.D?.isDown) dx = 1;
    else if (k.UP?.isDown || k.W?.isDown) dy = -1; else if (k.DOWN?.isDown || k.S?.isDown) dy = 1;
    let next: { x: number; y: number } | undefined;
    if (dx || dy) { this.path = []; next = { x: this.me.p.x + dx, y: this.me.p.y + dy }; }
    else next = this.path.shift();
    if (!next || !isWalkable(next.x, next.y)) return;
    this.stepAt = time + 130;
    this.moveAvatar(this.me, next.x, next.y);
    this.net?.move(next.x, next.y);
  }

  // ---- chat ---------------------------------------------------------------------
  private onBubble(b: ChatBubble): void {
    const a = b.fromUserId === this.me?.p.id ? this.me : this.others.get(b.fromUserId);
    if (!a || this.blocked.has(b.fromUserId)) return;
    if (b.text && !state.settings.chatFreeText && a !== this.me) return;
    const content = b.text ?? (b.emote ? EMOTE_GLYPHS[b.emote] : b.phrase ? t(`chat.preset.${b.phrase}` as I18nKey) : "");
    a.bubble?.destroy();
    const tx = text(this, 0, 0, content, 10, { origin: [0.5, 1], color: "#1a1423", wrap: 150, align: "center" }).setResolution(4);
    const g = this.add.graphics();
    const w = tx.width + 8, h = tx.height + 4;
    g.fillStyle(0x1a1423, 1).fillRect(-w / 2 - 1, -h - 1, w + 2, h + 2);
    g.fillStyle(0xf2ecf7, 1).fillRect(-w / 2, -h, w, h).fillRect(-1, 0, 3, 2);
    tx.setPosition(0, -2);
    const c = this.world(this.add.container(a.sprite.x, a.sprite.y - a.sprite.displayHeight - 2, [g, tx]).setDepth(10_000));
    a.bubble = c;
    a.lastBubbleId = b.id;
    a.lastText = b.text ?? null;
    if (a !== this.me) sound.play("chat");
    this.time.delayedCall(CHAT.bubbleMs, () => { if (a.bubble === c) { c.destroy(); a.bubble = null; } });
  }

  private onChatRejected(reason: string): void {
    const key: Record<string, I18nKey> = { muted: "town.chatMuted", "rate-limited": "town.chatRate", url: "town.chatUrl", "too-long": "town.chatLong" };
    sound.play("error");
    this.toast(t(key[reason] ?? "error.generic"));
  }

  private openChatInput(): void {
    if (this.chatInput || !this.me) return;
    this.closePanel();
    const canvas = this.game.canvas.getBoundingClientRect();
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = CHAT.maxChars;
    input.placeholder = t("town.chatPlaceholder");
    Object.assign(input.style, {
      position: "fixed", left: `${canvas.left + 10}px`, width: `${canvas.width - 20}px`, top: `${canvas.top + canvas.height * 0.72}px`,
      font: "16px system-ui, sans-serif", padding: "10px", border: "3px solid #a99bb5", background: "#f2ecf7", color: "#1a1423", zIndex: "10",
    } as CSSStyleDeclaration);
    const close = () => { input.remove(); this.chatInput = null; };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") close();
      if (e.key === "Enter") {
        const v = input.value.trim();
        const err = v ? validateChatText(v) : null;
        if (err) { this.onChatRejected(err); return; }
        if (v) this.net?.chat({ kind: "text", text: v });
        close();
      }
    });
    input.addEventListener("blur", () => setTimeout(close, 150));
    document.body.appendChild(input);
    input.focus();
    this.chatInput = input;
  }

  private openEmotes(): void {
    this.openList(t("town.emotes"), EMOTES.map((e) => [EMOTE_GLYPHS[e], () => { this.net?.chat({ kind: "emote", emote: e }); this.closePanel(); }]), 4);
  }

  private openPhrases(): void {
    this.openList(t("town.phrases"), PRESET_PHRASES.map((p) => [t(`chat.preset.${p}` as I18nKey), () => { this.net?.chat({ kind: "preset", phrase: p }); this.closePanel(); }]), 2);
  }

  // ---- friends & players ------------------------------------------------------
  private refreshFriendsButton(): void {
    this.friendsBtn?.setLabel(`${t("town.friends", { n: this.friends.length })}${this.requests.length ? " •" : ""}`);
  }

  private onFriendUpdate(m: { id: string; name: string; online?: boolean; friend?: boolean; request?: boolean }): void {
    if (m.request) {
      if (!this.requests.some((r) => r.id === m.id)) this.requests.push({ id: m.id, name: m.name });
      this.toast(t("town.friendRequest", { name: m.name }));
    }
    if (m.friend === true && !this.friends.some((f) => f.id === m.id)) {
      this.friends.push({ id: m.id, name: m.name, online: !!m.online });
      this.requests = this.requests.filter((r) => r.id !== m.id);
      this.toast(t("town.friendAdded", { name: m.name }));
      sound.play("coin");
    }
    if (m.friend === false) this.friends = this.friends.filter((f) => f.id !== m.id);
    const f = this.friends.find((x) => x.id === m.id);
    if (f && m.online !== undefined) f.online = m.online;
    this.refreshFriendsButton();
  }

  private openFriends(): void {
    const rows: [string, () => void][] = [];
    for (const r of this.requests) {
      rows.push([`${t("town.accept")}: ${r.name}`, () => { this.net?.friend({ kind: "accept", userId: r.id }); this.closePanel(); }]);
      rows.push([`${t("town.decline")}: ${r.name}`, () => {
        this.net?.friend({ kind: "decline", userId: r.id });
        this.requests = this.requests.filter((x) => x.id !== r.id);
        this.refreshFriendsButton(); this.closePanel();
      }]);
    }
    // online friends first; each opens a small menu (visit / friendly match / remove)
    for (const f of [...this.friends].sort((x, y) => Number(y.online) - Number(x.online) || x.name.localeCompare(y.name))) {
      rows.push([`${f.online ? "● " : "○ "}${f.name}${f.online ? ` · ${t("town.online")}` : ""}`, () => this.openFriendMenu(f)]);
    }
    if (rows.length === 0) { this.toast(t("town.noFriends")); return; }
    this.openList(t("town.friends", { n: this.friends.length }), rows, 1);
  }

  private openFriendMenu(f: { id: string; name: string; online: boolean }): void {
    this.closePanel();
    const rows: [string, () => void][] = [[t("town.visit"), () => this.scene.start("House", { userId: f.id, name: f.name })]];
    // a friendly match needs them online in town (the invite goes through the town room)
    if (f.online) rows.push([t("town.invite"), () => { this.net?.invite(f.id); this.toast(t("town.inviteSent", { name: f.name })); this.closePanel(); }]);
    rows.push([t("town.removeFriend"), () => {
      this.net?.friend({ kind: "remove", userId: f.id });
      this.friends = this.friends.filter((x) => x.id !== f.id);
      this.refreshFriendsButton();
      this.toast(t("town.removed", { name: f.name }));
      this.closePanel();
    }]);
    this.openList(t("town.friendMenu", { name: f.name }), rows, 1);
  }

  private openPlayerMenu(id: string): void {
    const a = this.others.get(id);
    if (!a) return;
    const rows: [string, () => void][] = [
      [t("town.visit"), () => this.scene.start("House", { userId: id, name: a.p.name })],
      [t("town.invite"), () => { this.net?.invite(id); this.toast(t("town.inviteSent", { name: a.p.name })); this.closePanel(); }],
    ];
    if (!this.friends.some((f) => f.id === id)) {
      rows.push([t("town.addFriend"), () => { this.net?.friend({ kind: "request", userId: id }); this.toast(t("town.requestSent")); this.closePanel(); }]);
    }
    if (a.lastBubbleId && a.lastText) {
      const bubbleId = a.lastBubbleId;
      rows.push([t("town.report"), () => { this.net?.moderate({ kind: "report", bubbleId, reason: "abuse" }); this.toast(t("town.reported")); this.closePanel(); }]);
    }
    rows.push([t("town.block"), () => {
      this.net?.moderate({ kind: "block", userId: id });
      this.blocked.add(id);
      a.bubble?.destroy(); a.bubble = null;
      this.toast(t("town.blocked", { name: a.p.name }));
      this.closePanel();
    }]);
    this.openList(a.p.name, rows, 1);
  }

  private onInvited(m: { fromId: string; fromName: string }): void {
    sound.play("start");
    this.openList(t("town.invited", { name: m.fromName }), [
      [t("town.accept"), () => { this.net?.answerInvite(m.fromId, true); this.closePanel(); }],
      [t("town.decline"), () => { this.net?.answerInvite(m.fromId, false); this.closePanel(); }],
    ], 2);
  }

  private onInviteResult(m: InviteResult): void {
    if (m.ok) return;
    const key: Record<string, I18nKey> = {
      offline: "town.inviteOffline", "different-language": "town.inviteDiffLang", declined: "town.inviteDeclined", blocked: "town.inviteBlocked", busy: "town.inviteOffline",
    };
    this.toast(t(key[m.reason ?? ""] ?? "error.generic"));
  }

  // ---- panels ---------------------------------------------------------------------
  private openList(title: string, rows: [string, () => void][], cols: number): void {
    this.closePanel();
    const W = this.scale.width, H = this.scale.height;
    const pw = Math.min(W - 40, cols === 1 ? 380 : 520);
    const rowH = 46;
    const nRows = Math.ceil(rows.length / cols);
    const ph = 60 + nRows * rowH + 50;
    const px = (W - pw) / 2, py = Math.max(50, (H - 56 - ph) / 2);
    const g = this.add.graphics();
    g.fillStyle(UI.bg, 0.5).fillRect(0, 0, W, H);
    drawFrame(g, px, py, pw, ph, UI.panel);
    const blocker = this.add.zone(0, 0, W, H).setOrigin(0).setInteractive();
    const objs: Phaser.GameObjects.GameObject[] = [blocker, g, text(this, W / 2, py + 22, title, 18, { origin: 0.5, color: UI.accentText, bold: true, wrap: pw - 30, align: "center" })];
    const bw = (pw - 30 - (cols - 1) * 10) / cols;
    rows.forEach(([label, fn], i) => {
      const c = i % cols, r = Math.floor(i / cols);
      objs.push(button(this, px + 15 + bw / 2 + c * (bw + 10), py + 64 + r * rowH, bw, 38, label, fn, 16).container);
    });
    objs.push(button(this, W / 2, py + ph - 30, 140, 34, t("town.close"), () => this.closePanel(), 15).container);
    this.panel = this.ui(this.add.container(0, 0, objs).setDepth(100));
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private toast(s: string, ms = 3500): void {
    // network callbacks can arrive after the player has left the town (scene shut down, texts destroyed)
    if (!this.scene.isActive() || !this.toastText?.active) return;
    this.toastText.setText(s);
    if (ms > 0) this.time.delayedCall(ms, () => { if (this.toastText.text === s) this.toastText.setText(""); });
  }

  private cleanup(): void {
    this.chatInput?.remove();
    this.chatInput = null;
    this.net?.leave();
    this.net = null;
  }
}
