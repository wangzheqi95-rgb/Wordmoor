import Phaser from "phaser";
import {
  CHAT, EMOTES, findPath, PRESET_PHRASES, TOWN_H, TOWN_MSG, TOWN_W, townMap, validateChatText, isWalkable,
  type ChatBubble, type I18nKey, type InviteResult, type TownInitMsg, type TownPlayer, type TownTile,
} from "@lingo/shared";
import { paintGround, type GroundKind } from "../art/ground";
import { addGlow, addShadow, lightOverlay, OBJECT_LIGHTS } from "../art/lighting";
import { UI } from "../art/palette";
import { t } from "../i18n";
import { EMOTE_GLYPHS, TownClient } from "../net/townClient";
import { sound } from "../sound";
import { state } from "../state";
import { button, drawFrame, fitSprite, isPortrait, text, type Button } from "../ui";

const TILE = 16;
const TILE_TEX: Record<TownTile, string> = {
  g: "tile_grass", p: "tile_path", w: "tile_water", t: "tile_tree", h: "tile_cottage", d: "tile_door", f: "tile_fountain", b: "tile_board", l: "tile_flowers",
};

/** Ground under each tile type (objects stand on grass or path). */
const GROUND_OF: Record<TownTile, GroundKind> = { g: "grass", p: "path", w: "water", t: "grass", h: "grass", d: "grass", f: "path", b: "path", l: "grass" };

interface Avatar {
  p: TownPlayer;
  sprite: Phaser.GameObjects.Image;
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

  constructor() { super("Town"); }

