// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import {
  detailFromIdea, ideaDetailFromCore, ideaTileFromCore, NO_MAKER, tileFromIdea, workTileFromCore,
} from "@/lib/models/ideaView";
import type { IdeaPhoto } from "@/lib/models/idea";
import { galleryFromPostgres, ideaPageFromPostgres, MORE_WORKS } from "@/lib/data/ideaSurfacesPostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeTrades } from "@/lib/data/tradeCatalogue";
import type { IdeaPhoto as CorePhoto } from "../../../../backend/core/src/ideas.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/** THE IDEAS SURFACES (10), written out: editing either changes what the gallery and the page publish. */
const TILE_KEYS = ["href", "imageUrl", "maker", "title", "verified"];
const DETAIL_KEYS = ["canonicalPath", "imageUrl", "maker", "note", "reportKey", "saveKey", "title", "trades"];
const MAKER_KEYS = ["href", "imageUrl", "name", "place", "verified"];

// Declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = "+966552170015";
const ID = "01890a5d-ac96-774b-bcce-b302099f0001";

const fsPhoto = (over: Partial<IdeaPhoto> = {}): IdeaPhoto => ({
  id: encodeURIComponent("https://firebasestorage.googleapis.com/v0/b/x/o/images%2Fa.webp"),
  imageUrl: "https://firebasestorage.googleapis.com/v0/b/x/o/images%2Fa.webp",
  title: "مطبخ", note: "تشطيب", contractorPhone: PHONE, contractorName: "مؤسسة البناء",
  contractorImageUrl: "", contractorLocation: "الرياض", contractorVerified: true, trades: ["نجار"],
  date: "2026-01-01", ...over,
});
const corePhoto = (over: Partial<CorePhoto> = {}): CorePhoto => ({
  id: ID, imageUrl: "https://x/a.webp", title: "مطبخ", note: "تشطيب", tradeIds: [7], cityId: 1,
  createdAt: "2026-01-01T00:00:00.000Z", completedOn: null, contractorSlug: "moassasat-albinaa-7h3k",
  contractorName: "مؤسسة البناء", contractorImageUrl: "", contractorVerified: true, ...over,
});

describe("the ideas surfaces carry exactly their pinned keys, on both databases", () => {
  it("a tile and a page", () => {
    for (const t of [tileFromIdea(fsPhoto()), ideaTileFromCore(corePhoto())]) {
      expect(Object.keys(t).sort()).toEqual(TILE_KEYS);
    }
    for (const v of [detailFromIdea(fsPhoto()), ideaDetailFromCore(corePhoto(), { trades: [], place: null })]) {
      expect(Object.keys(v).sort()).toEqual(DETAIL_KEYS);
      expect(Object.keys(v.maker).sort()).toEqual(MAKER_KEYS);
    }
  });
});

describe("a Firestore photo says what the live gallery and page said", () => {
  it("its encoded-URL address, the phone fallback for a nameless maker, and the keys its widgets write by", () => {
    const p = fsPhoto({ contractorName: "" });
    expect(tileFromIdea(p)).toMatchObject({ href: `/ideas/${p.id}`, maker: PHONE });
    const v = detailFromIdea(p);
    expect(v.maker.href).toBe(`/contractor/${encodeURIComponent(PHONE)}`);
    expect(v.saveKey).toBe(p);
    expect(v.reportKey).toEqual({ makerPhone: PHONE, photoId: p.id });
  });
});

describe("a Postgres photo names its maker by name and address, never by number", () => {
  it("the tile and the page: the id address, the slug link, no save or report key", () => {
    expect(ideaTileFromCore(corePhoto())).toEqual({
      href: `/ideas/${ID}`, imageUrl: "https://x/a.webp", title: "مطبخ", maker: "مؤسسة البناء", verified: true,
    });
    const v = ideaDetailFromCore(corePhoto(), { trades: ["نجار"], place: "الرياض" });
    expect([v.canonicalPath, v.maker.href, v.maker.place, v.saveKey, v.reportKey])
      .toEqual([`/ideas/${ID}`, "/contractor/moassasat-albinaa-7h3k", "الرياض", null, null]);
    expect(JSON.stringify(v)).not.toMatch(/552170015|\+966/);
  });

  it("a nameless maker reads «مقاول»; one with no page links the directory", () => {
    expect(ideaTileFromCore(corePhoto({ contractorName: " " })).maker).toBe(NO_MAKER);
    expect(ideaDetailFromCore(corePhoto({ contractorSlug: null }), { trades: [], place: null }).maker.href)
      .toBe("/contractors");
    expect(workTileFromCore(
      { id: "w1", title: "t", note: "", imageUrl: "u", tradeIds: [], cityId: null, completedOn: null, createdAt: "" },
      { name: "", verified: false }).maker).toBe(NO_MAKER);
  });
});

