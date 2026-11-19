// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  contractorDetailFromCore, detailFromUser, pageActions, tradeOrder, type ContractorDetailView,
} from "@/lib/models/contractorDetail";
import { userFromJson, type UserModel } from "@/lib/models/user";
import type { Review } from "@/lib/models/review";
import type { ContractorCardView } from "@/lib/models/contractorCard";
import { relatedFrom } from "@/lib/data/contractorRelated";
import {
  contractorPageFromPostgres, contractorSitemapFromPostgres, REVIEWS_PAGE,
} from "@/lib/data/contractorPagePostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeTrades } from "@/lib/data/tradeCatalogue";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";
import type { Review as CoreReview } from "../../../../backend/core/src/contractor-reviews.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/** THE CONTRACTOR PAGE'S PUBLIC SURFACE (8c), written out: editing it changes what the page publishes. */
const DETAIL_KEYS = [
  "aboutMe", "allReviews", "allWorks", "canonicalPath", "city", "hourlyRate", "imageUrl", "jobsDone", "joinedAt", "name",
  "overall", "phone", "portfolio", "portfolioTotal", "rating", "ratingsPath", "respondsFast", "response", "reviews",
  "saveKey", "trades", "verificationLine", "verified", "whatsapp", "writeKey",
];
const REVIEW_KEYS = ["body", "id", "rate", "raterImageUrl", "raterKey", "raterName", "reply", "when"];
const PORTFOLIO_KEYS = ["href", "imageUrl", "note", "photoCount", "title", "when"];

// Declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = "+966552170006";
const RATER = "+966552170007";
const PROVED_WA = "+966552170042";

const user = (over: Record<string, unknown> = {}): UserModel => userFromJson({
  name: "مؤسسة البناء", imageUrl: "", location: "الرياض", aboutMe: "نبذة",
  verificationStatus: "pending", ratingCount: 4, commulativeRating: 4.5,
  services: ["سباك", "كهربائي"], projects: [{ name: "فيلا", comment: "تشطيب", imageUrl: "https://x/p.webp", date: "2025-01-02 06:04:05.000" }],
  jobsDone: ["a", "b"], hourlyRate: " 200 ريال ", quoteResponses: 4, quoteResponseMinutes: 170,
  date: "2025-01-02 06:04:05.000", wasCustomer: false, ...over,
}, PHONE);

const fsReview: Review = {
  id: "r1", raterPhone: RATER, raterName: "عميل", raterImageUrl: "", rate: 5, body: "ممتاز",
  date: "2025-02-02 10:00:00.000", reply: "", replyDate: "",
};

const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "moassasat-albinaa-7h3k", matchedBy: "slug",
  name: "مؤسسة البناء", imageUrl: "", aboutMe: "نبذة", cityId: 1, regionId: 1, verified: false,
  nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true, ratingCount: 4,
  ratingAvg: 4.5, avgResponseMinutes: 42.5, hourlyRateMinor: 20000, hourlyRateText: " 200 ريال ",
  trades: [{ tradeId: 9, ordinal: 1, isPrimary: false }, { tradeId: 7, ordinal: 2, isPrimary: true }],
  serviceAreas: [{ cityId: 1, isPrimary: true }],
  portfolio: [{ id: "p1", ordinal: 1, title: "فيلا", note: "تشطيب", imageUrl: "https://x/p.webp",
    photos: ["https://x/p.webp", "https://x/p2.webp", "https://x/p3.webp"],
    tradeIds: [7], cityId: 1, completedOn: "2025-03-04" }],
  portfolioTotal: 14, jobsDoneCount: 2, overall: { count: 0, avg: null }, ...over,
});
const coreReview: CoreReview = {
  id: "r1", rate: 5, body: "ممتاز", reply: null, repliedAt: null, writtenAt: "2025-02-02T07:00:00.000Z",
  raterName: "عميل", legacy: false, criteria: { workmanship: 5 },
};
const names = { trades: ["سباك", "كهربائي"], city: "الرياض" };

describe("the contractor page's view is the whole of what the page reads (8c)", () => {
  it("both databases give exactly the pinned keys, and a review and a work theirs", () => {
    for (const v of [detailFromUser(user(), [fsReview]), contractorDetailFromCore(core(), [coreReview], names)]) {
      expect(Object.keys(v).sort()).toEqual(DETAIL_KEYS);
      expect(Object.keys(v.reviews[0]).sort()).toEqual(REVIEW_KEYS);
      expect(Object.keys(v.portfolio[0]).sort()).toEqual(PORTFOLIO_KEYS);
    }
  });
});

