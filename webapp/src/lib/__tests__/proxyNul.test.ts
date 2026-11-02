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
    for (const path of ["/marketplace/ab", "/properties/ab", "/requests/ab", "/contractor/ab", "/contractors?q=ab", "/x/%2500"]) {
      const res = await proxy(new NextRequest(`${SITE}${path}`));
      expect(rewrittenTo(res), path).toBeNull();
    }
    expect(lookups).toEqual(["listing ab", "property ab", "request ab", "contractor ab"]);
  });

  it("addressCarriesNul reads the path escaped and the query decoded; an escaped percent sign is not a NUL", () => {
    expect(addressCarriesNul(new URL(`${SITE}/a%00`))).toBe(true);
    expect(addressCarriesNul(new URL(`${SITE}/a?%00=1`))).toBe(true);
    expect(addressCarriesNul(new URL(`${SITE}/a?b=%00`))).toBe(true);
    expect(addressCarriesNul(new URL(`${SITE}/a%2500`))).toBe(false);
    expect(addressCarriesNul(new URL(`${SITE}/a?b=%2500`))).toBe(false);
    expect(addressCarriesNul(new URL(`${SITE}/a?b=%01`))).toBe(false);
  });
});
