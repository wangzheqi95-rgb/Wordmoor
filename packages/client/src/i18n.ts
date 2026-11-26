import { translate, type I18nKey } from "@lingo/shared";
import { state } from "./state";

/** All UI text goes through here (never hard-code strings in scenes). */
export function t(key: I18nKey, params?: Record<string, string | number>): string {
  return translate(state.native, key, params);
}
