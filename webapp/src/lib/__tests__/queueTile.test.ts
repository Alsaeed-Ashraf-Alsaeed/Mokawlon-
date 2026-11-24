// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A HISTORY ROW'S TILE AND ITS PERSON LINE (round 18, batch T). The app draws each row of a queue's history as the queue's own list tile
// (`PropertyListTile`, `ListingListTile`, `SponsoredAdListTile`, `ProjectCard`) from the model it read the row into, with the footer as the
// tile's trailing (queue_history.dart's `_footer`); the footer opens on the publisher's name line (`QueuePersonLine`: their picture, and a
// tap to their profile through `by-account`). Held in two layers: the app's lines (the pins read the Dart) and the site's model (the card
// each kind's row becomes, and the name line it carries).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { cardFromCore as boardCard } from "@/lib/models/propertyCard";
import { listingCardFromCore } from "@/lib/models/listingCard";
import { historyRow } from "@/lib/models/queueHistory";
import { personOf, tileOf } from "@/lib/models/queueTile";
import { NAMES, WHO, queuedAd, queuedListing, queuedProperty, queuedRequest } from "./queueRows";

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const SITE = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

describe("THE APP: a history row is the queue's own list tile, the footer its trailing, and the footer opens on the person", () => {
  const PAGES = {
    property: APP("ui/pages/property_queue_api_page.dart"),
    listing: APP("ui/pages/listing_queue_api_page.dart"),
    ad: APP("ui/pages/ad_queue_api_page.dart"),
    request: APP("ui/pages/request_queue_api_page.dart"),
  };
  const HISTORY = APP("ui/widgets/moderation/queue_history.dart");

  it("each queue's history tab draws its own tile, over the footer, and the whole tile opens the advert from the row", () => {
    expect(PAGES.property).toContain("PropertyListTile(property: p, onTap: () => openPropertyPage(context, p), trailing: footer),");
    expect(PAGES.listing).toContain("ListingListTile(listing: l, onTap: () => openListingPage(context, l), trailing: footer),");
    expect(PAGES.ad).toContain("SponsoredAdListTile(ad: a, onTap: () => _openPublished(a), trailing: footer),");
    expect(PAGES.request).toContain("children: <Widget>[ProjectCard(askedService: r, onTap: () => _openRequest(r)), footer],");
    // «عرض» opens the same advert the tile does, from the same row.
    expect(PAGES.property).toContain("open: (Property p) => openPropertyPage(context, p),");
    expect(PAGES.listing).toContain("open: (Listing l) => openListingPage(context, l),");
    expect(PAGES.ad).toContain("open: _openPublished,");
    expect(PAGES.request).toContain("open: _openRequest,");
    // The list tile is the board's card over its trailing (PropertyListTile: PropertyCard, then the trailing).
    expect(APP("ui/widgets/properties/property_card.dart")).toContain("PropertyCard(property: property, onTap: onTap, showAvailable: showAvailable),");
  });

  it("the footer: the person first, then the badge, the reason of a refused row, and «عرض» with «إخفاء المحتوى» on a live one", () => {
    const at = (needle: string) => {
      const i = HISTORY.indexOf(needle);
      expect(i, needle).toBeGreaterThan(-1);
      return i;
    };
    const order = [
      "child: widget.person(item)),",
      "child: Text(widget.badgeOf(item), style:",
      "if (widget.isRejected(item) && note.isNotEmpty) ...<Widget>[",
      "if (widget.isPublished(item)) ...<Widget>[",
      "onPressed: busy ? null : () => widget.open(item),",
      "child: Text(kQueueHistoryCopy['view']!),",
      "child: Text(kTakedownCopy['open']!),",
    ].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(HISTORY).toContain("Text('${kQueueHistoryCopy['reason']} $note',");
  });

  it("the page the tile opens is handed the queue's own row, never read by id first", () => {
    // `openPropertyPage` pushes `PropertyPage(property: p)` with the row; the page keeps what it draws when its own read answers nothing.
    expect(APP("ui/widgets/properties/property_strip.dart")).toContain("child: PropertyPage(property: property, reviewBar: reviewBar),");
    expect(APP("ui/pages/property_page.dart")).toContain("/// A read that answers nothing (gone, hidden, failed) keeps what is drawn.");
  });

  it("the person line: the publisher's name line per queue, and the picture and the tap through `by-account`", () => {
    expect(PAGES.property).toContain("'المعلن: ${property.ownerName.trim().isEmpty ? 'بدون اسم' : property.ownerName} (${property.advertiserRole.label})',");
    expect(PAGES.listing).toContain("QueuePersonLine(row: listing, profiles: widget.profiles, child: Text('المعلن: ${listing.ownerName}', style: style));");
    expect(PAGES.ad).toContain("ad.publisherName.trim().isNotEmpty ? ad.publisherName : ad.callablePhone,");
    expect(PAGES.request).toContain("project.customerName.trim().isEmpty ? 'بدون اسم' : project.customerName,");
    const line = APP("ui/widgets/moderation/queue_person_line.dart");
    expect(line).toContain("builder: (_) => PublicProfilePage(door: ProfileDoor.account, thing: who.id, store: profiles))),");
    expect(line).toContain("RemoteAvatar(url: who.imageUrl, radius: 12.r, backgroundColor: AppTheme.tint),");
    expect(line).toContain("if (who == null) return child;");
    expect(APP("data/api/queue_person.dart")).toContain("if (id is String && id.trim().isNotEmpty) _people[row] = QueuePerson(id, image is String ? image.trim() : '');");
  });

  it("the site's profile page has the same door, and the address builder is the one the profile pages use", () => {
    expect(SITE("lib/models/queueTile.ts")).toContain('profileHref("account", who.id)');
    expect(SITE("lib/models/publicProfile.ts")).toContain("export const profileHref = (door: ProfileDoor, key: string): string => `/people/by-${door}/${encodeURIComponent(key)}`;");
  });
});

