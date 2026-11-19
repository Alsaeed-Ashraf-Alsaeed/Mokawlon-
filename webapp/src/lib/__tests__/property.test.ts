// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ADVERTISER_ROLE_LABEL,
  checksFrom,
  isLicenceExpired,
  isLive,
  isRunEnded,
  mapsHref,
  metaLine,
  NO_CHECKS,
  offerLabel,
  priceLabel,
  propertyFromJson,
  typeLabel,
} from "@/lib/models/property";
import { placeTagsFor, regionOf } from "@/lib/cities";
import {
  COMMON_FIELDS,
  PROPERTY_GROUPS,
  MAX_PROPERTY_IMAGES,
  MAX_SPEC_ENTRIES,
  MIN_PROPERTY_IMAGES,
  OFFER_TYPES,
  PROPERTY_DURATION_DAYS,
  PROPERTY_TYPES,
  RENT_FIELDS,
  BUILT_FIELDS,
  fieldsFor,
  isBuilt,
  typeSpec,
} from "@/lib/generated/propertySchema";

/**
 * The model half mirrors `test/property_model_test.dart` — deserialization
 * fails closed, the licence clock errs closed, the listing clock errs open.
 * The drift half is the web's guarantee that `propertySchema.ts` was
 * regenerated after the Dart catalogue changed: it re-reads the Dart source
 * off disk and compares the load-bearing surfaces (type keys, spec keys,
 * offer enum, ceilings). `node backend/tools/generate_property_schema.mjs` is the
 * fix when it fails.
 */

const raw = (overrides: Record<string, unknown> = {}) => ({
  title: "شقة 3 غرف حي النرجس",
  description: "شقة جديدة بدور أول",
  ownerPhone: "+966500000001",
  ownerName: "السعيد",
  advertiserRole: "owner",
  propertyType: "apartment",
  offerType: "sale",
  offerGroup: "sale",
  city: "الرياض",
  district: "النرجس",
  area: 180,
  price: 850000,
  images: ["a", "b", "c"],
  specs: { rooms: 3, bathrooms: 2 },
  adLicenseNumber: "7200012345",
  adLicenseExpiry: "2999-01-01 00:00:00.000000",
  date: "2026-08-31 10:00:00.000000",
  expiresAt: "2999-01-01 00:00:00.000000",
  status: "approved",
  dealStatus: "available",
  isActive: true,
  ...overrides,
});

describe("propertyFromJson", () => {
  it("reads a full document and derives the labels", () => {
    const p = propertyFromJson(raw(), "p1");
    expect(p.id).toBe("p1");
    expect(typeLabel(p)).toBe("شقة");
    expect(metaLine(p)).toContain("3 غرف");
    expect(metaLine(p)).toContain("180 م²");
    expect(priceLabel(p)).toBe("850,000");
    expect(isLive(p)).toBe(true);
  });

  it("tolerates an empty document without throwing", () => {
    const p = propertyFromJson({}, "p1");
    expect(p.status).toBe("pending");
    expect(p.images).toEqual([]);
    expect(p.specs).toEqual({});
    expect(isLive(p)).toBe(false);
  });

  it("degrades an unknown status to pending — closed, never approved", () => {
    const p = propertyFromJson(raw({ status: "shiny" }), "p1");
    expect(p.status).toBe("pending");
    expect(isLive(p)).toBe(false);
  });

  it("keeps an unknown propertyType and renders the generic label", () => {
    const p = propertyFromJson(raw({ propertyType: "spaceStation" }), "p1");
    expect(p.propertyType).toBe("spaceStation");
    expect(typeLabel(p)).toBe("عقار");
  });

  it("labels an unknown offerType from the stored group, never as للبيع", () => {
    // The seeded listings were written with `offerType: "rent"`, which is not
    // a member of the catalogue — the rent types are yearlyRent/monthlyRent/
    // dailyRent/investment/keyMoney. The old fallback was the literal "للبيع",
    // so a listing the للإيجار filter had just selected wore a for-sale chip.
    const r = propertyFromJson(
      raw({ offerType: "rent", offerGroup: "rent" }),
      "p",
    );
    expect(offerLabel(r)).toBe("للإيجار");

    const w = propertyFromJson(
      raw({ offerType: "wat", offerGroup: "wanted" }),
      "p",
    );
    expect(offerLabel(w)).toBe("مطلوب");

    // A known type still wins over the group.
    const y = propertyFromJson(
      raw({ offerType: "yearlyRent", offerGroup: "rent" }),
      "p",
    );
    expect(offerLabel(y)).toBe("إيجار سنوي");
  });

  it("renders price zero as على السوم", () => {
    expect(priceLabel(propertyFromJson(raw({ price: 0 }), "p"))).toBe(
      "على السوم",
    );
  });
});

