// منصة مقاولون — fixtures and the expected output for the property card's tests.
//
// Not a test file (the runner collects `*.test.ts` only). Shared by
// property-card.test.ts, which checks the card MODEL, and
// property-card-render.test.ts, which checks the card as it RENDERS — so both
// compare against one set of expectations rather than two copies that can drift.
//
// ## WHAT A CARD MUST PRINT IS WRITTEN OUT, NOT COMPUTED
//
// The first version computed it: an "oracle" copied from the pre-5a code. Twice
// that failed the same way. An oracle that calls the same reader as the code under
// test MOVES WITH IT, so a change to that reader cannot turn a parity case red:
// - `asNum` +10 moved every count, area and price with 86 of 86 green
//   (`mokawlon-3a`);
// - and 21e7a27d, fixing that for the scan line and price, claimed the rest of the
//   oracle shared no reader — false: it still called `offerInfo`, `typeSpec`,
//   `OFFER_GROUP_LABEL`, `isLicenceExpired`, the status label maps and
//   `safeImageUrl`. `mokawlon-2f` broke each of those and no parity or render case
//   noticed: the «منتهي الصلاحية» badge vanishing, every photo becoming the
//   fallback, every type chip reading «عقار».
//
// So every string a card shows is a LITERAL on its fixture, typed from the source
// definitions — the offer and type labels, the unit, the owner's status and its
// tone, the cover src, the scan line, the price label, and the JSON-LD's area and
// price. A later batch that changes a label map, the image hosts, or how numbers
// are read turns these red, and someone updates them knowingly.
//
// STILL COMPUTED, and why that is safe: `legacyHref` and `legacyPlace` share no
// code with the implementation (2f's mutants on the component's own link and place
// expressions go red), and `LEGACY_TONE_CLASS` is itself literal.
import { checksFrom, propertyFromJson, type CheckedProperty, type OwnerStatus, type Property } from "@/lib/models/property";

// Values chosen to be findable anywhere they leak, and never shaped like a phone.
export const WITHHELD = {
  ownerPhone: "OWNER-PHONE-SENTINEL-4471",
  contactPhone: "CONTACT-PHONE-SENTINEL-4472",
  ownerName: "OWNER-NAME-SENTINEL-4473",
  ownerImageUrl: "https://img.example/OWNER-IMAGE-SENTINEL-4474",
  nationalAddress: "NATIONAL-ADDRESS-SENTINEL-4475",
  locationUrl: "https://maps.example/LOCATION-SENTINEL-4476",
  description: "DESCRIPTION-SENTINEL-4477",
  falLicenseNumber: "FAL-LICENCE-SENTINEL-4478",
  extraLicenseNumber: "EXTRA-LICENCE-SENTINEL-4479",
  rightsNotes: "RIGHTS-NOTES-SENTINEL-4480",
  reviewNote: "REVIEW-NOTE-SENTINEL-4481",
  reviewedBy: "REVIEWED-BY-SENTINEL-4482",
  adLicenseExpiry: "2999-12-31 23:59:58.448300",
  region: "REGION-SENTINEL-4484",
  lat: 21.4858448,
  lng: 39.1925448,
};

export const TITLE = "شقة مطلة حي النرجس";
const COVER = "https://storage.googleapis.com/mokawlon-fixture/cover-4493.webp";

export const raw = (overrides: Record<string, unknown> = {}) => ({
  ...WITHHELD,
  title: TITLE,
  advertiserRole: "owner",
  propertyType: "apartment",
  offerType: "sale",
  offerGroup: "sale",
  city: "الرياض",
  district: "النرجس",
  area: 180,
  price: 850000,
  // A host `safeImageUrl` serves, so the rendered src tells the first photo from the second.
  images: [COVER, "https://storage.googleapis.com/mokawlon-fixture/second-4494.webp"],
  specs: { rooms: 3, bathrooms: 2, SPEC_KEY_SENTINEL_4485: "SPEC-VALUE-SENTINEL-4486" },
  adLicenseNumber: "AD-LICENCE-4487",
  date: "2026-08-31 10:00:00.000000",
  expiresAt: "2999-01-01 00:00:00.000000",
  status: "approved",
  dealStatus: "available",
  isActive: true,
  views: 44,
  ...overrides,
});