describe("THE SITE: the tile is the board's own card, built from the queue's row", () => {
  it("a property: the card the board draws of the same advert, whatever the address", () => {
    const p = queuedProperty();
    const { card } = tileOf("property", p, NAMES) as { card: ReturnType<typeof boardCard> };
    expect(card).toEqual({
      href: "", title: p.title, coverImage: "https://files.mokawlon.com/public/p1.webp", propertyType: "villa", offerType: "sale", offerGroup: "sale",
      dealStatus: "available", city: "الرياض", district: "النرجس", price: 1800000, rooms: 5, bedrooms: null, bathrooms: 4, floors: 2, area: 400,
      adLicenseNumber: "7000012345",
    });
    // The very mapper the boards' card goes through, on the same advert: only the address differs (the page's own).
    const viaBoard = boardCard({
      id: p.id, slug: p.slug, title: p.title, description: "", propertyType: p.propertyType, offerType: p.offerType, offerGroup: p.offerGroup,
      advertiserRole: p.advertiserRole, cityId: 3, regionId: null, districtId: 7, districtRaw: null, area: p.area, price: p.price, priceNegotiable: false,
      dealStatus: p.dealStatus, adLicenseNumber: p.adLicenseNumber, adLicenseExpiry: p.adLicenseExpiry, coverImage: p.photos[0], postedAt: p.postedAt,
      rooms: p.rooms, bedrooms: p.bedrooms, bathrooms: p.bathrooms, floors: p.floors,
    }, NAMES);
    expect({ ...viaBoard, href: "" }).toEqual(card);
  });

  it("a property's licence line is the app's: a lapsed licence is not drawn with the verified mark, and a «مطلوب» has none", () => {
    // property_card.dart's `_body`: `property.isLicenceExpired ? '' : property.adLicenseNumber.trim()`.
    expect(APP("ui/widgets/properties/property_card.dart")).toContain("final String licence = property.isLicenceExpired ? '' : property.adLicenseNumber.trim();");
    const card = (over: Parameters<typeof queuedProperty>[0]) => (tileOf("property", queuedProperty(over), NAMES) as { card: { adLicenseNumber: string | null } }).card;
    expect(card({ licenceLapsed: true }).adLicenseNumber).toBeNull();
    expect(card({ adLicenseNumber: "  " }).adLicenseNumber).toBeNull();
    expect(card({ adLicenseNumber: " 7000012345 " }).adLicenseNumber).toBe("7000012345");
    expect(card({ offerGroup: "wanted", adLicenseNumber: "" }).adLicenseNumber).toBeNull();
  });

  it("a property's deal, price and photo: «محجوز» from the deal, no price at zero, no cover without a photo, the area only for a type that asks one", () => {
    const card = (over: Parameters<typeof queuedProperty>[0]) => (tileOf("property", queuedProperty(over), NAMES) as unknown as { card: Record<string, unknown> }).card;
    expect(card({ dealStatus: "reserved" }).dealStatus).toBe("reserved");
    expect(card({ dealStatus: "closed" }).dealStatus).toBe("closed");
    expect(card({ dealStatus: "something-new" }).dealStatus).toBe("available");
    expect(card({ price: 0 }).price).toBeNull();
    expect(card({ price: null }).price).toBeNull();
    expect(card({ photos: [] }).coverImage).toBeNull();
    expect(card({ propertyType: "bedSpace", area: 12 }).area).toBeNull();
    expect(card({ offerGroup: "unheard" }).offerGroup).toBeNull();
  });

  it("a good: the card the board draws of the same advert", () => {
    const l = queuedListing();
    const { card } = tileOf("listing", l, NAMES);
    expect(card).toEqual({
      href: "", title: "أسمنت بورتلاندي", coverImage: "https://files.mokawlon.com/public/a.webp", category: "cement", offerType: "sale", dealStatus: "available",
      quantity: 50, unit: "كيس", condition: "new", brand: null, deliveryScope: null, price: 22.5, priceUnit: "perUnit", priceText: null,
      city: "الرياض", postedAt: "2026-10-27T00:00:00.000Z",
    });
    const viaBoard = listingCardFromCore({
      id: l.id, slug: l.slug, title: l.title, description: "", categoryKey: l.categoryKey, offerType: l.offerType, offerGroup: null, condition: l.condition,
      brand: null, model: null, quantity: l.quantity, minOrder: null, unitKey: l.unitKey, unitRaw: l.unitRaw, price: l.price, priceText: l.priceText,
      priceUnit: l.priceUnit, priceNegotiable: false, vatIncluded: false, cityId: 3, regionId: null, districtId: null, districtRaw: null,
      deliveryScope: null, deliveryAvailable: false, dealStatus: l.dealStatus, coverImage: l.photos[0], postedAt: l.postedAt,
    }, NAMES);
    expect({ ...viaBoard, href: "" }).toEqual(card);
  });

  it("a good's deal and price: a sold good carries its deal (the card says «تم البيع»), the seller's own words for the price win", () => {
    const card = (over: Parameters<typeof queuedListing>[0]) => (tileOf("listing", queuedListing(over), NAMES) as unknown as { card: Record<string, unknown> }).card;
    expect(card({ dealStatus: "sold" }).dealStatus).toBe("sold");
    expect(card({ priceText: "حسب الطلب" }).priceText).toBe("حسب الطلب");
    expect(card({ photos: [] }).coverImage).toBeNull();
  });

  it("a sponsored advert: the card says who is speaking as the app's card does, the first two trades, the seller's words for the price", () => {
    const { card } = tileOf("ad", queuedAd(), NAMES) as { card: { publisher: string; trades: string[]; price: string | null; kindLabel: string; place: string | null; coverImage: string | null; postedAt: Date | null } };
    expect(card).toMatchObject({ href: "", title: "خصم على الدهانات", coverImage: "https://files.mokawlon.com/public/ad.webp", publisher: "مؤسسة الدهانات", kindLabel: "يقدم خدمة", price: "ابتداءً من 500", place: "الرياض" });
    expect(card.postedAt?.toISOString()).toBe("2026-10-27T00:00:00.000Z");
    // sponsored_card.dart: `ad.publisherName.trim().isEmpty ? 'أحد المستخدمين' : ad.publisherName`.
    expect(APP("ui/widgets/sponsored/sponsored_card.dart")).toContain("? 'أحد المستخدمين'");
    const other = (over: Parameters<typeof queuedAd>[0], names = NAMES) => (tileOf("ad", queuedAd(over), names) as { card: typeof card }).card;
    expect(other({ publisherName: "  " }).publisher).toBe("أحد المستخدمين");
    expect(other({}, { ...NAMES, trades: ["أ", "ب", "ج"] }).trades).toEqual(["أ", "ب"]);
    expect(other({ photos: [] }).coverImage).toBeNull();
    expect(other({ kind: "seeking" }).kindLabel).toBe("يبحث عن");
  });

  it("a project: the board's reading of the same fields; the queue's row has no offers and no views, as the app's queue reader reads none", () => {
    const { card } = tileOf("request", queuedRequest(), NAMES);
    expect(card).toEqual({
      href: "", title: "ترميم وتجديد", placeLine: "الرياض، النرجس", details: "ترميم مطبخ كامل مع تمديدات\nوبلاط جديد",
      price: [{ word: "من", figure: "15,000" }, { word: "إلى", figure: "40,000" }], cover: "https://files.mokawlon.com/public/s1.webp", trades: ["سباكة", "بلاط"],
      postedAt: new Date("2026-10-26T22:30:00.000Z"), status: "open", isUrgent: true, applicationsCount: 0, views: 0, photoCount: 1, start: null, saveId: null,
    });
    // The row's own state is the card's (its badge: «مغلق», «مرفوض»), never «open» for every row.
    for (const status of ["pending", "rejected", "open", "inProgress", "completed", "closed"]) {
      expect((tileOf("request", queuedRequest({ status }), NAMES) as { card: { status: string } }).card.status, status).toBe(status);
    }
    // The first SITE photo is the cover and the count (the card's own: `coverPhoto`), never an inspiration photo.
    const noSite = (tileOf("request", queuedRequest({ sitePhotos: [] }), NAMES) as { card: { cover: string | null; photoCount: number } }).card;
    expect(noSite).toMatchObject({ cover: null, photoCount: 0 });
    // A budget stated on neither end is the grey «بدون ميزانية»; a city that names nothing is «مدينة غير محددة».
    const bare = (tileOf("request", queuedRequest({ budgetMin: 0, budgetMax: 0 }), { city: null, district: null, trades: [] }) as { card: { price: unknown; placeLine: string; title: string } }).card;
    expect(bare).toMatchObject({ price: null, placeLine: "مدينة غير محددة", title: "ترميم وتجديد" });
  });
});

