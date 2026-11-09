// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return {
    CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});

import { ContractorCard } from "@/components/ContractorCard";
import { contractorsItemList } from "@/lib/seo";
import { abs } from "@/lib/site";
import { cardFromUser, contractorCardFromCore, type ContractorCardView } from "@/lib/models/contractorCard";
import { earnedRating, isVerified, responseLabel, respondsFast, userFromJson, type UserModel } from "@/lib/models/user";
import type { ContractorCard as CoreCard } from "../../../../backend/core/src/contractors.ts";

/** THE DIRECTORY CARD'S PUBLIC SURFACE (8a), written out: editing it changes what the directory publishes. */
const CARD_KEYS = [
  "city", "href", "imageUrl", "joinedAt", "name", "portfolioCount", "rating", "respondsFast",
  "response", "trades", "verified",
];

const PHONE = "+9665XXXXXXXX";
const user = (over: Record<string, unknown> = {}): UserModel => userFromJson({
  name: "مؤسسة البناء", imageUrl: "", location: "الرياض", aboutMe: "ABOUT-SENTINEL",
  verificationStatus: "verified", ratingCount: 4, commulativeRating: 4.5,
  services: ["سباك", "كهربائي", "دهان", "نجار"], projects: [{}, {}, {}],
  quoteResponses: 4, quoteResponseMinutes: 170, date: "2025-01-02 06:04:05.000", wasCustomer: false,
  ...over,
}, PHONE);

const core = (over: Partial<CoreCard> = {}): CoreCard => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "moassasat-albinaa-7h3k", name: "مؤسسة البناء",
  imageUrl: "", aboutMe: "ABOUT-SENTINEL", cityId: 1, regionId: 1, verified: true, isAvailable: true,
  ratingCount: 4, ratingAvg: 4.5, trades: [7, 9, 3, 5], portfolioCount: 3, responseMinutes: 42.5,
  joinedAt: "2025-01-02", ...over,
});
const names = { trades: ["سباك", "كهربائي", "دهان", "نجار"], city: "الرياض" };

describe("a Firestore contractor as a card says what the live card said", () => {
  const CASES: Record<string, Record<string, unknown>> = {
    full: {},
    unrated: { ratingCount: 0, commulativeRating: 0 },
    tooFewAnswers: { quoteResponses: 2, quoteResponseMinutes: 60 },
    slow: { quoteResponses: 3, quoteResponseMinutes: 3 * 60 * 30 },
    unverified: { verificationStatus: "pending" },
    noLocation: { location: "" },
  };
  for (const [name, over] of Object.entries(CASES)) {
    it(name, () => {
      const u = user(over);
      const c = cardFromUser(u);
      expect(c.rating).toEqual(earnedRating(u));
      expect(c.response).toBe(responseLabel(u));
      expect(c.respondsFast).toBe(respondsFast(u));
      expect(c.verified).toBe(isVerified(u.verificationStatus));
      expect(c.trades).toEqual(u.services);
      expect(c.portfolioCount).toBe(u.projects.length);
    });
  }

  it("the live card keeps its phone link and its phone fallback — the owner's answer on the live path is to leave it", () => {
    expect(cardFromUser(user()).href).toBe(`/contractor/${encodeURIComponent(PHONE)}`);
    expect(cardFromUser(user({ name: "" })).name).toBe(PHONE);
  });
});

