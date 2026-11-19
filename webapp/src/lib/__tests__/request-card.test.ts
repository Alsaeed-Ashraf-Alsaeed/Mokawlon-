// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
import {
  FIRST_OFFER_INVITE, NO_BUDGET, cardFromRequest, isStaleProject, offersCountLabel, photoCountLabel, projectCardPlace,
  projectCardPrice, projectCardStart, projectCardTitle, projectPriceSentence, requestCardFromCore, type RequestCardView,
} from "@/lib/models/requestCard";
import { askedServiceFromJson, requestSlug, type AskedServiceModel } from "@/lib/models/askedService";
import type { RequestCard as CoreCard } from "../../../../backend/core/src/requests.ts";

/** THE REQUESTS CARD'S PUBLIC SURFACE (7a), written out: editing it changes what the board publishes. */
const CARD_KEYS = [
  "applicationsCount", "cover", "details", "href", "isUrgent", "photoCount", "placeLine", "postedAt", "price", "saveId",
  "start", "status", "title", "trades", "views",
];

const REPO = join(__dirname, "..", "..", "..", "..");
const dart = readFileSync(join(REPO, "mobile-app/lib/ui/widgets/project_card.dart"), "utf8");
/** The body of one Dart function of the app's card, from its signature to the next blank line. */
const fn = (signature: string) => {
  const at = dart.indexOf(signature);
  expect(at, signature).toBeGreaterThan(-1);
  return dart.slice(at, dart.indexOf("\n\n", at));
};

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
  trades: [7, 9], photoCount: 2, status: "open", posterFirstName: "POSTER-NAME-SENTINEL",
  posterImageUrl: "https://x/POSTER-SENTINEL.webp", coverPhoto: "https://files.mokawlon.com/public/site-1.webp",
  startWindow: "خلال أسبوع", ...over,
});
const names = { trades: ["سباك", "كهربائي"], city: "الرياض", district: "الملقا" };

describe("design B's words are the app's", () => {
  it("the price box: «من … / إلى …», «حتى …», «من …», the one amount; «ريال» closes the last line", () => {
    const body = fn("List<ProjectPriceLine>? projectCardPrice(AskedService s) {");
    for (const word of ["من", "إلى", "حتى"]) expect(body).toContain(`word: '${word}'`);
    expect(fn("String? projectPriceSentence(AskedService s) {")).toContain("} ريال';");
    expect(projectCardPrice(20000, 40000)).toEqual([{ word: "من", figure: "20,000" }, { word: "إلى", figure: "40,000" }]);
    expect(projectCardPrice(0, 15000)).toEqual([{ word: "حتى", figure: "15,000" }]);
    expect(projectCardPrice(80000, null)).toEqual([{ word: "من", figure: "80,000" }]);
    expect(projectCardPrice(100000, 100000)).toEqual([{ word: "", figure: "100,000" }]);
    expect(projectCardPrice(0, 0)).toBeNull();
    expect(projectCardPrice(null, null)).toBeNull();
    expect(projectPriceSentence(20000, 40000)).toBe("من 20,000 إلى 40,000 ريال");
    expect(projectPriceSentence(100000, 100000)).toBe("100,000 ريال");
    expect(dart).toContain(`const String kNoBudgetTop = '${NO_BUDGET.top}';`);
    expect(dart).toContain(`const String kNoBudgetBottom = '${NO_BUDGET.bottom}';`);
  });

  it("the title is the project type's name, else the trades, else «طلب مشروع» — never the brief's first line", () => {
    expect(dart).toContain("String projectCardTitle(AskedService s) => s.spec?.label ?? s.publicHeading;");
    const model = readFileSync(join(REPO, "mobile-app/lib/data/models/asked_service_model.dart"), "utf8");
    expect(model).toContain("String get publicHeading => services.isNotEmpty ? services.join(' · ') : 'طلب مشروع';");
    expect(projectCardTitle("renovation", ["سباك"])).not.toBe("سباك");
    expect(projectCardTitle("no-such-type", ["سباك", "كهربائي"])).toBe("سباك · كهربائي");
    expect(projectCardTitle(null, [])).toBe("طلب مشروع");
    expect(requestCardFromCore(core({ projectTypeKey: null, trades: [], details: "سطر أول\nثانٍ" }), { trades: [], city: null }).title)
      .toBe("طلب مشروع");
  });

  it("the place line: the scope this build knows, the city, the district — «توريد وتنفيذ · الرياض، الملقا»", () => {
    const body = fn("String projectCardPlace(AskedService s) {");
    expect(body).toContain("'${s.locationLabel}، $district'");
    expect(body).toContain("'$scope · $place'");
    expect(projectCardPlace("supplyAndInstall", "الرياض", "الملقا")).toBe("توريد وتنفيذ · الرياض، الملقا");
    expect(projectCardPlace("labourOnly", "جدة", null)).toBe("مصنعية فقط · جدة");
    // An unknown scope is no fact to print: the app's loop finds no name for it.
    expect(projectCardPlace("everything", "جدة", " ")).toBe("جدة");
    expect(requestCardFromCore(core(), names).placeLine).toBe("توريد وتنفيذ · الرياض، الملقا");
    expect(requestCardFromCore(core({ contractScope: null }), { trades: [], city: null }).placeLine).toBe("مدينة غير محددة");
  });

  it("the counts: offers in Arabic forms, the invitation, photos, the start and «طلب قديم» after ninety days", () => {
    expect(dart).toContain("arabicCounted(n, const <String>['عرض واحد', 'عرضان', 'عروض', 'عرضًا'])");
    expect([1, 2, 3, 11].map(offersCountLabel)).toEqual(["عرض واحد", "عرضان", "3 عروض", "11 عرضًا"]);
    expect(dart).toContain(`const String kFirstOfferInvite = '${FIRST_OFFER_INVITE}';`);
    const photos = fn("String photoCountLabel(int n) {");
    for (const w of ["'صورة واحدة'", "'صورتان'", "'$n صور'", "'$n صورة'"]) expect(photos).toContain(w);
    expect([1, 2, 3, 10, 11].map(photoCountLabel)).toEqual(["صورة واحدة", "صورتان", "3 صور", "10 صور", "11 صورة"]);
    expect(fn("String? projectCardStart(AskedService s) {")).toContain("start == 'غير محدد'");
    expect(projectCardStart("خلال أسبوع")).toBe("البدء: خلال أسبوع");
    expect(projectCardStart("غير محدد")).toBeNull();
    expect(projectCardStart("")).toBeNull();
    expect(dart).toContain("return DateTime.now().difference(posted).inDays >= 90;");
    const now = new Date("2026-11-19T12:00:00Z");
    expect(isStaleProject(true, new Date("2026-08-21T12:00:00Z"), now)).toBe(true);
    expect(isStaleProject(true, new Date("2026-08-22T12:00:01Z"), now)).toBe(false);
    expect(isStaleProject(false, new Date("2025-01-01T00:00:00Z"), now)).toBe(false);
    expect(dart).toContain("label: 'طلب قديم'");
  });
});

