// منصة مقاولون — the website and the API pick the same `mk_at` out of one Cookie header.
//
// The website's server render reads the token with accessTokenFrom() (`../auth/apiAccount.ts`),
// the API with accessToken() (`backend/api/src/auth-routes.ts`). Before this file the website read
// it through Next's cookies(), which keeps the LAST of a repeated name and skips one that does not
// decode, while the API took the FIRST: `mk_at=<real>; mk_at=<junk>` showed nobody on the website
// and the account at the API, and the reverse order the opposite (mokawlon-d5, W-1a round 1, Z1).
// Every header below goes through both readers and must give the same answer. A CONTROL shows
// Next's reading answers some of them differently, so the agreement is not agreement on headers
// every reading reads alike; and account.ts is pinned to read the raw header through
// accessTokenFrom(), because it imports `server-only` and no unit test can call it.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RequestCookies } from "next/dist/server/web/spec-extension/cookies";
import { accessTokenFrom } from "../auth/apiAccount";
import { accessToken } from "../../../../backend/api/src/auth-routes.ts";

// Token-shaped and signed by nobody: which one a reader picks is the whole question.
const T = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ0In0.c2lnLXQ";
const U = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1In0.c2lnLXU";
const UNDECODABLE = "%E0%A4%A";

/** Each Cookie header, and the token both readers must pick out of it (null: none). */
const HEADERS: Array<{ name: string; header: string | undefined; want: string | null }> = [
  { name: "no Cookie header", header: undefined, want: null },
  { name: "an empty header", header: "", want: null },
  { name: "one mk_at", header: `mk_at=${T}`, want: T },
  { name: "another cookie before it", header: `other=1; mk_at=${T}`, want: T },
  { name: "two, T first", header: `mk_at=${T}; mk_at=${U}`, want: T },
  { name: "two, U first", header: `mk_at=${U}; mk_at=${T}`, want: U },
  { name: "an undecodable one first, a good one after", header: `mk_at=${UNDECODABLE}; mk_at=${T}`, want: null },
  { name: "a good one first, an undecodable one after", header: `mk_at=${T}; mk_at=${UNDECODABLE}`, want: T },
  { name: "only an undecodable one", header: `mk_at=${UNDECODABLE}`, want: null },
  { name: "spaces around the name and the value", header: ` mk_at = ${T} `, want: T },
  { name: "no space after the semicolons", header: `a=1;mk_at=${T};mk_at=${U}`, want: T },
  { name: "the dots percent-encoded", header: `mk_at=${T.replaceAll(".", "%2E")}`, want: T },
  { name: "names that only contain mk_at", header: `xmk_at=${U}; mk_atx=${U}`, want: null },
  { name: "the name in capitals", header: `MK_AT=${T}`, want: null },
  { name: "an empty value", header: "mk_at=", want: "" },
  { name: "a value with an equals sign in it", header: `mk_at=${T}=`, want: `${T}=` },
  { name: "a pair with no name first", header: `=${U}; mk_at=${T}`, want: T },
  { name: "the refresh cookie only", header: `mk_rt=${T}`, want: null },
];

const site = (header: string | undefined) => accessTokenFrom(header) ?? null;
// A browser's request as the API's route sees it: no app header, so the cookie is read. (Its
// type is named through the function: the website does not install fastify.)
const api = (header: string | undefined) =>
  accessToken({ headers: header === undefined ? {} : { cookie: header } } as unknown as Parameters<typeof accessToken>[0]);
// What the website read before: the cookie jar Next's cookies() wraps.
const nextJar = (header: string | undefined) =>
  new RequestCookies(new Headers(header === undefined ? {} : { cookie: header })).get("mk_at")?.value ?? null;

describe("mk_at, out of one Cookie header", () => {
  it("is picked as each row says", () => {
    for (const h of HEADERS) expect({ name: h.name, got: site(h.header) }).toEqual({ name: h.name, got: h.want });
  });

  it("is picked by the website exactly as the API's accessToken() picks it", () => {
    for (const h of HEADERS) expect({ name: h.name, site: site(h.header) }).toEqual({ name: h.name, site: api(h.header) });
  });

  it("CONTROL: Next's cookie jar picks differently on some rows, so agreeing on them is not a given", () => {
    const differ = HEADERS.filter((h) => nextJar(h.header) !== api(h.header)).map((h) => h.name);
    expect(differ).toEqual(expect.arrayContaining(["two, T first", "two, U first", "an undecodable one first, a good one after"]));
  });
});

describe("account.ts", () => {
  // Comments out, so a sentence that mentions cookies() cannot satisfy or fail the pin.
  const code = readFileSync(new URL("../auth/account.ts", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("reads mk_at from the raw Cookie header through accessTokenFrom(), and never through Next's cookie jar", () => {
    expect(code).toMatch(/accessTokenFrom\(\(await headers\(\)\)\.get\("cookie"\)\)/);
    expect(code).not.toMatch(/\bcookies\b/);
  });
});
