/**
 * Visual look presets (dev comparison): "bright" = clean sunny pixel art (look-bright-v1),
 * "mid" = halfway between that and the richer, darker 14:20 version (deeper greens and woods,
 * a soft warm sunlight from the top-left, still no vignette and no cool colour wash).
 * Chosen with ?look=mid|bright; defaults to "bright" until 小黑 picks one.
 */
export type Look = "bright" | "mid";

export const LOOK: Look = (() => {
  try { return new URLSearchParams(location.search).get("look") === "mid" ? "mid" : "bright"; } catch { return "bright"; }
})();
