// منصة مقاولون — the website's token check, held to the API's.
//
// `accessToken.ts` is a copy of `makeVerifier` (`backend/api/src/tokens.ts`), because the
// website's image cannot carry the API's. This file is what keeps it a copy: every token
// below goes through BOTH verifiers, built from the same public key, and every answer must
// be the same — the outcome, the code, the account, the session and the expiry. A change
// to either side that the other does not make turns this red.
//
// The tokens are signed here with fresh keys: no real key, no real account.
import { describe, it, expect, beforeAll } from "vitest";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { SignJWT, UnsecuredJWT, importPKCS8 } from "jose";
import { verifierFrom, ISSUER, AUDIENCE, type Verified } from "../auth/accessToken";
import { StartupRefused } from "../../../../backend/core/src/connection.ts";
import { makeVerifier } from "../../../../backend/api/src/tokens.ts";
import { jwkSet } from "../../../../backend/api/src/jwks.ts";

const pair = () => generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const KID = "test-1";
const ours = pair();
const theirs = pair();
const ACCOUNT = randomUUID();
const SESSION = randomUUID();
const now = Math.floor(Date.now() / 1000);

const b64url = (s: string) => Buffer.from(s).toString("base64url");

/** Every token the matrix tries, with what the website (and so the API) must answer. */
const MATRIX: Array<{ name: string; token: () => Promise<string>; want: "ok" | "token_expired" | "token_invalid" }> = [];

async function rs(claims: Record<string, unknown>, opts: { kid?: string; key?: string; alg?: string } = {}) {
  const key = await importPKCS8(opts.key ?? ours.privateKey, opts.alg ?? "RS256");
  return new SignJWT(claims).setProtectedHeader({ alg: opts.alg ?? "RS256", kid: opts.kid ?? KID, typ: "JWT" }).sign(key);
}

/** RS256 with our key under ANY header: jose's signer would not write a `kid` that is not a string. */
const raw = (header: Record<string, unknown>, claims: Record<string, unknown>) => {
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  return `${input}.${sign("sha256", Buffer.from(input), ours.privateKey).toString("base64url")}`;
};

const good = (over: Record<string, unknown> = {}) => ({
  iss: ISSUER, aud: AUDIENCE, sub: ACCOUNT, sid: SESSION, iat: now, exp: now + 900, jti: randomUUID(), ...over,
});
const without = (claim: string) => {
  const c: Record<string, unknown> = good();
  delete c[claim];
  return c;
};

MATRIX.push(
  { name: "a token this backend would mint", token: () => rs(good()), want: "ok" },
  { name: "expired a minute ago", token: () => rs(good({ iat: now - 960, exp: now - 60 })), want: "token_expired" },
  { name: "another issuer", token: () => rs(good({ iss: "https://example.invalid" })), want: "token_invalid" },
  { name: "another audience", token: () => rs(good({ aud: "someone-else" })), want: "token_invalid" },
  { name: "no session", token: () => rs(without("sid")), want: "token_invalid" },
  { name: "no account", token: () => rs(without("sub")), want: "token_invalid" },
  { name: "no expiry", token: () => rs(without("exp")), want: "token_invalid" },
  { name: "an account that is not a uuid", token: () => rs(good({ sub: "account-not-a-uuid" })), want: "token_invalid" },
  { name: "a session uuid in capitals", token: () => rs(good({ sid: SESSION.toUpperCase() })), want: "token_invalid" },
  { name: "not valid yet", token: () => rs(good({ nbf: now + 600 })), want: "token_invalid" },
  { name: "a key id nobody published", token: () => rs(good(), { kid: "test-2" }), want: "token_invalid" },
  { name: "signed by another key under our key id", token: () => rs(good(), { key: theirs.privateKey }), want: "token_invalid" },
  { name: "RS512 with our key", token: () => rs(good(), { alg: "RS512" }), want: "token_invalid" },
  {
    // The classic confusion: HMAC keyed with the PUBLIC key, which anyone can read.
    name: "HS256 keyed with our public key",
    token: () => new SignJWT(good()).setProtectedHeader({ alg: "HS256", kid: KID, typ: "JWT" })
      .sign(new TextEncoder().encode(ours.publicKey)),
    want: "token_invalid",
  },
  { name: "alg none", token: async () => new UnsecuredJWT(good()).encode(), want: "token_invalid" },
  {
    name: "a good token with its account swapped and the signature kept",
    token: async () => {
      const [h, , sig] = (await rs(good())).split(".");
      return `${h}.${b64url(JSON.stringify(good({ sub: randomUUID() })))}.${sig}`;
    },
    want: "token_invalid",
  },
  { name: "three dots of nothing", token: async () => "not.a.token", want: "token_invalid" },
  { name: "the empty string", token: async () => "", want: "token_invalid" },
  // The key id's type (mokawlon-d5, W-1a round 1, Z2): the API's jose matches no key for a kid
  // that is there and is not a string; the website's took the only key. The expired one pins the
  // step: refused when the key is chosen, before the clock, it is invalid on both sides.
  { name: "a key id that is null", token: async () => raw({ alg: "RS256", kid: null, typ: "JWT" }, good()), want: "token_invalid" },
  { name: "a key id that is a number", token: async () => raw({ alg: "RS256", kid: 1, typ: "JWT" }, good()), want: "token_invalid" },
  { name: "a key id that is an object", token: async () => raw({ alg: "RS256", kid: {}, typ: "JWT" }, good()), want: "token_invalid" },
  {
    name: "a key id that is null, on a token that is also expired",
    token: async () => raw({ alg: "RS256", kid: null, typ: "JWT" }, good({ iat: now - 960, exp: now - 60 })),
    want: "token_invalid",
  },
  { name: "an empty key id", token: async () => raw({ alg: "RS256", kid: "", typ: "JWT" }, good()), want: "token_invalid" },
  { name: "no key id at all: the one key is taken", token: async () => raw({ alg: "RS256", typ: "JWT" }, good()), want: "ok" },
);

