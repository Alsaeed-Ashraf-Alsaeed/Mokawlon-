// منصة مقاولون — what an advert's address that is not its slug is ANSWERED with, by the proxy and by the page's
// fallback (PILL-SIBLINGS, rev11's F2): a 308 from an old address, which always answers the same, and a 307 sent
// no-store from the advert's own id, which is its owner's page once the advert leaves the board. A 308 has no
// Cache-Control and a browser keeps it: measured in Chromium, one followed while the advert was live sent its owner
// to the slug's 404 on every reload, new tab or bookmark. The resolvers are stood in; what is under test is the status.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  listing: null as { to: string; permanent: boolean } | null,
  property: null as { to: string; permanent: boolean } | null,
  found: null as unknown,
  called: [] as string[],
}));
vi.mock("@/lib/postgres/mode", async (orig) => ({ ...(await orig<object>()), publicReadsFrom: () => "postgres" }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("@/lib/data/listingAddress", () => ({ listingAddressRedirect: async () => state.listing }));
vi.mock("@/lib/data/propertyAddress", () => ({ propertyAddressRedirect: async () => state.property }));
vi.mock("@/lib/data/requestAddress", () => ({ requestAddressRedirect: async () => null }));
vi.mock("@/lib/data/contractorAddress", () => ({ contractorAddressRedirect: async () => null }));
vi.mock("@/lib/data/listingPage", () => ({ loadListingPage: async () => state.found }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  redirect: (to: string) => { state.called.push(`redirect ${to}`); throw new Error("NEXT_REDIRECT"); },
  permanentRedirect: (to: string) => { state.called.push(`permanentRedirect ${to}`); throw new Error("NEXT_REDIRECT"); },
  notFound: () => { state.called.push("notFound"); throw new Error("NEXT_NOT_FOUND"); },
}));

import { proxy } from "@/proxy";

const UUID = "01890a5d-ac96-774b-bcce-b302099a9001";
beforeEach(() => { state.listing = null; state.property = null; state.found = null; state.called.length = 0; });

describe("the proxy", () => {
  for (const [board, set] of [["marketplace", (r: { to: string; permanent: boolean }) => { state.listing = r; }],
    ["properties", (r: { to: string; permanent: boolean }) => { state.property = r; }]] as const) {
    it(`/${board}: the id for now (307, no-store), an old address for good (308, nothing said of caching)`, async () => {
      set({ to: `/${board}/the-slug`, permanent: false });
      const now = await proxy(new NextRequest(`https://mokawlon.com/${board}/${UUID}`));
      expect([now.status, now.headers.get("location"), now.headers.get("cache-control")])
        .toEqual([307, `https://mokawlon.com/${board}/the-slug`, "private, no-store"]);
      set({ to: `/${board}/the-slug`, permanent: true });
      const old = await proxy(new NextRequest(`https://mokawlon.com/${board}/FsOldDocumentId00001`));
      expect([old.status, old.headers.get("location"), old.headers.get("cache-control")])
        .toEqual([308, `https://mokawlon.com/${board}/the-slug`, null]);
    });
  }
});

describe("the page's fallback", () => {
  const pages = [
    ["marketplace", async () => (await import("@/app/marketplace/[slug]/page")).default({ params: Promise.resolve({ slug: UUID }) } as never)],
    ["properties", async () => (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: UUID }) } as never)],
  ] as const;
  for (const [board, render] of pages) {
    it(`/${board}: redirect for now, permanentRedirect for good`, async () => {
      state.found = { kind: "redirect", to: `/${board}/the-slug`, permanent: false };
      await expect(render()).rejects.toThrow("NEXT_REDIRECT");
      state.found = { kind: "redirect", to: `/${board}/the-slug`, permanent: true };
      await expect(render()).rejects.toThrow("NEXT_REDIRECT");
      expect(state.called).toEqual([`redirect /${board}/the-slug`, `permanentRedirect /${board}/the-slug`]);
    });
  }
});