  create(): void {
    this.others.clear();
    this.worldObjs = [];
    this.uiObjs = [];
    this.me = null;
    this.path = [];
    this.panel = null;
    const W = this.scale.width, H = this.scale.height;
    this.uiCam = this.cameras.add(0, 0, W, H);
    this.cameras.main.setZoom(isPortrait(this) ? 2 : 2).setBounds(0, 0, TOWN_W * TILE, TOWN_H * TILE).setBackgroundColor(UI.bg);
    this.drawMap();
    this.toastText = this.ui(text(this, W / 2, 64, "", 16, { origin: 0.5, color: UI.accentText, wrap: W - 40, align: "center" })).setDepth(60);
    this.drawHud();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    if (this.input.keyboard) {
      const kb = this.input.keyboard;
      this.keys = kb.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D") as Record<string, Phaser.Input.Keyboard.Key>;
      kb.on("keydown-ENTER", () => { if (!this.chatInput) this.openChatInput(); });
    }
    this.input.on("pointerup", (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length || this.panel || !this.me) return;
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      this.path = findPath(this.me.p, { x: Math.floor(wp.x / TILE), y: Math.floor(wp.y / TILE) });
    });
    void this.connect();
  }

  /** Objects drawn in world space (zoomed camera) vs. screen space (UI camera). */
  private world<T extends Phaser.GameObjects.GameObject>(o: T): T { this.worldObjs.push(o); this.uiCam.ignore(o); return o; }
  private ui<T extends Phaser.GameObjects.GameObject>(o: T): T { this.uiObjs.push(o); this.cameras.main.ignore(o); return o; }

  private drawMap(): void {
    const m = townMap();
    // ground (grass, path, water) is painted procedurally with soft edges; objects go on top
    if (!this.textures.exists("town_ground")) {
      const canvas = document.createElement("canvas");
      canvas.width = TOWN_W * TILE; canvas.height = TOWN_H * TILE;
      paintGround(canvas.getContext("2d")!, TOWN_W, TOWN_H, (x, y) => GROUND_OF[m[y][x]], TILE);
      this.textures.addCanvas("town_ground", canvas);
    }
    this.world(this.add.image(0, 0, "town_ground").setOrigin(0));
    const rt = this.add.renderTexture(0, 0, TOWN_W * TILE, TOWN_H * TILE).setOrigin(0);
    // Objects with real art (obj_*) stand as sprites anchored at their bottom centre and sorted by
    // depth with the players; tiles without art fall back to the 16px placeholder tiles.
    const sprite = (key: string, cx: number, bottom: number) => {
      const img = this.world(this.add.image(cx * TILE, bottom * TILE, key).setOrigin(0.5, 1).setDepth(bottom * TILE - 1));
      this.world(addShadow(this, cx * TILE, bottom * TILE, img.width * 0.85).setDepth(bottom * TILE - 2));
      for (const l of OBJECT_LIGHTS[key] ?? []) this.world(addGlow(this, cx * TILE + l.dx, bottom * TILE + l.dy, l.r, 0.35).setDepth(bottom * TILE));
      return img;
    };
    const has = (k: string) => this.textures.exists(k) && this.textures.get(k).key !== "__MISSING";
    const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < TOWN_W && y < TOWN_H ? m[y][x] : "g");
    const border = (x: number, y: number) => x === 0 || y === 0 || x === TOWN_W - 1 || y === TOWN_H - 1;
    for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) {
      const tile = m[y][x];
      if (tile === "g" || tile === "p" || tile === "w") continue;
      if ((tile === "h" || tile === "d") && has("obj_cottage")) {
        // one cottage sprite per 4x3 block, drawn from its top-left tile
        if ((at(x - 1, y) === "h" || at(x - 1, y) === "d") || (at(x, y - 1) === "h" || at(x, y - 1) === "d")) continue;
        sprite("obj_cottage", x + 2, y + 3);
        continue;
      }
      if (tile === "t" && has("obj_tree")) { sprite(border(x, y) && (x + y) % 2 === 1 && has("obj_bush") ? "obj_bush" : "obj_tree", x + 0.5, y + 1); continue; }
      if (tile === "f" && has("obj_fountain")) { if (at(x - 1, y) !== "f" && at(x, y - 1) !== "f") sprite("obj_fountain", x + 1, y + 2); continue; }
      if (tile === "b" && has("obj_board")) { sprite("obj_board", x + 0.5, y + 1); continue; }
      rt.drawFrame(TILE_TEX[tile], undefined, x * TILE, y * TILE);
    }
    this.world(rt);
  }

  private drawHud(): void {
    const W = this.scale.width, H = this.scale.height;
    // light over the world view (drawn by the UI camera first, so the HUD stays unaffected)
    this.ui(this.add.image(0, 0, lightOverlay(this, W, H)).setOrigin(0).setDepth(-1));
    const bar = this.add.graphics();
    bar.fillStyle(UI.bg, 0.85).fillRect(0, H - 56, W, 56).fillRect(0, 0, W, 40);
    this.ui(bar);
    this.ui(text(this, 12, 20, t("menu.town"), 18, { origin: [0, 0.5], color: UI.accentText, bold: true }));
    if (!isPortrait(this)) this.ui(text(this, W / 2, 20, t("town.hint"), 13, { origin: 0.5, color: UI.textDim }));
    else this.ui(text(this, W / 2, 54, t("town.hint"), 15, { origin: 0.5, color: UI.textDim, wrap: W - 30, align: "center" }));
    const back = button(this, W - 60, 20, 100, 30, t("common.back"), () => this.scene.start("Menu"), 14);
    this.ui(back.container);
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
      const room = await this.net.join(state.learning!, state.native);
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
      this.toast(t("town.offline"), 0);
    }
  }

  private onInit(m: TownInitMsg): void {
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
    const sprite = this.world(this.add.image(0, 0, isMe ? "hero_town" : "hero_town").setOrigin(0.5, 1));
    fitSprite(sprite, 24);
    if (!isMe) {
      sprite.setTint(0xf29bb8);
      sprite.setInteractive({ useHandCursor: true }).on("pointerup", () => this.openPlayerMenu(p.id));
    }
    const label = this.world(text(this, 0, 0, p.name, 6, { origin: [0.5, 0], color: isMe ? UI.accentText : UI.text }).setResolution(6));
    const shadow = this.world(addShadow(this, 0, 0, 14, 0.35));
    const a: Avatar = { p: { ...p }, sprite, shadow, label, bubble: null, lastBubbleId: null, lastText: null };
    this.moveAvatar(a, p.x, p.y, true);
    if (!isMe) this.others.set(p.id, a);
    return a;
  }

  private removeAvatar(id: string): void {
    const a = this.others.get(id);
    if (!a) return;
    a.sprite.destroy(); a.shadow?.destroy(); a.label.destroy(); a.bubble?.destroy();
    this.others.delete(id);
  }

  private moveAvatar(a: Avatar | undefined | null, x: number, y: number, instant = false): void {
    if (!a) return;
    a.p.x = x; a.p.y = y;
    const px = x * TILE + TILE / 2, py = y * TILE + TILE;
    if (instant) a.sprite.setPosition(px, py);
    else this.tweens.add({ targets: a.sprite, x: px, y: py, duration: 110 });
    a.sprite.setDepth(py);
  }

  update(time: number): void {
    for (const a of [this.me, ...this.others.values()]) {
      if (!a) continue;
      a.label.setPosition(a.sprite.x, a.sprite.y + 1).setDepth(a.sprite.depth + 1);
      a.shadow?.setPosition(a.sprite.x + 1.4, a.sprite.y - 1).setDepth(a.sprite.depth - 0.5);
      a.bubble?.setPosition(a.sprite.x, a.sprite.y - a.sprite.displayHeight - 2);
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
    const tx = text(this, 0, 0, content, 7, { origin: [0.5, 1], color: "#1a1423", wrap: 110, align: "center" }).setResolution(6);
    const g = this.add.graphics();
    const w = tx.width + 8, h = tx.height + 4;
    g.fillStyle(0x1a1423, 1).fillRect(-w / 2 - 1, -h - 1, w + 2, h + 2);
    g.fillStyle(0xf2ecf7, 1).fillRect(-w / 2, -h, w, h).fillRect(-1, 0, 3, 2);
    tx.setPosition(0, -2);
    const c = this.world(this.add.container(a.sprite.x, a.sprite.y - 26, [g, tx]).setDepth(10_000));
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
    for (const f of this.friends) {
      rows.push([`${f.name}${f.online ? ` · ${t("town.online")}` : ""}`, () => this.scene.start("House", { userId: f.id, name: f.name })]);
    }
    if (rows.length === 0) { this.toast(t("town.noFriends")); return; }
    this.openList(t("town.friends", { n: this.friends.length }), rows, 1);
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
