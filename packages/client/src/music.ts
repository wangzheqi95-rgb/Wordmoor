/**
 * Background music per scene (design doc §audio, v3.6): one looping track per place, crossfaded when
 * the scene changes, separate on/off and volume, started only after the first tap or key (browsers
 * block autoplay), paused while the tab is hidden. Victory/defeat are short stingers that do not loop.
 * Tracks come from assets/manifest.json "music"; until real files exist (tool and licence not decided)
 * every track is a silent placeholder and nothing is played or downloaded.
 */
import { state } from "./state";

export const TRACKS = ["title", "menu", "town", "house", "battle", "boss", "victory", "defeat"] as const;
export type Track = (typeof TRACKS)[number];
export const STINGERS: readonly Track[] = ["victory", "defeat"];

export interface TrackInfo { file: string; provided: boolean }

/** The bits of HTMLAudioElement the manager uses (lets tests use a fake). */
export interface AudioLike { volume: number; loop: boolean; currentTime: number; play(): Promise<void>; pause(): void }

export const FADE_OUT_MS = 600;
export const FADE_IN_MS = 900;

export class MusicManager {
  private infos = new Map<Track, TrackInfo>();
  private current: { track: Track; el: AudioLike | null } | null = null;
  private unlocked = false;
  private timers = new Set<ReturnType<typeof setInterval>>();

  constructor(private make: (src: string) => AudioLike = (src) => new Audio(src), private now: () => number = () => performance.now()) {}

  /** Called by Boot with the manifest's "music" section. */
  register(music: Partial<Record<string, TrackInfo>> | undefined): void {
    for (const t of TRACKS) { const i = music?.[t]; if (i) this.infos.set(t, i); }
  }

  /** Call from the first user gesture: browsers only allow audio after one. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    if (this.current && !this.current.el) { const t = this.current.track; this.current = null; this.play(t); }
  }

  get playing(): Track | null { return this.current?.track ?? null; }

  /** Switch to a scene's track (no-op when it is already playing). Silent placeholders still record the track. */
  play(track: Track): void {
    if (this.current?.track === track && !STINGERS.includes(track)) return;
    const prev = this.current;
    if (prev?.el) this.fade(prev.el, prev.el.volume, 0, FADE_OUT_MS, () => prev.el?.pause());
    const info = this.infos.get(track);
    if (!info?.provided || !this.unlocked || !state.settings.music) { this.current = { track, el: null }; return; }
    const el = this.make(`assets/${info.file}`);
    el.loop = !STINGERS.includes(track);
    el.volume = 0;
    this.current = { track, el };
    void el.play().catch(() => {});
    this.fade(el, 0, this.target(), FADE_IN_MS);
  }

  stop(): void {
    const c = this.current;
    if (c?.el) this.fade(c.el, c.el.volume, 0, FADE_OUT_MS, () => c.el?.pause());
    this.current = null;
  }

  /** Settings changed (on/off or volume). */
  refresh(): void {
    const c = this.current;
    if (!c) return;
    if (!state.settings.music) { if (c.el) { c.el.pause(); c.el = null; } return; }
    if (!c.el) { const t = c.track; this.current = null; this.play(t); return; }
    c.el.volume = this.target();
  }

  /** Tab hidden/visible. */
  setHidden(hidden: boolean): void {
    const el = this.current?.el;
    if (!el) return;
    if (hidden) el.pause(); else void el.play().catch(() => {});
  }

  private target(): number { return Math.max(0, Math.min(1, state.settings.musicVolume)); }

  private fade(el: AudioLike, from: number, to: number, ms: number, done?: () => void): void {
    const start = this.now();
    const h = setInterval(() => {
      const k = Math.min(1, (this.now() - start) / ms);
      el.volume = from + (to - from) * k;
      if (k >= 1) { clearInterval(h); this.timers.delete(h); done?.(); }
    }, 50);
    this.timers.add(h);
  }
}

export const music = new MusicManager();

/** Wire the browser events once (first gesture unlocks audio; hidden tab pauses). */
export function installMusicHooks(): void {
  const unlock = () => { music.unlock(); window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
  document.addEventListener("visibilitychange", () => music.setHidden(document.hidden));
}
