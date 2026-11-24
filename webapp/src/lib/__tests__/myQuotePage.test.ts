// منصة مقاولون — «عرضي على هذا المشروع» (/me/offers/[id]), the app's my_quote_page.dart and the contractor side of
// applications_section.dart (74970d0a): the project's card, «فتح المحادثة» second once hired, the quote, the lock line,
// «قيّم العميل» once the hire ended and «موقع المشروع» last — and to whom; the bar's two doors by the quote's state; the
// offer another was picked over, closed for good; the page's reads (one transaction as the visitor, D2 then D12); and the
// page itself: dynamic, the new backend's alone, sign-in first, a skeleton, read again on return. Core's functions and
// the browser's pieces are stood in; every rule is the page's own, run.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// ---- the server's reads, stood in: each core call recorded, in order -----------------------------------------------
const db = vi.hoisted(() => ({
  signedIn: true,
  calls: [] as string[],
  detail: null as Record<string, unknown> | null,
  quote: null as Record<string, unknown> | null,
  role: "contractor" as "contractor" | "customer",
  own: false,
}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    db.calls.push("asVisitor");
    if (!db.signedIn) return null;
    return { value: await read({ query: async () => ({ rows: [] }) }) };
  },
}));
vi.mock("../../../../backend/core/src/request-detail.ts", () => ({
  requestById: async (_tx: unknown, id: string) => (db.calls.push(`D2 ${id}`), db.detail),
}));
vi.mock("../../../../backend/core/src/application-write.ts", () => ({
  myQuote: async (_tx: unknown, id: string) => (db.calls.push(`D12 ${id}`), db.quote),
}));
vi.mock("../../../../backend/core/src/me.ts", () => ({
  readMe: async () => (db.calls.push("B1"), { id: "01a1aaaa-c0c0-7000-8000-000000000001", role: db.role }),
}));
vi.mock("../../../../backend/core/src/request-write.ts", () => ({
  myRequestById: async (_tx: unknown, id: string) => (db.calls.push(`D10 ${id}`), db.own ? { id } : null),
}));
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({ cardPlaceNames: async () => ({ city: "الرياض", district: "الملقا" }) }),
}));
vi.mock("@/lib/data/tradeCatalogue", () => ({ trades: () => ({ tradeNames: async () => ["سباكة", "كهرباء"] }) }));

// ---- the browser's pieces, stood in: each draws its name and its props ----------------------------------------------
type React = typeof import("react");
const h = vi.hoisted(() => ({
  stand: (r: React, name: string) => (p: Record<string, unknown>) =>
    r.createElement("div", { "data-mock": name, "data-props": JSON.stringify(p, (k, v) => (k === "children" ? undefined : v)) },
      (p.children as ReactNode) ?? null),
}));
vi.mock("@/components/nav/CardLink", async () => {
  const r = await import("react");
  return { CardLink: (p: Record<string, unknown>) => r.createElement("a", { href: p.href, "data-card": p["data-card"], className: p.className }, p.children as ReactNode) };
});
vi.mock("next/image", async () => {
  const r = await import("react");
  return { default: (p: Record<string, unknown>) => r.createElement("img", { src: p.src, alt: p.alt }) };
});
vi.mock("@/components/me/myOffers/MessageCustomer", async () => ({ MessageCustomer: h.stand(await import("react"), "MessageCustomer") }));
vi.mock("@/components/quote/EditMyOffer", async () => ({ EditMyOffer: h.stand(await import("react"), "EditMyOffer") }));
vi.mock("@/components/me/WithdrawMyOffer", async () => ({ WithdrawMyOffer: h.stand(await import("react"), "WithdrawMyOffer") }));
vi.mock("@/components/RateCustomerCard", async () => ({ RateCustomerCard: h.stand(await import("react"), "RateCustomerCard") }));
vi.mock("@/components/me/myQuote/MyQuoteVisit", async () => ({ MyQuoteVisit: h.stand(await import("react"), "MyQuoteVisit") }));
vi.mock("@/components/offers/PriceTalkActions", async () => ({ PriceTalkActions: h.stand(await import("react"), "PriceTalkActions") }));
vi.mock("@/components/map/SavedLocationMap", async () => ({ SavedLocationMap: h.stand(await import("react"), "SavedLocationMap") }));
vi.mock("@/lib/maps", async (original) => ({ ...(await original<object>()), mapsConfigured: () => true }));

import { readMyQuotePage, quoteFromCore } from "@/components/me/myQuote/readMyQuotePage";
import {
  MY_QUOTE_TITLE, barDoors, lockLine, myQuoteLockLine, myQuotePageOf, projectPriceSentence, projectStripOf, ratingDue, siteCardOf, siteMapsUrl,
  visitShown, type ProjectRead, type Reader, type ShownStatus,
} from "@/components/me/myQuote/myQuotePage";
import { MyQuoteView, OPEN_CHAT } from "@/components/me/myQuote/MyQuoteView";
import { MyQuoteSkeleton } from "@/components/me/myQuote/MyQuoteSkeleton";
import {
  NOT_PICKED_LOCK_LINE, REFUSED_CLOSED_LINE, REFUSED_LOCK_LINE, WITHDRAWN_CLOSED_LINE, WITHDRAWN_LOCK_LINE, type MyQuote,
} from "@/lib/models/quoteJourney";