describe("the card carries its pinned keys, and a Postgres card no phone at all", () => {
  it("both mappers produce exactly the pinned keys", () => {
    expect(Object.keys(cardFromUser(user())).sort()).toEqual(CARD_KEYS);
    expect(Object.keys(contractorCardFromCore(core(), names)).sort()).toEqual(CARD_KEYS);
  });

  it("NO PHONE IN THE ADDRESS OR THE NAME on the new platform (owner, 18 Sep): a nameless contractor is «مقاول»", () => {
    const pg = contractorCardFromCore(core(), names);
    expect(pg.href).toBe("/contractor/moassasat-albinaa-7h3k");
    expect(contractorCardFromCore(core({ name: "  " }), names).name).toBe("مقاول");
    const json = JSON.stringify(pg);
    for (const s of ["+9665", "9665", "ABOUT-SENTINEL"]) expect(json, s).not.toContain(s);
    expect(contractorCardFromCore(core({ slug: null }), names).href).toBe(`/contractor/${core().id}`);
  });

  it("the Postgres card reads the same contractor the same way", () => {
    const pg = contractorCardFromCore(core(), names);
    const fs = cardFromUser(user());
    for (const k of ["name", "verified", "city", "rating", "trades", "portfolioCount", "response", "respondsFast"] as const) {
      expect(pg[k], k).toEqual(fs[k]);
    }
    expect(pg.response).toBe("خلال ساعة");
  });

  it("the response label follows responseLabel's wording, and is null for nothing or nonsense", () => {
    const at = (m: number | null) => contractorCardFromCore(core({ responseMinutes: m }), names);
    expect([at(30).response, at(30).respondsFast]).toEqual(["خلال ساعة", true]);
    // The hour runs to 90 minutes, not 60: 75 minutes is still «خلال ساعة», never «1 ساعات».
    expect(at(75).response).toBe("خلال ساعة");
    expect(at(60 * 5).response).toBe("خلال 5 ساعات");
    expect([at(60 * 24).response, at(60 * 24).respondsFast]).toEqual(["خلال يوم", false]);
    expect(at(60 * 48).response).toBe("خلال يومين");
    expect(at(60 * 24 * 5).response).toBe("خلال 5 أيام");
    for (const m of [null, 0, -3]) expect([at(m).response, at(m).respondsFast]).toEqual([null, false]);
  });

  it("the count as the number agrees, as the app's responseLabel (phone's batch B1: it said «خلال 23 ساعات»)", () => {
    const at = (m: number) => contractorCardFromCore(core({ responseMinutes: m }), names).response;
    // 90 minutes rounds to two hours: the dual, never «خلال 2 ساعات».
    expect([90, 60 * 2, 60 * 3, 60 * 10, 60 * 11, 60 * 23, 60 * 23.9].map(at)).toEqual([
      "خلال ساعتين", "خلال ساعتين", "خلال 3 ساعات", "خلال 10 ساعات", "خلال 11 ساعة", "خلال 23 ساعة", "خلال 24 ساعة",
    ]);
    expect([60 * 24, 60 * 48, 60 * 24 * 3, 60 * 24 * 10, 60 * 24 * 11, 60 * 24 * 30].map(at)).toEqual([
      "خلال يوم", "خلال يومين", "خلال 3 أيام", "خلال 10 أيام", "خلال 11 يومًا", "خلال 30 يومًا",
    ]);
    // The Firebase build's card reads the same words: four answers over 92 hours, 23 each.
    expect(responseLabel(user({ quoteResponses: 4, quoteResponseMinutes: 4 * 60 * 23 }))).toBe("خلال 23 ساعة");
    expect(responseLabel(user({ quoteResponses: 3, quoteResponseMinutes: 3 * 60 * 24 * 12 }))).toBe("خلال 12 يومًا");
    // Held to the app's own lines.
    const REPO = join(__dirname, "..", "..", "..", "..");
    const model = readFileSync(join(REPO, "mobile-app/lib/data/models/company_model.dart"), "utf8");
    expect(model).toContain("if (minutes < 90) return 'خلال ساعة';");
    expect(model).toContain("if (minutes < 60 * 24) return 'خلال ${arabicCounted((minutes / 60).round(), arabicHourForms)}';");
    expect(model).toContain("return 'خلال ${arabicCounted((minutes / (60 * 24)).round(), arabicDayForms)}';");
    const forms = readFileSync(join(REPO, "mobile-app/lib/ui/widgets/notifications/arabic_relative_time.dart"), "utf8");
    expect(forms).toContain("const List<String> arabicHourForms = <String>['ساعة', 'ساعتين', 'ساعات', 'ساعة'];");
    expect(forms).toContain("const List<String> arabicDayForms = <String>['يوم', 'يومين', 'أيام', 'يومًا'];");
  });

  it("fast means inside eight hours: 480 minutes is fast and 481 is not", () => {
    // The boundary itself, both sides: a threshold moved to nine hours survived every
    // other case here (mokawlon-47, 8a audit).
    const at = (m: number) => contractorCardFromCore(core({ responseMinutes: m }), names).respondsFast;
    expect([at(480), at(481)]).toEqual([true, false]);
  });

  it("the join date is the Riyadh day core sends; anything unreadable is null, never an Invalid Date", () => {
    const at = (s: string) => contractorCardFromCore(core({ joinedAt: s }), names).joinedAt;
    expect(at("2025-01-02")?.toISOString()).toBe("2025-01-01T21:00:00.000Z");
    for (const bad of ["not a date", "2025-13-45", "2025-01-02T03:04:05.000Z", ""]) {
      const d = at(bad);
      expect(d, bad).toBeNull();
    }
  });

  it("a rating needs a review and a positive average; absence is null", () => {
    expect(contractorCardFromCore(core({ ratingCount: 0, ratingAvg: null }), names).rating).toBeNull();
    // An average with no count behind it is not a rating anybody earned.
    expect(contractorCardFromCore(core({ ratingCount: 0, ratingAvg: 4 }), names).rating).toBeNull();
    expect(contractorCardFromCore(core({ ratingCount: 2, ratingAvg: 0 }), names).rating).toBeNull();
    const none = contractorCardFromCore(core({ joinedAt: "" }), { trades: [], city: null });
    expect([none.joinedAt, none.city, none.trades]).toEqual([null, null, []]);
  });
});

