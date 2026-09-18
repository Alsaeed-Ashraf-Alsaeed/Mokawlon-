// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  LISTING_TYPES,
  LISTING_GROUPS,
  LISTING_OFFERS,
  LISTING_UNITS,
  COMMON_FIELDS,
  UNIT_FIELDS,
  MACHINE_FIELDS,
  SUPPLY_FIELDS,
  RENT_FIELDS,
  WANTED_FIELDS,
  MAX_LISTING_IMAGES,
  MIN_LISTING_IMAGES,
  LISTING_DURATION_DAYS,
  MAX_SPEC_ENTRIES,
  typeSpec,
  offerInfo,
  groupInfo,
  fieldsFor,
} from "@/lib/generated/listingSchema";
import {
  conditionFromOption,
  deliveryAvailableFor,
  deliveryScopeFromOption,
} from "@/lib/models/listing";

/**
 * The marketplace catalogue's mirror, and the composition rules it encodes.
 *
 * `listingSchema.ts` is generated from `listing_schema.dart` and committed. The
 * generator is run by hand, so this file is the only thing that fails when
 * somebody edits the Dart and forgets — exactly the job `property.test.ts` does
 * for the property catalogue.
 */
describe("the catalogue holds together", () => {
  it("every type names a group that exists", () => {
    const groups = new Set(LISTING_GROUPS.map((g) => g.key));
    for (const t of LISTING_TYPES) {
      expect(groups, `${t.key} -> ${t.group}`).toContain(t.group);
    }
  });

  it("every type offers at least one deal type, and all of them exist", () => {
    const offers = new Set(LISTING_OFFERS.map((o) => o.key));
    for (const t of LISTING_TYPES) {
      expect(t.offerTypes.length, t.key).toBeGreaterThan(0);
      for (const o of t.offerTypes) expect(offers, `${t.key}/${o}`).toContain(o);
    }
  });

  it("every type sells in units drawn from the shared vocabulary", () => {
    // The unit list is append-only and stored verbatim on every document. A
    // type inventing its own spelling of «طن» is a filter that silently
    // matches nothing.
    for (const t of LISTING_TYPES) {
      expect(t.units.length, t.key).toBeGreaterThan(0);
      for (const u of t.units) expect(LISTING_UNITS, `${t.key}: ${u}`).toContain(u);
    }
  });

  it("type keys are unique", () => {
    const keys = LISTING_TYPES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("a spec key never means two different things", () => {
    // Two fields sharing a key must be the same question — otherwise one
    // type's answer lands in another type's field on the detail page.
    const byKey = new Map<string, string>();
    const all = [
      ...LISTING_TYPES.flatMap((t) => t.fields),
      ...COMMON_FIELDS,
      ...UNIT_FIELDS,
      ...MACHINE_FIELDS,
      ...SUPPLY_FIELDS,
      ...RENT_FIELDS,
      ...WANTED_FIELDS,
    ];
    for (const f of all) {
      const seen = byKey.get(f.key);
      if (seen === undefined) byKey.set(f.key, f.kind);
      else expect(f.kind, `key '${f.key}' used as two kinds`).toBe(seen);
    }
  });

  it("every choice field offers options, and no other kind does", () => {
    const all = [
      ...LISTING_TYPES.flatMap((t) => t.fields),
      ...COMMON_FIELDS, ...UNIT_FIELDS, ...MACHINE_FIELDS,
      ...SUPPLY_FIELDS, ...RENT_FIELDS, ...WANTED_FIELDS,
    ];
    for (const f of all) {
      if (f.kind === "choice" || f.kind === "multiChoice") {
        expect(f.options?.length, `${f.key} has no options`).toBeGreaterThan(0);
      } else {
        expect(f.options, `${f.key} is ${f.kind} but offers options`)
          .toBeUndefined();
      }
    }
  });
});

describe("composition", () => {
  it("a materials listing is counted in units, an equipment one is not", () => {
    const cement = fieldsFor(typeSpec("cement")!, "sale").map((f) => f.key);
    const digger = fieldsFor(typeSpec("excavator")!, "sale").map((f) => f.key);

    // Packaging questions only make sense for something that comes in a
    // package. A tower crane has no pallet count.
    expect(cement).toContain("packageWeight");
    expect(cement).toContain("piecesPerUnit");
    expect(digger).not.toContain("packageWeight");
    // And the reverse: a bag of cement has no operating hours.
    expect(digger).toContain("operatingHours");
    expect(cement).not.toContain("operatingHours");
  });

  it("nothing here duplicates a top-level document field", () => {
    // `quantity`, `unit` and `minOrder` live on the document — the board
    // filters and sorts on them — and the publish form has its own controls.
    // When they were ALSO catalogue fields, the form asked for the same three
    // numbers twice, in two sections, with nothing keeping the answers in
    // step. It was invisible in the source, where the two lists sit four
    // hundred lines apart, and obvious the moment the form was on screen.
    const TOP_LEVEL = new Set(["quantity", "unit", "minOrder", "price", "title",
      "description", "city", "district", "brand", "model", "images"]);
    // ONE ASSERTION OVER EVERY TYPE, not one per field. This ran `expect` for each of
    // ~30,000 (type, offer, field) triples, which is 40s of assertion machinery on a busy
    // machine — it timed out in pre-push twice, under load, on a change that did not touch
    // it. A gate that fails when the machine is busy is a gate people learn to bypass, and
    // bypassing this one is forbidden. Collecting first is also a better failure: every
    // duplicate at once, rather than the first.
    const twice: string[] = [];
    let checked = 0;
    for (const t of LISTING_TYPES) {
      for (const o of t.offerTypes) {
        for (const f of fieldsFor(t, o)) {
          checked += 1;
          if (TOP_LEVEL.has(f.key)) twice.push(`${t.key}/${o} asks '${f.key}' twice`);
        }
      }
    }
    // The control: the walk really covered the catalogue rather than nothing.
    expect(checked).toBeGreaterThan(1000);
    expect(twice).toEqual([]);
  });

  it("a مطلوب post is never asked about supplying anything", () => {
    const wanted = fieldsFor(typeSpec("excavator")!, "wantedRent").map((f) => f.key);
    // Asking a request «متوفر الآن؟» is asking about a thing it does not have.
    expect(wanted).not.toContain("availability");
    expect(wanted).not.toContain("deliveryScope");
    expect(wanted).toContain("requestScope");
  });

  it("only a hire is asked the hire questions", () => {
    const hire = fieldsFor(typeSpec("excavator")!, "monthlyRent").map((f) => f.key);
    const sale = fieldsFor(typeSpec("excavator")!, "sale").map((f) => f.key);
    expect(hire).toContain("withOperator");
    expect(hire).toContain("minRentalPeriod");
    expect(sale).not.toContain("withOperator");
  });

  it("no combination asks more questions than the map can hold", () => {
    // If this fails, the rules refuse the write AFTER the seller has filled
    // the whole form, which is the worst place to learn about a limit.
    //
    // The worst case was 42 when `kMaxSpecEntries` was raised to sixty, and is
    // 39 now that five questions the form asks directly — quantity, unit,
    // order minimum, brand, model — stopped being catalogue fields as well.
    // So sixty is no longer strictly REQUIRED; it is headroom, and worth
    // keeping at that: 39 against a ceiling of 40 would break the day anyone
    // adds one question to an equipment rental, and a higher ceiling costs a
    // comparison in a rule nobody pays for.
    let worst = 0;
    let worstAt = "";
    for (const t of LISTING_TYPES) {
      for (const o of t.offerTypes) {
        const n = fieldsFor(t, o).length;
        if (n > worst) { worst = n; worstAt = `${t.key}/${o}`; }
      }
    }
    expect(worst, `worst case is ${worstAt}`).toBeLessThanOrEqual(MAX_SPEC_ENTRIES);
    // A floor as well as a ceiling: if this ever collapses, composition has
    // silently stopped composing and every form is asking the common block
    // alone.
    expect(worst, `worst case is ${worstAt}`).toBeGreaterThan(25);
  });

  it("no field is asked twice in one form", () => {
    for (const t of LISTING_TYPES) {
      for (const o of t.offerTypes) {
        const keys = fieldsFor(t, o).map((f) => f.key);
        const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
        expect(dupes, `${t.key}/${o} repeats ${dupes.join(", ")}`).toEqual([]);
      }
    }
  });
});

describe("drift against the Dart catalogue", () => {
  const dart = readFileSync(
    join(process.cwd(), "../mobile-app/lib/data/marketplace/listing_schema.dart"),
    "utf8",
  );

  it("type keys match, exactly and in order", () => {
    const dartKeys = [...dart.matchAll(/'(\w+)': ListingTypeSpec\(/g)].map(
      (m) => m[1],
    );
    expect(dartKeys.length).toBeGreaterThan(0);
    expect(LISTING_TYPES.map((t) => t.key)).toEqual(dartKeys);
  });

  it("every SpecField key in the Dart exists in the mirror", () => {
    const dartKeys = new Set(
      [...dart.matchAll(/key: '(\w+)'/g)].map((m) => m[1]),
    );
    const tsKeys = new Set<string>();
    for (const t of LISTING_TYPES) for (const f of t.fields) tsKeys.add(f.key);
    for (const block of [COMMON_FIELDS, UNIT_FIELDS, MACHINE_FIELDS,
      SUPPLY_FIELDS, RENT_FIELDS, WANTED_FIELDS]) {
      for (const f of block) tsKeys.add(f.key);
    }
    // The Dart also declares type keys with `key:`, which are not spec fields;
    // the check runs the other way — nothing in the mirror is invented.
    for (const k of tsKeys) expect(dartKeys, `mirror invented '${k}'`).toContain(k);
  });

  it("the enums match, in order", () => {
    const members = (name: string) => {
      const i = dart.indexOf(`enum ${name} {`);
      const body = dart.slice(dart.indexOf("{", i) + 1, dart.indexOf("}", i));
      return body.split(",").map((m) => m.trim()).filter((m) => /^\w+$/.test(m));
    };
    expect(LISTING_GROUPS.map((g) => g.key)).toEqual(members("ListingGroup"));
    expect(LISTING_OFFERS.map((o) => o.key)).toEqual(members("ListingOfferType"));
  });

  it("the ceilings match", () => {
    const intOf = (name: string) =>
      Number(dart.match(new RegExp(`const int ${name} = (\\d+);`))![1]);
    expect(MAX_LISTING_IMAGES).toBe(intOf("kMaxListingImages"));
    expect(MIN_LISTING_IMAGES).toBe(intOf("kMinListingImages"));
    expect(LISTING_DURATION_DAYS).toBe(intOf("kListingDurationDays"));
    expect(MAX_SPEC_ENTRIES).toBe(intOf("kMaxSpecEntries"));
  });

  it("shared blocks were expanded, not left as names", () => {
    // A spread that failed to resolve would leave a type short of its block
    // rather than erroring, so this checks one that is composed entirely of
    // spreads actually carries their fields.
    const sand = typeSpec("sand")!;
    expect(sand.fields.map((f) => f.key)).toContain("aggregateKind");
    expect(sand.fields.length).toBeGreaterThan(3);
  });

  it("every group's family survived the round trip", () => {
    // `family` falls through in blocks with a `default:` — the exact shape that
    // the first generator draft read wrongly.
    expect(groupInfo("heavyEquipment")?.family).toBe("equipment");
    expect(groupInfo("shoring")?.family).toBe("equipment");
    expect(groupInfo("tools")?.family).toBe("tools");
    expect(groupInfo("spareParts")?.family).toBe("spareParts");
    expect(groupInfo("binders")?.family).toBe("materials");
    for (const g of LISTING_GROUPS) expect(g.family, g.key).toBeTruthy();
  });

  it("no two groups share a label", () => {
    // The board writes the group's LABEL into ?category= and reads it back
    // with `groupFrom`, a `find` over the labels — so two groups spelled the
    // same means the second can never be filtered for, and its listings answer
    // to the first's chip. It is also the React key of that filter's options.
    //
    // This is what «أخرى» costs at the group level: the four escape hatches
    // are «مواد أخرى», «معدات أخرى», «عدد وأدوات أخرى», «قطع غيار أخرى» —
    // never four repetitions of one word.
    const seen = new Map<string, string>();
    for (const g of LISTING_GROUPS) {
      expect(seen.get(g.label), `${seen.get(g.label)} and ${g.key}`)
        .toBeUndefined();
      seen.set(g.label, g.key);
    }
  });

  it("every group has a type, and the last one is its «أخرى»", () => {
    for (const g of LISTING_GROUPS) {
      const types = LISTING_TYPES.filter((t) => t.group === g.key);
      expect(types.length, g.key).toBeGreaterThan(0);
      expect(types[types.length - 1].label, g.key).toBe("أخرى");
      // Sliced at ten by `categoryKeys`; an eleventh is silently unfilterable.
      expect(types.length, g.key).toBeLessThanOrEqual(10);
    }
  });

  it("every offer's price unit survived the fall-through switch", () => {
    expect(offerInfo("dailyRent")?.priceUnitLabel).toBe("ريال / يوم");
    expect(offerInfo("monthlyRent")?.priceUnitLabel).toBe("ريال / شهر");
    // The `default:` arm.
    expect(offerInfo("sale")?.priceUnitLabel).toBe("ريال");
    for (const o of LISTING_OFFERS) expect(o.priceUnitLabel, o.key).toBeTruthy();
  });
});

/**
 * The two folds from the catalogue's Arabic answers onto the stored enums the
 * board filters on.
 *
 * Both live in `@/lib/models/listing` rather than in the publish form, because
 * a fold only the form knows is a fold nothing can test. `listing_schema_test`
 * pins the Dart halves against the same catalogue.
 */
describe("the answer folds", () => {
  const optionsFor = (key: string): string[] => {
    for (const f of [...COMMON_FIELDS, ...SUPPLY_FIELDS]) {
      if (f.key === key) return f.options ?? [];
    }
    throw new Error(`no catalogue field ${key}`);
  };

  it("every «الحالة» option folds onto a stored condition", () => {
    // An option folding to "" is one the condition filter can never return,
    // however many sellers pick it.
    for (const option of optionsFor("condition")) {
      expect(conditionFromOption(option), option).not.toBe("");
    }
  });

  it("every «نطاق التوصيل» option folds onto a scope", () => {
    for (const option of optionsFor("deliveryScope")) {
      expect(deliveryScopeFromOption(option), option).not.toBe("");
    }
  });

  it("an answer this build does not know degrades rather than throwing", () => {
    expect(conditionFromOption("لون أخضر")).toBe("");
    expect(conditionFromOption(undefined)).toBe("");
    expect(deliveryScopeFromOption("بالطائرة")).toBe("");
  });

  it("deliveryAvailable is derived from the scope, never asked separately", () => {
    // The form used to ask both, and they could contradict: the scope is what
    // the detail page prints, the boolean is what the board's filter queries,
    // and the indexed half won every disagreement.
    expect(deliveryAvailableFor(deliveryScopeFromOption("بدون توصيل"))).toBe(false);
    expect(deliveryAvailableFor(deliveryScopeFromOption(undefined))).toBe(false);
    for (const option of optionsFor("deliveryScope")) {
      if (option === "بدون توصيل") continue;
      expect(deliveryAvailableFor(deliveryScopeFromOption(option)), option).toBe(true);
    }
  });
});
