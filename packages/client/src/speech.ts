/**
 * Pronunciation through the browser's speech synthesis (no audio files, no network).
 * Silent when sound is off or the browser has no voice for the language.
 */
import type { LearningLang } from "@lingo/shared";
import { state } from "./state";

const VOICE_LANG: Record<LearningLang, string> = { en: "en-US", ja: "ja-JP", es: "es-ES", zh: "zh-CN" };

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
