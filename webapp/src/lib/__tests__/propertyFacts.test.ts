// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// EVERYTHING A PUBLISHER ADDS TO A PROPERTY IS ON ITS PAGE, in words (the app's property_facts.dart and its
// property_page_fields_test.dart; pathwalk F27 and F28, items 18 to 20; the owner, 23 Nov 2026: «anything the user adds to the
// property has to be displayed — things that have to be seen by the customers»). The pure half of that test, ported:
//   * the words: thousands grouped, «عمر العقار» of a new unit «جديد», the ground floor «الأرضي», the openings counted the
//     Arabic way, the price by the metre for a sale, an off-plan sale and an auction, and «سنويًا» for a yearly rent and an
//     investment (no other offer has one);
//   * the walk: every type under every offer it takes, each answered question a row of «المواصفات» in words, after the area,
//     in the catalogue's order, with nothing held back but a licence's number.
// The Dart is read here for the words and the rules it owns (the count forms, the offers the price by the metre stands on, the
// rows), as its exact CODE lines: a comment that quotes a word, or a longer word that contains it, is no line of code, so a word
// or a rule the app changes in its code fails here first (the review of the hG range: nine of ten app changes had passed a
// `toContain(word)` over the whole file, because the word was still in a doc comment).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OFFER_TYPES, PROPERTY_TYPES, RENT_FIELDS, offerInfo, type PropertyTypeSpec, type SpecField } from "@/lib/generated/propertySchema";
import { LICENCE_SPEC_BADGES, licenceNumberGiven } from "@/lib/models/licenceBadges";
import { WANTED_AREA, askedFields, askedRule, TYPE_AREA } from "@/lib/models/propertyAsked";
import {
  ageWords, areaQuestionOf, groupThousands, offerKeyOf, perMeterBy, perMeterWords, pricePerMeterWords, propertyFacts,
  specValueWords, viewsWords, type FactsOf,
} from "@/lib/models/propertyFacts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const FACTS_DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/property_facts.dart"), "utf8");
const PAGE_DART = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_page.dart"), "utf8");

/** A Dart file's CODE lines, trimmed: no blank line, no comment. A sentence that quotes a word is not one of them. */
const codeLines = (src: string): string[] => src.split("\n").map((l) => l.trim()).filter((l) => l !== "" && !l.startsWith("//"));
/** The exact code line is in the Dart: the whole line, not a piece of the file (a substring of a longer word, or of a comment). */
const hasLine = (src: string, line: string) => expect(codeLines(src), line).toContain(line);
/** A code line that begins so: a statement the Dart goes on with over the next lines. */
const hasLineStarting = (src: string, start: string) => expect(codeLines(src).some((l) => l.startsWith(start)), start).toBe(true);

const typeOf = (key: string): PropertyTypeSpec => {
  const t = PROPERTY_TYPES.find((x) => x.key === key);
  if (!t) throw new Error(`no type ${key}`);
  return t;
};
const fieldOf = (type: string, key: string): SpecField => {
  const f = [...typeOf(type).fields, ...RENT_FIELDS].find((x) => x.key === key);
  if (!f) throw new Error(`${type} has no ${key}`);
  return f;
};
const groupOf = (offer: string) => offerInfo(offer)?.group ?? "sale";

/** An advert of `type` under `offer`, as the page's view holds it (the app test's `_ad`). */
function ad(type: string, offer: string, over: Partial<FactsOf & { price: number | null }> = {}): FactsOf & { price: number | null } {
  return { propertyType: type, offerType: offer, offerGroup: groupOf(offer), area: 180, price: 850000, nationalAddress: "", specs: {}, ...over };
}

// ----------------------------------------------------------------------------------------------------- the pure half

/** An answer for `f` that any reader can tell by its words: 7 (or the nearest the question's range allows), 7.5, «نعم», the
 *  question's first offered option, its first two options, a text with no digit (a licence's with some). */
function answerFor(type: string, f: SpecField): unknown {
  switch (f.kind) {
    case "integer": return Math.max(f.min ?? 0, Math.min(7, f.max ?? 7));
    case "decimal": return Math.max(f.min ?? 0, Math.min(7.5, f.max ?? 7.5));
    case "boolean": return true;
    case "choice": {
      const retired = askedRule(type, f.key).retired ?? [];
      return (f.options ?? []).find((o) => !retired.includes(o));
    }
    case "multiChoice": return (f.options ?? []).slice(0, 2);
    case "text": return Object.hasOwn(LICENCE_SPEC_BADGES, f.key) ? "ر-98765" : `نص ${f.key}`;
  }
}

