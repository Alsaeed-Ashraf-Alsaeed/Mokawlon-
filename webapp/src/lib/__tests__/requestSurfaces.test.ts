// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * THE REQUESTS SITEMAP'S ENTRIES (7c): slugs with their last change on Postgres, the date
 * addresses Firestore listed otherwise. Core's SQL is held by backend/api's D1 tests.
 */
const state = vi.hoisted(() => ({
  mode: "firestore" as "firestore" | "postgres",
  asked: [] as string[],
  rows: [] as Record<string, unknown>[],
}));
vi.mock("@/lib/postgres/mode", () => ({ publicReadsFrom: () => state.mode }));
vi.mock("@/lib/postgres/reader", () => ({
  publicReader: async () => ({ query: async (sql: string) => { state.asked.push(sql); return { rows: state.rows }; } }),
}));
vi.mock("@/lib/data/requests", () => ({
  allOpenRequestDates: async () => ["2026-07-15 19:33:53.661033"],
}));

const { requestSitemapEntries } = await import("@/lib/data/requestSurfaces");

beforeEach(() => { state.asked.length = 0; state.rows = []; });

describe("postgres mode", () => {
  beforeEach(() => { state.mode = "postgres"; });

  it("SLUG paths, encoded, with their last change — never the date address", async () => {
    state.rows = [{ slug: "سباك-الرياض-7h3k9q", updated_at: new Date("2026-03-04T09:00:00Z") }];
    expect(await requestSitemapEntries()).toEqual([
      { path: `/requests/${encodeURIComponent("سباك-الرياض-7h3k9q")}`, lastModified: "2026-03-04T09:00:00.000Z" },
    ]);
    expect(state.asked[0]).toContain("FROM request_board");
    expect(state.asked[0]).not.toContain("legacy");
  });
});

describe("firestore mode", () => {
  beforeEach(() => { state.mode = "firestore"; });

  it("as before: the date address with no last change, and Postgres is not asked", async () => {
    expect(await requestSitemapEntries()).toEqual([
      { path: `/requests/${encodeURIComponent("2026-07-15 19:33:53.661033")}` },
    ]);
    expect(state.asked).toHaveLength(0);
  });
});

describe("the call site uses it", () => {
  it("sitemap.ts reads requestSitemapEntries and no longer the Firestore-only list", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const sitemap = readFileSync(resolve(__dirname, "../../app/sitemap.ts"), "utf8");
    expect(sitemap).toContain("requestSitemapEntries()");
    expect(sitemap).not.toMatch(/allOpenRequestDates/);
  });
});
