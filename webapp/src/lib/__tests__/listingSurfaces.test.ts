// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * THE MARKETPLACE'S SITEMAP ENTRIES AND HOMEPAGE COUNT (6c): slugs with their last change
 * and the live count on Postgres, Firestore's ids and approved count otherwise. Core's SQL
 * is held by backend/api's listings tests.
 */
const state = vi.hoisted(() => ({
  mode: "firestore" as "firestore" | "postgres",
  asked: [] as string[],
  rows: [] as Record<string, unknown>[],
  firestoreCount: 0,
}));
vi.mock("@/lib/postgres/mode", () => ({ publicReadsFrom: () => state.mode }));
vi.mock("@/lib/postgres/reader", () => ({
  publicReader: async () => ({ query: async (sql: string) => { state.asked.push(sql); return { rows: state.rows }; } }),
}));
vi.mock("@/lib/data/listings", () => ({
  allLiveListingKeys: async () => [{ id: "FsDocId0000000000001", date: "2026-07-15 19:33:53.661033" }],
  listingsCount: async () => state.firestoreCount,
}));

const { listingSitemapEntries, marketplaceListingCount } = await import("@/lib/data/listingSurfaces");

beforeEach(() => { state.asked.length = 0; state.rows = []; });

describe("postgres mode", () => {
  beforeEach(() => { state.mode = "postgres"; });

  it("the sitemap lists SLUG paths, encoded, with their last change — never an id", async () => {
    state.rows = [{ slug: "أسمنت-الرياض-7h3k9q", updated_at: new Date("2026-03-04T09:00:00Z") }];
    expect(await listingSitemapEntries()).toEqual([
      { path: `/marketplace/${encodeURIComponent("أسمنت-الرياض-7h3k9q")}`, lastModified: "2026-03-04T09:00:00.000Z" },
    ]);
    expect(state.asked[0]).toContain("FROM listings_live");
  });

  it("the count is the live view's, from Postgres, not Firestore's approved count", async () => {
    state.rows = [{ n: "17" }];
    state.firestoreCount = 999;
    expect(await marketplaceListingCount()).toBe(17);
    expect(state.asked[0]).toContain("count(*)");
  });
});

describe("firestore mode", () => {
  beforeEach(() => { state.mode = "firestore"; });

  it("as before: document ids with no date, and the approved count; Postgres is not asked", async () => {
    state.firestoreCount = 5;
    expect(await listingSitemapEntries()).toEqual([{ path: "/marketplace/FsDocId0000000000001" }]);
    expect(await marketplaceListingCount()).toBe(5);
    expect(state.asked).toHaveLength(0);
  });
});

describe("the call sites use the mode-aware functions", () => {
  it("the sitemap and the homepage import them, and no longer the Firestore-only ones", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const sitemap = readFileSync(resolve(__dirname, "../../app/sitemap.ts"), "utf8");
    const home = readFileSync(resolve(__dirname, "../../app/page.tsx"), "utf8");
    expect(sitemap).toContain("listingSitemapEntries()");
    expect(sitemap).not.toMatch(/allLiveListingKeys/);
    expect(home).toContain("marketplaceListingCount()");
    expect(home).not.toMatch(/\blistingsCount\b/);
  });
});