/** Every question `spec` asks under `offer` answered, the ones that wait on a «نعم» too. */
function answerAll(spec: PropertyTypeSpec, offer: string): Record<string, unknown> {
  const answers: Record<string, unknown> = {};
  for (let pass = 0; pass < 4; pass++) {
    for (const f of askedFields(spec, offer, answers)) if (!(f.key in answers)) answers[f.key] = answerFor(spec.key, f);
  }
  return answers;
}

/** What `answerFor` reads as on the page, written out here and not taken from the code under test. */
function wordsOf(f: SpecField, v: unknown): string {
  switch (f.kind) {
    case "boolean": return "نعم";
    case "choice":
    case "text": return String(v);
    case "multiChoice": return (v as string[]).join("، ");
    case "integer":
    case "decimal": {
      const n = v as number;
      if (f.key === "ageYears") return n === 0 ? "جديد" : n === 7 ? "7 سنوات" : fail(`${f.key} = ${n} is not a case this oracle knows`);
      if (f.key === "floorNumber" && n === 0) return "الأرضي";
      if (f.unit === "شهر") return n === 7 ? "7 أشهر" : fail(`${f.key} = ${n} is not a case this oracle knows`);
      if (f.unit === "سنة") return n === 7 ? "7 سنوات" : fail(`${f.key} = ${n} is not a case this oracle knows`);
      expect(n, `${f.key}: a number of a thousand or more is grouped; the oracle keeps to small ones`).toBeLessThan(1000);
      return f.unit === undefined ? String(n) : `${n} ${f.unit}`;
    }
  }
}
const fail = (why: string): never => { throw new Error(why); };

/** The list literal a Dart `const List<String> name = <String>[...]` holds. */
const dartList = (name: string): string[] => {
  const m = new RegExp(`${name} = <String>\\[([^\\]]*)\\]`).exec(FACTS_DART);
  if (!m) throw new Error(`property_facts.dart has no ${name}`);
  return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
};