export interface Fixture {
  name: string;
  overrides: Record<string, unknown>;
  id?: string;
  /** The scan line; "" when the card prints none. */
  meta: string;
  price: string;
  offer: string;
  unit: string;
  type: string;
  /** The badge «عقاراتي» shows beside the card. */
  status: OwnerStatus;
  /** The <img> src, or null when the card draws its placeholder. */
  cover: string | null;
  /** The JSON-LD's floorSize value and Offer price; null when omitted. */
  ld: { area: number | null; price: number | null };
}

const BASE = {
  meta: "3 غرف · 2 دورات مياه · 180 م²",
  price: "850,000",
  offer: "للبيع",
  unit: "ريال",
  type: "شقة",
  status: { label: "منشور", tone: "live" } as OwnerStatus,
  cover: COVER as string | null,
  ld: { area: 180, price: 850000 } as Fixture["ld"],
};

export const FIXTURES: Fixture[] = [
  { ...BASE, name: "complete", overrides: {} },
  { ...BASE, name: "an id that needs encoding", overrides: {}, id: "prop 4489/ع" },
  { ...BASE, name: "price on request", overrides: { price: 0 }, price: "على السوم", ld: { area: 180, price: null } },
  { ...BASE, name: "a fractional price", overrides: { price: 1500.75 }, price: "1,500", ld: { area: 180, price: 1500 } },
  { ...BASE, name: "no area", overrides: { area: 0 }, meta: "3 غرف · 2 دورات مياه", ld: { area: null, price: 850000 } },
  { ...BASE, name: "no counts and no area: an empty scan line", overrides: { area: 0, specs: {} }, meta: "", ld: { area: null, price: 850000 } },
  // CHANGED ON PURPOSE IN 5b-iv. A count is published only where the TYPE declares
  // it, inside its range (`mokawlon-84`: the card published what the detail page
  // refused). An apartment declares neither bedrooms nor floors, so these two
  // literals were "4 غرف نوم · 3 دورات مياه · 180 م²" and "2 أدوار · 180 م²" on an
  // apartment; they move to the types that declare them, and the apartment keeps a
  // fixture showing each withheld.
  { ...BASE, name: "bedrooms, no rooms, on a chalet", overrides: { propertyType: "chalet", specs: { bedrooms: 4, bathrooms: 3 } }, meta: "4 غرف نوم · 3 دورات مياه · 180 م²", type: "شاليه" },
  { ...BASE, name: "bedrooms on an apartment, which does not declare them, are withheld", overrides: { specs: { bedrooms: 4, bathrooms: 3 } }, meta: "3 دورات مياه · 180 م²" },
  { ...BASE, name: "floors only, on a villa", overrides: { propertyType: "villa", specs: { floors: 2 } }, meta: "2 أدوار · 180 م²", type: "فيلا" },
  { ...BASE, name: "floors on an apartment, which does not declare them, are withheld", overrides: { specs: { floors: 2 } }, meta: "180 م²" },
  { ...BASE, name: "counts as strings", overrides: { specs: { rooms: "3", bathrooms: " 2 " } } },
  // CHANGED ON PURPOSE IN 5b-ii. Until then the card read counts with `asNum`, which
  // read Arabic-Indic digits as none and a fraction as itself ("180 م²" and "2.5 غرف ·
  // 180 م²" were the literals here). The card now reads them as Postgres stores them
  // (`specCount`, one table of cases for both), so these two literals are the product
  // change, written out — not a test updated to agree with the code.
  { ...BASE, name: "Arabic-Indic digits (counted, since 5b-ii)", overrides: { specs: { rooms: "٣", bathrooms: "٢" } }, meta: "3 غرف · 2 دورات مياه · 180 م²" },
  { ...BASE, name: "a fractional count (no count, since 5b-ii)", overrides: { specs: { rooms: 2.5 } }, meta: "180 م²" },
  { ...BASE, name: "a district with no city", overrides: { city: "", district: "النرجس" } },
  { ...BASE, name: "a city with no district", overrides: { district: "" } },
  { ...BASE, name: "no place at all", overrides: { city: "", district: "" } },
  { ...BASE, name: "no photos", overrides: { images: [] }, cover: null },
  { ...BASE, name: "a photo on a host the site does not serve", overrides: { images: ["https://img.example/elsewhere-4495.webp"] }, cover: "/brand/default.png" },
  // An unknown type declares no count, so none is published (5b-iv; was the BASE meta).
  { ...BASE, name: "an unknown type", overrides: { propertyType: "castle-4490" }, type: "عقار", meta: "180 م²" },
  { ...BASE, name: "an unknown offer in the rent group", overrides: { offerType: "rent-weekly-4491", offerGroup: "rent" }, offer: "للإيجار" },
  { ...BASE, name: "a yearly rent: an offer label and unit of its own", overrides: { offerType: "yearlyRent", offerGroup: "rent" }, offer: "إيجار سنوي", unit: "ريال / سنويًا" },
  {
    ...BASE, name: "wanted to buy, no licence",
    overrides: { offerType: "wantedBuy", offerGroup: "wanted", adLicenseNumber: "", price: 0 },
    price: "على السوم", offer: "مطلوب للشراء", ld: { area: 180, price: null },
  },
  { ...BASE, name: "reserved", overrides: { dealStatus: "reserved" } },
  { ...BASE, name: "pending review", overrides: { status: "pending" }, status: { label: "قيد المراجعة", tone: "other" } },
  { ...BASE, name: "rejected", overrides: { status: "rejected" }, status: { label: "مرفوض", tone: "rejected" } },
  { ...BASE, name: "closed deal", overrides: { dealStatus: "closed" }, status: { label: "تم البيع / التأجير", tone: "other" } },
  { ...BASE, name: "paused by its author", overrides: { isActive: false }, status: { label: "متوقف مؤقتًا", tone: "other" } },
  // A lapsed ad licence reads as the sweep's notice says it (the app's kLicenceHiddenStatus, 650525ef / 0484).
  { ...BASE, name: "a lapsed licence", overrides: { adLicenseExpiry: "2020-01-01 00:00:00.000000" }, status: { label: "مخفي حتى تجديد ترخيص الإعلان", tone: "other" } },
  // Hidden by its broker's FAL ending (0484), before the licence, the run and the pause; the review and the deal first.
  { ...BASE, name: "hidden by the broker FAL ending", overrides: { falHidden: true }, status: { label: "مخفي حتى تجديد رخصة فال", tone: "other" } },
  { ...BASE, name: "FAL-hidden, its licence lapsed and switched off: the FAL first", overrides: { falHidden: true, adLicenseExpiry: "2020-01-01 00:00:00.000000", isActive: false }, status: { label: "مخفي حتى تجديد رخصة فال", tone: "other" } },
  { ...BASE, name: "FAL-hidden, closed: the deal first", overrides: { falHidden: true, dealStatus: "closed" }, status: { label: "تم البيع / التأجير", tone: "other" } },
  { ...BASE, name: "FAL-hidden, in review: the review first", overrides: { falHidden: true, status: "pending" }, status: { label: "قيد المراجعة", tone: "other" } },
  // The listing's own run, which the app's pill reads beside the licence (PROP-RUN-END; it read «منشور» here).
  { ...BASE, name: "a run that ended", overrides: { expiresAt: "2020-01-01 00:00:00.000000" }, status: { label: "منتهي الصلاحية", tone: "other" } },
  { ...BASE, name: "a run that ended, as the new backend sends it", overrides: { expiresAt: "2020-01-01T00:00:00.000Z" }, status: { label: "منتهي الصلاحية", tone: "other" } },
  { ...BASE, name: "no run end: it never ends", overrides: { expiresAt: "" } },
  { ...BASE, name: "a run end that does not parse: errs open", overrides: { expiresAt: "soon" } },
  // The run and the licence BEFORE the pause (rev11, PILL-SIBLINGS): the worker's sweep switches a lapsed ad off, and
  // «إعادة التشغيل» cures neither.
  { ...BASE, name: "an ended run, paused: the run first", overrides: { expiresAt: "2020-01-01 00:00:00.000000", isActive: false }, status: { label: "منتهي الصلاحية", tone: "other" } },
  { ...BASE, name: "a lapsed licence, switched off as the sweep leaves it: the licence first", overrides: { adLicenseExpiry: "2020-01-01 00:00:00.000000", isActive: false }, status: { label: "مخفي حتى تجديد ترخيص الإعلان", tone: "other" } },
  { ...BASE, name: "paused, a run end that does not parse: the pause", overrides: { expiresAt: "soon", isActive: false }, status: { label: "متوقف مؤقتًا", tone: "other" } },
  { ...BASE, name: "an ended run, closed: the deal first", overrides: { expiresAt: "2020-01-01 00:00:00.000000", dealStatus: "closed" }, status: { label: "تم البيع / التأجير", tone: "other" } },
  { ...BASE, name: "an ended run, in review: the review first", overrides: { expiresAt: "2020-01-01 00:00:00.000000", status: "pending" }, status: { label: "قيد المراجعة", tone: "other" } },
];