describe("the card carries its pinned keys and nothing about the customer", () => {
  it("both mappers produce exactly the pinned keys", () => {
    expect(Object.keys(cardFromRequest(request())).sort()).toEqual(CARD_KEYS);
    expect(Object.keys(requestCardFromCore(core(), names)).sort()).toEqual(CARD_KEYS);
  });

  it("NO PHONE, NO NAME, NO POSTER, NO REVIEW NOTE, NO MAPS LINK, from either database", () => {
    for (const c of [cardFromRequest(request()), requestCardFromCore(core(), names)]) {
      const json = JSON.stringify(c);
      for (const s of ["SENTINEL", "+9665", "customerId"]) expect(json, s).not.toContain(s);
    }
  });

  it("the project's id is the save button's key on a Postgres card alone, and nowhere else on it", () => {
    const pg = requestCardFromCore(core(), names);
    expect(pg.saveId).toBe(core().id);
    expect(JSON.stringify({ ...pg, saveId: null })).not.toContain("01890a5d");
    expect(cardFromRequest(request()).saveId).toBeNull();
  });

  it("the cover is the first site photo; none is null", () => {
    expect(requestCardFromCore(core(), names).cover).toBe("https://files.mokawlon.com/public/site-1.webp");
    expect(requestCardFromCore(core({ coverPhoto: null }), names).cover).toBeNull();
    expect(cardFromRequest(request()).cover).toBe("https://x/a.webp");
    expect(cardFromRequest(request({ images: [] })).cover).toBeNull();
  });

  it("the Postgres card reads the same request the same way", () => {
    const pg = requestCardFromCore(core({ projectTypeKey: null, contractScope: null }), { ...names, district: null });
    const fs = cardFromRequest(request());
    for (const k of ["title", "details", "placeLine", "price", "isUrgent", "applicationsCount", "views", "photoCount", "trades"] as const) {
      expect(pg[k], k).toEqual(fs[k]);
    }
    expect(pg.href).toBe("/requests/sabaka-riyadh-7h3k9q");
    expect(pg.postedAt?.toISOString()).toBe("2026-03-04T09:00:00.000Z");
    expect(cardFromRequest(request()).href).toBe(`/requests/${requestSlug(request())}`);
    expect(cardFromRequest(request({ specs: { startWindow: "خلال شهر" } })).start).toBe("البدء: خلال شهر");
  });

  it("THE BRIEF IS PUBLIC (0316): the card carries it as the database gave it, to a card read as nobody", () => {
    const pg = requestCardFromCore(core({ details: "ترميم دورة مياه\nمع تغيير البلاط" }), names);
    expect(pg.details).toBe("ترميم دورة مياه\nمع تغيير البلاط");
    expect(requestCardFromCore(core({ details: "" }), names).details).toBe("");
  });

  it("a Postgres card says the state its row holds (0317), and never a state the view must not", () => {
    expect(requestCardFromCore(core(), names).status).toBe("open");
    for (const status of ["closed", "inProgress", "completed"]) {
      expect(requestCardFromCore(core({ status }), names).status, status).toBe(status);
    }
    // A state `request_shown` must never hold, or one this site does not know, reads as closed — never as itself,
    // never as open (`mokawlon-47`); 7b's page keeps the same rule.
    for (const status of ["pending", "rejected", "archived", ""]) {
      expect(requestCardFromCore(core({ status }), names).status, status).toBe("closed");
    }
  });

  it("absence is null or zero, never a stand-in", () => {
    const pg = requestCardFromCore(core({ budgetMin: null, budgetMax: null, publishedAt: "", slug: null, startWindow: null }), { trades: [], city: null });
    expect(pg.price).toBeNull();
    expect(pg.postedAt).toBeNull();
    expect(pg.start).toBeNull();
    expect(pg.href).toBe(`/requests/${core().id}`);
    expect(requestCardFromCore(core({ budgetMin: 0, budgetMax: 0 }), names).price).toBeNull();
  });
});