describe("a Firestore contractor's page says what the live page said", () => {
  it("its address, heading fallback, verification state, and the keys its widgets write by", () => {
    const v = detailFromUser(user({ name: "" }), [fsReview]);
    expect(v.canonicalPath).toBe(`/contractor/${encodeURIComponent(PHONE)}`);
    expect(v.name).toBe(PHONE);
    expect(v.verificationLine).toBe("حالة التوثيق: قيد المراجعة");
    expect(v.writeKey).toEqual({ phone: PHONE });
    expect(v.reviews[0].raterKey).toBe(RATER);
    expect([v.jobsDone, v.portfolioTotal, v.hourlyRate]).toEqual([2, 1, "200 ريال"]);
    expect(v.saveKey).toBeNull();
    expect(pageActions(v, "firebase")).toEqual({ review: true, reply: true, leadCounter: true, chat: true, save: true, report: true, invite: false });
  });

  it("in a build for the new backend it has no id to save by, so no save (W-2u)", () => {
    const fsInApi = pageActions(detailFromUser(user({}), [fsReview]), "api");
    expect([fsInApi.save, fsInApi.review, fsInApi.reply, fsInApi.invite]).toEqual([false, false, false, false]);
  });
});

describe("a past project holds its pictures (PORTFOLIO-GALLERY, 0365)", () => {
  it("a Postgres project's tile counts its pictures and links its own page, where the album is drawn", () => {
    const [w] = contractorDetailFromCore(core(), [], names).portfolio;
    expect([w.imageUrl, w.photoCount, w.href]).toEqual(["https://x/p.webp", 3, "/ideas/p1"]);
    // One picture is one: no badge is drawn under two.
    const one = contractorDetailFromCore(core({ portfolio: [{ ...core().portfolio[0], photos: ["https://x/p.webp"] }] }), [], names);
    expect(one.portfolio[0].photoCount).toBe(1);
  });

  it("a Firestore project is one picture with no page of its own", () => {
    const fs = detailFromUser(user(), [fsReview]).portfolio;
    expect(fs.every((w) => w.photoCount === 1 && w.href === null)).toBe(true);
  });

  it("the page draws the badge only past one picture, and the tile's link only where there is a page", () => {
    // The profile's tile and the list's are one (B2): WorkTile.
    const page = readFileSync(join(__dirname, "..", "..", "components/WorkTile.tsx"), "utf8");
    expect(page).toContain("{w.photoCount > 1 && (");
    expect(page).toContain("{w.href && (");
  });
});