const SRC = join(__dirname, "..", "..");
const ROOT = join(SRC, "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const Q = "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a5b";
const NOW = new Date("2026-11-16T09:00:00Z");
const CONTRACTOR: Reader = { contractor: true, own: false };

/** Core's D12 row, as myQuote answers it. */
const row = (over: Record<string, unknown> = {}) => ({
  id: Q, requestId: P, message: "عرضي", price: 40000, durationDays: 30, validDays: 0, materials: "included", vat: "unspecified",
  vatRate: 0, costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0, status: "pending", negotiation: "none",
  visitAt: null, visitStatus: "none", visitProposedByMe: false, thread: [], filedAt: "2026-11-14T09:00:00.000Z",
  decidedAt: null, lostToHire: false, proposedStages: [], ...over,
});
const quote = (over: Record<string, unknown> = {}): MyQuote => quoteFromCore(row(over));

/** Core's D2 body, narrowed. */
const detail = (over: Record<string, unknown> = {}) => ({
  id: P, slug: "سباكة-الرياض-1a2b", details: "ترميم مطبخ كامل\nمع تغيير السباكة", cityId: 1, regionId: 1, districtId: 7,
  projectTypeKey: null, contractScope: "supplyAndInstall", budgetMin: 20000, budgetMax: 40000, isUrgent: false,
  status: "open", applicationsCount: 4, views: 9, publishedAt: "2026-11-10T09:00:00.000Z", specs: {}, trades: [3, 4],
  sitePhotos: ["https://files.mokawlon.com/public/images/t2_a.webp"], inspirationPhotos: [], posterFirstName: "خالد",
  posterImageUrl: null, customerBlockedByCaller: false, posterRating: { average: null, count: 0 },
  posterReviews: { items: [], nextCursor: null }, cancelledAt: null, siteLocation: null, ...over,
});
const project = (over: Partial<ProjectRead> = {}): ProjectRead => ({
  id: P, slug: "سباكة-الرياض-1a2b", details: "ترميم مطبخ كامل", status: "open", applicationsCount: 4, budgetMin: 20000,
  budgetMax: 40000, projectTypeKey: null, contractScope: "supplyAndInstall", posterFirstName: "خالد", sitePhotos: [], specs: {}, siteLocation: null,
  city: "الرياض", district: "الملقا", trades: ["سباكة"], ...over,
});
const PIN = { lat: 24.7136, lng: 46.6753, url: "" };

beforeEach(() => {
  db.signedIn = true; db.calls = []; db.detail = detail(); db.quote = row(); db.role = "contractor"; db.own = false;
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("the project's card at the top", () => {
  it("the type's label, else the trades, else «طلب مشروع»; the contract and the place; the customer's budget; the public page", () => {
    expect(projectStripOf(project())).toEqual({
      href: `/requests/${encodeURIComponent("سباكة-الرياض-1a2b")}`, photo: "", title: "سباكة",
      place: "توريد وتنفيذ · الرياض، الملقا", budget: "ميزانية العميل: من 20,000 إلى 40,000 ريال",
    });
    expect(projectStripOf(project({ projectTypeKey: "structure" })).title).toBe("بناء عظم");
    expect(projectStripOf(project({ trades: ["سباكة", "كهرباء"] })).title).toBe("سباكة · كهرباء");
    expect(projectStripOf(project({ trades: [] })).title).toBe("طلب مشروع");
    // A scope this build does not know is not printed; nor is a district that is not there; a city that is not, says so.
    expect(projectStripOf(project({ contractScope: "toString" })).place).toBe("الرياض، الملقا");
    expect(projectStripOf(project({ contractScope: null, district: null, city: null })).place).toBe("مدينة غير محددة");
    expect(projectStripOf(project({ slug: null, sitePhotos: ["a.webp", "b.webp"] }))).toMatchObject({ href: `/requests/${P}`, photo: "a.webp" });
  });

  it("the budget in the card's words: a range, one amount, at most, at least, none", () => {
    expect(projectPriceSentence(20000, 40000)).toBe("من 20,000 إلى 40,000 ريال");
    expect(projectPriceSentence(40000, 40000)).toBe("40,000 ريال");
    expect(projectPriceSentence(null, 15000)).toBe("حتى 15,000 ريال");
    expect(projectPriceSentence(80000, 0)).toBe("من 80,000 ريال");
    expect(projectPriceSentence(null, null)).toBeNull();
    expect(projectStripOf(project({ budgetMin: null, budgetMax: null })).budget).toBe("ميزانية العميل: بدون ميزانية");
  });

  it("the app's words: the strip's budget line, «ميزانية العميل», «عرض المشروع», the card's price words", () => {
    const strip = dart("ui/widgets/project_strip.dart");
    expect(strip).toContain("Text('$budgetLabel: ${projectPriceSentence(s) ?? 'بدون ميزانية'}',");
    expect(strip).toContain("Text('عرض المشروع',");
    expect(strip).toContain("final String photo = s.images.isNotEmpty ? s.images.first : s.coverPhoto;");
    expect(dart("ui/pages/my_quote_page.dart")).toContain("budgetLabel: 'ميزانية العميل',");
    const card = dart("ui/widgets/project_card.dart");
    expect(card).toContain("String projectCardTitle(AskedService s) => s.spec?.label ?? s.publicHeading;");
    expect(card).toContain("return scope.isEmpty ? place : '$scope · $place';");
    for (const w of ["(word: 'من', figure: formatAmount(s.budgetMin)), (word: 'إلى', figure: formatAmount(s.budgetMax))",
      "(word: 'حتى', figure: formatAmount(s.budgetMax))",
      "return '${lines.map((ProjectPriceLine l) => l.word.isEmpty ? l.figure : '${l.word} ${l.figure}').join(' ')} ريال';"]) expect(card, w).toContain(w);
    expect(dart("data/models/asked_service_model.dart")).toContain("String get publicHeading => services.isNotEmpty ? services.join(' · ') : 'طلب مشروع';");
    expect(MY_QUOTE_TITLE).toBe("عرضي على هذا المشروع");
    expect(dart("ui/pages/my_quote_page.dart")).toContain("AppTheme.appBar(context, 'عرضي على هذا المشروع')");
  });
});

describe("the bar's two doors, by the quote's state", () => {
  type Row = [string, MyQuote | null, ShownStatus, ReturnType<typeof barDoors>];
  it("«تقديم عرض سعر» before a quote, «تعديل عرضك» on one, «سحب العرض» beside it while it waits — on an open project only", () => {
    const table: Row[] = [
      ["no quote, open", null, "open", { apply: true, filed: false, withdraw: false }],
      ["pending, open", quote(), "open", { apply: true, filed: true, withdraw: true }],
      // 0510 (the owner, 23 Nov 2026): refused on its own, or withdrawn, a quote is closed for good — no edit, no other quote, no
      // withdrawal — on an open project as on any other.
      ["refused on its own, open: closed for good", quote({ status: "rejected" }), "open", null],
      ["withdrawn, open: closed for good", quote({ status: "withdrawn" }), "open", null],
      ["refused, under way", quote({ status: "rejected" }), "inProgress", null],
      ["withdrawn, finished", quote({ status: "withdrawn" }), "completed", null],
      ["another picked, on a project read open", quote({ status: "rejected", lostToHire: true }), "open", null],
      ["hired", quote({ status: "approved" }), "inProgress", null],
      ["hired, read open", quote({ status: "approved" }), "open", null],
      ["pending, project closed", quote(), "closed", null],
      ["no quote, project under way", null, "inProgress", null],
      ["no quote, finished", null, "completed", null],
    ];
    for (const [name, q, status, want] of table) expect(barDoors(CONTRACTOR, q, status), name).toEqual(want);
  });

  it("nothing for a reader who is no contractor, and nothing on the reader's own project", () => {
    expect(barDoors({ contractor: false, own: false }, null, "open")).toBeNull();
    expect(barDoors({ contractor: true, own: true }, null, "open")).toBeNull();
  });

  it("the app's door, word for word", () => {
    const section = dart("ui/widgets/applications_section.dart");
    expect(section).toContain("apply: myQuoteLockLine(mine, widget.askedService) == null && !(mine?.isApproved ?? false) ? _openApplySheet : null,");
    expect(section).toContain("withdraw: widget.withdrawHere && !_withdrawing && (mine?.canWithdraw ?? false) && open ? _withdrawMine : null,");
    expect(section).toContain("if (isGuestUser || _loading || _error != null || _isOwner || !_isContractor) return null;");
    expect(dart("ui/pages/my_quote_page.dart")).toContain("if (door == null || (door.apply == null && door.withdraw == null)) return const SizedBox.shrink();");
  });
});

describe("the closed states: the lock where the edit would be", () => {
  it("another offer picked: closed for good, whatever the project; a project off the market takes no offers; none when hired", () => {
    expect(lockLine(CONTRACTOR, quote({ status: "rejected", lostToHire: true }), "open")).toBe(NOT_PICKED_LOCK_LINE);
    expect(lockLine(CONTRACTOR, quote({ status: "rejected", lostToHire: true }), "inProgress")).toBe(NOT_PICKED_LOCK_LINE);
    expect(lockLine(CONTRACTOR, quote(), "open")).toBeNull();
    expect(lockLine(CONTRACTOR, quote({ status: "rejected" }), "open")).toBe(REFUSED_LOCK_LINE);
    expect(lockLine(CONTRACTOR, quote(), "completed")).toBe("اكتمل هذا المشروع ولم يعد يستقبل عروضًا");
    expect(lockLine(CONTRACTOR, quote(), "closed")).toBe("لم يعد هذا الطلب يستقبل عروضًا");
    expect(lockLine(CONTRACTOR, null, "inProgress")).toBe("لم يعد هذا الطلب يستقبل عروضًا");
    expect(lockLine(CONTRACTOR, quote({ status: "approved" }), "completed")).toBeNull();
    expect(lockLine({ contractor: false, own: false }, null, "closed")).toBeNull();
    expect(lockLine({ contractor: true, own: true }, null, "closed")).toBeNull();
  });

  it("refused on its own, or withdrawn: closed for good with its own line, on an open project and on any other; the first closed state wins", () => {
    for (const status of ["open", "inProgress", "closed", "completed"] as const) {
      expect(lockLine(CONTRACTOR, quote({ status: "rejected" }), status), `refused, ${status}`).toBe(REFUSED_LOCK_LINE);
      expect(lockLine(CONTRACTOR, quote({ status: "withdrawn" }), status), `withdrawn, ${status}`).toBe(WITHDRAWN_LOCK_LINE);
      // Another picked over it is the first of the three, whatever the project says.
      expect(lockLine(CONTRACTOR, quote({ status: "rejected", lostToHire: true }), status), `not picked, ${status}`).toBe(NOT_PICKED_LOCK_LINE);
    }
    // The page's reader decides who is shown a lock at all; the function under it answers for the quote and the project.
    expect(myQuoteLockLine(quote({ status: "withdrawn" }), "open")).toBe(WITHDRAWN_LOCK_LINE);
    expect(myQuoteLockLine(quote(), "open")).toBeNull();
    expect(myQuoteLockLine(null, "open")).toBeNull();
    expect(myQuoteLockLine(null, "closed")).toBe("لم يعد هذا الطلب يستقبل عروضًا");
  });

  it("the app's words and their order", () => {
    const section = dart("ui/widgets/applications_section.dart");
    expect(section).toContain(`const String kRefusedClosedLine = '${REFUSED_CLOSED_LINE}';`);
    expect(section).toContain(`const String kRefusedLockLine = '${REFUSED_LOCK_LINE}';`);
    expect(section).toContain(`const String kWithdrawnClosedLine = '${WITHDRAWN_CLOSED_LINE}';`);
    expect(section).toContain(`const String kWithdrawnLockLine = '${WITHDRAWN_LOCK_LINE}';`);
    // The function's own order: closed for good first (not picked, refused, withdrawn), then a project off the market.
    expect(section).toContain(
      "  if (mine != null && mine.notPicked) return kNotPickedLockLine;\n"
      + "  if (mine != null && mine.isRejected) return kRefusedLockLine;\n"
      + "  if (mine != null && mine.isWithdrawn) return kWithdrawnLockLine;\n"
      + "  if (!project.isOpen) {\n"
      + "    return project.isCompleted ? 'اكتمل هذا المشروع ولم يعد يستقبل عروضًا' : 'لم يعد هذا الطلب يستقبل عروضًا';\n"
      + "  }\n"
      + "  return null;");
    expect(section).toContain("if (myQuoteLockLine(_mine, widget.askedService) case final String lock)");
  });

  it("on the page: the closing step, the lock, and no edit and no withdrawal in a bar", () => {
    const view = myQuotePageOf(project({ status: "open" }), quote({ status: "rejected", lostToHire: true }), CONTRACTOR);
    expect(view.cards).toEqual(["project", "journey", "lock"]);
    expect(view.bar).toBeNull();
    const html = renderToStaticMarkup(createElement(MyQuoteView, { view, now: NOW }));
    expect(html).toContain("اختار العميل عرضًا آخر");
    expect(html).toContain("شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله");
    expect(html).toContain(NOT_PICKED_LOCK_LINE);
    expect(html).not.toContain('data-mock="EditMyOffer"');
    expect(html).not.toContain('data-mock="WithdrawMyOffer"');
  });

  it("refused on its own, or withdrawn, on an open project: the closing step, the lock, and no edit, no new offer and no withdrawal", () => {
    for (const [status, title, closed, lock] of [
      ["rejected", "رفض العميل عرضك", REFUSED_CLOSED_LINE, REFUSED_LOCK_LINE],
      ["withdrawn", "سحبت العرض", WITHDRAWN_CLOSED_LINE, WITHDRAWN_LOCK_LINE],
    ] as const) {
      const view = myQuotePageOf(project({ status: "open" }), quote({ status }), CONTRACTOR);
      expect(view.cards, status).toEqual(["project", "journey", "lock"]);
      expect(view.lock, status).toBe(lock);
      expect(view.bar, status).toBeNull();
      const html = renderToStaticMarkup(createElement(MyQuoteView, { view, now: NOW }));
      expect(html, status).toContain(title);
      expect(html, status).toContain(closed);
      expect(html, status).toContain(lock);
      expect(html, status).not.toContain("يمكنك تعديل عرضك");
      expect(html, status).not.toContain('data-mock="EditMyOffer"');
      expect(html, status).not.toContain('data-mock="WithdrawMyOffer"');
    }
  });
});

describe("«موقع المشروع»: only to the contractor whose offer was accepted", () => {
  it("drawn under the hired quote where D2 told the pin or a maps link; nothing for anyone else, not even the heading", () => {
    const told = project({ siteLocation: PIN, specs: { accessNotes: " البوابة الشمالية " } });
    expect(siteCardOf(told, quote({ status: "approved" }))).toEqual({
      pin: { lat: 24.7136, lng: 46.6753 }, mapsUrl: "https://www.google.com/maps/search/?api=1&query=24.7136%2C46.6753",
      city: "الرياض", district: "الملقا", access: "البوابة الشمالية",
    });
    // The quote not accepted: nothing, whatever the read says.
    for (const status of ["pending", "rejected", "withdrawn"]) expect(siteCardOf(told, quote({ status })), status).toBeNull();
    expect(siteCardOf(told, null)).toBeNull();
    // D2 told nothing: nothing.
    expect(siteCardOf(project(), quote({ status: "approved" }))).toBeNull();
    // Told an empty pin and a link that is no maps link: nothing to show.
    expect(siteCardOf(project({ siteLocation: { lat: null, lng: null, url: "https://evil.example/x" } }), quote({ status: "approved" }))).toBeNull();
    // A reader who is no contractor of this page sees none, even where a quote and the pin were read.
    expect(myQuotePageOf(told, quote({ status: "approved" }), { contractor: false, own: false }).site).toBeNull();
  });

  it("a link with no pin: the details and the button, no map; a pin outside the Kingdom: no map, the pin's link", () => {
    const link = "https://maps.google.com/?q=24.7136,46.6753";
    expect(siteCardOf(project({ siteLocation: { lat: null, lng: null, url: link } }), quote({ status: "approved" }))).toMatchObject({ pin: null, mapsUrl: link });
    const abroad = siteCardOf(project({ siteLocation: { lat: 51.5, lng: -0.12, url: "" } }), quote({ status: "approved" }))!;
    expect(abroad.pin).toBeNull();
    expect(abroad.mapsUrl).toBe("https://www.google.com/maps/search/?api=1&query=51.5%2C-0.12");
    // The customer's link wins over the pin — where the browser may open it (https, a maps host); else the pin's.
    expect(siteMapsUrl({ ...PIN, url: link })).toBe(link);
    expect(siteMapsUrl({ ...PIN, url: "http://maps.google.com/?q=1,2" })).toBe("https://www.google.com/maps/search/?api=1&query=24.7136%2C46.6753");
    expect(siteMapsUrl({ lat: null, lng: null, url: "javascript:alert(1)" })).toBe("");
  });

  it("the server decides who is told: D2's siteLocation, to a live hire's contractor alone; the card's words are the app's", () => {
    const core = readFileSync(join(ROOT, "backend/core/src/request-detail.ts"), "utf8");
    expect(core).toContain("WHERE e.request_id = r.id AND e.contractor_id = app_account_id() AND e.cancelled_at IS NULL)");
    expect(site("components/me/myQuote/readMyQuotePage.ts")).toContain("siteLocation: d.siteLocation,");
    const card = dart("ui/widgets/request/project_site_map_card.dart");
    for (const w of ["Text('موقع المشروع',", "Text('يظهر لك لأن العميل قبل عرضك',", "_line(Icons.location_city_outlined, 'المدينة', s.locationLabel)",
      "_line(Icons.signpost_outlined, 'الحي', s.districtName.trim())", "_line(Icons.directions_outlined, 'ملاحظات الوصول', access)",
      "label: Text('افتح في الخرائط',", "final Object? notes = s.specs['accessNotes'];",
      "final bool drawsMap = MapsConfig.configured && MapsConfig.insideKingdom(s.lat, s.lng);"]) expect(card, w).toContain(w);
    const ours = site("components/me/myQuote/SiteCard.tsx");
    for (const w of ["موقع المشروع", "يظهر لك لأن العميل قبل عرضك", "المدينة", "الحي", "ملاحظات الوصول", "افتح في الخرائط"]) expect(ours, w).toContain(`"${w}"`);
  });

  it("drawn last, the map behind a picture: never on the first paint, Mapbox GL only once the picture is pressed, as the app's card", () => {
    const view = myQuotePageOf(project({ status: "inProgress", siteLocation: PIN }), quote({ status: "approved" }), CONTRACTOR);
    expect(view.cards.at(-1)).toBe("site");
    const html = renderToStaticMarkup(createElement(MyQuoteView, { view, now: NOW }));
    expect(html.indexOf('data-card="site"')).toBeGreaterThan(html.indexOf('data-section="quote-path"'));
    // The app's card draws the one widget the advert's page draws, `SavedLocationMap(subject: 'المشروع')` (23 Nov 2026,
    // pathwalk F28 / batch E): the picture of the pin, a press opens the map in Arabic, titled «موقع المشروع».
    const card = dart("ui/widgets/request/project_site_map_card.dart");
    expect(card).toContain("SavedLocationMap(");
    expect(card).toContain("subject: 'المشروع',");
    expect(html).toContain('data-mock="SavedLocationMap"');
    const props = JSON.parse(/data-mock="SavedLocationMap" data-props="([^"]*)"/.exec(html)![1].replaceAll("&quot;", '"'));
    expect(props).toMatchObject({ lat: 24.7136, lng: 46.6753, subject: "المشروع", mapsUrl: expect.stringContaining("google.com/maps") });
    // The live map the card used to build when scrolled into view is gone: nothing here fetches Mapbox GL.
    const ours = site("components/me/myQuote/SiteCard.tsx");
    expect(ours).not.toContain("SiteMap");
    expect(ours).not.toMatch(/mapbox-gl|loadMapboxGL|IntersectionObserver/);
    expect(readdirSync(join(ROOT, "webapp/src/components/me/myQuote"))).not.toContain("SiteMap.tsx");
  });
});

describe("the order of the cards (the owner, 16-17 Nov 2026; design C)", () => {
  it("the project; «فتح المحادثة» second once hired; the quote; the lock; «قيّم العميل» once the hire ended; «موقع المشروع» last", () => {
    const cards = (p: Partial<ProjectRead>, q: MyQuote | null, reader: Reader = CONTRACTOR) => myQuotePageOf(project(p), q, reader).cards;
    expect(cards({ status: "inProgress", siteLocation: PIN }, quote({ status: "approved" }))).toEqual(["project", "chat", "journey", "site"]);
    expect(cards({ status: "completed", siteLocation: PIN }, quote({ status: "approved" }))).toEqual(["project", "chat", "journey", "rating", "site"]);
    // Cancelled: closed under the hired quote; the hire is over, D2 tells no pin any more.
    expect(cards({ status: "closed" }, quote({ status: "approved" }))).toEqual(["project", "chat", "journey", "rating"]);
    expect(cards({}, quote())).toEqual(["project", "journey"]);
    expect(cards({ status: "closed" }, quote())).toEqual(["project", "journey", "lock"]);
    expect(cards({}, null)).toEqual(["project"]);
    expect(cards({ status: "inProgress" }, null)).toEqual(["project", "lock"]);
    expect(cards({}, null, { contractor: false, own: false })).toEqual(["project"]);
  });

  it("drawn in that order, with the hired chat's button «فتح المحادثة» by the hire, and no payment plan's card", () => {
    const view = myQuotePageOf(project({ status: "completed", siteLocation: PIN }), quote({ status: "approved" }), CONTRACTOR);
    const html = renderToStaticMarkup(createElement(MyQuoteView, { view, now: NOW }));
    const at = (needle: string) => html.indexOf(needle);
    const order = ['data-card="project"', 'data-card="chat"', 'data-section="quote-path"', 'data-section="quote-sent"',
      'data-section="quote-message"', 'data-card="rating"', 'data-card="site"'].map(at);
    expect(order.every((n) => n >= 0), String(order)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain(`&quot;label&quot;:&quot;${OPEN_CHAT}&quot;`);
    expect(html).toContain(`&quot;requestId&quot;:&quot;${P}&quot;`);
    expect(html).not.toContain("مراحل المشروع والدفعات");
    expect(html).not.toContain("/plan");
    const page = dart("ui/pages/my_quote_page.dart");
    expect(page.indexOf("ProjectStrip(")).toBeLessThan(page.indexOf("ApplicationsSection("));
    expect(page.indexOf("ApplicationsSection(")).toBeLessThan(page.indexOf("ProjectSiteMapCard(askedService: widget.askedService)"));
    const section = dart("ui/widgets/applications_section.dart");
    expect(section).toContain("if (hired && BlocProvider.of<ChatCubit>(context).canOpen(_customerParty)) ...<Widget>[");
    expect(section).toContain("'فتح المحادثة',");
    expect(section).toContain("// No payment plan's door: the project's milestones replace it, agreed in its chat (the owner, 18 Nov 2026)");
  });

  it("a hire that ended: «قيّم العميل» by the card that asks F5 itself, with how it ended; the visit only while it can be arranged", () => {
    expect(ratingDue(quote({ status: "approved" }), "completed")).toBe(true);
    expect(ratingDue(quote({ status: "approved" }), "closed")).toBe(true);
    expect(ratingDue(quote({ status: "approved" }), "inProgress")).toBe(false);
    expect(ratingDue(quote(), "closed")).toBe(false);
    const view = myQuotePageOf(project({ status: "closed" }), quote({ status: "approved" }), CONTRACTOR);
    const html = renderToStaticMarkup(createElement(MyQuoteView, { view, now: NOW }));
    // The card is handed what this page already read of the project: the poster's first name (D2) and its details on one line.
    expect(html).toContain(`data-mock="RateCustomerCard" data-props="{&quot;requestId&quot;:&quot;${P}&quot;,&quot;status&quot;:&quot;closed&quot;,&quot;customerName&quot;:&quot;خالد&quot;,&quot;projectSummary&quot;:&quot;ترميم مطبخ كامل&quot;}"`);
    expect(view.customerName).toBe("خالد");
    expect(myQuotePageOf(project({ status: "closed", posterFirstName: "  " }), quote({ status: "approved" }), CONTRACTOR).customerName).toBe("");
    expect(myQuotePageOf(project({ status: "closed", posterFirstName: undefined }), quote({ status: "approved" }), CONTRACTOR).customerName).toBe("");
    // The visit: a live quote (pending or hired; an offer never expires) until the work has ended.
    expect(visitShown(quote(), "open")).toBe(true);
    expect(visitShown(quote({ filedAt: "2026-01-01T00:00:00.000Z", validDays: 14 }), "open")).toBe(true);
    expect(visitShown(quote({ status: "approved" }), "inProgress")).toBe(true);
    expect(visitShown(quote({ status: "approved" }), "closed")).toBe(false);
    expect(visitShown(quote(), "closed")).toBe(true);
    expect(visitShown(quote({ status: "approved" }), "completed")).toBe(false);
    for (const status of ["rejected", "withdrawn"]) expect(visitShown(quote({ status }), "open"), status).toBe(false);
    expect(dart("ui/widgets/applications_section.dart")).toContain("visit: _mine!.isActionableAt(DateTime.now()) && !_visitsOver(_mine!)");
    expect(dart("data/models/service_application_model.dart")).toContain("bool isActionableAt(DateTime now) => isLive;");
  });

  it("the bar under the cards: «تعديل عرضك» by the project's id, «سحب العرض» beside it while the quote waits, as long as it has something to say", () => {
    const open = renderToStaticMarkup(createElement(MyQuoteView, { view: myQuotePageOf(project(), quote(), CONTRACTOR), now: NOW }));
    // The editor is given the project's budget, the start the customer chose and whose draft it keeps (4c4af9409): none here, the
    // fixture's project says no start and its reader no account.
    expect(open).toContain(`data-mock="EditMyOffer" data-props="{&quot;requestId&quot;:&quot;${P}&quot;,&quot;filed&quot;:true,&quot;budgetMin&quot;:20000,&quot;budgetMax&quot;:40000,&quot;startWindow&quot;:null,&quot;draftAccount&quot;:&quot;&quot;}"`);
    const told = renderToStaticMarkup(createElement(MyQuoteView, {
      view: myQuotePageOf(project({ specs: { startWindow: "خلال أسبوع" } }), quote(), { ...CONTRACTOR, accountId: "01a1aaaa-c0c0-7000-8000-000000000001" }), now: NOW,
    }));
    expect(told).toContain("&quot;startWindow&quot;:&quot;خلال أسبوع&quot;,&quot;draftAccount&quot;:&quot;01a1aaaa-c0c0-7000-8000-000000000001&quot;}");
    expect(open).toContain(`data-mock="WithdrawMyOffer" data-props="{&quot;requestId&quot;:&quot;${P}&quot;,&quot;status&quot;:&quot;pending&quot;,&quot;open&quot;:true,&quot;look&quot;:&quot;bar&quot;}"`);
    expect(open.indexOf('data-bar=""')).toBeGreaterThan(open.indexOf('data-section="quote-sent"'));
    const first = renderToStaticMarkup(createElement(MyQuoteView, { view: myQuotePageOf(project(), null, CONTRACTOR), now: NOW }));
    expect(first).toContain("&quot;filed&quot;:false");
    expect(first).not.toContain("WithdrawMyOffer");
    // Withdrawn a moment ago: closed for good (0510), so the bar has no door left and is not drawn — neither «تعديل عرضك» nor «سحب العرض»;
    // «تم سحب عرضك» is the toast the withdrawal raised, which outlives the bar.
    const after = renderToStaticMarkup(createElement(MyQuoteView, { view: myQuotePageOf(project(), quote({ status: "withdrawn" }), CONTRACTOR), now: NOW }));
    expect(after).not.toContain('data-bar=""');
    expect(after).not.toContain("EditMyOffer");
    expect(after).not.toContain("WithdrawMyOffer");
    const hired = renderToStaticMarkup(createElement(MyQuoteView, { view: myQuotePageOf(project({ status: "inProgress" }), quote({ status: "approved" }), CONTRACTOR), now: NOW }));
    expect(hired).not.toContain('data-bar=""');
  });
});

describe("the path as drawn: its line filled down to where the offer stands", () => {
  const drawn = (q: MyQuote, p: Partial<ProjectRead> = {}) =>
    renderToStaticMarkup(createElement(MyQuoteView, { view: myQuotePageOf(project(p), q, CONTRACTOR), now: NOW }));
  const fills = (html: string) => html.split("origin-top").length - 1;
  const ask = { byRole: "customer", kind: "counter", price: 35000, durationDays: 0, note: "أقل؟", at: "2026-11-15T09:00:00.000Z" };

  it("every segment before the current step fills; the current step is marked, and pulses only while it waits", () => {
    // Sent, the customer's price (waiting on the contractor), the visit, the decision: one segment filled, the price's
    // step current and pulsing.
    const waiting = drawn(quote({ thread: [ask] }));
    expect(fills(waiting)).toBe(1);
    expect(waiting).toMatch(/data-step="1" data-now="" data-current=""/);
    expect(waiting.split("animate-ping").length - 1).toBe(1);
    expect(waiting).toContain("بانتظار ردك");
    // Nothing waits: the line stops at the step before the decision — here the visit's, still to arrange — no pulse.
    const quiet = drawn(quote());
    expect(fills(quiet)).toBe(1);
    expect(quiet).toMatch(/data-step="1" data-current=""/);
    expect(quiet).not.toContain("animate-ping");
    // A finished project holds no visit: sent, then the decision, and the line has not started.
    const none = drawn(quote(), { status: "completed" });
    expect(fills(none)).toBe(0);
    expect(none).toMatch(/data-step="0" data-current=""/);
    // Decided: the whole line, down to the outcome (sent, the price, the visit, accepted).
    const won = drawn(quote({ status: "approved", thread: [ask] }), { status: "inProgress" });
    expect(fills(won)).toBe(3);
    expect(won).toMatch(/data-step="3" data-now="" data-current=""/);
    expect(won).toContain("عمولة مقاولون ١٪ على هذا الاتفاق: 400 ريال");
  });
});

describe("the price talk's answers, in the step that waits on them", () => {
  const ask = { byRole: "customer", kind: "counter", price: 35000, durationDays: 0, note: "أقل؟", at: "2026-11-15T09:00:00.000Z" };
  const drawn = (q: MyQuote) => renderToStaticMarkup(createElement(MyQuoteView, { view: myQuotePageOf(project(), q, CONTRACTOR), now: NOW }));

  it("the contractor's side, by the project's id, inside the waiting step; «سعر جديد» after a refusal; nothing otherwise", () => {
    const waiting = drawn(quote({ thread: [ask] }));
    const at = waiting.indexOf('data-mock="PriceTalkActions"');
    expect(at).toBeGreaterThan(waiting.indexOf('data-step="1"'));
    expect(at).toBeLessThan(waiting.indexOf('data-step="2"'));
    expect(waiting).toContain(`&quot;side&quot;:&quot;contractor&quot;,&quot;requestId&quot;:&quot;${P}&quot;`);
    expect(waiting).toContain(`&quot;apiId&quot;:&quot;${Q}&quot;`);
    const refused = drawn(quote({ thread: [ask, { ...ask, byRole: "contractor", kind: "declined", price: 0 }] }));
    expect(refused.indexOf('data-mock="PriceTalkActions"')).toBeGreaterThan(refused.indexOf('data-step="2"'));
    for (const q of [quote(), quote({ thread: [ask, { ...ask, byRole: "contractor", price: 38000 }] }), quote({ status: "approved", thread: [ask] })]) {
      expect(drawn(q)).not.toContain("PriceTalkActions");
    }
    // No thread of its own on this page: the app draws the talk here as the path's steps.
    expect(site("components/me/myQuote/MyQuoteView.tsx")).not.toContain("NegotiationThread");
  });
});

describe("the page's reads: one transaction as the visitor, D2 then D12", () => {
  it("a quote of the caller's: the project, then the quote, and nothing more", async () => {
    const read = await readMyQuotePage(P);
    expect(db.calls).toEqual(["asVisitor", `D2 ${P}`, `D12 ${P}`]);
    expect(read.kind).toBe("page");
    if (read.kind !== "page") return;
    expect(read.view.quote).toMatchObject({ apiId: Q, status: "pending", price: 40000, lostToHire: false });
    expect(read.view.strip).toMatchObject({ title: "سباكة · كهرباء", place: "توريد وتنفيذ · الرياض، الملقا" });
    expect(read.view.projectSummary).toBe("ترميم مطبخ كامل مع تغيير السباكة");
    // The customer's name for the contractor's rating box comes with D2 (0318's poster's first name): no read of its own.
    expect(read.view.customerName).toBe("خالد");
    // The rounds' movers' accounts never reach the page.
    db.quote = row({ thread: [{ ordinal: 1, byId: "01a1bbbb-c0c0-7000-8000-000000000002", byRole: "customer", kind: "counter", price: 35000, durationDays: 0, note: "أقل؟", at: "2026-11-15T09:00:00.000Z" }], lostToHire: true, status: "rejected" });
    const again = await readMyQuotePage(P);
    if (again.kind !== "page") throw new Error(again.kind);
    expect(JSON.stringify(again.view)).not.toContain("01a1bbbb-c0c0-7000-8000-000000000002");
    expect(again.view.quote).toMatchObject({ lostToHire: true, rounds: [{ by: "customer", kind: "counter", price: 35000, note: "أقل؟" }] });
  });

  it("no quote of the caller's: who they are; on an open project, whether it is their own", async () => {
    db.quote = null;
    let read = await readMyQuotePage(P);
    expect(db.calls).toEqual(["asVisitor", `D2 ${P}`, `D12 ${P}`, "B1", `D10 ${P}`]);
    expect(read.kind === "page" && read.view.bar).toEqual({ apply: true, filed: false, withdraw: false });
    db.calls = []; db.own = true;
    read = await readMyQuotePage(P);
    expect(read.kind === "page" && read.view.bar).toBeNull();
    db.calls = []; db.own = false; db.role = "customer";
    read = await readMyQuotePage(P);
    expect(db.calls).toEqual(["asVisitor", `D2 ${P}`, `D12 ${P}`, "B1"]);
    expect(read.kind === "page" && [read.view.cards, read.view.bar]).toEqual([["project"], null]);
    db.calls = []; db.role = "contractor"; db.detail = detail({ status: "inProgress" });
    read = await readMyQuotePage(P);
    expect(db.calls).toEqual(["asVisitor", `D2 ${P}`, `D12 ${P}`, "B1"]);
  });

  it("not signed in: told so; a project the caller may not open: gone, the quote never asked; no id at all: missing", async () => {
    db.signedIn = false;
    expect(await readMyQuotePage(P)).toEqual({ kind: "signedOut" });
    db.signedIn = true; db.calls = []; db.detail = null;
    expect(await readMyQuotePage(P)).toEqual({ kind: "gone" });
    expect(db.calls).toEqual(["asVisitor", `D2 ${P}`]);
    // Read, but in a state no page shows (still before the moderators, or refused): the same answer.
    db.detail = detail({ status: "pending" });
    expect(await readMyQuotePage(P)).toEqual({ kind: "gone" });
    db.calls = [];
    expect(await readMyQuotePage("2026-10-23 09:00:00.000000")).toEqual({ kind: "missing" });
    expect(db.calls).toEqual([]);
  });

  it("the page: dynamic; the new backend's alone; sign in and back; a skeleton shaped like it; read again on return", () => {
    const page = site("app/me/offers/[id]/page.tsx");
    expect(page).toContain('export const dynamic = "force-dynamic";');
    expect(page).toContain('if (signInFrom(process.env) !== "api") notFound();');
    expect(page).toContain('if (read.kind === "signedOut") redirect(`/login?next=${encodeURIComponent(`/me/offers/${encodeURIComponent(id)}`)}`);');
    expect(page).toContain('if (read.kind === "gone") redirect(MY_OFFERS_GONE_HREF);\n  if (read.kind === "missing") notFound();');
    expect(page).toContain("<Suspense fallback={<MyQuoteSkeleton />}>");
    expect(page).toContain("<ReadsAgainWhenShown />");
    // The schedule beside it keeps its own page, its own reads.
    expect(site("app/me/offers/[id]/plan/page.tsx")).toContain("export default async function ContractorPlanPage");
  });

  it("read again when shown again, through D's ReadsAgainWhenShown — the app's page wears the mixin", () => {
    expect(site("app/me/offers/[id]/page.tsx")).toContain('import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
    expect(site("app/me/offers/[id]/page.tsx")).not.toContain("RefreshWhenShown");
    // D's component refreshes the page (its own suite holds when: the tab back, the browser's or the router's back).
    expect(site("components/nav/ReadsAgainWhenShown.tsx")).toContain("useReadsAgainWhenShown(() => router.refresh());");
    expect(readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/my_quote_page.dart"), "utf8"))
      .toContain("class _MyQuotePageState extends State<MyQuotePage> with ReadsAgainWhenShown<MyQuotePage> {");
  });
});

describe("the column: from MeShell's start edge, as «تقييماتي»'s (the lead, 20 Nov 2026)", () => {
  // At 1440 a centred 3xl column floated in the middle of MeShell's wide body, away from the strip of tabs and the title above
  // it, while «تقييماتي» beside it hugs the start edge. Both the page and its skeleton follow «تقييماتي»: at most 3xl, not centred.
  const opening = (html: string) => html.slice(0, html.indexOf(">") + 1);

  it("the page and the skeleton that stands in for it: at most 3xl wide, from the start edge, never centred", () => {
    const page = renderToStaticMarkup(createElement(MyQuoteView, { view: myQuotePageOf(project(), quote(), CONTRACTOR), now: NOW }));
    const skeleton = renderToStaticMarkup(createElement(MyQuoteSkeleton));
    expect(opening(page)).toBe('<div class="flex max-w-3xl flex-col gap-5">');
    expect(opening(skeleton)).toBe('<div aria-busy="true" aria-label="جاري التحميل" class="flex max-w-3xl flex-col gap-5">');
    for (const html of [page, skeleton]) expect(opening(html)).not.toContain("mx-auto");
  });

  it("the column it follows: «تقييماتي»'s, at most 3xl and not centred", () => {
    const ratings = site("app/me/ratings/page.tsx");
    expect(ratings).toContain('<div className="max-w-3xl">');
    expect(ratings).not.toContain("mx-auto");
  });
});
