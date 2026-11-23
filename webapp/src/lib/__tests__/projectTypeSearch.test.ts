// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_TYPES, offeredTypesInFamily, typesInFamily } from "@/lib/generated/projectSchema";
import {
  TYPE_SEARCH_CLITICS,
  TYPE_SEARCH_FILLER,
  foldForTypeSearch,
  searchProjectTypes,
} from "@/lib/models/projectTypeSearch";

/**
 * «ابحث عن الخدمة», held to the app's: its lists word for word from project_type_search.dart, and its cases copied from
 * mobile-app/test/project_services_test.dart («a service is found…», «the words customers type…», «words that name no
 * service…», «the first question's choices…», «a retired type…»).
 */
const DART = readFileSync(join(__dirname, "../../../../mobile-app/lib/data/projects/project_type_search.dart"), "utf8");
const keys = (q: string) => searchProjectTypes(q).map((t) => t.key);
const first = (q: string) => searchProjectTypes(q)[0]?.key;

describe("the search's own lists are the app's", () => {
  it("the filler words and the clitics, in the Dart's order", () => {
    const list = (name: string) => {
      const m = new RegExp(`const List<String> ${name} = <String>\\[([^\\]]*)\\];`).exec(DART);
      if (!m) throw new Error(`${name} moved`);
      return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
    };
    expect([...TYPE_SEARCH_FILLER]).toEqual(list("_fillerWords"));
    expect([...TYPE_SEARCH_CLITICS]).toEqual(list("_clitics"));
    expect(DART).toContain("if (w.length >= 5 && w.startsWith('ال')) {");
    expect(DART).toContain("final int s = how * texts.length + where;");
  });
});

describe("a service is found by the words a customer types (project_services_test.dart)", () => {
  it("best match first", () => {
    expect(first("سباك")).toBe("plumbing");
    expect(first("مكيف")).toBe("hvac");
    expect(first("كهرباء")).toBe("electrical");
    expect(first("دهان")).toBe("painting");
    expect(first("تعليق شاشة")).toBe("satelliteTv");
    expect(first("غسالة")).toBe("appliances");
    expect(keys("سخان")).toContain("waterHeater");
    expect(searchProjectTypes("  ")).toEqual([]);
    expect(searchProjectTypes("زززززز")).toEqual([]);
  });

  it("the words customers type that found nothing, or the wrong service, on the first day", () => {
    const firstFor: Record<string, string> = {
      "صباغ": "painting",
      "مبلط": "tiling",
      "ونش": "equipmentRental",
      "بلدوزر": "equipmentRental",
      "غسيل سجاد": "cleaning",
      "باب كراج": "automaticDoors",
      "فتح باب": "carpentry",
      "تركيب غرفة نوم": "furnitureAssembly",
      "رش مبيد": "pestControl",
      "بق الفراش": "pestControl",
      "بلك": "materialsSupply",
      "حديد تسليح": "materialsSupply",
      "حاوية": "wasteRemoval",
      "بردورات": "externalWorks",
      "فلة": "structure",
      "طبلون": "electrical",
      "قاطع": "electrical",
      "كرسي افرنجي": "plumbing",
      "تهريب مياه": "leakDetection",
      "برجولة": "steelStructure",
      "عمال": "labourHire",
      "ري": "gardenCare",
      "مخطط": "designSupervision",
      "تمديد سباكة": "plumbing",
      "تبديل الخلاط": "plumbing",
    };
    for (const [q, key] of Object.entries(firstFor)) expect(first(q), `«${q}»`).toBe(key);
  });

  it("words that name no service are dropped while another is left, and searched alone", () => {
    expect(first("فني ستلايت")).toBe("satelliteTv");
    expect(first("فني كاميرات")).toBe("cctv");
    expect(first("أبغى سباك")).toBe("plumbing");
    expect(first("معلم بناء")).toBe("structure");
    // Alone, the word is what was typed: «فني» is general maintenance's own keyword.
    expect(keys("فني")).toContain("maintenance");
  });

  it("the first question's choices are searched: what a service covers, in the customer's words", () => {
    const onlyAChoice: Record<string, string> = {
      "جندولة": "scaffoldingRental",
      "صهريج": "equipmentRental",
      "دريسنج": "kitchenCloset",
      "ثعابين": "pestControl",
      "تكريب": "gardenCare",
    };
    for (const [word, key] of Object.entries(onlyAChoice)) {
      const t = PROJECT_TYPES[key];
      const elsewhere = foldForTypeSearch([t.label, ...t.keywords, t.hint, ...t.trades].join(" "));
      expect(elsewhere, `«${word}» is not only a choice of ${key}`).not.toContain(foldForTypeSearch(word));
      expect((t.fields[0].options ?? []).join(" "), key).toContain(word);
      expect(first(word), `«${word}»`).toBe(key);
    }
  });

  it("a retired type still reads, and is never offered nor found", () => {
    const old = PROJECT_TYPES.cleaningPest;
    expect(old.offered).toBe(false);
    expect(offeredTypesInFamily(old.family)).not.toContain(old);
    expect(typesInFamily(old.family)).toContain(old);
    expect(keys("مكافحة حشرات")).not.toContain("cleaningPest");
  });

  it("HOW a word appears outranks WHERE: a whole word in a hint before the start of a word in a label", () => {
    // «أرض» is a whole word only in site work's hint («… وتسوية أرض قبل البناء»: how 0, where 2), and in flooring only the
    // start of «أرضيات», in its label and its keywords (how 1, where 0): 0*3+2 = 2 beats 1*3+0 = 3. Read off the
    // catalogue by hand, not derived from the search.
    expect(PROJECT_TYPES.sitework.hint).toContain("تسوية أرض قبل");
    expect(PROJECT_TYPES.sitework.label + PROJECT_TYPES.sitework.keywords.join(" ")).not.toContain("أرض");
    expect(PROJECT_TYPES.flooring.label).toContain("أرضيات");
    expect(keys("أرض")).toContain("flooring");
    expect(keys("أرض").indexOf("sitework")).toBeLessThan(keys("أرض").indexOf("flooring"));
  });

  it("a better match comes first wherever it sits in the catalogue", () => {
    const order = Object.keys(PROJECT_TYPES);
    // «عمال» is labour hire's whole word and only inside «أعمال» in site work, which the catalogue lists first.
    expect(order.indexOf("labourHire")).toBeGreaterThan(order.indexOf("sitework"));
    expect(keys("عمال").indexOf("labourHire")).toBeLessThan(keys("عمال").indexOf("sitework"));
  });
});