describe("a Postgres contractor's page carries one number, in one field", () => {
  const v = contractorDetailFromCore(core(), [coreReview], names);

  it("links by the slug, and the id only when there is none", () => {
    expect(v.canonicalPath).toBe("/contractor/moassasat-albinaa-7h3k");
    expect(contractorDetailFromCore(core({ slug: null }), [], names).canonicalPath)
      .toBe("/contractor/01890a5d-ac96-774b-bcce-b302099d0001");
  });

  it("a Postgres page carries NO contact number (owner, 10 Nov), and no write key, no reviewer key", () => {
    expect(v.phone).toBe("");
    expect(v.whatsapp).toBe("");
    expect(v.writeKey).toBeNull();
    expect(v.reviews[0].raterKey).toBeNull();
    expect(JSON.stringify(v)).not.toContain("552170006");
    expect(pageActions(v, "firebase")).toEqual({ review: false, reply: false, leadCounter: false, chat: false, save: false, report: false, invite: false });
  });

  it("the account id, which the directory's API answers to anybody, keys the save, the review form and the reply, and nothing else (W-2u, W-6a, W-6b)", () => {
    expect(v.saveKey).toBe("01890a5d-ac96-774b-bcce-b302099d0001");
    // Beside saveKey, only the address carries it, and only for a row with no slug.
    const { saveKey: _saveKey, ...rest } = v;
    expect(JSON.stringify(rest)).not.toContain("01890a5d-ac96-774b-bcce-b302099d0001");
    // The save, the review form, the reply and the lead counter stand in a build for the new backend, by that id (B7, F1,
    // B1, F3, and W-8k: C9). The lead counter was false here until W-8k, which makes that untrue by design; the
    // invitation (W-8l) is the new backend's alone; the report menu, false here until W-10a, by the same id (O1 and M2
    // by account); and «مراسلة», false here until W-14c, by the same id (J2 by account).
    expect(pageActions(v, "api")).toEqual({ review: true, reply: true, leadCounter: true, chat: true, save: true, report: true, invite: true });
    // With no id to address, none of them on the new backend.
    expect(pageActions({ ...v, saveKey: null }, "api")).toEqual({ review: false, reply: false, leadCounter: false, chat: false, save: false, report: false, invite: false });
  });

  it("a body that STILL carries numbers (an older server) is not read: the page gets none", () => {
    const w = contractorDetailFromCore(core({ phone: PHONE, whatsapp: PROVED_WA } as unknown as Partial<CoreDetail>), [], names);
    expect([w.phone, w.whatsapp]).toEqual(["", ""]);
    expect(JSON.stringify(w)).not.toContain(PROVED_WA);
  });

  it("a nameless contractor reads «مقاول», never a number", () => {
    expect(contractorDetailFromCore(core({ name: "  " }), [], names).name).toBe("مقاول");
  });

  it("verification is the badge or «غير موثق», never an in-between state", () => {
    expect(v.verificationLine).toBe("حالة التوثيق: غير موثق");
    expect(contractorDetailFromCore(core({ verified: true }), [], names).verificationLine)
      .toBe("حساب موثّق — تم التحقق من هويته.");
  });

  it("the card's wording and floor for the response, the Riyadh day for the join date", () => {
    expect([v.response, v.respondsFast]).toEqual(["خلال ساعة", true]);
    expect(contractorDetailFromCore(core({ avgResponseMinutes: null }), [], names).response).toBeNull();
    expect(v.joinedAt?.toISOString()).toBe("2025-01-01T21:00:00.000Z");
  });

  it("the works strip and the total are different numbers, and the total is the heading's", () => {
    expect([v.portfolio.length, v.portfolioTotal, v.jobsDone, v.hourlyRate]).toEqual([1, 14, 2, "200 ريال"]);
    expect(v.portfolio[0].when?.toISOString()).toBe("2025-03-03T21:00:00.000Z");
    expect(contractorDetailFromCore(core({ portfolio: [{ ...core().portfolio[0], completedOn: null }] }), [], names)
      .portfolio[0].when).toBeNull();
  });

  it("a rating needs a review and a positive average", () => {
    expect(v.rating).toEqual({ value: 4.5, count: 4 });
    expect(contractorDetailFromCore(core({ ratingCount: 0, ratingAvg: 4 }), [], names).rating).toBeNull();
  });

  it("a review's reply and its time", () => {
    expect(v.reviews[0].reply).toBeNull();
    expect(v.reviews[0].when?.toISOString()).toBe("2025-02-02T07:00:00.000Z");
    expect(contractorDetailFromCore(core(), [{ ...coreReview, reply: "شكرا", writtenAt: "garbage" }], names)
      .reviews[0]).toMatchObject({ reply: "شكرا", when: null });
  });

  it("trades are listed primary first, then by ordinal", () => {
    expect(tradeOrder(core().trades)).toEqual([7, 9]);
  });
});

describe("the related rail", () => {
  const card = (href: string) => ({ href }) as ContractorCardView;
  const view = (over: Partial<ContractorDetailView> = {}) =>
    ({ ...contractorDetailFromCore(core(), [], names), ...over }) as ContractorDetailView;

  it("asks for the primary trade in the contractor's city, and never shows the page's own card", async () => {
    const asked: unknown[] = [];
    const cards = await relatedFrom(view(), async (opts) => {
      asked.push(opts);
      return { cards: [card("/contractor/moassasat-albinaa-7h3k"), card("/contractor/a"), card("/contractor/b")] };
    });
    expect(asked).toEqual([{ service: "سباك", location: "الرياض", byRating: false, cursor: null, limit: 5 }]);
    expect(cards.map((c) => c.href)).toEqual(["/contractor/a", "/contractor/b"]);
  });

  it("widens to the Kingdom when fewer than two are nearby, and shows at most four", async () => {
    const asked: Array<{ location?: string | null }> = [];
    const cards = await relatedFrom(view(), async (opts) => {
      asked.push(opts);
      return opts.location
        ? { cards: [card("/contractor/a")] }
        : { cards: ["a", "b", "c", "d", "e"].map((x) => card(`/contractor/${x}`)) };
    });
    expect(asked.map((a) => a.location)).toEqual(["الرياض", null]);
    expect(cards).toHaveLength(4);
  });

  it("no trade, no rail, and no query", async () => {
    let calls = 0;
    expect(await relatedFrom(view({ trades: [] }), async () => { calls++; return { cards: [] }; })).toEqual([]);
    expect(calls).toBe(0);
  });
});

