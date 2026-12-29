import { serverHttpUrl } from "./config";

/**
 * Send uncaught errors to our server (12/29), which logs them for the host's log viewer and the operations page.
 * Only the error text, where it happened (scene, page path) and the browser name: no save data, no account.
 * At most 10 different errors per page load.
 */
export function installErrorReports(activeScene: () => string | undefined): void {
  const sent = new Set<string>();
  const send = (message: string, stack?: string) => {
    const key = `${message}|${stack?.slice(0, 120) ?? ""}`;
    if (!message || sent.has(key) || sent.size >= 10) return;
    sent.add(key);
    const body = JSON.stringify({
      message: message.slice(0, 300), stack: stack?.slice(0, 2000), scene: activeScene(), path: location.pathname,
      version: (import.meta.env.VITE_APP_VERSION as string | undefined) ?? "dev", ua: navigator.userAgent.slice(0, 200),
    });
    try { void fetch(`${serverHttpUrl()}/api/client-error`, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {}); } catch { /* offline */ }
  };
  window.addEventListener("error", (e) => send(String(e.message ?? e.error ?? "error"), e.error instanceof Error ? e.error.stack : `${e.filename}:${e.lineno}:${e.colno}`));
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason;
    send(r instanceof Error ? `${r.name}: ${r.message}` : String(r), r instanceof Error ? r.stack : undefined);
  });
}
