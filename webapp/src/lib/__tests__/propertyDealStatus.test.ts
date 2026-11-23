// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where a property advert's deal stands, as every reader of it takes the word (B's open question after B4): the app's
// `_dealStatusFrom` (property_model.dart) reads the word trimmed, a word it knows as itself, and absent, blank or ANY
// other word as «متاح» — the property's rule, not the goods' (listing_model.dart), under which an unknown word is
// «محجوز». Each site reader is held to that table: the Firestore document, the owner's own rows («عقاراتي» and their
// advert's page), core's card, core's page and the page's island.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The owner's list, run with its server reads stood in (myPropertyEngines.test.ts's harness): the visitor's read runs
// core's statement against a stand-in transaction answering these rows.
const server = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock("firebase/firestore", () => ({ doc: vi.fn(), updateDoc: vi.fn(), deleteDoc: vi.fn() }));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) =>
    ({ value: await read({ query: async () => ({ rows: server.rows }) }) }),
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/properties", () => ({ myProperties: async () => [] }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => {} }),
}));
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

import { PropertyCard } from "@/components/PropertyCard";
import { propertyFromJson, type PropertyDealStatus } from "@/lib/models/property";
import { cardFromCore, cardFromProperty } from "@/lib/models/propertyCard";
import { detailFromCore, detailFromProperty } from "@/lib/models/propertyDetail";
import { liveFromMine, liveFromPublic, liveOf, sameLive } from "@/lib/models/propertyLive";
import { propertyFromMine } from "@/lib/data/myPropertyDetail";
import type { PropertyCard as CoreCard } from "../../../../backend/core/src/properties.ts";
import type { PropertyDetail as CoreDetail } from "../../../../backend/core/src/property-detail.ts";
import type { MyPropertyDetail } from "../../../../backend/core/src/property-write.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");

/** [the word on the wire, what the app reads of it]. */
const CASES: [unknown, PropertyDealStatus][] = [
  ["available", "available"], ["reserved", "reserved"], ["closed", "closed"],
  [null, "available"], [undefined, "available"], ["", "available"], ["  ", "available"],
  // A word this build does not know is «متاح»: the property's rule, not the goods' «محجوز».
  ["sold", "available"], ["gone", "available"], ["Reserved", "available"], ["محجوز", "available"], ["toString", "available"],
  [7, "available"], [true, "available"],
];
/** Read trimmed (`asString(value).trim()`). */
const PADDED: [string, PropertyDealStatus][] = [[" reserved ", "reserved"], ["closed\n", "closed"], ["\tavailable", "available"]];

describe("the app's rule", () => {
  it("_dealStatusFrom trims, knows three words, and reads every other one «متاح»; the API build fills an absent one first", () => {
    const model = dart("data/models/property_model.dart");
    const from = model.slice(model.indexOf("PropertyDealStatus _dealStatusFrom(dynamic value) {"));
    expect(from.slice(0, from.indexOf("\n}\n"))).toBe([
      "PropertyDealStatus _dealStatusFrom(dynamic value) {",
      "  final String raw = asString(value).trim();",
      "  for (final PropertyDealStatus status in PropertyDealStatus.values) {",
      "    if (status.name == raw) return status;",
      "  }",
      "  return PropertyDealStatus.available;",
    ].join("\n"));
    expect(model).toContain("  available,\n  reserved,\n  closed;\n");
    expect(model).toContain("dealStatus: _dealStatusFrom(e['dealStatus']),");
    expect(dart("data/api/properties_api.dart")).toContain("'dealStatus': a['dealStatus'] ?? 'available',");
    expect(dart("data/api/properties_owner.dart")).toContain("doc['dealStatus'] = a['dealStatus'] ?? doc['dealStatus'];");
    // The goods read an unknown word the other way: the two readers are not one.
    expect(dart("data/models/listing_model.dart"))
      .toContain("return raw.isEmpty ? ListingDealStatus.available : ListingDealStatus.reserved;");
  });
});

const CORE_CARD: CoreCard = {
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع", description: "",
  propertyType: "villa", offerType: "sale", offerGroup: "sale", advertiserRole: "owner", cityId: 1, regionId: 1,
  districtId: null, districtRaw: null, area: 400, price: 2_500_000, priceNegotiable: false, dealStatus: "available",
  adLicenseNumber: null, adLicenseExpiry: null, coverImage: null, postedAt: "2026-03-04T09:00:00.000Z", rooms: null,
  bedrooms: null, bathrooms: 2, floors: null,
};
const PLACE = { city: "الرياض", district: null };
const coreCard = (dealStatus: unknown) => cardFromCore({ ...CORE_CARD, dealStatus: dealStatus as string | null }, PLACE);

describe("core's card: the board, the home strip, the city pages, a saved list, a profile's rows", () => {
  it("reads every word as the app does, trimmed — never null", () => {
    for (const [wire, read] of [...CASES, ...PADDED]) expect(coreCard(wire).dealStatus, String(wire)).toBe(read);
  });

  it("draws it: where «متاح» is asked for, an unknown or absent word is «متاح», a padded «reserved» «محجوز»", () => {
    const drawn = (dealStatus: unknown, showAvailable = true) => renderToStaticMarkup(
      createElement("ul", null, createElement(PropertyCard, { property: coreCard(dealStatus), showAvailable })));
    const chip = (html: string) => [...html.matchAll(/data-card-deal="([^"]*)">([^<]*)</g)].map((m) => `${m[1]}:${m[2]}`);
    expect([chip(drawn("gone")), chip(drawn(null)), chip(drawn(" reserved ")), chip(drawn("closed"))])
      .toEqual([["available:متاح"], ["available:متاح"], ["reserved:محجوز"], []]);
    // CONTROL: on a board, which asks for no «متاح», an unknown word draws no chip at all.
    expect(chip(drawn("gone", false))).toEqual([]);
  });
});