describe("the card as it renders", () => {
  const render = (card: RequestCardView) =>
    renderToStaticMarkup(createElement("ul", null, createElement(RequestCard, { request: card, index: 0 })));
  const empty: RequestCardView = {
    href: "/requests/x", title: "طلب مشروع", placeLine: "مدينة غير محددة", details: "", price: null, cover: null,
    trades: [], postedAt: null, status: "open", isUrgent: false, applicationsCount: 0, views: 0, photoCount: 0,
    start: null, saveId: null,
  };

  it("an all-empty card prints no 'null' and no NaN, and its price box says «بدون / ميزانية»", () => {
    const html = render(empty);
    expect(html).not.toMatch(/null|NaN|undefined/);
    expect(html).toContain("طلب مشروع");
    expect(html).toContain(">بدون<");
    expect(html).toContain(">ميزانية<");
    // No brief, no paragraph — not an empty one; no photo, no image.
    expect(html).not.toContain("data-card-brief");
    expect(html).not.toContain("<img");
    expect(render({ ...empty, details: "نص" })).toContain("data-card-brief");
  });

  it("a full card: the title, the place line, the price box's lines, the photo, the trades and the strip", () => {
    const c = requestCardFromCore(core({ trades: [1, 2, 3, 4] }), { ...names, trades: ["سباك", "كهربائي", "نجار", "دهان"] });
    const html = render(c);
    expect(html).toContain('href="/requests/sabaka-riyadh-7h3k9q"');
    expect(html).toContain("توريد وتنفيذ · الرياض، الملقا");
    expect(html).toMatch(/>من<\/span><span dir="ltr"[^>]*>5,000<\/span>/);
    expect(html).toMatch(/>إلى<\/span><span dir="ltr"[^>]*>9,000<\/span><span[^>]*>ريال</);
    expect(html).toContain("<img");
    expect(html).toContain("line-clamp-3");
    for (const t of ["سباك", "كهربائي", "نجار"]) expect(html).toContain(`>${t}</li>`);
    expect(html).not.toContain(">دهان</li>");
    expect(html).toContain(">+1</li>");
    expect(html).toContain("عرضان");
    expect(html).toContain("صورتان");
    expect(html).toContain("البدء: خلال أسبوع");
    expect(html).toMatch(/منذ \d+ (أشهر|شهرًا)|منذ شهر|منذ شهرين|منذ سنة/);
    // The poster is gone from the card (2a7b8054).
    expect(html).not.toContain("SENTINEL");
    expect(html).not.toContain("بواسطة");
  });

  it("«كن أول من يقدّم» on an open project with no offer; nothing on a closed one; «عاجل» only while open", () => {
    expect(render({ ...empty, applicationsCount: 0 })).toContain(FIRST_OFFER_INVITE);
    expect(render({ ...empty, status: "closed" })).not.toContain(FIRST_OFFER_INVITE);
    expect(render({ ...empty, isUrgent: true })).toContain("عاجل");
    for (const status of ["closed", "inProgress", "completed"] as const) {
      const html = render({ ...empty, isUrgent: true, status });
      expect(html, status).not.toContain("عاجل");
      expect(html, status).toContain(({ closed: "مغلق", inProgress: "قيد التنفيذ", completed: "مكتمل" })[status]);
    }
    // No «مفتوح» pill on a board card: every project there is open.
    expect(render(empty)).not.toContain("مفتوح");
  });

  it("«طلب قديم» on a project open ninety days and more, never on a closed one", () => {
    const old = new Date(Date.now() - 120 * 86_400_000);
    expect(render({ ...empty, postedAt: old })).toContain("طلب قديم");
    expect(render({ ...empty, postedAt: old, status: "closed" })).not.toContain("طلب قديم");
    expect(render({ ...empty, postedAt: new Date() })).not.toContain("طلب قديم");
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
