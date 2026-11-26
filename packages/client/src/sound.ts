/**
 * Sound hooks. Every game event calls sound.play(name). Until real audio is
 * delivered, short original blips are synthesised with WebAudio; a file listed
 * in assets/manifest.json "sounds" with "provided": true is played instead.
 */
import { state } from "./state";

export type SoundName = "click" | "correct" | "wrong" | "hit" | "coin" | "error" | "place" | "fanfare" | "start" | "chat";

type Note = [freq: number, dur: number, type?: OscillatorType];
const SYNTH: Record<SoundName, Note[]> = {
  click: [[660, 0.03, "square"]],
  correct: [[784, 0.07, "square"], [1046, 0.1, "square"]],
  wrong: [[220, 0.12, "sawtooth"], [165, 0.14, "sawtooth"]],
  hit: [[110, 0.08, "triangle"]],
  coin: [[988, 0.05, "square"], [1319, 0.12, "square"]],
  error: [[196, 0.15, "square"]],
  place: [[392, 0.04, "triangle"], [523, 0.05, "triangle"]],
  fanfare: [[523, 0.1, "square"], [659, 0.1, "square"], [784, 0.1, "square"], [1046, 0.25, "square"]],
  start: [[440, 0.06, "square"], [660, 0.08, "square"]],
  chat: [[880, 0.03, "sine"]],
};

class SoundBoard {
  private ctx: AudioContext | null = null;
  private files = new Map<string, HTMLAudioElement>();

  /** Called by Boot with the manifest's "sounds" section. */
  register(sounds: Record<string, { file: string; provided: boolean }> | undefined): void {
    for (const [name, s] of Object.entries(sounds ?? {})) {
      if (s.provided) this.files.set(name, new Audio(`assets/${s.file}`));
    }
  }

  play(name: SoundName): void {
    if (!state.settings.sound) return;
    const file = this.files.get(name);
    if (file) {
      const a = file.cloneNode() as HTMLAudioElement;
      a.volume = state.settings.volume;
      void a.play().catch(() => {});
      return;
    }
    try {
      this.ctx ??= new AudioContext();
      const ctx = this.ctx;
      if (ctx.state === "suspended") void ctx.resume();
      let t0 = ctx.currentTime;
      for (const [freq, dur, type] of SYNTH[name]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type ?? "square";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.06 * state.settings.volume, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
        t0 += dur;
      }
    } catch {
      /* audio unavailable */
    }
  }
}

export const sound = new SoundBoard();
