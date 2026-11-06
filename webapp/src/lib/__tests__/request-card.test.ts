// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return {
    CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});

import { RequestCard } from "@/components/RequestCard";
import { cardFromRequest, requestCardFromCore, type RequestCardView } from "@/lib/models/requestCard";
import {
  askedServiceFromJson, budgetLabel, locationLabel, requestTitle, requestSlug, type AskedServiceModel,
} from "@/lib/models/askedService";
import { requestCompleteness } from "@/lib/models/completeness";
import type { RequestCard as CoreCard } from "../../../../backend/core/src/requests.ts";

/** THE REQUESTS CARD'S PUBLIC SURFACE (7a), written out: editing it changes what the board publishes. */
const CARD_KEYS = [
  "applicationsCount", "budget", "details", "href", "isUrgent", "photoCount", "place",
  "postedAt", "poster", "readiness", "status", "title", "views",
];

const PHONE = "+9665XXXXXXXX";
const request = (over: Record<string, unknown> = {}): AskedServiceModel => askedServiceFromJson({
  customerPhone: PHONE, customerName: "CUSTOMER-NAME-SENTINEL", customerImageUrl: "https://x/CUSTOMER.webp",
  serviceDetails: "ترميم دورة مياه\nالسطر الثاني", location: "الرياض", status: "open",
  reviewNote: "REVIEW-NOTE-SENTINEL", applicationsCount: 2, views: 11,
  services: ["سباك", "كهربائي"], budgetMin: 5000, budgetMax: 9000,
  images: ["https://x/a.webp", "https://x/b.webp"], inspirationImages: [],
  isUrgent: false, locationUrl: "https://maps.app.goo.gl/LOCATION-SENTINEL", projectType: "", specs: {},
  date: "2026-07-15 19:33:53.661033", ...over,
}, { customerPhone: PHONE, id: "2026-07-15 19:33:53.661033" });

const core = (over: Partial<CoreCard> = {}): CoreCard => ({
  id: "01890a5d-ac96-774b-bcce-b302099c0001", slug: "sabaka-riyadh-7h3k9q",
  details: "ترميم دورة مياه\nالسطر الثاني", cityId: 3, regionId: 1, districtId: 42,
  projectTypeKey: "renovation", contractScope: "supplyAndInstall", budgetMin: 5000, budgetMax: 9000,
  isUrgent: false, applicationsCount: 2, publishedAt: "2026-03-04T09:00:00.000Z", views: 11,
  trades: [7, 9], photoCount: 2, status: "open", posterFirstName: "سارة", ...over,
});
const names = { trades: ["سباك", "كهربائي"], city: "الرياض" };

describe("a Firestore request as a card says what the board said before", () => {
  const CASES: Record<string, Record<string, unknown>> = {
    full: {},
    noServices: { services: [] },
    noServicesNoDetails: { services: [], serviceDetails: "" },
    longFirstLine: { services: [], serviceDetails: `${"ط".repeat(90)}\nثانٍ` },
    noBudget: { budgetMin: 0, budgetMax: 0 },
    ceilingOnly: { budgetMin: 0, budgetMax: 9000 },
    floorOnly: { budgetMin: 5000, budgetMax: 0 },
    sameBounds: { budgetMin: 7000, budgetMax: 7000 },
    noLocation: { location: "" },
    urgentClosed: { isUrgent: true, status: "closed" },
    noImages: { images: [] },
  };
  for (const [name, over] of Object.entries(CASES)) {
    it(name, () => {
      const r = request(over);
      const c = cardFromRequest(r);
      expect(c.title).toBe(requestTitle(r));
      expect(c.budget).toBe(budgetLabel(r));
      expect(c.place).toBe(locationLabel(r));
      expect(c.href).toBe(`/requests/${requestSlug(r)}`);
      expect(c.readiness).toBe(requestCompleteness(r).readiness);
      expect(c.photoCount).toBe(r.images.length);
    });
  }

  it("and the labels are these words — the comparison above is not two copies agreeing on nothing", () => {
    const c = cardFromRequest(request());
    expect(c.title).toBe("سباك · كهربائي");
    expect(c.budget).toBe("5,000 – 9,000 ريال");
    expect(c.place).toBe("الرياض");
    expect(cardFromRequest(request({ location: "" })).place).toBe("مدينة غير محددة");
    expect(cardFromRequest(request({ budgetMin: 0, budgetMax: 9000 })).budget).toBe("حتى 9,000 ريال");
  });
});

