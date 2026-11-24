// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A MODERATOR'S VIEW OF ANY ADVERT (round 18, batch T). The app opens the advert from the queue's OWN row (`PropertyPage(property: p)` and
// its three kin), so a done deal, a paused, an expired, a licence-lapsed, an owner-hidden and a refused advert all open for the
// moderator: the row is all the page has, and its own read, when nothing answers («gone, hidden, failed»), keeps what is drawn. The site
// sent «عرض» to the public page, which answers 404 for every advert that is not live; it opens the advert's VIEW now, which the history
// page draws from the row the same read gave it (`?view=`): no read of its own, none per card, and core has no moderator's read of one
// advert by id to offer (the website runs no SQL of its own, and `myProperty` / `propertyById` are the owner's and the live view's).
//
// Held in four layers: the app (the pins read the Dart), the view as drawn, the data layer (one read, the row found in it), and the four
// pages' walk, with the gate in front of it: a visitor who is no moderator never reaches it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return { AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ ReadsAgainWhenShown: function Island() { return createElement("i", { "data-reads-again": "" }); } }));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt, priority }: { src: string; alt: string; priority?: boolean }) => react.createElement("img", { src, alt, "data-priority": priority ? "" : undefined }) };
});
vi.mock("@/components/ModeratorTakedown", async () => {
  const react = await import("react");
  return { ModeratorTakedown: ({ kind, id, after }: { kind: string; id: string; after?: unknown }) => react.createElement("i", { "data-takedown": `${kind}:${id}`, "data-after": JSON.stringify(after) }) };
});
// The Firebase halves the pages still import initialise the client on import; nothing here reaches it.
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));

import { QueueAdvertView } from "@/components/admin/QueueAdvertView";
import { HISTORY_COPY, advertSheet, queueHref, type QueueKind } from "@/lib/models/queueHistory";
import { tileOf } from "@/lib/models/queueTile";
import { NAMES, WHO, queuedAd, queuedListing, queuedProperty, queuedRequest } from "./queueRows";

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const SITE = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");
const decode = (s: string) => s.replace(/&amp;/g, "&");

describe("THE APP: the page a tile opens is drawn from the queue's own row, and keeps it when its read answers nothing", () => {
  it("each queue's «عرض» and tile open the page with the row the list was read with (a read by id comes after it, if at all)", () => {
    expect(APP("ui/widgets/properties/property_strip.dart")).toContain("child: PropertyPage(property: property, reviewBar: reviewBar),");
    const listing = APP("ui/pages/listing_page.dart");
    expect(listing).toContain("final Listing? whole = widget.listing.isCard");
    /** A Dart member, from its head to the line that closes it at the class's own indent: the pin is the opener's own, not another's. */
    const member = (src: string, head: string) => {
      const at = src.indexOf(head);
      expect(at, head).toBeGreaterThan(-1);
      return src.slice(at, src.indexOf("\n  }\n", at));
    };
    expect(member(APP("ui/pages/ad_queue_api_page.dart"), "void _openPublished(SponsoredAd ad) {")).toContain("child: SponsoredAdPage(ad: ad),");
    expect(member(APP("ui/pages/request_queue_api_page.dart"), "void _openRequest(AskedService project) {")).toContain("child: FullAskedServcePoge(askedService: project),");
  });

  it("the property page's own read keeps what is drawn when nothing answers, and a queue row is a whole advert, not a card", () => {
    const page = APP("ui/pages/property_page.dart");
    expect(page).toContain("/// A read that answers nothing (gone, hidden, failed) keeps what is drawn.");
    expect(page).toContain("if (whole != null && mounted) setState(() => _whole = whole);");
    // The public read is by the board's id: for an advert that is not live it answers nothing, and the page stays as the row drew it.
    expect(page).toContain("return (mineFirst ? await cubit.mineDetail(id) : null) ?? await cubit.loadById(id);");
    expect(APP("data/api/property_queue_api.dart")).toContain("return withQueuePerson(Property.fromJson(doc, id: '${a['id']}'), a, 'owner');");
  });

  it("the page a tile opens is shown again as the app's page is: it reads again when it is shown again", () => {
    expect(APP("ui/pages/property_page.dart")).toContain("with ReadsAgainWhenShown<PropertyPage>, OwnHold<PropertyPage>");
    expect(SITE("components/admin/QueueAdvertView.tsx")).toContain("<ReadsAgainWhenShown />");
  });
});

