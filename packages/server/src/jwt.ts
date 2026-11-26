import { createHmac, timingSafeEqual } from "node:crypto";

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
