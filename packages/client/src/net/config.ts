/** Server location. Override with VITE_SERVER_URL (e.g. wss://api.example.com). */
export function serverWsUrl(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.hostname}:2567`;
}

export function serverHttpUrl(): string {
  return serverWsUrl().replace(/^ws/, "http");
}
