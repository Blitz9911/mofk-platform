import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { resetSupabaseJwksCacheForTests, verifySupabaseJwt } from "../src/lib/supabase-jwt.ts";

const ref = "nbuqxtasvqdnallukbyx";
const issuer = `https://${ref}.supabase.co/auth/v1`;
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = publicKey.export({ format: "jwk" }) as Record<string, string>;

function makeToken(overrides: Record<string, unknown> = {}) {
  const header = { alg: "RS256", kid: "uat-test-key", typ: "JWT" };
  const payload = {
    sub: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    iss: issuer,
    aud: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 300,
    ...overrides,
  };
  const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const signingInput = `${encoded(header)}.${encoded(payload)}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url");
  return `${signingInput}.${signature}`;
}

test.before(() => {
  process.env.MFK_ENV = "uat";
  process.env.MFK_UAT_SUPABASE_REF = ref;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [{ ...jwk, kid: "uat-test-key", kty: "RSA", alg: "RS256", use: "sig" }] }), { status: 200 });
});

test("accepts a correctly signed UAT Supabase JWT", { concurrency: false }, async () => {
  const payload = await verifySupabaseJwt(makeToken());
  assert.equal(payload?.sub, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
});

test("rejects a JWT with a forged signature", { concurrency: false }, async () => {
  const parts = makeToken().split(".");
  const replacement = parts[2][0] === "A" ? "B" : "A";
  parts[2] = `${replacement}${parts[2].slice(1)}`;
  const token = parts.join(".");
  assert.equal(await verifySupabaseJwt(token), null);
});

test("rejects an expired JWT", { concurrency: false }, async () => {
  assert.equal(await verifySupabaseJwt(makeToken({ exp: Math.floor(Date.now() / 1000) - 1 })), null);
});

test("rejects a token issued for Production", { concurrency: false }, async () => {
  assert.equal(await verifySupabaseJwt(makeToken({ iss: "https://tnkcmoqzcvtsaqwsghet.supabase.co/auth/v1" })), null);
});

test("accepts a correctly signed UAT ES256 Supabase JWT", { concurrency: false }, async () => {
  const { privateKey: ecPrivate, publicKey: ecPublic } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const ecJwk = ecPublic.export({ format: "jwk" }) as Record<string, string>;
  const previousFetch = globalThis.fetch;
  resetSupabaseJwksCacheForTests();
  globalThis.fetch = async () => new Response(JSON.stringify({
    keys: [{ ...ecJwk, kid: "uat-es256-key", kty: "EC", alg: "ES256", use: "sig" }],
  }), { status: 200 });

  try {
    const header = { alg: "ES256", kid: "uat-es256-key", typ: "JWT" };
    const payload = {
      sub: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      iss: issuer,
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 300,
    };
    const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const signingInput = `${encoded(header)}.${encoded(payload)}`;
    const signature = sign("sha256", Buffer.from(signingInput), { key: ecPrivate, dsaEncoding: "ieee-p1363" }).toString("base64url");
    const verified = await verifySupabaseJwt(`${signingInput}.${signature}`);
    assert.equal(verified?.sub, "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("retries JWKS lookup after a transient failure", { concurrency: false }, async () => {
  const previousFetch = globalThis.fetch;
  resetSupabaseJwksCacheForTests();
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) throw new Error("jwks unavailable");
    return new Response(JSON.stringify({ keys: [{ ...jwk, kid: "uat-test-key", kty: "RSA", alg: "RS256", use: "sig" }] }), { status: 200 });
  };

  try {
    const payload = await verifySupabaseJwt(makeToken());
    assert.equal(payload?.sub, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = previousFetch;
    resetSupabaseJwksCacheForTests();
  }
});
