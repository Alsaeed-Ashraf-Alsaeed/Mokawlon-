// منصة مقاولون — an address carrying a NUL names nothing on this site: the proxy answers it with the 404 page, under
// the document policy, before any lookup or page runs (B-NUL-SITE).
//
// Measured before this (a production build on my own database): ten addresses answered 500, five public pages with a
// NUL in their segment and the same five with an asset's ending, which the matcher skipped. Each failed at the
// Postgres bind, which cannot hold U+0000. The address lookups are counted here, so "none ran" is a count.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { lookups } = vi.hoisted(() => ({ lookups: [] as string[] }));

vi.mock("@/lib/postgres/mode", async (orig) => ({ ...(await orig<object>()), publicReadsFrom: () => "postgres" }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("@/lib/data/listingAddress", () => ({ listingAddressRedirect: async (_r: unknown, a: string) => { lookups.push(`listing ${a}`); return null; } }));
vi.mock("@/lib/data/propertyAddress", () => ({ propertyAddressRedirect: async (_r: unknown, a: string) => { lookups.push(`property ${a}`); return null; } }));
vi.mock("@/lib/data/requestAddress", () => ({ requestAddressRedirect: async (_r: unknown, a: string) => { lookups.push(`request ${a}`); return null; } }));
vi.mock("@/lib/data/contractorAddress", () => ({ contractorAddressRedirect: async (_r: unknown, a: string) => { lookups.push(`contractor ${a}`); return null; } }));

import { addressCarriesNul, proxy } from "@/proxy";
import { signedInCookie } from "@/lib/auth/signInMode";
import { decodeSegment } from "@/lib/safe";

const SITE = "https://mokawlon.com";
const rewrittenTo = (res: Response) => res.headers.get("x-middleware-rewrite");

describe("an address carrying a NUL is the 404 page (B-NUL-SITE)", () => {
  beforeEach(() => { lookups.length = 0; });

  it("in a path segment, with or without an asset's ending, and in a query key or value: rewritten to a path nothing matches, under the policy", async () => {
    for (const path of ["/ads/a%00b", "/contractor/a%00b", "/marketplace/a%00b", "/properties/a%00b", "/requests/a%00b",
      "/ads/a%00b.png", "/me/chats/a%00b", "/contractors?q=a%00b", "/properties?a%00b=1", "/api/properties/pins?city=a%00b"]) {
      const res = await proxy(new NextRequest(`${SITE}${path}`));
      expect(rewrittenTo(res), path).toBe(`${SITE}/_nowhere`);
      expect(res.headers.get("content-security-policy"), path).toBeTruthy();
    }
    // None of the four address lookups was asked, so none could reach a bind with it.
    expect(lookups).toEqual([]);
  });

  it("CONTROL: the same addresses without the NUL are not rewritten, and each lookup is asked", async () => {
    for (const path of ["/marketplace/ab", "/properties/ab", "/requests/ab", "/contractor/ab", "/contractors?q=ab", "/x/%252500"]) {
      const res = await proxy(new NextRequest(`${SITE}${path}`));
      expect(rewrittenTo(res), path).toBeNull();
    }
    expect(lookups).toEqual(["listing ab", "property ab", "request ab", "contractor ab"]);
  });

  it("addressCarriesNul reads a path segment decoded twice, as a page does, and the query decoded once, as a page does", () => {
    expect(addressCarriesNul(new URL(`${SITE}/a%00`))).toBe(true);
    expect(addressCarriesNul(new URL(`${SITE}/a?%00=1`))).toBe(true);
    expect(addressCarriesNul(new URL(`${SITE}/a?b=%00`))).toBe(true);
    // A NUL at the page, by its second decode (BS-a). This line said `false` at b63404bf: "an escaped percent sign is
    // not a NUL", true of the address and not of what the page binds.
    expect(addressCarriesNul(new URL(`${SITE}/a%2500`))).toBe(true);
    // No page decodes a query twice, and none a segment three times.
    expect(addressCarriesNul(new URL(`${SITE}/a?b=%2500`))).toBe(false);
    expect(addressCarriesNul(new URL(`${SITE}/a%252500`))).toBe(false);
    expect(addressCarriesNul(new URL(`${SITE}/a?b=%01`))).toBe(false);
  });
});

// rev11's pins for FEATURE REVIEW 9 (BS-a, BS-b). The oracle is the page's own reading, never a spelling: Next's decode
// (measured: `/ads/a%2500b` reached the bind with U+0000), then the page's decodeSegment. Red at b63404bf.
/** What a page holds for a segment: Next's decode, then its own. */
const atThePage = (seg: string) => { let v: string; try { v = decodeURIComponent(seg); } catch { return false; } return decodeSegment(v).includes("\u0000"); };
const SPELLINGS = ["a%00b", "a%2500b", "a%25%30%30b", "a%25%300b", "a%250%30b", "a%252500b", "a%2525b", "a%30%30b", "a%25b", "ab", "%E0%A4%A"];

describe("the proxy's NUL door holds the value a page reads (rev11, BS-a)", () => {
  it("agrees with the page's reading on every spelling, in a page's segment", () => {
    for (const seg of SPELLINGS) expect(addressCarriesNul(new URL(`${SITE}/ads/${seg}`)), seg).toBe(atThePage(seg));
    // CONTROL: the oracle itself sees both kinds.
    expect(SPELLINGS.filter(atThePage)).toEqual(["a%00b", "a%2500b", "a%25%30%30b", "a%25%300b", "a%250%30b"]);
  });
  it("BS-b: the 404 page a NUL is rewritten to goes out under its own (plain) policy, never a signed-in route's nonce", async () => {
    // Measured: under /me the prerendered 404 page's 30 scripts carried no nonce, and 18 were refused by the nonce policy.
    for (const path of ["/me?x=a%00b", "/me/chats/a%00b", "/ads/a%00b"]) {
      const res = await proxy(new NextRequest(`${SITE}${path}`));
      expect(res.headers.get("x-middleware-rewrite"), path).toBe(`${SITE}/_nowhere`);
      expect(res.headers.get("content-security-policy") ?? "", path).not.toMatch(/nonce-/);
    }
    // CONTROL: the same signed-in route without a NUL, past the gate (its cookie held), still gets its nonce.
    const signed = new NextRequest(`${SITE}/me/chats/ab`, { headers: { cookie: `${signedInCookie(process.env)}=1` } });
    expect((await proxy(signed)).headers.get("content-security-policy") ?? "").toMatch(/nonce-/);
  });
});