describe("the page from Postgres: a redirect for every address that is not the slug", () => {
  const catalogue: PlaceCatalogue = {
    regions: [{ id: 1, name: "الرياض" }],
    cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }],
    districts: [],
  };
  const places = makePlaces(async () => catalogue);
  const trades = makeTrades(async () => [{ id: 7, label: "سباك" }, { id: 9, label: "كهربائي" }]);

  /** A database that answers C2's resolve, C2's body and C3's page by what each selects. */
  function fakeDb(resolveRow: Record<string, unknown> | null, legacyId: string | null = null) {
    const seen: string[] = [];
    const db = {
      query: async (sql: string) => {
        seen.push(sql);
        if (/slug_resolve/.test(sql)) return { rows: [{ id: legacyId }] };
        if (/SELECT id, slug FROM contractor_directory/.test(sql)) return { rows: resolveRow ? [resolveRow] : [] };
        if (/FROM reviews/.test(sql)) return { rows: [] };
        return { rows: [] };
      },
    };
    return { db, seen };
  }

  it("the old phone address redirects to the slug", async () => {
    // The slug lookup misses, the legacy door answers, and the directory admits the id.
    const seen: string[] = [];
    let directoryCalls = 0;
    const db = {
      query: async (sql: string) => {
        seen.push(sql);
        if (/slug_resolve/.test(sql)) return { rows: [{ id: "01890a5d-ac96-774b-bcce-b302099d0001" }] };
        if (/SELECT id, slug FROM contractor_directory/.test(sql)) {
          return { rows: directoryCalls++ === 0 ? [] : [{ id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "moassasat-albinaa-7h3k" }] };
        }
        return { rows: [] };
      },
    };
    expect(await contractorPageFromPostgres(db, places, trades, PHONE))
      .toEqual({ kind: "redirect", to: "/contractor/moassasat-albinaa-7h3k" });
  });

  it("an address nobody holds is missing, and asks for no body", async () => {
    const { db, seen } = fakeDb(null);
    expect(await contractorPageFromPostgres(db, places, trades, "nobody-here")).toEqual({ kind: "missing" });
    expect(seen.some((s) => /portfolio_total/.test(s))).toBe(false);
    expect(await contractorPageFromPostgres(db, places, trades, "  ")).toEqual({ kind: "missing" });
  });

  it("the page reads the newest reviews, one C3 page as the app's profile holds it (B2)", () => {
    expect(REVIEWS_PAGE).toBe(15);
  });
});

describe("the sitemap's contractor pages from Postgres (8d)", () => {
  const db = (n: number, slug = (i: number) => `abu-ahmad-${i}`) => ({
    query: async () => ({ rows: Array.from({ length: n }, (_, i) => ({ slug: slug(i) })) }),
  });

  it("name addresses, encoded, and not truncated below the cap", async () => {
    const out = await contractorSitemapFromPostgres(db(2, (i) => (i === 0 ? "أبو-أحمد-7h3k" : "abu-ahmad")));
    expect(out).toEqual({
      paths: [`/contractor/${encodeURIComponent("أبو-أحمد-7h3k")}`, "/contractor/abu-ahmad"],
      truncated: false,
    });
  });

  it("a directory past the cap says so; one of exactly the cap does not", async () => {
    // Core asks for one row past the cap: 5,001 rows back means somebody was left out.
    const over = await contractorSitemapFromPostgres(db(5001));
    expect([over.paths.length, over.truncated]).toEqual([5000, true]);
    const exactly = await contractorSitemapFromPostgres(db(5000));
    expect([exactly.paths.length, exactly.truncated]).toEqual([5000, false]);
  });
});


describe("the ratings card's numbers and where it goes (each_worker_page.dart's PublicRatingsCard, phase 2)", () => {
  it("the overall as served, read by the app's rules; the door's address by the slug, none without one; nothing off Postgres", () => {
    const v = contractorDetailFromCore(core({ overall: { count: 7, avg: 4.3 } }), [], names);
    expect(v.overall).toEqual({ count: 7, avg: 4.3 });
    expect(v.ratingsPath).toBe(`/contractor/${encodeURIComponent(core().slug ?? "")}/reviews`);
    // An average outside one to five is no number to draw, and a zero count no rating (ratings.ts's tally).
    expect(contractorDetailFromCore(core({ overall: { count: 0, avg: 4 } }), [], names).overall).toEqual({ count: 0, avg: null });
    expect(contractorDetailFromCore(core({ slug: null }), [], names).ratingsPath).toBeNull();
    const fs = detailFromUser(user(), [fsReview]);
    expect([fs.overall, fs.ratingsPath]).toEqual([null, null]);
  });
});
