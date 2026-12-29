import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { clearJwksCache, signJwt, verifyLoginToken } from "../src/jwt.js";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const claims = { sub: "auth-user-1", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600, email: "a@example.com" };

function es256(kid: string) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig" };
  const tokenFor = (c: object) => {
    const h = b64({ alg: "ES256", typ: "JWT", kid }), p = b64(c);
    const s = sign("sha256", Buffer.from(`${h}.${p}`), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
    return `${h}.${p}.${s}`;
  };
  return { jwk, tokenFor };
}
const fetchKeys = (keys: object[]) => (async () => new Response(JSON.stringify({ keys }))) as unknown as typeof fetch;

describe("verifyLoginToken", () => {
  afterEach(() => clearJwksCache());

  it("accepts an ES256 token signed by the project's published key", async () => {
    const k = es256("k1");
    const got = await verifyLoginToken(k.tokenFor(claims), { supabaseUrl: "https://x.supabase.co", fetchFn: fetchKeys([k.jwk]) });
    expect(got?.sub).toBe("auth-user-1");
  });

  it("refuses a token signed by another key, an expired one, or one for another audience", async () => {
    const k = es256("k1"), other = es256("k1");
    const opts = { supabaseUrl: "https://x.supabase.co", fetchFn: fetchKeys([k.jwk]) };
    expect(await verifyLoginToken(other.tokenFor(claims), opts)).toBeNull();
    expect(await verifyLoginToken(k.tokenFor({ ...claims, exp: 1 }), opts)).toBeNull();
    expect(await verifyLoginToken(k.tokenFor({ ...claims, aud: "anon" }), opts)).toBeNull();
  });

  it("still accepts the legacy HS256 secret, and nothing when neither is set", async () => {
    const t = signJwt(claims, "s3cret");
    expect((await verifyLoginToken(t, { secret: "s3cret" }))?.sub).toBe("auth-user-1");
    expect(await verifyLoginToken(t, {})).toBeNull();
    expect(await verifyLoginToken(es256("k").tokenFor(claims), {})).toBeNull();
  });
});