describe("THE SITE: the row is all the view has, so every state opens", () => {
  const STATES: [QueueKind, ReturnType<typeof advertSheet>][] = [
    ["property", advertSheet("property", queuedProperty({ status: "approved", dealStatus: "closed" }), NAMES)],
    ["property", advertSheet("property", queuedProperty({ status: "approved", licenceLapsed: true }), NAMES)],
    ["property", advertSheet("property", queuedProperty({ status: "rejected", reviewNote: "الصور غير واضحة" }), NAMES)],
    ["property", advertSheet("property", queuedProperty({ status: "pending" }), NAMES)],
    ["listing", advertSheet("listing", queuedListing({ status: "approved", dealStatus: "sold" }), NAMES)],
    ["listing", advertSheet("listing", queuedListing({ status: "rejected", reviewNote: "x" }), NAMES)],
    ["ad", advertSheet("ad", queuedAd({ status: "approved", isActive: false }), NAMES)],
    ["ad", advertSheet("ad", queuedAd({ status: "rejected", reviewNote: "x" }), NAMES)],
    ["request", advertSheet("request", queuedRequest({ status: "closed" }), NAMES)],
    ["request", advertSheet("request", queuedRequest({ status: "rejected", reviewNote: "x" }), NAMES)],
  ];
  it.each(STATES.map((s, i) => [i, s[0], s[1]] as const))("%i: a %s in any state has its view, of its own kind", (_i, kind, sheet) => {
    expect(sheet.body.kind).toBe(kind);
    const html = renderToStaticMarkup(createElement(QueueAdvertView, { kind, sheet, back: "/back" }));
    expect(html).toContain(`data-advert-view="${sheet.id}"`);
    expect(html).toContain(`data-advert-kind="${kind}"`);
  });

  it("the sheet is the row's: its badge, its reason on a refused one, whether the takedown applies — and the person", () => {
    expect(advertSheet("property", queuedProperty({ status: "approved", dealStatus: "closed" }), NAMES))
      .toMatchObject({ badge: "تم البيع / التأجير", reason: "", hide: true, person: { line: "المعلن: مكتب النرجس العقاري (وسيط عقاري)" } });
    expect(advertSheet("listing", queuedListing({ status: "rejected", reviewNote: " السعر غير واضح " }), NAMES))
      .toMatchObject({ badge: "مرفوض", reason: "السعر غير واضح", hide: false });
    expect(advertSheet("request", queuedRequest({ status: "open" }), NAMES)).toMatchObject({ badge: "مفتوح", hide: true });
  });
});

const view = (kind: QueueKind, sheet: ReturnType<typeof advertSheet>) =>
  renderToStaticMarkup(createElement(QueueAdvertView, { kind, sheet, back: queueHref(kind, "published", "C 1") }));

