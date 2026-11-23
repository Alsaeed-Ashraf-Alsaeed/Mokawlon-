// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { beforeEach, describe, expect, it } from "vitest";
import { propertyPageFromPostgres } from "@/lib/data/propertyPagePostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { resetSpecCatalogue } from "../../../../backend/core/src/property-detail.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * A PROPERTY PAGE FROM POSTGRES, as the website assembles it from core: which address
 * serves the page, which redirects, which is missing — and that the similar rail
 * arrives as cards with names. Core's SQL is held by backend/api's G5 and G6 tests.
 */
const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }, { id: 2, name: "الخرج", regionId: 1, isRegion: false }],
  districts: [{ id: 7, cityId: 1, name: "العليا" }, { id: 9, cityId: 2, name: "السلام" }],
};
const places = makePlaces(async () => CAT);
const ID = "01890a5d-ac96-774b-bcce-b302099a9001";
const OTHER = "01890a5d-ac96-774b-bcce-b302099a9002";
const DESCRIPTION_OF_SIMILAR = "SIMILAR-DESCRIPTION-SENTINEL";

const detailRow = {
  id: ID, slug: "villa-riyadh-7h3k9q", title: "فيلا للبيع", description: "وصف", property_type: "villa",
  offer_type: "sale", offer_group: "sale", advertiser_role: "owner", contact_phone: "+966500000000",
  city_id: 1, region_id: 1, district_id: 7, district_raw: null, national_address: "RRRD2929",
  location_url: "", area: "400", price: "2500000", price_negotiable: false, deal_status: "available",
  ad_license_number: "7200012345", ad_license_expiry: "2027-01-01", fal_license_number: "",
  extra_license_number: "", has_disputes: false, rights_notes: "", specs: {}, posted_at: new Date("2026-03-04T09:00:00Z"),
  advertiser_name: "مؤسسة العقار", views: "3", rooms: null, bedrooms: null, bathrooms: null, floors: null,
  images: ["https://firebasestorage.googleapis.com/v0/b/x/o/a.webp"],
};
const similarRow = {
  id: OTHER, slug: "villa-riyadh-2b", title: "فيلا أخرى", description: DESCRIPTION_OF_SIMILAR,
  property_type: "villa", offer_type: "sale", offer_group: "sale", advertiser_role: "owner",
  // ANOTHER city and district than the page's own, so a rail card named from the
  // page's places is wrong on its face (`mokawlon-47`).
  city_id: 2, region_id: 1, district_id: 9, district_raw: null, area: "300", price: null, price_negotiable: false,
  deal_status: "available", ad_license_number: "7200099999", cover_image: null,
  posted_at: new Date("2026-03-01T09:00:00Z"), rooms: null, bedrooms: null, bathrooms: null, floors: null,
  sort_key: "2026-03-01 09:00:00+00",
};

/** Answers each of core's statements by what it asks; `live` is which addresses the view shows. */
function fakeDb(opts: {
  live?: boolean; legacy?: string | null; bodyGone?: boolean;
  /** The publisher's profile through the ad: its marks, none (the door names nobody), or a read that fails. */
  profile?: { nafath_verified: boolean; verified: boolean } | null | "fails";
} = {}) {
  const live = opts.live ?? true;
  const asked: string[] = [];
  const doors: unknown[][] = [];
  return {
    asked,
    doors,
    db: {
      query: async (sql: string, params: readonly unknown[] = []) => {
        asked.push(sql);
        if (/FROM public_profile\(\$1, \$2\) p/.test(sql)) {
          doors.push([...params]);
          if (opts.profile === "fails") throw new Error("the profile's read failed");
          return { rows: opts.profile ? [{ name: "مؤسسة العقار", kind: "customer", joined_on: "2026-01-01", ...opts.profile }] : [] };
        }
        // Most specific first: the card and detail statements embed a spec_fields subquery.
        if (/IS NOT DISTINCT FROM/.test(sql)) return { rows: [similarRow] };
        if (/property_advertiser_name\(p\.id\)/.test(sql)) return { rows: live && !opts.bodyGone ? [detailRow] : [] };
        if (/SELECT property_type, offer_group, city_id/.test(sql)) return { rows: live ? [{ property_type: "villa", offer_group: "sale", city_id: 1 }] : [] };
        if (/property_firestore_id/.test(sql)) return { rows: [{ f: live ? "FsAutoId" : null }] };
        if (/slug_resolve/.test(sql)) return { rows: [{ id: opts.legacy ?? null }] };
        if (/FROM properties_live WHERE id = \$1::uuid/.test(sql)) return { rows: live && params[0] === ID ? [{ id: ID, slug: detailRow.slug }] : [] };
        if (/FROM properties_live WHERE slug = \$1/.test(sql)) return { rows: live && params[0] === detailRow.slug ? [{ id: ID, slug: detailRow.slug }] : [] };
        if (/FROM spec_fields/.test(sql)) return { rows: [] };
        if (/FROM property_types/.test(sql)) return { rows: [{ key: "villa", group_key: "residential" }] };
        throw new Error(`unexpected statement: ${sql.slice(0, 80)}`);
      },
    },
  };
}