describe("the ideas surfaces from Postgres", () => {
  const CAT: PlaceCatalogue = {
    regions: [{ id: 1, name: "الرياض" }],
    cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }],
    districts: [],
  };
  const places = makePlaces(async () => CAT);
  const trades = makeTrades(async () => [{ id: 7, label: "نجار" }]);
  const row = (id: string) => ({
    id, image_url: `https://x/${id}.webp`, title: id, note: "", trade_ids: [7], city_id: 1,
    created_at: "2026-01-01T00:00:00.000Z", completed_on: null, contractor_slug: "moassasat-albinaa-7h3k",
    contractor_name: "مؤسسة البناء", contractor_image_url: "", contractor_verified: true, sort_key: "x",
  });

  /** C8 by id or by legacy id, C2's resolve for the maker, C4 for their works. */
  function fakeDb(opts: { byId?: boolean; byLegacy?: boolean; works?: string[] } = {}) {
    const asked: string[] = [];
    const db = { query: async (sql: string) => {
      asked.push(sql);
      if (/p\.id = \$1::uuid/.test(sql)) return { rows: opts.byId ? [row(ID)] : [] };
      if (/legacy_photo_id/.test(sql)) return { rows: opts.byLegacy ? [row(ID)] : [] };
      if (/FROM contractor_directory WHERE slug/.test(sql)) return { rows: [{ id: "acct", slug: "moassasat-albinaa-7h3k" }] };
      if (/p\.account_id = \$1::uuid/.test(sql)) return { rows: (opts.works ?? []).map(row) };
      return { rows: [] };
    } };
    return { db, asked };
  }

  it("the page: the id, the maker's slug, the place, and the maker's OTHER works only", async () => {
    const { db } = fakeDb({ byId: true, works: [ID, "w2", "w3"] });
    const page = await ideaPageFromPostgres(db, places, trades, ID);
    expect(page.kind).toBe("page");
    if (page.kind !== "page") return;
    expect([page.view.maker.place, page.view.trades]).toEqual(["الرياض", ["نجار"]]);
    expect(page.more.map((t) => t.href)).toEqual(["/ideas/w2", "/ideas/w3"]);
    expect(MORE_WORKS).toBe(8);
    // Nine OTHER works come back (C4 is asked for one more than it shows): eight are shown.
    const nine = fakeDb({ byId: true, works: ["a", "b", "c", "d", "e", "f", "g", "h", "i"] });
    const ninePage = await ideaPageFromPostgres(nine.db, places, trades, ID);
    expect(ninePage.kind === "page" && ninePage.more).toHaveLength(8);
  });

  it("a uuid in another case is the same photograph: a redirect to the canonical, not a second page", async () => {
    expect(await ideaPageFromPostgres(fakeDb({ byId: true }).db, places, trades, ID.toUpperCase()))
      .toEqual({ kind: "redirect", to: `/ideas/${ID}` });
  });

  it("the OLD ADDRESS, the encoded image URL, redirects to the id; an address nobody holds is missing", async () => {
    const old = encodeURIComponent("https://firebasestorage.googleapis.com/v0/b/x/o/images%2Fa.webp");
    expect(await ideaPageFromPostgres(fakeDb({ byLegacy: true }).db, places, trades, old))
      .toEqual({ kind: "redirect", to: `/ideas/${ID}` });
    expect(await ideaPageFromPostgres(fakeDb().db, places, trades, old)).toEqual({ kind: "missing" });
    expect(await ideaPageFromPostgres(fakeDb().db, places, trades, "  ")).toEqual({ kind: "missing" });
  });

  it("the gallery asks for core's ceiling, 50", async () => {
    const params: unknown[][] = [];
    const db = { query: async (_sql: string, p: unknown[] = []) => { params.push(p); return { rows: [row(ID)] }; } };
    const tiles = await galleryFromPostgres(db);
    expect(tiles.map((t) => t.href)).toEqual([`/ideas/${ID}`]);
    expect(params[0]).toContain(51);
  });
});