/** A fixture's ad, its checks beside it (0484: `falHidden` is a check, never a stored field). */
export const fixtureProperty = (f: Fixture): CheckedProperty =>
  ({ ...propertyFromJson(raw(f.overrides), f.id ?? `prop-${f.name}`), ...checksFrom(f.overrides) });

/** The site origin `abs()` gives when NEXT_PUBLIC_SITE_URL is unset — pinned by a CONTROL in the model test. */
export const SITE = "https://mokawlon.com";

// Computed, and sharing no reader with the implementation (see the header).
export const legacyHref = (p: Property) => `/properties/${encodeURIComponent(p.id)}`;
export const legacyPlace = (p: Property) => (p.district ? `${p.city} · ${p.district}` : p.city);
export const legacyReservedChip = (p: Property, showStatus: boolean) => p.dealStatus === "reserved" && !showStatus;
export const unitShown = (f: Fixture) => f.price !== "على السوم";

/** The badge's classes per tone, exactly as the old component wrote them. */
export const LEGACY_TONE_CLASS = {
  live: "bg-accent text-white",
  rejected: "bg-black/55 text-white",
  other: "bg-white/90 text-accent",
} as const;

/** The board's JSON-LD as the pre-5a code built it, from the literals above. */
export function expectedItemList(fixtures: Fixture[], listName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: listName,
    numberOfItems: fixtures.length,
    itemListElement: fixtures.map((f, i) => {
      const p = fixtureProperty(f);
      return {
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "RealEstateListing",
          name: TITLE,
          url: `${SITE}${legacyHref(p)}`,
          ...(f.cover ? { image: f.cover } : {}),
          ...(p.city ? { areaServed: { "@type": "Place", name: [p.district, p.city].filter(Boolean).join("، ") } } : {}),
          ...(f.ld.area !== null ? { floorSize: { "@type": "QuantitativeValue", value: f.ld.area, unitCode: "MTK" } } : {}),
          ...(f.ld.price !== null ? { offers: { "@type": "Offer", price: f.ld.price, priceCurrency: "SAR" } } : {}),
        },
      };
    }),
  };
}