beforeEach(() => resetSpecCatalogue());

describe("which address serves the page", () => {
  it("the canonical slug serves it, with its Firestore id, names and the similar rail as cards", async () => {
    const { db } = fakeDb();
    const r = await propertyPageFromPostgres(db, places, "villa-riyadh-7h3k9q");
    expect(r.kind).toBe("page");
    if (r.kind !== "page") return;
    expect(r.view).toMatchObject({
      canonicalPath: "/properties/villa-riyadh-7h3k9q", writeId: "FsAutoId", city: "الرياض", district: "العليا",
      advertiserName: "مؤسسة العقار", views: 3, reportedPhone: "",
    });
    expect(r.similar.map((c) => [c.href, c.city, c.district])).toEqual([["/properties/villa-riyadh-2b", "الخرج", "السلام"]]);
    expect(JSON.stringify(r)).not.toContain(DESCRIPTION_OF_SIMILAR);
    // The advert's own national address is a row of its page («المواصفات»: «العنوان الوطني», the app's property_facts.dart; the
    // owner's answer AN, «the national address is part of the advert — show it»); the similar rail's cards never carry it.
    expect(r.view.nationalAddress).toBe("RRRD2929");
    expect(JSON.stringify(r.similar)).not.toContain("RRRD2929");
  });

  it("the publisher's «نفاذ» and «حساب موثق» come from their profile read through THIS ad, once (a6d676a3)", async () => {
    const { db, doors } = fakeDb({ profile: { nafath_verified: true, verified: true } });
    const r = await propertyPageFromPostgres(db, places, "villa-riyadh-7h3k9q");
    expect(r.kind === "page" && [r.view.publisherNafath, r.view.publisherVerified]).toEqual([true, true]);
    expect(doors).toEqual([["property", ID]]);
    const plain = await propertyPageFromPostgres(fakeDb({ profile: { nafath_verified: false, verified: false } }).db, places, "villa-riyadh-7h3k9q");
    expect(plain.kind === "page" && [plain.view.publisherNafath, plain.view.publisherVerified]).toEqual([false, false]);
  });

  it("a door that names nobody, or a profile read that fails, costs the marks and never the page", async () => {
    for (const profile of [null, "fails"] as const) {
      const r = await propertyPageFromPostgres(fakeDb({ profile }).db, places, "villa-riyadh-7h3k9q");
      expect(r.kind, String(profile)).toBe("page");
      expect(r.kind === "page" && [r.view.publisherNafath, r.view.publisherVerified, r.view.title], String(profile))
        .toEqual([false, false, "فيلا للبيع"]);
    }
  });

  it("the uuid redirects to the slug, and loads nothing else", async () => {
    const { db, asked } = fakeDb();
    expect(await propertyPageFromPostgres(db, places, ID)).toEqual({ kind: "redirect", to: "/properties/villa-riyadh-7h3k9q", permanent: false });
    expect(asked).toHaveLength(1);
  });

  it("a legacy address — a Firestore id in an old URL — redirects when its advert is live", async () => {
    const { db } = fakeDb({ legacy: ID });
    expect(await propertyPageFromPostgres(db, places, "FsOldDocumentId00001")).toEqual({
      kind: "redirect", to: "/properties/villa-riyadh-7h3k9q", permanent: true,
    });
  });

  it("an advert no longer live is missing, not a redirect to a page that 404s", async () => {
    const { db } = fakeDb({ live: false, legacy: ID });
    expect(await propertyPageFromPostgres(db, places, "FsOldDocumentId00001")).toEqual({ kind: "missing" });
    const { db: db2 } = fakeDb({ live: false });
    expect(await propertyPageFromPostgres(db2, places, "villa-riyadh-7h3k9q")).toEqual({ kind: "missing" });
  });

  it("an advert that stops being live between the address and the body is missing, not a 500", async () => {
    const { db } = fakeDb({ bodyGone: true });
    expect(await propertyPageFromPostgres(db, places, "villa-riyadh-7h3k9q")).toEqual({ kind: "missing" });
  });

  it("surrounding spaces are not part of an address", async () => {
    expect((await propertyPageFromPostgres(fakeDb().db, places, " villa-riyadh-7h3k9q ")).kind).toBe("page");
  });

  it("an empty or unknown address is missing", async () => {
    expect(await propertyPageFromPostgres(fakeDb().db, places, "  ")).toEqual({ kind: "missing" });
    expect(await propertyPageFromPostgres(fakeDb().db, places, "nothing-here")).toEqual({ kind: "missing" });
  });
});
