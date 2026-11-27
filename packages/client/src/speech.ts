/**
 * Pronunciation through the browser's speech synthesis (no audio files, no network).
 * Silent when sound is off or the browser has no voice for the language.
 */
import type { LearningLang } from "@lingo/shared";
import { state } from "./state";

const VOICE_LANG: Record<LearningLang, string> = { en: "en-US", ja: "ja-JP", es: "es-ES", zh: "zh-CN" };

/** Whether the browser can read `lang` aloud (a voice exists; voices may load late, so "unknown" counts as yes). */
export function canSpeak(lang: LearningLang): boolean {
  try {
    if (typeof speechSynthesis === "undefined") return false;
    const voices = speechSynthesis.getVoices();
    return voices.length === 0 || voices.some((v) => v.lang.toLowerCase().startsWith(VOICE_LANG[lang].slice(0, 2)));
  } catch { return false; }
}

/** Speak even when sound effects are off (listening questions need it; respects the volume). */
export function speakAlways(text: string, lang: LearningLang): void {
  try {
    if (typeof speechSynthesis === "undefined" || !text) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = VOICE_LANG[lang];
    u.volume = Math.max(0.3, Math.min(1, state.settings.volume));
    u.rate = 0.85;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* speech not available */ }
}

export function speak(text: string, lang: LearningLang): void {
  try {
    if (!state.settings.sound || typeof speechSynthesis === "undefined" || !text) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = VOICE_LANG[lang];
    u.volume = Math.max(0, Math.min(1, state.settings.volume));
    u.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* speech not available */ }
}