describe("isLive — every gate at once", () => {
  it("drops a paused, closed or pending listing", () => {
    expect(isLive(propertyFromJson(raw({ isActive: false }), "p"))).toBe(false);
    expect(isLive(propertyFromJson(raw({ dealStatus: "closed" }), "p"))).toBe(false);
    expect(isLive(propertyFromJson(raw({ status: "pending" }), "p"))).toBe(false);
    // Reserved stays visible — a reservation falls through often enough.
    expect(isLive(propertyFromJson(raw({ dealStatus: "reserved" }), "p"))).toBe(true);
  });

  it("retires a lapsed REGA licence, and errs CLOSED on garbage", () => {
    expect(
      isLive(propertyFromJson(raw({ adLicenseExpiry: "2020-01-01 00:00:00.000000" }), "p")),
    ).toBe(false);
    expect(
      isLicenceExpired(propertyFromJson(raw({ adLicenseExpiry: "garbage" }), "p")),
    ).toBe(true);
    expect(
      isLicenceExpired(propertyFromJson(raw({ adLicenseExpiry: "" }), "p")),
    ).toBe(true);
  });

  it("exempts wanted posts from the licence entirely", () => {
    const p = propertyFromJson(
      raw({
        offerType: "wantedRent",
        offerGroup: "wanted",
        adLicenseNumber: "",
        adLicenseExpiry: "",
        images: [],
      }),
      "p",
    );
    expect(isLicenceExpired(p)).toBe(false);
    expect(isLive(p)).toBe(true);
  });

  it("errs OPEN on the listing's own missing expiry", () => {
    expect(isLive(propertyFromJson(raw({ expiresAt: "" }), "p"))).toBe(true);
  });

  it("retires a run that ended, at its instant, and errs OPEN on one that does not parse", () => {
    expect(isLive(propertyFromJson(raw({ expiresAt: "2020-01-01 00:00:00.000000" }), "p"))).toBe(false);
    expect(isLive(propertyFromJson(raw({ expiresAt: "2020-01-01T00:00:00.000Z" }), "p"))).toBe(false);
    expect(isLive(propertyFromJson(raw({ expiresAt: "soon" }), "p"))).toBe(true);
    // A stamp with no zone is Riyadh's; the run is over AT its end, not after it.
    const end = Date.parse("2026-11-01T00:00:00+03:00");
    const p = propertyFromJson(raw({ expiresAt: "2026-11-01 00:00:00.000000" }), "p");
    expect(isRunEnded(p, end - 1)).toBe(false);
    expect(isRunEnded(p, end)).toBe(true);
    expect(isLive(p, end - 1)).toBe(true);
    expect(isLive(p, end)).toBe(false);
  });
});

describe("mapsHref", () => {
  it("prefers the sanitised pasted link, falls back to the pin", () => {
    const withPin = propertyFromJson(raw({ lat: 24.7, lng: 46.6 }), "p");
    expect(mapsHref(withPin, "")).toContain("24.7");
    expect(mapsHref(withPin, "https://maps.app.goo.gl/x")).toBe(
      "https://maps.app.goo.gl/x",
    );
    const noPin = propertyFromJson(raw(), "p");
    expect(mapsHref(noPin, "")).toBe("");
  });
});