describe("the card as it renders", () => {
  const render = (card: ContractorCardView) =>
    renderToStaticMarkup(createElement("ul", null, createElement(ContractorCard, { worker: card, index: 0 })));

  it("a full card: its link, name, badge, city, three chips and a count, the response, the works and the join", () => {
    const html = render(contractorCardFromCore(core(), names));
    expect(html).toContain('href="/contractor/moassasat-albinaa-7h3k"');
    expect(html).toContain("مؤسسة البناء");
    expect(html).toContain("حساب موثق");
    expect(html).toContain("الرياض");
    for (const t of ["سباك", "كهربائي", "دهان"]) expect(html).toContain(t);
    expect(html).not.toContain(">نجار<");
    expect(html).toContain("+1");
    expect(html).toContain("يرد خلال ساعة");
    expect(html).toContain("3 أعمال سابقة");
    expect(html).toContain("انضم");
  });

  it("an empty card prints no 'null', no NaN and no phone", () => {
    const empty: ContractorCardView = {
      href: "/contractor/x", name: "مقاول", imageUrl: "", verified: false, city: null, rating: null,
      trades: [], portfolioCount: 0, response: null, respondsFast: false, joinedAt: null,
    };
    const html = render(empty);
    expect(html).not.toMatch(/null|NaN|undefined|9665/);
    expect(html).toContain("لا توجد تقييمات بعد");
  });
});

describe("the landing pages' JSON-LD is built from the cards (8b)", () => {
  // Written out, not derived: this is what the live Firestore markup published before 8b,
  // and a Firestore card must still produce it byte for byte.
  it("a Firestore card gives the markup the live page always gave", () => {
    const list = contractorsItemList([cardFromUser(user())], "سباك في الرياض");
    expect(list.itemListElement[0].item).toEqual({
      "@type": "LocalBusiness",
      name: "مؤسسة البناء",
      url: `${abs("/contractor/")}${encodeURIComponent(PHONE)}`,
      areaServed: "الرياض",
      knowsAbout: ["سباك", "كهربائي", "دهان", "نجار"],
      aggregateRating: {
        "@type": "AggregateRating", ratingValue: "4.5", reviewCount: 4, bestRating: 5, worstRating: 1,
      },
    });
    // The live fallback, kept on the live path: a nameless Firestore contractor is named by number.
    const nameless = contractorsItemList([cardFromUser(user({ name: "" }))], "x");
    expect(nameless.itemListElement[0].item.name).toBe(PHONE);
  });

  it("a Postgres card's markup carries no phone, and links the name address", () => {
    const list = contractorsItemList(
      [contractorCardFromCore(core({ name: "" }), names), contractorCardFromCore(core(), names)], "x");
    expect(list.numberOfItems).toBe(2);
    expect(list.itemListElement[0].item.name).toBe("مقاول");
    expect(list.itemListElement[1].item.url).toBe(abs("/contractor/moassasat-albinaa-7h3k"));
    expect(JSON.stringify(list)).not.toMatch(/9665|\+966|ABOUT-SENTINEL/);
  });

  it("an unrated card and one with no city leave those properties out, not empty", () => {
    const item = contractorsItemList(
      [contractorCardFromCore(core({ ratingCount: 0, ratingAvg: null, trades: [] }),
        { trades: [], city: null })], "x").itemListElement[0].item;
    // What is PUBLISHED is the serialised markup, where an undefined property is absent.
    expect(Object.keys(JSON.parse(JSON.stringify(item))).sort()).toEqual(["@type", "name", "url"]);
  });
});