describe("the words", () => {
  it("thousands are grouped with a comma, the way the price is", () => {
    expect(groupThousands(4722)).toBe("4,722");
    expect(groupThousands(999)).toBe("999");
    expect(groupThousands(1000)).toBe("1,000");
    expect(groupThousands(1500000)).toBe("1,500,000");
    expect(groupThousands(1500000.5)).toBe("1,500,000.5");
    expect(groupThousands(12.5)).toBe("12.5");
    expect(groupThousands(0)).toBe("0");
    expect(groupThousands(-1234567)).toBe("-1,234,567");
  });

  it("«عمر العقار» of a new unit is «جديد», not «0 سنة»; the years are counted the Arabic way, in the Dart's forms", () => {
    const [one, two, few, many] = dartList("_yearForms");
    expect([one, two, few, many]).toEqual(["سنة واحدة", "سنتان", "سنوات", "سنة"]);
    hasLine(FACTS_DART, "String ageWords(num years) => years <= 0 ? 'جديد' : arabicCounted(years.round(), _yearForms);");
    expect([0, 1, 2, 7, 12].map(ageWords)).toEqual(["جديد", one, two, `7 ${few}`, `12 ${many}`]);
    const age = fieldOf("apartment", "ageYears");
    expect(specValueWords(age, 0)).toBe("جديد");
    expect(specValueWords(age, 5)).toBe("5 سنوات");
  });

  it("the ground floor is «الأرضي» (the form says to write 0 for it), any other floor its number; a «لا» and an empty answer draw nothing", () => {
    const floor = fieldOf("apartment", "floorNumber");
    expect(specValueWords(floor, 0)).toBe("الأرضي");
    expect(specValueWords(floor, 3)).toBe("3");
    const lift = fieldOf("apartment", "elevator");
    expect(specValueWords(lift, true)).toBe("نعم");
    expect(specValueWords(lift, false)).toBeNull();
    const utilities = fieldOf("villa", "utilities");
    expect(specValueWords(utilities, ["كهرباء", "ماء"])).toBe("كهرباء، ماء");
    expect(specValueWords(utilities, [])).toBeNull();
    expect(specValueWords(utilities, ["", "  "])).toBeNull();
    expect(specValueWords(utilities, null)).toBeNull();
    expect(specValueWords(utilities, undefined)).toBeNull();
    expect(specValueWords(lift, "  ")).toBeNull();
    expect(specValueWords(lift, " نص ")).toBe("نص");
    expect(specValueWords(floor, Number.NaN)).toBeNull();
  });

  it("an income and a price in the thousands are grouped, with their unit; the months are counted in the Dart's forms", () => {
    expect(specValueWords(fieldOf("residentialBuilding", "annualIncome"), 1500000)).toBe("1,500,000 ريال");
    const months = fieldOf("villa", "minimumTermMonths");
    const [one, two, few, many] = dartList("_monthForms");
    expect([one, two, few, many]).toEqual(["شهر واحد", "شهران", "أشهر", "شهرًا"]);
    expect([1, 2, 3, 12].map((n) => specValueWords(months, n))).toEqual([one, two, `3 ${few}`, `12 ${many}`]);
  });

  it("4722 riyals a metre reads «4,722 ريال/م²»; none for a type with no area, or an unstated price or area", () => {
    expect(pricePerMeterWords(ad("apartment", "sale", { area: 180, price: 850000 }))).toBe("4,722 ريال/م²");
    expect(pricePerMeterWords(ad("apartment", "sale", { area: 0 }))).toBeNull();
    expect(pricePerMeterWords(ad("apartment", "sale", { area: null }))).toBeNull();
    expect(pricePerMeterWords(ad("apartment", "sale", { price: 0 }))).toBeNull();
    expect(pricePerMeterWords(ad("apartment", "sale", { price: null }))).toBeNull();
    expect(pricePerMeterWords(ad("bedSpace", "monthlyRent"))).toBeNull();
    expect(pricePerMeterWords(ad("bedSpace", "sale"))).toBeNull();
    expect(perMeterWords(850000, 180, "")).toBe("4,722 ريال/م²");
    expect(perMeterWords(850000, 180, null)).toBeNull();
  });

  it("by the metre for a SALE, an OFF-PLAN sale and an AUCTION, and by the year («ريال/م² سنويًا») for a YEARLY rent and an INVESTMENT — not a daily or monthly rent, a تقبيل, a partnership, or a «مطلوب»", () => {
    hasLine(FACTS_DART, "PropertyOfferType.sale || PropertyOfferType.offPlanSale || PropertyOfferType.auction => '',");
    hasLine(FACTS_DART, "PropertyOfferType.yearlyRent || PropertyOfferType.investment => ' سنويًا',");
    const at = (offer: string) => pricePerMeterWords(ad("shop", offer, { area: 100, price: 450000 }));
    expect(at("sale")).toBe("4,500 ريال/م²");
    expect(at("offPlanSale")).toBe("4,500 ريال/م²");
    expect(at("auction")).toBe("4,500 ريال/م²");
    expect(at("yearlyRent")).toBe("4,500 ريال/م² سنويًا");
    expect(at("investment")).toBe("4,500 ريال/م² سنويًا");
    for (const none of ["dailyRent", "monthlyRent", "keyMoney", "partnership", "wantedBuy", "wantedRent"]) {
      expect(at(none), none).toBeNull();
    }
    // Five offers of the catalogue have a figure (three by nothing, two by the year) and every other has none: a new offer is a decision
    // the Dart's switch must make.
    expect(OFFER_TYPES.map((o) => perMeterBy(o.key, o.group)).filter((by) => by !== null).length).toBe(5);
  });

  it("an offer type the build does not know is read as the app reads it: by its group, else a sale", () => {
    expect(offerKeyOf("newSale", "sale")).toBe("sale");
    expect(offerKeyOf("newRent", "rent")).toBe("yearlyRent");
    expect(offerKeyOf("newWanted", "wanted")).toBe("wantedBuy");
    expect(offerKeyOf("newOther", "other")).toBe("partnership");
    expect(offerKeyOf("nonsense", "nonsense")).toBe("sale");
    expect(offerKeyOf(null, null)).toBe("sale");
    expect(offerKeyOf(" auction ", "sale")).toBe("auction");
    expect(perMeterBy("newRent", "rent")).toBe(" سنويًا");
    expect(perMeterBy("newWanted", "wanted")).toBeNull();
  });

  it("the openings are counted the Arabic way and grouped in thousands", () => {
    expect([0, 1, 2, 3, 10, 11, 12, 99, 100, 102, 103, 111, 1200, 1003, 1000000].map(viewsWords)).toEqual([
      "0 مشاهدة", "مشاهدة واحدة", "مشاهدتان", "3 مشاهدات", "10 مشاهدات", "11 مشاهدة", "12 مشاهدة", "99 مشاهدة", "100 مشاهدة",
      "102 مشاهدة", "103 مشاهدات", "111 مشاهدة", "1,200 مشاهدة", "1,003 مشاهدات", "1,000,000 مشاهدة",
    ]);
    // The Dart's lines, exactly: the words «مشاهدة واحدة» and «مشاهدتان» in their own branches, and the last two digits deciding.
    hasLine(FACTS_DART, "if (count == 1) return 'مشاهدة واحدة';");
    hasLine(FACTS_DART, "if (count == 2) return 'مشاهدتان';");
    hasLine(FACTS_DART, "final int tail = count % 100;");
    hasLine(FACTS_DART, "final String n = groupThousands(count);");
    hasLine(FACTS_DART, "return tail >= 3 && tail <= 10 ? '$n مشاهدات' : '$n مشاهدة';");
  });

  it("a minimum term of 0 months is not drawn; «عمر العقار» 0 of a USED property is «أقل من سنة», never «جديد» beside «مستعمل»", () => {
    const months = fieldOf("villa", "minimumTermMonths");
    expect(specValueWords(months, 0)).toBeNull();
    expect(specValueWords(months, 6)).toBe("6 أشهر");
    const ageOf = (condition: string, age: number) =>
      propertyFacts(ad("apartment", "sale", { specs: { condition, ageYears: age } })).find((f) => f.key === "ageYears")?.value;
    expect(ageOf("مستعمل", 0)).toBe("أقل من سنة");
    expect(ageOf("جديد", 0)).toBe("جديد");
    expect(ageOf("مستعمل", 5)).toBe("5 سنوات");
    expect(ageOf("جديد", 5)).toBe("5 سنوات");
    const age = fieldOf("apartment", "ageYears");
    expect(specValueWords(age, 0, true)).toBe("أقل من سنة");
    expect(specValueWords(age, 0)).toBe("جديد");
  });

  it("the words and the rules the Dart owns are the ones here, line for line (a word or a rule the app changes fails here first)", () => {
    // What each answer reads as: a «لا» draws nothing, a used unit of age 0 is «أقل من سنة» (and «used» is the publisher's «مستعمل»),
    // the ground floor is «الأرضي», a minimum term of 0 months draws nothing, the national address has its own label.
    hasLine(FACTS_DART, "if (value is bool) return value ? 'نعم' : null;");
    hasLine(FACTS_DART, "if (field.key == 'ageYears') return value <= 0 && used ? 'أقل من سنة' : ageWords(value);");
    hasLine(FACTS_DART, "if (field.key == 'floorNumber' && value == 0) return 'الأرضي';");
    hasLine(FACTS_DART, "if (field.unit == 'شهر') return value <= 0 ? null : arabicCounted(value.round(), _monthForms);");
    hasLine(FACTS_DART, "final String? words = specValueWords(field, value, used: property.specs['condition'] == 'مستعمل');");
    hasLine(FACTS_DART, "if (address.isNotEmpty) rows.add(PropertyFact('nationalAddress', 'العنوان الوطني', address));");
  });

  it("«الميزانية» stands before a «مطلوب» ad's amount, and only where there is an amount (the app's `_priceRow`)", () => {
    hasLine(PAGE_DART, "if (property.offerGroup == PropertyOfferGroup.wanted && !property.priceOnRequest)");
    hasLineStarting(PAGE_DART, "child: Text('الميزانية', key: const ValueKey<String>('propertyBudget'),");
  });

  it("CONTROL: a pin on a code line is not met by a comment, nor by a longer word: the helper reads only what the Dart runs", () => {
    const dart = "/// «مشاهدتان» in a sentence\n  if (count == 2) return 'مشاهدتين';\n  if (value == 0) return 'الدور الأرضي';\n";
    expect(codeLines(dart)).toEqual(["if (count == 2) return 'مشاهدتين';", "if (value == 0) return 'الدور الأرضي';"]);
    expect(codeLines(dart)).not.toContain("if (count == 2) return 'مشاهدتان';");
    expect(codeLines(dart)).not.toContain("if (value == 0) return 'الأرضي';");
  });
});