describe("the card carries its pinned keys and nothing about the customer", () => {
  it("both mappers produce exactly the pinned keys", () => {
    expect(Object.keys(cardFromRequest(request())).sort()).toEqual(CARD_KEYS);
    expect(Object.keys(requestCardFromCore(core(), names)).sort()).toEqual(CARD_KEYS);
  });

  it("NO PHONE, NO NAME, NO REVIEW NOTE, NO MAPS LINK, NO PHOTO, from either database", () => {
    for (const c of [cardFromRequest(request()), requestCardFromCore(core(), names)]) {
      const json = JSON.stringify(c);
      for (const s of ["SENTINEL", "+9665", "customerId", "01890a5d"]) expect(json, s).not.toContain(s);
    }
  });

  it("the Postgres card reads the same request the same way", () => {
    const pg = requestCardFromCore(core(), names);
    const fs = cardFromRequest(request());
    for (const k of ["title", "details", "place", "budget", "isUrgent", "applicationsCount", "views", "photoCount"] as const) {
      expect(pg[k], k).toEqual(fs[k]);
    }
    expect(pg.href).toBe("/requests/sabaka-riyadh-7h3k9q");
    expect(pg.postedAt?.toISOString()).toBe("2026-03-04T09:00:00.000Z");
  });

  it("the heading falls back the way requestTitle does: no trades, then the first line, then the generic", () => {
    const noTrades = requestCardFromCore(core({ trades: [] }), { trades: [], city: null });
    expect(noTrades.title).toBe("ترميم دورة مياه");
    expect(noTrades.place).toBe("مدينة غير محددة");
    const long = requestCardFromCore(core({ trades: [], details: `${"ط".repeat(90)}\nثانٍ` }), { trades: [], city: null });
    expect(long.title).toHaveLength(71);
    expect(long.title.endsWith("…")).toBe(true);
    expect(requestCardFromCore(core({ trades: [], details: "" }), { trades: [], city: null }).title).toBe("طلب مشروع");
  });

  it("THE BRIEF IS PUBLIC (0316): the card carries it as the database gave it, to a card read as nobody", () => {
    // Until 0316 a Postgres card read as nobody carried `null` here (0305's gate).
    const pg = requestCardFromCore(core({ details: "ترميم دورة مياه\nمع تغيير البلاط" }), names);
    expect(pg.details).toBe("ترميم دورة مياه\nمع تغيير البلاط");
    expect(requestCardFromCore(core({ details: "" }), names).details).toBe("");
  });

  it("a Postgres card has NO readiness chip, says the state its row holds (0317), and never a state the view must not", () => {
    const pg = requestCardFromCore(core(), names);
    expect(pg.readiness).toBeNull();
    expect(pg.status).toBe("open");
    // THE CLOSED TAB: each card carries its own state, and its chip says it.
    for (const status of ["closed", "inProgress", "completed"]) {
      expect(requestCardFromCore(core({ status }), names).status, status).toBe(status);
    }
    // A state `request_shown` must never hold, or one this site does not know, reads as closed —
    // never as itself, never as open. A card echoing the column raw would report whatever a
    // widened view let through (`mokawlon-47` pinned the constant this replaces for that
    // reason); 7b's page keeps the same rule.
    for (const status of ["pending", "rejected", "archived", ""]) {
      expect(requestCardFromCore(core({ status }), names).status, status).toBe("closed");
    }
  });

  it("THE POSTER'S FIRST NAME (0318) is the one thing of the customer a Postgres card carries; none is null, and a Firestore card carries none", () => {
    expect(requestCardFromCore(core(), names).poster).toBe("سارة");
    expect(requestCardFromCore(core({ posterFirstName: "" }), names).poster).toBeNull();
    expect(cardFromRequest(request()).poster).toBeNull();
  });

  it("absence is null or zero, never a stand-in", () => {
    const pg = requestCardFromCore(core({ budgetMin: null, budgetMax: null, publishedAt: "", slug: null }), { trades: [], city: null });
    expect(pg.budget).toBeNull();
    expect(pg.postedAt).toBeNull();
    expect(pg.href).toBe(`/requests/${core().id}`);
    // A zero bound is "not stated", as it is on Firestore.
    expect(requestCardFromCore(core({ budgetMin: 0, budgetMax: 0 }), names).budget).toBeNull();
  });
});