const NONE = { count: 0, avg: null };
const CORE_DETAIL: CoreDetail = {
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع", description: "",
  propertyType: "villa", offerType: "sale", offerGroup: "sale", advertiserRole: "owner", cityId: 1, regionId: 1,
  districtId: null, districtRaw: null, nationalAddress: "", locationUrl: "", lat: null, lng: null, area: 400, price: 2_500_000,
  priceNegotiable: false, dealStatus: "available", adLicenseNumber: "7200012345", adLicenseExpiry: "2099-01-01",
  falLicenseNumber: "", extraLicenseNumber: "", adLicenceChecked: true, falVerified: false, extraLicensed: false,
  hasDisputes: false, rightsNotes: "", specs: {}, images: ["https://files.invalid/a.jpg"],
  postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "", advertiserImageUrl: null, views: 0,
  advertiserRatings: { overall: NONE, project: NONE, property: NONE, good: NONE },
};
const corePage = (dealStatus: unknown) => detailFromCore({ ...CORE_DETAIL, dealStatus: dealStatus as string | null }, PLACE, null);

describe("core's page, and the island that reads it again while it is open", () => {
  it("the page reads every word as the app does, trimmed — never null", () => {
    for (const [wire, read] of [...CASES, ...PADDED]) expect(corePage(wire).dealStatus, String(wire)).toBe(read);
  });

  it("the island's two reads, the public one and the owner's own, read every word the same way", () => {
    const pub = (dealStatus: unknown) => ({ ...CORE_DETAIL, dealStatus });
    const own = (dealStatus: unknown) => ({ ...pub(dealStatus), photos: [{ uploadId: null, url: "https://files.invalid/a.jpg" }] });
    for (const [wire, read] of [...CASES, ...PADDED]) {
      expect([liveFromPublic(pub(wire))?.dealStatus, liveFromMine(own(wire))?.dealStatus], String(wire)).toEqual([read, read]);
    }
  });

  it("so a word the app does not know, drawn on the page, is no change when the island reads it again", () => {
    for (const wire of ["gone", null, " reserved "]) {
      expect(sameLive(liveOf(corePage(wire)), liveFromPublic({ ...CORE_DETAIL, dealStatus: wire })!), String(wire)).toBe(true);
    }
    // CONTROL: a deal that did change since is one.
    expect(sameLive(liveOf(corePage("gone")), liveFromPublic({ ...CORE_DETAIL, dealStatus: "reserved" })!)).toBe(false);
  });
});

describe("the Firestore document: its card and its page", () => {
  it("reads a padded review status trimmed, as the app's `_statusFrom` does", () => {
    expect(propertyFromJson({ status: " approved " }, "p-1").status).toBe("approved");
    expect(propertyFromJson({ status: "rejected\n" }, "p-1").status).toBe("rejected");
    expect(propertyFromJson({ status: " other " }, "p-1").status).toBe("pending");
  });
  it("reads every word as the app does", () => {
    for (const [wire, read] of [...CASES, ...PADDED]) {
      const p = propertyFromJson(wire === undefined ? {} : { dealStatus: wire }, "p-1");
      expect([p.dealStatus, cardFromProperty(p).dealStatus, detailFromProperty(p).dealStatus], String(wire))
        .toEqual([read, read, read]);
    }
  });
});

describe("the owner's own rows: «عقاراتي» and their advert's page", () => {
  // Core's row as the database answers the list's statement (myPropertyEngines.test.ts's ROW).
  const ROW = {
    id: "p-1", slug: "شقة-p1", title: "شقة للبيع", property_type: "apartment", offer_type: "sale", offer_group: "sale",
    price: "450000", status: "approved", review_note: null, deal_status: "available", is_active: true, owner_visible: true,
    ad_license_number: "7200000001", ad_license_expiry: "2099-01-01", licence_lapsed: false, cover_image: null, photos: "3",
    posted_at: "2026-10-20T10:00:00Z", expires_at: null, views: "0",
  };
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }

  it("«عقاراتي» reads each row's word as the app does (core sends it as text)", async () => {
    server.rows = [...CASES, ...PADDED].map(([wire], i) => ({ ...ROW, id: `p-${i}`, deal_status: wire }));
    const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
    const { default: MyPropertiesPage } = await import("@/app/me/properties/page");
    const page = await MyPropertiesPage({ searchParams: Promise.resolve({}) });
    const rows = all(page, MyPropertyCard).map((e) => (e.props as { row: { dealStatus: string } }).row.dealStatus);
    expect(rows).toEqual([...CASES, ...PADDED].map(([, read]) => read));
  });

  it("the owner's advert read as its own page and its edit form reads it as the app does", () => {
    const mine = (dealStatus: unknown) => ({
      id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-sale-riyadh-7h3k9q", status: "approved", reviewNote: "",
      dealStatus, isActive: true, ownerVisible: true, postedAt: "2026-03-04T09:00:00.000Z", expiresAt: null,
      licenceLapsed: false, title: "فيلا للبيع", description: "", propertyType: "villa", offerType: "sale",
      offerGroup: "sale", advertiserRole: "owner", contactPhone: null, cityId: 1, districtId: null, lat: null, lng: null,
      locationUrl: "", nationalAddress: "", area: 400, price: 2_500_000, priceNegotiable: false, adLicenseNumber: "",
      adLicenseExpiry: null, falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {},
      photos: [], views: 0,
    }) as unknown as MyPropertyDetail;
    for (const [wire, read] of [...CASES, ...PADDED]) expect(propertyFromMine(mine(wire), PLACE, "").dealStatus, String(wire)).toBe(read);
  });
});