const env = { JWT_KID: KID, JWT_PUBLIC_KEY_PEM: ours.publicKey };

describe("the website's verifier, over the matrix", () => {
  let site: Awaited<ReturnType<typeof verifierFrom>>;
  let api: ReturnType<typeof makeVerifier>;
  const answers: Array<{ name: string; site: Verified; api: Verified; want: string }> = [];

  beforeAll(async () => {
    site = await verifierFrom(env);
    api = makeVerifier(await jwkSet([{ kid: KID, publicKeyPem: ours.publicKey }]));
    for (const row of MATRIX) {
      const token = await row.token();
      answers.push({ name: row.name, site: await site.verify(token), api: await api.verify(token), want: row.want });
    }
  });

  it("answers each token as the matrix says", () => {
    for (const a of answers) {
      expect({ name: a.name, got: a.site.ok ? "ok" : a.site.code }).toEqual({ name: a.name, got: a.want });
    }
    const ok = answers.find((a) => a.want === "ok")!.site;
    expect(ok).toEqual({ ok: true, accountId: ACCOUNT, sessionId: SESSION, expiresAt: now + 900 });
  });

  it("answers every token exactly as the API's own verifier does", () => {
    for (const a of answers) expect({ name: a.name, answer: a.site }).toEqual({ name: a.name, answer: a.api });
  });

  it("CONTROL: the API's verifier runs on the API's own jose, so this compares two versions and not one with itself", () => {
    // tokens.ts imports jose from backend/api/node_modules when that is installed; when it is
    // not, vitest hands it the website's copy, and every row compares jose 5 with jose 5.
    const at = new URL("../../../../backend/api/node_modules/jose/package.json", import.meta.url);
    const api = existsSync(at) ? (JSON.parse(readFileSync(at, "utf8")) as { version: string }).version : "absent";
    expect({ "backend/api's jose (npm ci in backend/api)": api.split(".")[0] }).toEqual({ "backend/api's jose (npm ci in backend/api)": "6" });
    const site = (JSON.parse(readFileSync(new URL("../../../node_modules/jose/package.json", import.meta.url), "utf8")) as { version: string }).version;
    expect(site.split(".")[0]).toBe("5");
  });

  it("CONTROL: the comparison saw every outcome, so agreement is not agreement on nothing", () => {
    expect(answers).toHaveLength(MATRIX.length);
    const outcomes = new Set(answers.map((a) => (a.api.ok ? "ok" : a.api.code)));
    expect([...outcomes].sort()).toEqual(["ok", "token_expired", "token_invalid"]);
  });
});

describe("the website's verifier, from its environment", () => {
  const refused = async (e: Record<string, string | undefined>): Promise<StartupRefused> => {
    try {
      await verifierFrom(e);
    } catch (err) {
      if (err instanceof StartupRefused) return err;
      throw err;
    }
    throw new Error("verifierFrom() accepted what it should refuse");
  };

  it("refuses with either variable missing, and names them", async () => {
    for (const e of [{ JWT_KID: KID }, { JWT_PUBLIC_KEY_PEM: ours.publicKey }, {}]) {
      const err = await refused(e);
      expect(err.message).toContain("JWT_KID and JWT_PUBLIC_KEY_PEM");
    }
  });

  it("refuses a key that does not parse as an RS256 public key, and does not print it", async () => {
    const planted = "-----BEGIN PUBLIC KEY-----\nPLANTED-KEY-MATERIAL-4412\n-----END PUBLIC KEY-----";
    for (const pem of [planted, ours.privateKey]) {
      const err = await refused({ JWT_KID: KID, JWT_PUBLIC_KEY_PEM: pem });
      expect(err.message).toContain("JWT_PUBLIC_KEY_PEM is not an RS256 public key");
      expect(err.message).not.toContain("PLANTED-KEY-MATERIAL");
      expect(err.message).not.toContain("PRIVATE KEY");
    }
  });
});