describe("the card as it renders", () => {
  const render = (card: RequestCardView) =>
    renderToStaticMarkup(createElement("ul", null, createElement(RequestCard, { request: card, index: 0 })));

  it("an all-empty card prints no 'null' and no NaN", () => {
    const empty: RequestCardView = {
      href: "/requests/x", title: "طلب مشروع", details: "", place: "مدينة غير محددة", budget: null,
      postedAt: null, status: "open", isUrgent: false, applicationsCount: 0, views: 0, photoCount: 0,
      readiness: null, poster: null,
    };
    const html = render(empty);
    expect(html).not.toMatch(/null|NaN|undefined/);
    expect(html).toContain("طلب مشروع");
    // No brief, no paragraph — not an empty one.
    expect(html).not.toContain("line-clamp-2");
    expect(render({ ...empty, details: "نص" })).toContain("line-clamp-2");
  });

  it("a full card renders its link, heading, brief, place, budget and counts; the chip only when quotable", () => {
    const c = cardFromRequest(request());
    const html = render({ ...c, readiness: "quotable" });
    expect(html).toContain('href="/requests/');
    expect(html).toContain("سباك · كهربائي");
    expect(html).toContain("5,000 – 9,000 ريال");
    expect(html).toContain("2 عرض");
    expect(html).toContain("11 مشاهدة");
    expect(html).toContain("2 صورة");
    expect(html).toContain("جاهز للتسعير");
    expect(render({ ...c, readiness: "thin" })).not.toContain("جاهز للتسعير");
    expect(render({ ...c, readiness: null })).not.toContain("جاهز للتسعير");
    expect(render({ ...c, isUrgent: true })).toContain("عاجل");
    expect(render({ ...c, status: "closed" })).toContain("مغلق");
    expect(render({ ...c, poster: "سارة" })).toContain("بواسطة سارة");
    expect(render({ ...c, poster: null })).not.toContain("بواسطة");
    // «عاجل» only on an open card, as the app shows it: never beside «مغلق», «قيد التنفيذ» or «مكتمل».
    for (const status of ["closed", "inProgress", "completed"] as const) {
      const html = render({ ...c, isUrgent: true, status });
      expect(html, status).not.toContain("عاجل");
      expect(html, status).toContain(({ closed: "مغلق", inProgress: "قيد التنفيذ", completed: "مكتمل" })[status]);
    }
  });
});

describe("the card's words break to its width (CARD-WRAP; rev11's note on FR15)", () => {
  const SRC = join(__dirname, "..", "..");
  const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
  // WHAT THE BUILD MAKES OF THE CLASS, NOT ITS SPELLING (FR15's re-run of RBC-b): Tailwind's own scanner over the card's
  // className as written, and Tailwind's compiler over the app's own stylesheet with what the scanner found.
  const built = async (source: string) => {
    const { Scanner } = await import("@tailwindcss/oxide");
    const { compile } = await import("tailwindcss");
    const tailwind = join(SRC, "..", "node_modules", "tailwindcss", "index.css");
    const found = new Scanner({ sources: [] }).getCandidatesWithPositions({ content: source, extension: "tsx" }).map((c) => c.candidate);
    // A compiler of its own per build: a compiler keeps every class it has built.
    const compiler = await compile(webapp("src/app/globals.css"), {
      base: join(SRC, "app"),
      loadStylesheet: async (id: string, base: string) => {
        const path = id === "tailwindcss" ? tailwind : join(base, id);
        return { path, base: join(path, ".."), content: readFileSync(path, "utf8") };
      },
    });
    return compiler.build(found).replace(/\s+/g, " ");
  };

  it("the card's box is drawn with overflow-wrap: anywhere and may shrink, so a long run in its heading, its brief or its footer breaks", async () => {
    const card = webapp("src/components/RequestCard.tsx");
    const open = card.indexOf("<CardLink");
    const tag = card.slice(open, card.indexOf(">", card.indexOf("className=", open)) + 1);
    expect(tag).toContain("className=");
    const css = await built(tag);
    expect(css).toMatch(/\{ overflow-wrap: anywhere; \}/);
    expect(css).toMatch(/\{ min-width: 0(px)?; \}/);
    // The heading, the brief and the footer inherit it: none of them sets overflow-wrap or word-break of its own.
    expect(card.slice(card.indexOf(">", open))).not.toMatch(/break-normal|break-keep|wrap-normal|wrap-break-word|\[overflow-wrap|\[word-break/);
    // CONTROL: the instrument reads a class it cannot take as absent — the same class run into `${` builds no rule.
    // A rule of its own, as the positive reads it: <body> carries overflow-wrap: anywhere among its other declarations (WRAP-SET).
    expect(await built('<a className={`panel wrap-anywhere${x ? " a" : ""}`}>')).not.toMatch(/\{ overflow-wrap: anywhere; \}/);
  });

  it("the class is on the box the card draws (rendered)", () => {
    const html = renderToStaticMarkup(createElement(RequestCard, { request: cardFromRequest(request()) }));
    expect(html).toMatch(/<a [^>]*class="[^"]*\bwrap-anywhere\b/);
  });
});