describe("THE VIEW, drawn", () => {
  it("a property: its photographs, words, price, place, licence and checks as a moderator reads them, then the footer; no decision and no contact", () => {
    const html = view("property", advertSheet("property", queuedProperty({ status: "approved" }), NAMES));
    expect(html).toContain("فيلا واسعة في حي النرجس");
    expect(html).toContain("أربع غرف ومجلس");
    expect(html.match(/<img src="https:\/\/files\.mokawlon\.com\/public\/p\d\.webp"/g)).toHaveLength(2);
    expect(html).toContain("1,800,000");
    expect(html).toContain("الرياض — النرجس");
    expect(html).toContain("5 غرف · 4 دورات مياه · 400 م²");
    expect(html).toContain("للبيع");
    // What an approval vouches for, as the pending queue's card has it: the advertiser, the number the advert publishes, the licence, فال, the checks.
    expect(html).toContain("المعلن: مكتب النرجس العقاري (وسيط عقاري)");
    expect(html).toContain("رقم التواصل");
    expect(html).toContain("+966552170093");
    expect(html).toContain("الترخيص: 7000012345 حتى 2027-06-30");
    expect(html).toContain("فال: 1100012345");
    // «نفاذ» is the badge every viewer reads (LATER-5), not a check; the checks that remain are what else was checked.
    expect(html).toContain("/official/nafath.png");
    expect(html).not.toContain("✓ نفاذ");
    expect(html).toContain("✓ ترخيص الإعلان لدى الهيئة");
    expect(html).toContain("⚠ أفصح عن نزاع: نزاع على حد الأرض مع الجار");
    expect(html).toContain("إعلان موثّق");
    expect(html).toContain("موثّق من الهيئة العامة للعقار");
    // The pin, the badge, and the takedown of a live advert.
    expect(html).toContain("data-saved-location");
    expect(html).toContain(">منشور</span>");
    expect(html).toContain('data-takedown="property:' + queuedProperty().id + '"');
    // No decision (that stays on «قيد المراجعة»), no chat, no heart.
    for (const word of ["اعتماد", "رفض", "مراسلة", "<form", "<button", "<input", "<textarea"]) expect(html, word).not.toContain(word);
    // The way back, and the page's own island.
    expect(decode(html)).toContain(`<a href="/admin/listings?tab=published&cursor=C+1"`.replace("listings", "properties"));
    expect(html).toContain(`>${HISTORY_COPY.back}</a>`);
    expect(html.match(/data-reads-again/g)).toHaveLength(1);
  });

  it("the title is the view's heading, and the photographs are lazy but the first: that one is loaded at once and names the advert, the rest name nothing", () => {
    const property = view("property", advertSheet("property", queuedProperty({ title: "فيلا العنوان" }), NAMES));
    expect(property).toMatch(/<h2 data-advert-title="" class="[^"]*">فيلا العنوان<\/h2>/);
    expect(property.match(/<img src="https:\/\/files\.mokawlon\.com\/public\/p\d\.webp"[^>]*>/g)).toEqual([
      '<img src="https://files.mokawlon.com/public/p1.webp" alt="فيلا العنوان" data-priority=""/>',
      '<img src="https://files.mokawlon.com/public/p2.webp" alt=""/>',
    ]);
    expect(view("listing", advertSheet("listing", queuedListing({ title: "عنوان العرض" }), NAMES))).toMatch(/<h2 data-advert-title="" class="[^"]*">عنوان العرض<\/h2>/);
    expect(view("listing", advertSheet("listing", queuedListing({ title: "" }), NAMES))).toMatch(/<h2 data-advert-title="" class="[^"]*">بدون عنوان<\/h2>/);
    expect(view("ad", advertSheet("ad", queuedAd({ title: "عنوان الإعلان" }), NAMES))).toMatch(/<h2 data-advert-title="" class="[^"]*">عنوان الإعلان<\/h2>/);
    expect(view("request", advertSheet("request", queuedRequest(), NAMES))).toContain("data-advert-title");
  });

  it("«فال» is drawn beside the advertiser only where the server's mark says it is current; never a number of it as a badge's words", () => {
    const fal = (falVerified: boolean) => view("property", advertSheet("property", queuedProperty({ checks: { adLicenceChecked: true, falVerified, nafathVerified: true, falHidden: false } }), NAMES));
    expect(fal(true)).toContain("/official/fal.png");
    expect(fal(false)).not.toContain("/official/fal.png");
  });

  it("the view's takedown leaves for the list the view came from, with its cursor and its question (LATER-1): the app leaves the advert's page on success", () => {
    const html = view("property", advertSheet("property", queuedProperty({ status: "approved" }), NAMES));
    const after = /data-after="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(JSON.parse(decode(after).replaceAll("&quot;", '"'))).toEqual({ leave: queueHref("property", "published", "C 1") });
    expect(queueHref("property", "published", "C 1")).toBe("/admin/properties?tab=published&cursor=C+1");
    // The way back and the way left are one address.
    expect(decode(html)).toContain('<a href="/admin/properties?tab=published&cursor=C+1" data-advert-view-back=""');
  });

  it("«نفاذ» is the badge the site draws everywhere (OfficialBadge), beside the advertiser and before «فال», and never a check (LATER-5; the owner, 21 Nov 2026: every viewer sees every badge)", () => {
    const checks = (nafathVerified: boolean, falVerified = false, advertiserRole = "broker") => ({ checks: { adLicenceChecked: true, falVerified, nafathVerified, falHidden: false }, advertiserRole });
    const verified = view("property", advertSheet("property", queuedProperty(checks(true, true)), NAMES));
    const compliance = verified.slice(verified.indexOf("data-compliance"));
    expect(compliance.indexOf("/official/nafath.png")).toBeGreaterThan(-1);
    expect(compliance.indexOf("/official/nafath.png")).toBeLessThan(compliance.indexOf("/official/fal.png"));
    // Beside «المعلن», in the advertiser's own line, and no check of the word at all, ticked or crossed.
    expect(compliance.indexOf("المعلن:")).toBeLessThan(compliance.indexOf("/official/nafath.png"));
    expect(compliance.indexOf("/official/nafath.png")).toBeLessThan(compliance.indexOf("الترخيص:"));
    expect(verified).not.toMatch(/[✓✗] نفاذ/);
    // Not verified: no badge, and no crossed check in its place (a badge says what is so).
    const plain = view("property", advertSheet("property", queuedProperty(checks(false)), NAMES));
    expect(plain).not.toContain("/official/nafath.png");
    expect(plain).not.toMatch(/[✓✗] نفاذ/);
    // The other checks stay: what the Authority said of the ad's licence, and a broker's FAL.
    expect(plain).toContain("✓ ترخيص الإعلان لدى الهيئة");
    expect(plain).toContain("✗ فال");
    // A «مطلوب» has no licence to check: with نفاذ no longer a check, its checks line is not drawn empty.
    const wanted = view("property", advertSheet("property", queuedProperty({ offerGroup: "wanted", adLicenseNumber: "", adLicenseExpiry: null, advertiserRole: "owner", checks: { adLicenceChecked: false, falVerified: false, nafathVerified: true, falHidden: false } }), NAMES));
    expect(wanted).toContain("/official/nafath.png");
    expect(wanted).not.toContain("data-checks");
  });

  it("the badge is the component the advert's page draws, from the mark the server sends", () => {
    expect(SITE("components/admin/QueueAdvertView.tsx")).toContain('{nafath && <OfficialBadge mark="nafath" size={16} />}');
    expect(SITE("app/properties/[id]/page.tsx")).toContain('{p.publisherNafath && <OfficialBadge mark="nafath" size={16} />}');
    expect(SITE("lib/models/queueTile.ts")).toContain("nafath: (r as QueuedProperty).checks.nafathVerified");
  });

  it("a property whose licence lapsed says so, and carries no verified mark; one with no photographs, no pin and no description draws none of them", () => {
    const html = view("property", advertSheet("property", queuedProperty({ licenceLapsed: true, photos: [], lat: null, lng: null, description: "" }), NAMES));
    expect(html).toContain("⚠ ترخيص الإعلان منتهٍ أو غير قابل للقراءة");
    expect(html).not.toContain("إعلان موثّق");
    expect(html).not.toContain("موثّق من الهيئة العامة للعقار");
    expect(html).not.toContain("data-advert-photos");
    expect(html).not.toContain("data-saved-location");
    expect(html).not.toContain("أربع غرف");
  });

  it("a refused advert: its reason and no takedown; a done deal: its word, and the takedown stays (the app's rule: an approved advert can be hidden, closed or not)", () => {
    const refused = view("property", advertSheet("property", queuedProperty({ status: "rejected", reviewNote: "الصور غير واضحة" }), NAMES));
    expect(refused).toContain("سبب الرفض:</span> الصور غير واضحة");
    expect(refused).not.toContain("data-takedown");
    const done = view("property", advertSheet("property", queuedProperty({ status: "approved", dealStatus: "closed" }), NAMES));
    expect(done).toContain(">تم البيع / التأجير</span>");
    expect(done).toContain("data-takedown");
    expect(done).not.toContain("سبب الرفض");
  });

  it("the footer's person line is the list's: the picture and the profile's address, by the account", () => {
    const html = view("property", advertSheet("property", queuedProperty(), NAMES));
    const footer = html.slice(html.indexOf("data-queue-footer"));
    expect(footer).toContain(`href="/people/by-account/${WHO}"`);
    expect(footer.indexOf("المعلن:")).toBeLessThan(footer.indexOf(">منشور</span>"));
  });

  it("a good: the seller's offer as the pending card has it — the facts, the photographs, the words", () => {
    const html = view("listing", advertSheet("listing", queuedListing({ status: "approved" }), NAMES));
    expect(html).toContain("أسمنت بورتلاندي");
    expect(html).toContain("تسليم فوري");
    expect(html).toContain("<dt class=\"text-xs font-semibold text-ink-faint\">السعر</dt>");
    expect(html).toContain("50 كيس");
    expect(html).toContain("الرياض");
    expect(html.match(/<img src="https:\/\/files\.mokawlon\.com\/public\/[ab]\.webp"/g)).toHaveLength(2);
    expect(html).toContain('data-takedown="listing:');
    expect(html).toContain("المعلن: مؤسسة البناء");
  });

  it("a sponsored advert and a project: their words, their photographs, the number the advert publishes, the budget — and no line about an earlier refusal", () => {
    const ad = view("ad", advertSheet("ad", queuedAd(), NAMES));
    expect(ad).toContain("خصم على الدهانات");
    expect(ad).toContain("خصم ٢٠٪ على الدهانات الداخلية");
    expect(ad).toContain("+966552170093");
    expect(ad).toContain('data-takedown="ad:');
    const request = view("request", advertSheet("request", queuedRequest({ previous: { reviewNote: "الصور لا تخص الموقع", reviewedAt: null }, reviewNote: "قديم" }), NAMES));
    expect(request).toContain("ترميم مطبخ كامل مع تمديدات");
    expect(request).toContain("سباكة");
    expect(request).toContain("⚡ عاجل");
    expect(request).toContain("الميزانية: 15000 – 40000 ريال");
    expect(request).toContain('data-takedown="request:');
    expect(request).not.toContain("الصور لا تخص الموقع");
    expect(request).not.toContain("سبب الرفض السابق");
  });
});

