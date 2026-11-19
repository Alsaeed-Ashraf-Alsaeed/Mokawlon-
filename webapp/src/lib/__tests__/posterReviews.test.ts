// منصة مقاولون — a project's page draws no rating of its customer (a115085a; the owner, 10 Nov 2026: «remove the ratings
// from that page it should be in the user details page only»): neither the stars «تقييم صاحب الطلب» nor the list
// «تقييمات المقاولين لصاحب الطلب» — they are on the person's profile, which the page's publisher block opens. The app's
// widgets for them went as unused code (c681900d), and so did the site's (PosterReviews, its «عرض المزيد» loader, the
// stars' label). The model keeps both fields, as the app's AskedService does (asked_service_model.dart).
import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
const page = vi.hoisted(() => ({ view: null as unknown }));
vi.mock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => ({ kind: "page", view: page.view }) }));

import { requestDetailFromCore, detailFromRequest } from "@/lib/models/requestDetail";
import { askedServiceFromJson } from "@/lib/models/askedService";
import type { RequestDetail as CoreDetail } from "../../../../backend/core/src/request-detail.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");
const ID = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const STARS = "تقييم صاحب الطلب";
const LIST = "تقييمات المقاولين لصاحب الطلب";
const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: ID, slug: "sabaka-riyadh-7h3k9q", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null,
  projectTypeKey: null, contractScope: null, budgetMin: null, budgetMax: null, isUrgent: false, status: "open",
  applicationsCount: 0, views: 0, publishedAt: "2026-03-04T09:00:00.000Z", specs: {}, trades: [], sitePhotos: [],
  inspirationPhotos: [], posterFirstName: "سعد", posterImageUrl: null, customerBlockedByCaller: false,
  posterRating: { average: 3.8, count: 5 },
  posterReviews: {
    items: [{ rate: 4.5, body: "عميل متعاون جدا", reply: "شكرًا لكم", repliedAt: "2026-11-09T10:00:00.000Z",
      writtenAt: "2026-11-08T10:00:00.000Z", legacy: false }],
    nextCursor: "c1",
  },
  cancelledAt: null, siteLocation: null, ...over,
});

/** Every string the page's tree carries, in its children and in every prop, and every object handed to an element. */
function carried(n: unknown, words: string[] = [], handed: unknown[] = []): { words: string[]; handed: unknown[] } {
  if (Array.isArray(n)) { for (const c of n) carried(c, words, handed); return { words, handed }; }
  if (typeof n === "string" || typeof n === "number") { words.push(String(n)); return { words, handed }; }
  if (!isValidElement(n)) return { words, handed };
  for (const v of Object.values(n.props as Record<string, unknown>)) {
    if (typeof v === "string") words.push(v);
    else if (Array.isArray(v) || isValidElement(v)) carried(v, words, handed);
    else if (v && typeof v === "object") handed.push(v);
  }
  return { words, handed };
}

describe("the app", () => {
  it("its project page draws no rating of its customer, and no widget left in the app says either heading", () => {
    const dart = repo("mobile-app/lib/ui/pages/full_asked_service_page.dart");
    // The control: this is the page that draws the publisher, under the photos.
    expect(dart).toContain("FadeSlideIn(child: _posterBlock()),");
    expect(dart).not.toContain(STARS);
    expect(dart).not.toContain(LIST);
    expect(dart).not.toMatch(/posterRating|posterReviews|PosterRatingPill|PosterReviewsList/);
    const lib = join(ROOT, "mobile-app/lib");
    const files = (readdirSync(lib, { recursive: true }) as string[]).filter((f) => f.endsWith(".dart"));
    expect(files.length).toBeGreaterThan(100);
    const saying = files.filter((f) => {
      const text = readFileSync(join(lib, f), "utf8");
      return text.includes(LIST) || text.includes(`'${STARS}'`) || /class PosterRatingPill|class PosterReviewsList/.test(text);
    });
    expect(saying).toEqual([]);
  });

  it("its model keeps both fields, as the site's view does", () => {
    const model = repo("mobile-app/lib/data/models/asked_service_model.dart");
    expect(model).toMatch(/PosterRating\? posterRating;/);
    expect(model).toMatch(/PosterReviewsPage\? posterReviews;/);
  });
});

describe("the view keeps them, carried as D2 sent them", () => {
  it("a Postgres page carries D2's stars and ratings, each its stars, comment, reply and time, and the cursor", () => {
    const view = requestDetailFromCore(core(), { trades: [], city: "الرياض" });
    expect(view.posterRating).toEqual({ average: 3.8, count: 5 });
    expect(view.posterReviews).toEqual({
      items: [{ rate: 4.5, body: "عميل متعاون جدا", reply: "شكرًا لكم", when: "2026-11-08T10:00:00.000Z" }], nextCursor: "c1",
    });
    expect(requestDetailFromCore(core({ posterRating: { average: null, count: 0 } }), { trades: [], city: null }).posterRating)
      .toEqual({ average: null, count: 0 });
  });

  it("a Firestore page has neither", () => {
    const view = detailFromRequest(askedServiceFromJson({
      serviceDetails: "ترميم دورة مياه", location: "الرياض", status: "open", applicationsCount: 0, views: 0, services: [],
      images: [], inspirationImages: [], isUrgent: false, specs: {}, date: "2026-07-15 19:33:53.661033",
    }, { customerPhone: "", id: "2026-07-15 19:33:53.661033" }));
    expect(view.details).toBe("ترميم دورة مياه");
    expect([view.posterRating, view.posterReviews]).toEqual([null, null]);
  });
});

describe("the site's project page draws neither", () => {
  it("a page whose view carries the customer's stars and ratings says neither heading, no comment, no reply, hands them to nothing", async () => {
    const view = requestDetailFromCore(core(), { trades: ["سباك"], city: "الرياض" });
    page.view = view;
    const { default: RequestPage } = await import("@/app/requests/[slug]/page");
    const tree = (await RequestPage({ params: Promise.resolve({ slug: "sabaka-riyadh-7h3k9q" }) })) as ReactNode;
    const { words, handed } = carried(tree);
    const text = words.join(" ");
    // The control: the walk reads the page's words — the publisher's name and the description are in it.
    expect(words).toContain("سعد");
    expect(words).toContain("ترميم دورة مياه");
    for (const w of [STARS, LIST, "عميل متعاون جدا", "شكرًا لكم", "3.8", "5 تقييم"]) expect(text, w).not.toContain(w);
    expect(handed).not.toContain(view.posterRating);
    expect(handed).not.toContain(view.posterReviews);
    expect(handed).not.toContain(view.posterReviews!.items);
  });

  it("the site's widgets for them are gone with the app's", () => {
    expect(existsSync(join(ROOT, "webapp/src/components/PosterReviews.tsx"))).toBe(false);
    const model = repo("webapp/src/lib/models/requestDetail.ts");
    expect(model).not.toMatch(/export function posterRatingLabel|POSTER_REVIEWS_TITLE|POSTER_REPLY_LABEL/);
    expect(repo("webapp/src/lib/data/requestPage.ts")).not.toContain("morePosterReviews");
  });
});