describe("THE SITE: the person line", () => {
  it("per queue, in the app's words, with the account's picture and the profile's address", () => {
    expect(personOf("property", queuedProperty(), NAMES)).toEqual({
      line: "المعلن: مكتب النرجس العقاري (وسيط عقاري)", link: { href: `/people/by-account/${WHO}`, imageUrl: "https://files.mokawlon.com/public/owner.webp" },
    });
    expect(personOf("listing", queuedListing(), NAMES)).toEqual({ line: "المعلن: مؤسسة البناء", link: { href: `/people/by-account/${WHO}`, imageUrl: "" } });
    expect(personOf("ad", queuedAd(), NAMES)).toEqual({ line: "مؤسسة الدهانات", link: { href: `/people/by-account/${WHO}`, imageUrl: "https://files.mokawlon.com/public/pub.webp" } });
    expect(personOf("request", queuedRequest(), NAMES)).toEqual({ line: "أبو فهد", link: { href: `/people/by-account/${WHO}`, imageUrl: "" } });
  });

  it("a nameless publisher: «بدون اسم» for a property and a project, the advert's own number for an ad; the picture trimmed", () => {
    expect(personOf("property", queuedProperty({ ownerName: "  " }), NAMES).line).toBe("المعلن: بدون اسم (وسيط عقاري)");
    expect(personOf("request", queuedRequest({ customerName: " " }), NAMES).line).toBe("بدون اسم");
    expect(personOf("ad", queuedAd({ publisherName: "" }), NAMES).line).toBe("+966552170093");
    expect(personOf("ad", queuedAd({ publisherName: "", contactPhone: null }), NAMES).line).toBe("");
    expect(personOf("ad", queuedAd({ publisherImageUrl: "  https://files.mokawlon.com/public/x.webp " }), NAMES).link?.imageUrl).toBe("https://files.mokawlon.com/public/x.webp");
  });

  it("a row the queue named nobody on draws its line alone: no picture, no tap (the app's `queuePersonOf` is null)", () => {
    for (const [kind, row] of [
      ["property", queuedProperty({ ownerId: "" })], ["listing", queuedListing({ sellerId: " " })], ["ad", queuedAd({ publisherId: "" })], ["request", queuedRequest({ customerId: "" })],
    ] as const) {
      expect(personOf(kind, row, NAMES).link, kind).toBeNull();
    }
    expect(personOf("property", queuedProperty({ ownerId: "" }), NAMES).line).toContain("المعلن:");
  });

  it("the account id rides in the profile's address and nowhere else of the row", () => {
    const row = historyRow("property", queuedProperty(), NAMES);
    expect(row.person.link?.href).toBe(`/people/by-account/${WHO}`);
    const rest = JSON.stringify({ ...row, person: undefined });
    expect(rest).not.toContain(WHO);
  });
});