describe("THE VIEW'S LAYOUT (LATER-6): two columns from lg, as the advert's own page has them, so a wide screen is used", () => {
  const sheets = {
    property: advertSheet("property", queuedProperty(), NAMES), listing: advertSheet("listing", queuedListing(), NAMES),
    ad: advertSheet("ad", queuedAd(), NAMES), request: advertSheet("request", queuedRequest(), NAMES),
  } as const;
  it.each(Object.entries(sheets))("%s: the way back, then the advert's column, then the rail with the footer", (kind, sheet) => {
    const html = view(kind as QueueKind, sheet);
    const at = (needle: string) => html.indexOf(needle);
    expect(html).toContain('<article data-advert-view="' + sheet.id + '" data-advert-kind="' + kind + '">');
    expect(html).not.toContain("max-w-3xl");
    expect(html).toContain('<div data-advert-grid="" class="mt-6 grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_22rem]">');
    expect(html).toContain('<aside data-advert-side="" class="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">');
    // `min-w-0` on the column is what lets the photo strip scroll inside it and not push the page wider than the screen.
    expect(html).toContain('<div data-advert-main="" class="min-w-0">');
    const order = ["data-advert-view-back", 'data-advert-main=""', "data-advert-title", 'data-advert-side=""', 'data-queue-footer=""'].map(at);
    expect(order.every((i) => i > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // The advert's own words are in its column, the footer in the rail.
    const main = html.slice(at('data-advert-main=""'), at('data-advert-side=""'));
    const side = html.slice(at('data-advert-side=""'));
    expect(main).toContain("data-advert-title");
    expect(main).not.toContain("data-queue-footer");
    expect(side).toContain("data-queue-footer");
    expect(side).not.toContain("data-advert-title");
  });

  it("a property's compliance facts are in the rail, over the footer", () => {
    const html = view("property", sheets.property);
    const side = html.slice(html.indexOf('data-advert-side=""'));
    expect(side.indexOf("data-compliance")).toBeGreaterThan(-1);
    expect(side.indexOf("data-compliance")).toBeLessThan(side.indexOf("data-queue-footer"));
    expect(html.slice(0, html.indexOf('data-advert-side=""'))).not.toContain("data-compliance");
    // The others have no compliance block: their rail is the footer alone.
    for (const kind of ["listing", "ad", "request"] as const) expect(view(kind, sheets[kind]), kind).not.toContain("data-compliance");
  });

  it("the grid is the advert page's own (its columns and its sticky rail), the lg breakpoint and the 22rem rail", () => {
    const page = SITE("app/properties/[id]/page.tsx");
    expect(page).toContain("lg:grid-cols-[minmax(0,1fr)_22rem]");
    expect(page).toContain("lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start");
  });

  it("a project's view has a heading, the project card's own: its type's name, else its trades, else «طلب مشروع»", () => {
    const heading = (html: string) => /<h2 data-advert-title="" class="[^"]*">([^<]*)<\/h2>/.exec(html)?.[1];
    expect(heading(view("request", advertSheet("request", queuedRequest(), NAMES)))).toBe("ترميم وتجديد");
    expect(heading(view("request", advertSheet("request", queuedRequest({ projectTypeKey: null }), NAMES)))).toBe("سباكة · بلاط");
    expect(heading(view("request", advertSheet("request", queuedRequest({ projectTypeKey: null }), { ...NAMES, trades: [] })))).toBe("طلب مشروع");
    // The tile above it says the same words, and the place line is under the heading, not the heading.
    expect(heading(view("request", advertSheet("request", queuedRequest(), NAMES)))).toBe((tileOf("request", queuedRequest(), NAMES) as { card: { title: string } }).card.title);
    const html = view("request", advertSheet("request", queuedRequest(), NAMES));
    expect(html.indexOf("data-advert-title")).toBeLessThan(html.indexOf("data-advert-place"));
    expect(html).toMatch(/<p data-advert-place="" class="[^"]*">الرياض · 2026-10-27 · ⚡ عاجل<\/p>/);
  });
});

describe("THE DATA LAYER: one read, the row found in it, nothing per card", () => {
  const core = vi.hoisted(() => ({ calls: [] as unknown[][], items: [] as unknown[], places: [] as unknown[], traded: [] as unknown[] }));
  beforeEach(() => {
    core.calls.length = 0;
    core.places.length = 0;
    core.traded.length = 0;
    vi.resetModules();
    vi.doMock("server-only", () => ({}));
    vi.doMock("@/lib/auth/account", () => ({ asVisitor: async (fn: (tx: unknown) => Promise<unknown>) => ({ value: await fn("tx") }) }));
    for (const [file, name] of [["property-write", "propertyHistory"], ["listing-write", "listingHistory"], ["ad-write", "adHistory"], ["request-admin", "requestHistory"]]) {
      vi.doMock(`../../../../backend/core/src/${file}.ts`, () => ({
        [name]: async (...a: unknown[]) => { core.calls.push([name, ...a.slice(1)]); return { items: core.items, nextCursor: null }; },
      }));
    }
    vi.doMock("@/lib/data/placeCatalogue", () => ({
      places: () => ({ cardPlaceNames: async (row: unknown) => { core.places.push(row); return { city: "الرياض", district: "النرجس" }; } }),
    }));
    vi.doMock("@/lib/data/tradeCatalogue", () => ({ trades: () => ({ tradeNames: async (ids: number[]) => { core.traded.push(ids); return ["سباكة"]; } }) }));
  });
  afterEach(() => {
    for (const m of ["server-only", "@/lib/auth/account", "@/lib/data/placeCatalogue", "@/lib/data/tradeCatalogue", ...["property-write", "listing-write", "ad-write", "request-admin"].map((f) => `../../../../backend/core/src/${f}.ts`)]) vi.doUnmock(m);
    vi.resetModules();
  });
  const read = async (...a: unknown[]) => (await import("@/lib/data/queueHistoryPostgres")).queueHistoryPostgres(...(a as [never, never, never, never]));

  it("asked to open an advert, the page is read ONCE as the list reads it, and the row is found in it", async () => {
    core.items = [queuedProperty({ id: "a" }), queuedProperty({ id: "b" }), queuedProperty({ id: "c" })];
    const page = await read("property", "published", "C1", "b");
    expect(core.calls).toEqual([["propertyHistory", "published", { cursor: "C1", limit: 50 }]]);
    expect(page?.rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(page?.sheet?.id).toBe("b");
    expect(page?.sheet?.body.kind).toBe("property");
  });

  it("a full page of fifty is fifty rows, each named by a lookup and none by a read: the page is the one bounded read, whatever is drawn of it", async () => {
    core.items = Array.from({ length: 50 }, (_, i) => queuedProperty({ id: `row-${i}` }));
    const page = await read("property", "all", null, "row-49");
    expect(page?.rows).toHaveLength(50);
    expect(page?.sheet?.id).toBe("row-49");
    expect(core.places).toHaveLength(50);
    expect(core.calls).toHaveLength(1);
  });

  it("an advert not on the page (it changed since the list was read) is no sheet, and the list is still the page's own", async () => {
    core.items = [queuedProperty({ id: "a" })];
    const page = await read("property", "published", null, "gone");
    expect(page?.sheet).toBeNull();
    expect(page?.rows).toHaveLength(1);
    expect(core.calls).toHaveLength(1);
  });

  it("not asked: no sheet, and the same read", async () => {
    core.items = [queuedProperty({ id: "a" })];
    expect((await read("property", "published", null))?.sheet).toBeNull();
    expect((await read("property", "published", null, null))?.sheet).toBeNull();
    expect(core.calls).toHaveLength(2);
  });

  it("each row is named by a lookup in the catalogues, never a read of its own: a property by city and district, a good by city, the trades only for an ad and a project", async () => {
    core.items = [queuedProperty({ id: "a" }), queuedProperty({ id: "b" })];
    await read("property", "all", null);
    expect(core.places).toEqual([{ cityId: 3, districtId: 7 }, { cityId: 3, districtId: 7 }]);
    expect(core.traded).toEqual([]);
    core.places.length = 0;
    core.items = [queuedListing({ id: "a" })];
    await read("listing", "all", null);
    expect(core.places).toEqual([{ cityId: 3, districtId: null }]);
    expect(core.traded).toEqual([]);
    core.items = [queuedAd({ id: "a" })];
    await read("ad", "all", null);
    core.places.length = 0;
    core.items = [queuedRequest({ id: "a" })];
    await read("request", "all", null);
    // A project is named by its city AND its district (its card's place line), as the board's is.
    expect(core.places).toEqual([{ cityId: 3, districtId: 7 }]);
    expect(core.traded).toEqual([[4, 9], [4, 9]]);
    expect(core.calls.map((c) => c[0])).toEqual(["propertyHistory", "listingHistory", "adHistory", "requestHistory"]);
  });

  it("the person's account id is in the sheet's and the row's profile address, and in no other field", async () => {
    core.items = [queuedProperty({ id: "a" })];
    const page = await read("property", "all", null, "a");
    const text = JSON.stringify(page);
    expect(text.split(WHO).length - 1).toBe(2 + 0);
    expect(JSON.stringify(page?.rows[0].person)).toContain(`/people/by-account/${WHO}`);
  });
});

describe("THE PAGES: the view is the history page's own, behind the gate, and a moderator's alone", () => {
  const asked: unknown[][] = [];
  let gate = "api";
  let reaches = true;
  let sheetOf: ((kind: string) => unknown) | null = null;
  let stale = false;
  let live: { QueueTabs: unknown; QueueHistory: unknown; QueueAdvertView: unknown; AdminShell: unknown; NotAllowed: unknown; NeedsElevationScreen: unknown };
  const queue: unknown[][] = [];
  beforeEach(async () => {
    asked.length = 0;
    queue.length = 0;
    gate = "api";
    reaches = true;
    sheetOf = null;
    stale = false;
    vi.resetModules();
    vi.doMock("@/lib/auth/adminGate", () => ({ adminGate: async () => ({ state: gate }) }));
    vi.doMock("@/lib/data/queueHistoryPostgres", () => ({
      queueHistoryPostgres: async (...a: unknown[]) => {
        asked.push(a);
        return reaches ? { rows: [], next: "NEXT", stale, sheet: a[3] !== null && sheetOf ? sheetOf(String(a[0])) : null } : null;
      },
    }));
    vi.doMock("@/lib/data/listingQueuePostgres", () => ({ listingQueuePostgres: async (...a: unknown[]) => (queue.push(["listing", ...a]), []), LISTING_PAGE: 50 }));
    vi.doMock("@/lib/data/propertyQueuePostgres", () => ({ propertyQueuePostgres: async (...a: unknown[]) => (queue.push(["property", ...a]), { rows: [], total: 0, totalCapped: false }), PROPERTY_PAGE: 50 }));
    vi.doMock("@/lib/data/adQueuePostgres", () => ({ adQueuePostgres: async (...a: unknown[]) => (queue.push(["ad", ...a]), []), AD_PAGE: 50 }));
    vi.doMock("@/lib/data/projectQueuePostgres", () => ({ projectQueuePostgres: async (...a: unknown[]) => (queue.push(["request", ...a]), []), PROJECT_PAGE: 50 }));
    vi.doMock("@/lib/data/listings", () => ({ listingsByStatus: async () => [] }));
    vi.doMock("@/lib/data/properties", () => ({ propertiesByStatus: async () => [], QUEUE_LIMIT: 100 }));
    vi.doMock("@/lib/data/ads", () => ({ adsByStatus: async () => [] }));
    vi.doMock("@/lib/data/requests", () => ({ projectsForReview: async () => [], REVIEW_QUEUE_LIMIT: 100 }));
    const shell = await import("@/components/admin/AdminShell");
    const hist = await import("@/components/admin/QueueHistory");
    live = { ...hist, QueueAdvertView: (await import("@/components/admin/QueueAdvertView")).QueueAdvertView, AdminShell: shell.AdminShell, NotAllowed: shell.NotAllowed, NeedsElevationScreen: shell.NeedsElevationScreen };
  });
  const MOCKED = ["@/lib/auth/adminGate", "@/lib/data/queueHistoryPostgres", "@/lib/data/listingQueuePostgres", "@/lib/data/propertyQueuePostgres",
    "@/lib/data/adQueuePostgres", "@/lib/data/projectQueuePostgres", "@/lib/data/listings", "@/lib/data/properties", "@/lib/data/ads", "@/lib/data/requests"];
  afterEach(() => { vi.resetModules(); for (const m of MOCKED) vi.doUnmock(m); });

  const render = async (dir: string, params: Record<string, string | string[] | undefined>) =>
    (await import(`@/app/admin/${dir}/page`)).default({ searchParams: Promise.resolve(params) } as never);
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (pick(el)) out.push(el);
    all(el.props.children, pick, out);
    return out;
  }
  const of = (tree: unknown, type: unknown) => all(tree, (e) => e.type === type);
  const PAGES = [["properties", "property"], ["listings", "listing"], ["ads", "ad"], ["projects", "request"]] as const;
  const SHEETS: Record<string, unknown> = {
    property: advertSheet("property", queuedProperty(), NAMES), listing: advertSheet("listing", queuedListing(), NAMES),
    ad: advertSheet("ad", queuedAd(), NAMES), request: advertSheet("request", queuedRequest(), NAMES),
  };

  it.each(PAGES)("%s: `?view=` on a history tab reads the page ONCE, as the list does, and draws the advert alone, the way back the list's own address", async (dir, kind) => {
    sheetOf = (k) => SHEETS[k];
    const tree = await render(dir, { tab: "published", cursor: "C1", view: "ID-1" });
    expect(asked).toEqual([[kind, "published", "C1", "ID-1"]]);
    const views = of(tree, live.QueueAdvertView);
    expect(views).toHaveLength(1);
    expect(views[0].props).toMatchObject({ kind, sheet: SHEETS[kind], back: queueHref(kind, "published", "C1") });
    // The advert stands alone, in the page's shell with its title and no queue guidance (what to check before approving is the queue's own,
    // and this is no queue): no list, no tabs, and no queue read.
    expect(of(tree, live.AdminShell).map((e) => [typeof e.props.title, e.props.lede])).toEqual([["string", undefined]]);
    expect(of(tree, live.QueueHistory)).toEqual([]);
    expect(of(tree, live.QueueTabs)).toEqual([]);
    expect(queue).toEqual([]);
  });

  // «every state opens» held at the page level too (the Opus review of round 18, LATER-4, P7): the sheet is handed to the view whatever tab the
  // address names and whatever state the advert is in, a refused one on «المرفوضة» and a done deal on «المكتملة» included.
  const REFUSED: Record<string, unknown> = {
    property: advertSheet("property", queuedProperty({ status: "rejected", reviewNote: "الصور غير واضحة" }), NAMES),
    listing: advertSheet("listing", queuedListing({ status: "rejected", reviewNote: "السعر غير واضح" }), NAMES),
    ad: advertSheet("ad", queuedAd({ status: "rejected", reviewNote: "الصورة لا تخص الإعلان" }), NAMES),
    request: advertSheet("request", queuedRequest({ status: "rejected", reviewNote: "الوصف غير كافٍ" }), NAMES),
  };
  it.each(PAGES)("%s: a REFUSED advert opens on «المرفوضة», and on «الكل»: the view, its reason, and no takedown", async (dir, kind) => {
    sheetOf = (k) => REFUSED[k];
    for (const tab of ["rejected", "all"]) {
      asked.length = 0;
      const tree = await render(dir, { tab, cursor: "C1", view: "ID-1" });
      expect(asked, tab).toEqual([[kind, tab, "C1", "ID-1"]]);
      const views = of(tree, live.QueueAdvertView);
      expect(views, tab).toHaveLength(1);
      expect(views[0].props, tab).toMatchObject({ kind, sheet: REFUSED[kind], back: queueHref(kind, tab as never, "C1") });
      expect(of(tree, live.QueueHistory), tab).toEqual([]);
      const html = renderToStaticMarkup(createElement(QueueAdvertView, views[0].props as never));
      expect(html, tab).toContain("سبب الرفض:");
      expect(html, tab).not.toContain("data-takedown");
    }
  });

  it.each([["properties", "property"], ["listings", "listing"]] as const)("%s: a done deal opens on «المكتملة»", async (dir, kind) => {
    const done = kind === "property" ? advertSheet("property", queuedProperty({ status: "approved", dealStatus: "closed" }), NAMES) : advertSheet("listing", queuedListing({ status: "approved", dealStatus: "sold" }), NAMES);
    sheetOf = () => done;
    const tree = await render(dir, { tab: "completed", view: "ID-1" });
    expect(asked).toEqual([[kind, "completed", null, "ID-1"]]);
    expect(of(tree, live.QueueAdvertView)[0].props).toMatchObject({ kind, sheet: done, back: queueHref(kind, "completed", null) });
  });

  it.each(PAGES)("%s: a row that is no longer on the page leaves the list, and says so above it", async (dir, kind) => {
    const tree = await render(dir, { tab: "rejected", cursor: "C1", view: "gone" });
    expect(asked).toEqual([[kind, "rejected", "C1", "gone"]]);
    expect(of(tree, live.QueueAdvertView)).toEqual([]);
    expect(of(tree, live.QueueTabs)).toHaveLength(1);
    expect(of(tree, live.QueueHistory)[0].props).toMatchObject({ kind, tab: "rejected", current: "C1", viewGone: true, paged: true });
  });

  it.each(PAGES)("%s: no `view` is the list as it was, asking none; a blank or repeated `view` asks none", async (dir, kind) => {
    for (const params of [{ tab: "all" }, { tab: "all", view: "" }, { tab: "all", view: ["a", "b"] }]) {
      asked.length = 0;
      const tree = await render(dir, params);
      expect(asked, JSON.stringify(params)).toEqual([[kind, "all", null, null]]);
      expect(of(tree, live.QueueHistory)[0].props).toMatchObject({ viewGone: false, current: null });
    }
  });

  it.each(PAGES)("%s: a cursor core refused (an edited address) is the first page, and the way back and the tiles keep no cursor", async (dir, kind) => {
    stale = true;
    sheetOf = (k) => SHEETS[k];
    const tree = await render(dir, { tab: "published", cursor: "FORGED", view: "ID-1" });
    expect(of(tree, live.QueueAdvertView)[0].props.back).toBe(queueHref(kind, "published", null));
    stale = true;
    const list = await render(dir, { tab: "published", cursor: "FORGED" });
    expect(of(list, live.QueueHistory)[0].props).toMatchObject({ current: null, paged: false });
  });

  it.each(PAGES)("%s: on «قيد المراجعة» a `view` opens nothing: the queue as it was, no history read", async (dir, kind) => {
    const tree = await render(dir, { view: "ID-1" });
    expect(asked).toEqual([]);
    expect(of(tree, live.QueueAdvertView)).toEqual([]);
    expect(of(tree, live.QueueHistory)).toEqual([]);
    expect(queue.map((q) => q[0])).toEqual([kind]);
  });

  it("the properties queue's question: `view` is the address's own name, never read as a filter, and the way back keeps the question", async () => {
    sheetOf = (k) => SHEETS[k];
    const tree = await render("properties", { tab: "published", q: "فيلا", licence: "valid", cursor: "C1", view: "ID-1" });
    expect(of(tree, live.QueueAdvertView)[0].props.back).toBe(queueHref("property", "published", "C1", { q: "فيلا", licence: "valid" }));
    // On «قيد المراجعة» the question the queue is asked is the default one: `view` is no filter.
    await render("properties", { view: "ID-1" });
    expect(queue).toHaveLength(1);
    expect(JSON.stringify(queue[0][1])).toBe(JSON.stringify((await import("@/lib/models/propertyQueueFilter")).DEFAULT_QUEUE_FILTER));
  });

  it.each(PAGES)("%s: MODERATORS ONLY — a visitor the gate refuses reads nothing and draws no advert, whatever the address asks", async (dir, kind) => {
    sheetOf = (k) => SHEETS[k];
    for (const [refused, screen] of [["notAllowed", live.NotAllowed], ["needsElevation", live.NeedsElevationScreen]] as const) {
      gate = refused;
      const tree = await render(dir, { tab: "published", cursor: "C1", view: "ID-1" });
      expect((tree as El).type, refused).toBe(screen);
      expect(asked, refused).toEqual([]);
      expect(of(tree, live.QueueAdvertView), refused).toEqual([]);
    }
    gate = "signedOut";
    await expect(render(dir, { tab: "published", view: "ID-1" })).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
    expect(asked).toEqual([]);
    // A sign-in that no longer reaches the database is the login page, not an advert.
    gate = "api";
    reaches = false;
    await expect(render(dir, { tab: "published", view: "ID-1" })).rejects.toMatchObject({
      digest: expect.stringContaining(`/login?next=${encodeURIComponent(queueHref(kind, "published"))}`),
    });
    expect(asked).toEqual([[kind, "published", null, "ID-1"]]);
  });
});

describe("THE SOURCES: the gate is in front of the view on every page, and the site sends «عرض» nowhere else", () => {
  it.each(["properties", "listings", "ads", "projects"])("%s: the gate's three answers come before the history read the view rides on", (dir) => {
    const page = SITE(`app/admin/${dir}/page.tsx`);
    const at = (needle: string) => page.indexOf(needle);
    expect(at('gate.state === "signedOut"')).toBeGreaterThan(-1);
    expect(at('gate.state === "notAllowed"')).toBeGreaterThan(-1);
    expect(at('gate.state === "needsElevation"')).toBeGreaterThan(-1);
    for (const needle of ['gate.state === "signedOut"', 'gate.state === "notAllowed"', 'gate.state === "needsElevation"']) expect(at(needle), needle).toBeLessThan(at("queueHistoryPostgres("));
    expect(page.match(/queueHistoryPostgres\(/g), "one history read in the page").toHaveLength(1);
    expect(page.match(/<QueueAdvertView /g), "one view, on the history branch").toHaveLength(1);
    expect(at("<QueueAdvertView ")).toBeGreaterThan(at("queueHistoryPostgres("));
  });

  it("no public page is a «عرض» target any more: the model has no public address and the list builds none", () => {
    const model = SITE("lib/models/queueHistory.ts");
    expect(model).not.toContain("hasPublicPage");
    expect(model).not.toContain("/marketplace/");
    expect(model).not.toContain("/properties/");
    const list = SITE("components/admin/QueueHistory.tsx");
    expect(list).not.toContain("r.href");
    expect(list).toContain("queueHref(kind, tab, current, question, id)");
  });
});
