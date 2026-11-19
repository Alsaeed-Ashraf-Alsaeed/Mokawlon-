// منصة مقاولون — G2's list on the project's page (0391; the owner, 9 Nov, items 15 and 17: "a rate and comment"):
// «تقييمات المقاولين لصاحب الطلب», the customer's ratings as a customer, each its stars, comment and the customer's
// reply, never who wrote them; D2's three with the page and «عرض المزيد» for the rest, through core's page read as the
// page reads. The words are the app's (agreed with the app's lane, 9 Nov).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const db = vi.hoisted(() => ({ asked: [] as { sql: string; params: unknown[] }[], rows: [] as Record<string, unknown>[] }));
vi.mock("@/lib/postgres/reader", () => ({
  publicReader: async () => ({
    query: async (sql: string, params: unknown[] = []) => { db.asked.push({ sql, params }); return { rows: db.rows }; },
  }),
}));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
// The Firestore read requestPage.ts also exports is server-only and unused here.
vi.mock("@/lib/data/requests", () => ({ getRequestByDate: async () => null }));
// The page's loader, stood in for its one test; «عرض المزيد»'s loader (`morePosterReviews`) is the real one.
const page = vi.hoisted(() => ({ view: null as unknown }));
vi.mock("@/lib/data/requestPage", async (original) => ({
  ...(await original<object>()),
  loadRequestPage: async () => ({ kind: "page", view: page.view }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

import { PosterReviews } from "@/components/PosterReviews";
import { morePosterReviews } from "@/lib/data/requestPage";
import { LOAD_MORE, LOAD_MORE_FAILED } from "@/lib/models/allReviews";
import {
  POSTER_REPLY_LABEL, POSTER_REVIEW_AUTHOR, POSTER_REVIEWS_TITLE, requestDetailFromCore, detailFromRequest,
  type PosterReviewView,
} from "@/lib/models/requestDetail";
import type { MorePage } from "@/components/layout/AppendList";
import { askedServiceFromJson } from "@/lib/models/askedService";
import { encodeCursor } from "../../../../backend/core/src/cursor.ts";
import type { RequestDetail as CoreDetail } from "../../../../backend/core/src/request-detail.ts";

const ID = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const REVIEW = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a77";
const core = (posterReviews: CoreDetail["posterReviews"]): CoreDetail => ({
  id: ID, slug: "sabaka-riyadh-7h3k9q", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null,
  projectTypeKey: null, contractScope: null, budgetMin: null, budgetMax: null, isUrgent: false, status: "open",
  applicationsCount: 0, views: 0, publishedAt: "2026-03-04T09:00:00.000Z", specs: {}, trades: [], sitePhotos: [],
  inspirationPhotos: [], posterFirstName: "", posterImageUrl: null, customerBlockedByCaller: false, posterRating: { average: 3.8, count: 5 },
  posterReviews, cancelledAt: null, siteLocation: null,
});
const TWO: PosterReviewView[] = [
  { rate: 4.5, body: "أنصح بالعمل معه", reply: null, when: "2026-11-08T10:00:00.000Z" },
  { rate: 2.5, body: "", reply: "تأخرت المواد من المورد", when: "2026-11-01T10:00:00.000Z" },
];
const html = (list: { items: PosterReviewView[]; nextCursor: string | null }) =>
  renderToStaticMarkup(createElement(PosterReviews, { projectId: ID, list }));
/** The `load` the section hands «عرض المزيد»: the Server Function, called as the browser's click calls it. */
const loadOf = (list: { items: PosterReviewView[]; nextCursor: string | null }) => {
  const find = (n: ReactNode): ((c: string) => Promise<MorePage>) | null => {
    if (!isValidElement(n)) return Array.isArray(n) ? n.map(find).find((x) => x) ?? null : null;
    const props = (n as ReactElement<{ load?: (c: string) => Promise<MorePage>; children?: ReactNode }>).props;
    return props.load ?? find(props.children);
  };
  return find(PosterReviews({ projectId: ID, list }));
};
const row = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a${String(i).padStart(2, "0")}`, rate: "4.0", body: `تعليق ${i}`, reply: null,
  replied_at: null, written_at: new Date(Date.UTC(2026, 9, 30 - i, 10)), legacy: false,
  sort_key: `2026-10-${String(30 - i).padStart(2, "0")} 10:00:00.123456+00`, ...extra,
});

beforeEach(() => { db.asked.length = 0; db.rows = []; vi.stubEnv("MOKAWLON_PUBLIC_READS", "postgres"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("the words, the app's", () => {
  it("the heading, the author line, the reply's label, and «عرض المزيد» and its failure", () => {
    expect(POSTER_REVIEWS_TITLE).toBe("تقييمات المقاولين لصاحب الطلب");
    expect(POSTER_REVIEW_AUTHOR).toBe("مقاول");
    expect(POSTER_REPLY_LABEL).toBe("رد صاحب الطلب");
    expect(LOAD_MORE).toBe("عرض المزيد");
    expect(LOAD_MORE_FAILED).toBe("تعذر تحميل المزيد، حاول مرة أخرى");
  });
});

describe("the page's shape", () => {
  it("a Postgres page carries D2's ratings, each its stars, comment, reply and time, and the cursor; nothing else of them", () => {
    const view = requestDetailFromCore(core({
      items: [{ rate: 4.5, body: "أنصح بالعمل معه", reply: "شكرًا", repliedAt: "2026-11-09T10:00:00.000Z",
        writtenAt: "2026-11-08T10:00:00.000Z", legacy: true }],
      nextCursor: "c1",
    }), { trades: [], city: "الرياض" });
    expect(view.posterReviews).toEqual({
      items: [{ rate: 4.5, body: "أنصح بالعمل معه", reply: "شكرًا", when: "2026-11-08T10:00:00.000Z" }], nextCursor: "c1",
    });
  });

  it("a Firestore page has no list", () => {
    const view = detailFromRequest(askedServiceFromJson({
      serviceDetails: "ترميم دورة مياه", location: "الرياض", status: "open", applicationsCount: 0, views: 0, services: [],
      images: [], inspirationImages: [], isUrgent: false, specs: {}, date: "2026-07-15 19:33:53.661033",
    }, { customerPhone: "", id: "2026-07-15 19:33:53.661033" }));
    // The control: it is a page, with the request's words.
    expect(view.details).toBe("ترميم دورة مياه");
    expect(view.posterReviews).toBeNull();
  });
});

describe("the section", () => {
  it("each rating: «مقاول», the stars and when, the comment, and the customer's reply under it in its own words", () => {
    const out = html({ items: TWO, nextCursor: null });
    expect(out).toContain(POSTER_REVIEWS_TITLE);
    expect(out.split(`>${POSTER_REVIEW_AUTHOR}<`).length - 1).toBe(2);
    expect(out).toContain("أنصح بالعمل معه");
    expect(out).toContain("تأخرت المواد من المورد");
    expect(out.split(POSTER_REPLY_LABEL).length - 1).toBe(1);
    expect(out).not.toContain("رد المقاول");
    // No more to show: no control.
    expect(out).not.toContain(LOAD_MORE);
  });

  it("more to show: «عرض المزيد» is a button — there is no page of its own to link to", () => {
    const out = html({ items: TWO, nextCursor: "c1" });
    expect(out).toMatch(new RegExp(`<button[^>]*>${LOAD_MORE}`));
    expect(out).not.toMatch(/<a [^>]*>عرض المزيد/);
  });

  it("nobody's ratings yet: no section at all (the panel says «لا يوجد تقييم بعد»)", () => {
    expect(html({ items: [], nextCursor: null })).toBe("");
  });
});

describe("«عرض المزيد»", () => {
  it("the next page, by the project's id and the cursor, read as the page reads; drawn as the first three are", async () => {
    db.rows = [row(1, { reply: "رد العميل" }), row(2)];
    const cursor = encodeCursor("newest", "2026-10-29 10:00:00.123456+00", REVIEW);
    const page = await loadOf({ items: TWO, nextCursor: cursor })!(cursor);
    expect(db.asked).toHaveLength(1);
    expect(db.asked[0].sql).toContain("FROM request_shown r");
    expect(db.asked[0].sql).toContain("request_poster_reviews(r.id, $2::timestamptz, $3::uuid, $4::int)");
    expect(db.asked[0].params).toEqual([ID, "2026-10-29 10:00:00.123456+00", REVIEW, 16]);
    expect(page.next).toBeNull();
    expect(page.href).toBeNull();
    const out = renderToStaticMarkup(createElement("ul", null, page.rows));
    expect(out).toContain("تعليق 1");
    expect(out).toContain("تعليق 2");
    expect(out).toContain(POSTER_REPLY_LABEL);
  });

  it("a full page says there is more, by the last row kept", async () => {
    db.rows = Array.from({ length: 16 }, (_, i) => row(i + 1));
    const page = await morePosterReviews(ID, encodeCursor("newest", "2026-10-30 10:00:00.123456+00", REVIEW));
    expect(page?.items).toHaveLength(15);
    expect(page?.nextCursor).toBe(encodeCursor("newest", String(db.rows[14].sort_key), String(db.rows[14].id)));
  });

  it("a cursor core refuses, a project no longer shown, and a Firestore build: nothing added, the list says so", async () => {
    const bad = await loadOf({ items: TWO, nextCursor: "x" })!("not-a-cursor");
    expect(bad).toEqual({ rows: null, next: null, href: null, failed: LOAD_MORE_FAILED });
    expect(db.asked).toHaveLength(0);
    db.rows = [];   // request_shown has no row: the project is not shown
    expect(await morePosterReviews(ID, encodeCursor("newest", "2026-10-30 10:00:00.123456+00", REVIEW))).toBeNull();
    vi.stubEnv("MOKAWLON_PUBLIC_READS", "firestore");
    db.asked.length = 0;
    expect(await morePosterReviews(ID, encodeCursor("newest", "2026-10-30 10:00:00.123456+00", REVIEW))).toBeNull();
    expect(db.asked).toHaveLength(0);
  });
});

describe("the project page", () => {
  const find = (n: ReactNode): ReactElement | null => {
    if (Array.isArray(n)) return n.map(find).find((x) => x) ?? null;
    if (!isValidElement(n)) return null;
    if (n.type === PosterReviews) return n;
    return find((n.props as { children?: ReactNode }).children);
  };
  it("draws the section with the project's id and D2's list on a Postgres page, and none on a Firestore page", async () => {
    const { default: RequestPage } = await import("@/app/requests/[slug]/page");
    page.view = requestDetailFromCore(core({ items: [{ rate: 4, body: "عميل متعاون", reply: null, repliedAt: null,
      writtenAt: "2026-11-08T10:00:00.000Z", legacy: false }], nextCursor: null }), { trades: [], city: "الرياض" });
    const drawn = find(await RequestPage({ params: Promise.resolve({ slug: "sabaka-riyadh-7h3k9q" }) }));
    expect(drawn?.props).toEqual({ projectId: ID, list: { items: [{ rate: 4, body: "عميل متعاون", reply: null,
      when: "2026-11-08T10:00:00.000Z" }], nextCursor: null } });
    page.view = { ...(page.view as object), posterReviews: null };
    expect(find(await RequestPage({ params: Promise.resolve({ slug: "sabaka-riyadh-7h3k9q" }) }))).toBeNull();
  });
});