describe("every question the form asks is a row of «المواصفات»: every type, every offer it takes", () => {
  it("CONTROL: the catalogue is the whole one — 45+ types, and a type per group", () => {
    expect(PROPERTY_TYPES.length).toBeGreaterThanOrEqual(45);
    expect(new Set(PROPERTY_TYPES.map((t) => t.group)).size).toBeGreaterThanOrEqual(4);
  });

  it("each answered question has its row, in words, after the area, in the catalogue's order — and nothing else but a licence's number is held back", () => {
    let checked = 0;
    for (const spec of PROPERTY_TYPES) {
      for (const offer of spec.offerTypes) {
        const why = `${spec.key} under ${offer}`;
        const answers = answerAll(spec, offer);
        const facts = propertyFacts(ad(spec.key, offer, { specs: answers }));
        const asked = askedFields(spec, offer, answers);
        const expectedKeys = [
          ...(TYPE_AREA[spec.key] ? ["area"] : []),
          ...asked
            .filter((f) => !(Object.hasOwn(LICENCE_SPEC_BADGES, f.key) && licenceNumberGiven(answers[f.key])))
            .map((f) => f.key),
        ];
        expect(facts.map((f) => f.key), why).toEqual(expectedKeys);
        for (const fact of facts) {
          if (fact.key === "area") {
            const q = groupOf(offer) === "wanted" ? WANTED_AREA : TYPE_AREA[spec.key]!;
            expect([fact.label, fact.value], why).toEqual([q.label, "180 م²"]);
            continue;
          }
          const f = asked.find((q) => q.key === fact.key)!;
          expect([fact.label, fact.value], why).toEqual([f.label, wordsOf(f, answers[f.key])]);
          checked++;
        }
      }
    }
    expect(checked, "CONTROL: the walk did walk").toBeGreaterThan(1500);
  });

  it("a moderator reads a licence's number in the table; nobody else does", () => {
    const spec = typeOf("villa");
    const answers = answerAll(spec, "sale");
    expect(answers.buildingPermit).toBe("ر-98765");
    const advert = ad("villa", "sale", { specs: answers });
    expect(propertyFacts(advert).some((f) => f.key === "buildingPermit")).toBe(false);
    expect(propertyFacts(advert, { licenceNumbers: true }).filter((f) => f.key === "buildingPermit").map((f) => f.value)).toEqual(["ر-98765"]);
  });

  it("the area is the type's own question: «مساحة الشقة», «مساحة الأرض»; «المساحة المطلوبة تقريبًا» when wanted; none for a bed, a bay, a board — whatever an old advert holds", () => {
    const areaLabel = (type: string, offer: string) => propertyFacts(ad(type, offer)).find((x) => x.key === "area")?.label;
    expect(areaLabel("apartment", "sale")).toBe("مساحة الشقة");
    expect(areaLabel("villa", "sale")).toBe("مساحة الأرض");
    expect(areaLabel("apartment", "wantedBuy")).toBe("المساحة المطلوبة تقريبًا");
    expect(areaLabel("bedSpace", "monthlyRent")).toBeUndefined();
    expect(areaLabel("parking", "sale")).toBeUndefined();
    expect(areaLabel("adSpace", "sale")).toBeUndefined();
    expect(propertyFacts(ad("apartment", "sale", { area: 0 }))).toEqual([]);
    expect(propertyFacts(ad("apartment", "sale", { area: null }))).toEqual([]);
  });

  it("a type this build does not know is asked the plain «المساحة» and no questions; an older advert's national address is a row of its own", () => {
    expect(areaQuestionOf(ad("someNewType", "sale"))).toEqual({ label: "المساحة", hint: "" });
    expect(propertyFacts(ad("someNewType", "sale", { specs: { rooms: 3 } }))).toEqual([{ key: "area", label: "المساحة", value: "180 م²" }]);
    expect(propertyFacts(ad("villa", "sale", { area: 0, nationalAddress: " RRRD2929 " })))
      .toEqual([{ key: "nationalAddress", label: "العنوان الوطني", value: "RRRD2929" }]);
    expect(propertyFacts(ad("villa", "sale", { area: 0, nationalAddress: "  " }))).toEqual([]);
  });

  it("an answer kept from an offer the advert no longer has, or under a «نعم» since turned «لا», is not drawn", () => {
    const keys = (offer: string, specs: Record<string, unknown>) => propertyFacts(ad("villa", offer, { specs })).map((f) => f.key);
    expect(keys("sale", { allowedOccupants: "عوائل", rooms: 4 })).toEqual(["area", "rooms"]);
    expect(keys("sale", { pool: false, heatedPool: true, rooms: 4 })).toEqual(["area", "rooms"]);
    expect(keys("sale", { pool: true, heatedPool: true })).toEqual(["area", "pool", "heatedPool"]);
  });
});