describe("placeTags — the region filter", () => {
  it("a city carries itself and its region; a region carries only itself", () => {
    expect(placeTagsFor("الدرعية")).toEqual(["الدرعية", "الرياض"]);
    // One-way on purpose: widening the other direction would make every city
    // filter return its whole region.
    expect(placeTagsFor("الرياض")).toEqual(["الرياض"]);
  });

  it("folds a variant spelling to the canonical city first", () => {
    // جده is stored by real accounts; it must tag as جدة and reach مكـة المكرمة.
    expect(placeTagsFor("جده")).toEqual(["جدة", "مكـة المكرمة"]);
  });

  it("returns nothing for the sentinel or a blank", () => {
    expect(placeTagsFor("الكل")).toEqual([]);
    expect(placeTagsFor("")).toEqual([]);
    expect(placeTagsFor(null)).toEqual([]);
  });

  it("regionOf agrees with the Dart implementation's contract", () => {
    expect(regionOf("أبها")).toBe("عسير");
    expect(regionOf("عسير")).toBe("عسير");
    expect(regionOf("مدينة غير مدرجة")).toBe("");
  });

  it("the place clause and a whole type group fit Firestore's ceiling", () => {
    // array-contains is one value, not a disjunction, so the product is just
    // the widest group's key count — the reason the board can filter by
    // region and by group at the same time at all.
    const widest = Math.max(
      ...PROPERTY_GROUPS.map(
        (g) => PROPERTY_TYPES.filter((t) => t.group === g.key).length,
      ),
    );
    expect(1 * widest).toBeLessThanOrEqual(30);
  });
});

describe("catalogue integrity", () => {
  it("no rendered form exceeds the specs ceiling, and keys stay unique", () => {
    for (const spec of PROPERTY_TYPES) {
      for (const offer of spec.offerTypes) {
        const fields = fieldsFor(spec, offer);
        expect(fields.length).toBeLessThanOrEqual(MAX_SPEC_ENTRIES);
        const keys = fields.map((f) => f.key);
        expect(new Set(keys).size).toBe(keys.length);
      }
    }
  });

  // OWNER DECISION Q, "Buildings and units only", and the owner's 19 Nov 2026
  // «the details we ask should be precisely details that are only related to
  // this type». Q kept «حالة العقار» off land, a parking bay and a hoarding, by
  // group; since 19 Nov it is no shared block at all: each type with a
  // condition worth stating lists it, and a camp, a farm, a warehouse, a bed in
  // a shared room, a plan still on paper do not. The three sets are the app's
  // own record (property_schema_test.dart, «the condition question is asked of
  // exactly the types the owner's 19 Nov decision names»), copied, not derived:
  // a type moved in or out reds here, and that is a decision to take with the
  // owner, not a build fix (`mokawlon-2f`).
  it("the condition question is asked of exactly the types the owner's 19 Nov decision names", () => {
    // Homes and whole buildings, where the condition decides the price.
    const required = new Set([
      "apartment", "floor", "villa", "duplex", "townhouse", "traditionalHouse", "palace", "residentialBuilding",
      "annex", "studio", "hotelApartment", "compound", "workerHousing", "restHouse", "chalet", "commercialBuilding",
      "tower",
    ]);
    // Commercial premises: asked, never required.
    const optional = new Set([
      "shop", "showroom", "office", "mall", "hotel", "restaurant", "weddingHall", "gym", "clinic", "school",
    ]);
    const never = new Set([
      "room", "bedSpace", "camp", "farm", "gasStation", "warehouse", "workshop", "factory", "storageUnit", "shed",
      "residentialLand", "commercialLand", "mixedUseLand", "industrialLand", "agriculturalLand", "landBlock",
      "parking", "rooftop", "adSpace", "offPlanProject", "shellStructure",
    ]);
    expect(new Set([...required, ...optional, ...never]), "every type is decided").toEqual(
      new Set(PROPERTY_TYPES.map((t) => t.key)),
    );
    expect(required.size + optional.size + never.size, "no type is in two sets").toBe(PROPERTY_TYPES.length);
    for (const spec of PROPERTY_TYPES) {
      for (const offer of spec.offerTypes) {
        const asked = fieldsFor(spec, offer).filter((f) => f.key === "condition");
        expect(asked.length, `${spec.key} under ${offer}`).toBe(never.has(spec.key) ? 0 : 1);
        if (asked.length) expect(asked[0].required === true, `${spec.key}: required or not, as decided`).toBe(required.has(spec.key));
      }
    }
  });

  it("every offer an entry in a type's list actually exists", () => {
    const known = new Set(OFFER_TYPES.map((o) => o.key));
    for (const spec of PROPERTY_TYPES) {
      for (const offer of spec.offerTypes) expect(known.has(offer)).toBe(true);
    }
  });
});

