import { createHmac, createPublicKey, timingSafeEqual, verify as cryptoVerify } from "node:crypto";

export interface AuthClaims {
  sub: string;
  email?: string;
  exp: number;
  aud?: string | string[];
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/**
 * Verify a Supabase Auth access token (HS256, signed with the project's JWT
 * secret). Returns the claims or null. Kept dependency-free on purpose.
 */
export function verifySupabaseJwt(token: unknown, secret: string, now = Date.now()): AuthClaims | null {
  if (typeof token !== "string" || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString()) as { alg?: string };
    if (header.alg !== "HS256") return null;
    const expected = createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest();
    const got = Buffer.from(parts[2], "base64url");
    if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString()) as AuthClaims;
    if (typeof claims.sub !== "string" || !claims.sub) return null;
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= now) return null;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes("authenticated")) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Test/dev helper: sign a token the way Supabase does. */
export function signJwt(claims: Record<string, unknown>, secret: string): string {
  const h = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const p = b64url(JSON.stringify(claims));
  return `${h}.${p}.${createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url")}`;
}

// ---- asymmetric keys (Supabase "JWT signing keys", ES256 / RS256) -------------------------------------------

interface Jwk { kid?: string; kty: string; alg?: string; [k: string]: unknown }
let jwksCache: { url: string; at: number; keys: Jwk[] } | null = null;

async function jwks(baseUrl: string, fetchFn: typeof fetch): Promise<Jwk[]> {
  const url = `${baseUrl.replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`;
  if (jwksCache && jwksCache.url === url && Date.now() - jwksCache.at < 10 * 60_000) return jwksCache.keys;
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const keys = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  jwksCache = { url, at: Date.now(), keys };
  return keys;
}

/** Forget fetched signing keys (tests; or a key was rotated and a token names a kid we don't have). */
export function clearJwksCache(): void { jwksCache = null; }

function checkClaims(payload: string, now: number): AuthClaims | null {
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as AuthClaims;
  if (typeof claims.sub !== "string" || !claims.sub) return null;
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= now) return null;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes("authenticated")) return null;
  return claims;
}

/**
 * Verify a Supabase access token whichever way the project signs it: HS256 with the legacy JWT secret
 * (SUPABASE_JWT_SECRET), or ES256 / RS256 with the project's published signing keys (SUPABASE_URL).
 */
export async function verifyLoginToken(
  token: unknown,
  opts: { secret?: string; supabaseUrl?: string; fetchFn?: typeof fetch; now?: number } = {},
): Promise<AuthClaims | null> {
  if (typeof token !== "string" || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const now = opts.now ?? Date.now();
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString()) as { alg?: string; kid?: string };
    if (header.alg === "HS256") return opts.secret ? verifySupabaseJwt(token, opts.secret, now) : null;
    if ((header.alg !== "ES256" && header.alg !== "RS256") || !opts.supabaseUrl) return null;
    const fetchFn = opts.fetchFn ?? fetch;
    let keys = await jwks(opts.supabaseUrl, fetchFn);
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) { clearJwksCache(); keys = await jwks(opts.supabaseUrl, fetchFn); jwk = keys.find((k) => k.kid === header.kid); }
    if (!jwk || (jwk.alg && jwk.alg !== header.alg)) return null;
    const key = createPublicKey({ key: jwk as never, format: "jwk" });
    const data = Buffer.from(`${parts[0]}.${parts[1]}`);
    const sig = Buffer.from(parts[2], "base64url");
    const ok = header.alg === "ES256"
      ? cryptoVerify("sha256", data, { key, dsaEncoding: "ieee-p1363" }, sig)
      : cryptoVerify("sha256", data, key, sig);
    return ok ? checkClaims(parts[1], now) : null;
  } catch {
    return null;
  }
}