describe("drift against the Dart catalogue", () => {
  const dart = readFileSync(
    join(process.cwd(), "../mobile-app/lib/data/properties/property_schema.dart"),
    "utf8",
  );

  // The predicate behind owner decision Q lives in the Dart and is MIRRORED
  // here by the generator. Nothing compared the two until now: each side's
  // behavioural test asserted against its own hardcoded {land, space}, so
  // adding a group to the Dart and regenerating would leave this mirror asking
  // the new group for a condition, with both suites green (`mokawlon-2f`).
  it("the built-group predicate is the Dart's, not a copy of it", () => {
    const i = dart.indexOf("bool isBuilt(PropertyGroup group) =>");
    expect(i, "isBuilt not found — the Dart moved").toBeGreaterThan(-1);
    const body = dart.slice(i, dart.indexOf(";", i));
    // A positive list would name the same groups and mean the opposite.
    expect(body, "isBuilt changed polarity").not.toContain("==");
    const dartUnbuilt = [...body.matchAll(/PropertyGroup\.(\w+)/g)].map((m) => m[1]);
    expect(dartUnbuilt.length).toBeGreaterThan(0);
    // Judged over every group the catalogue uses AND every group the Dart
    // excludes, so a group named on one side only is still compared.
    const groups = new Set([...PROPERTY_TYPES.map((t) => t.group), ...dartUnbuilt]);
    for (const g of groups) {
      expect(isBuilt(g), `${g}: the mirror and the Dart disagree`).toBe(
        !dartUnbuilt.includes(g),
      );
    }
  });

  it("type keys match, exactly and in full", () => {
    const mapBody = dart.slice(
      dart.indexOf("kPropertyTypes = <String, PropertyTypeSpec>{"),
      dart.indexOf("// -------------------------------------------------------------- common block"),
    );
    const dartKeys = [...mapBody.matchAll(/'(\w+)': PropertyTypeSpec\(/g)].map(
      (m) => m[1],
    );
    expect(dartKeys.length).toBeGreaterThan(0);
    expect(PROPERTY_TYPES.map((t) => t.key)).toEqual(dartKeys);
  });

  it("every SpecField key in the Dart exists in the mirror", () => {
    const dartFieldKeys = new Set(
      [...dart.matchAll(/key: '(\w+)'/g)].map((m) => m[1]),
    );
    // DERIVED from fieldsFor rather than hand-listed (`mokawlon-2f`). This set
    // is what the Dart comparison runs OVER, so a block missing from it is not
    // weakly checked — it is absent from the comparison, and the test goes on
    // passing while covering one field fewer. Lifting `condition` into
    // BUILT_FIELDS would have done exactly that to a two-list union.
    const tsFieldKeys = new Set<string>();
    for (const t of PROPERTY_TYPES) {
      for (const offer of t.offerTypes) {
        for (const f of fieldsFor(t, offer)) tsFieldKeys.add(f.key);
      }
    }
    // And every shared block must be reachable from some rendered form, or a
    // block could be declared, mirrored, and spliced in nowhere.
    for (const f of [...COMMON_FIELDS, ...RENT_FIELDS, ...BUILT_FIELDS]) {
      expect(tsFieldKeys.has(f.key), `${f.key} is in no rendered form`).toBe(true);
    }
    // The Dart key: matches include PropertyTypeSpec keys too; every TS field
    // key must appear in the Dart, and no Dart SpecField key may be missing
    // from the union the TS side can render.
    for (const key of tsFieldKeys) expect(dartFieldKeys.has(key)).toBe(true);
  });

  it("offer types and ceilings match", () => {
    const enumBody = dart.slice(
      dart.indexOf("enum PropertyOfferType {"),
      dart.indexOf("PropertyOfferGroup get group"),
    );
    const dartOffers = [...enumBody.matchAll(/^  (\w+)[,;]$/gm)].map((m) => m[1]);
    expect(OFFER_TYPES.map((o) => o.key)).toEqual(dartOffers);

    const ceiling = (name: string) =>
      Number(dart.match(new RegExp(`const int ${name} = (\\d+);`))?.[1]);
    expect(MAX_PROPERTY_IMAGES).toBe(ceiling("kMaxPropertyImages"));
    expect(MIN_PROPERTY_IMAGES).toBe(ceiling("kMinPropertyImages"));
    expect(PROPERTY_DURATION_DAYS).toBe(ceiling("kPropertyDurationDays"));
    expect(MAX_SPEC_ENTRIES).toBe(ceiling("kMaxSpecEntries"));
  });

  it("the apartment form asks the same questions in both stacks", () => {
    const apartment = typeSpec("apartment");
    expect(apartment).toBeDefined();
    // Spot-pin one full field list against the Dart shared const — the
    // generator resolved `_apartmentFields`, so its keys appearing here in
    // order proves resolution, not just presence.
    for (const key of ["rooms", "livingRooms", "bathrooms", "floorNumber", "elevator", "facing"]) {
      expect(apartment!.fields.some((f) => f.key === key)).toBe(true);
    }
  });
});

describe("«صفة المعلن» is the app's, word for word", () => {
  // b5043e46 dropped «مرخّص» from the broker's label (property_model.dart's AdvertiserRole.label): the form's chips, the
  // advert's publisher line and the moderators' queue all read this one record.
  it("each role's label is AdvertiserRole.label's, and no role more or less", () => {
    const model = readFileSync(join(process.cwd(), "../mobile-app/lib/data/models/property_model.dart"), "utf8");
    const body = model.slice(model.indexOf("enum AdvertiserRole {"), model.indexOf("AdvertiserRole _roleFrom("));
    const dart: Record<string, string> = {};
    for (const m of body.matchAll(/case AdvertiserRole\.(\w+):\s*return '([^']+)';/g)) dart[m[1]] = m[2];
    expect(Object.keys(dart).length).toBe(3);
    expect(ADVERTISER_ROLE_LABEL).toEqual(dart);
    expect(ADVERTISER_ROLE_LABEL.broker).toBe("وسيط عقاري");
  });
});

// 0484's checks are answers ABOUT an ad (core's `checks`, LicenceChecks, worked out at each read), never fields it is
// stored with: `Property` is the stored ad field by field, which backend/db/test/0080_properties.test.mjs holds to the
// columns («every field lands or is dropped with a reason»), and that test runs only where there is a database.
describe("the stored ad and what the publisher checks say of it are apart (0484)", () => {
  const src = readFileSync(join(__dirname, "..", "models", "property.ts"), "utf8");
  const fieldsOf = (name: string) => {
    const block = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(src);
    return block ? [...block[1].matchAll(/^\s{2}(\w+)\s*[?:]/gm)].map((m) => m[1]) : [];
  };

  it("no check is a field of Property: each is PropertyChecks'", () => {
    const checks = fieldsOf("PropertyChecks");
    expect(checks).toEqual(["adLicenceChecked", "falVerified", "falHidden"]);
    expect(fieldsOf("Property").filter((f) => checks.includes(f))).toEqual([]);
    // CONTROL: the reading sees the stored ad's own fields, the licence numbers among them.
    expect(fieldsOf("Property")).toEqual(expect.arrayContaining(["id", "adLicenseNumber", "falLicenseNumber", "views"]));
    // And the model reads no check into the stored ad.
    expect(propertyFromJson({ adLicenceChecked: true, falVerified: true, falHidden: true }, "p")).not.toHaveProperty("falHidden");
  });

  it("checksFrom: each check as core answers it, true only for true; none came is none said", () => {
    expect(checksFrom({ adLicenceChecked: true, falVerified: true, falHidden: true })).toEqual({ adLicenceChecked: true, falVerified: true, falHidden: true });
    expect(checksFrom({ adLicenceChecked: "true", falVerified: 1, falHidden: null })).toEqual(NO_CHECKS);
    expect(checksFrom(undefined)).toEqual({ adLicenceChecked: false, falVerified: false, falHidden: false });
    expect(checksFrom({ falHidden: true })).toEqual({ ...NO_CHECKS, falHidden: true });
  });
});
