// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BLOCKED,
  normalizeArabic,
  rejectionReason,
  rejectionReasonForAll,
} from "@/lib/moderation/contentFilter";

/**
 * The site's Guideline 1.2 filter, and the promise that it refuses exactly what
 * the phone refuses.
 *
 * The drift half reads the Dart's word list off disk. Two lists that diverge
 * are one product with two standards — the same account posting the same text
 * accepted in a browser and refused on a phone.
 */
describe("what it refuses", () => {
  it("refuses obscenity in both languages", () => {
    expect(rejectionReason("نيك")).not.toBeNull();
    expect(rejectionReason("this is shit")).not.toBeNull();
    expect(rejectionReason("ترميم fuck حمام")).not.toBeNull();
  });

  it("sees through the definite article, which is how Arabic writes it", () => {
    // Comparing the bare token let every blocked word through simply by being
    // written with «ال» — which is how it is normally written.
    expect(rejectionReason("القحبه")).not.toBeNull();
    expect(rejectionReason("والقحبه")).not.toBeNull();
    expect(rejectionReason("بالقحبه")).not.toBeNull();
  });

  it("sees through harakat, hamza carriers and tatweel", () => {
    expect(rejectionReason("نِيك")).not.toBeNull();
    expect(rejectionReason("قحبة")).not.toBeNull();
    expect(rejectionReason("نــيك")).not.toBeNull();
  });

  it("sees through letter-for-digit substitution", () => {
    expect(rejectionReason("sh1t")).not.toBeNull();
    expect(rejectionReason("$hit")).not.toBeNull();
    expect(rejectionReason("FUCK")).not.toBeNull();
  });
});

describe("THE ONE THAT MATTERS: what it must let through", () => {
  it("real construction vocabulary posts", () => {
    // A filter that rejects honest posts is one users route around, and every
    // one of these is a word a real request needs.
    for (const text of [
      "تأجير كسارة للمشروع",
      "الكسارة تحتاج صيانة",
      "assessment of the classroom passage",
      "مطلوب مقاول عام لبناء فيلا",
      "تركيب مكيفات سبليت",
      "أعمال حفر وأساسات",
      "نقل عفش من الرياض إلى جدة",
      "الأمريكنيك",
    ]) {
      expect(rejectionReason(text), text).toBeNull();
    }
  });

  it("empty and blank text is not a violation", () => {
    expect(rejectionReason("")).toBeNull();
    expect(rejectionReason("   ")).toBeNull();
    expect(rejectionReason(null)).toBeNull();
    expect(rejectionReason(undefined)).toBeNull();
  });

  it("the message never quotes the word back", () => {
    // Putting the slur in a toast is the thing being prevented.
    const reason = rejectionReason("نيك")!;
    expect(reason).not.toContain("نيك");
  });
});

describe("rejectionReasonForAll", () => {
  it("returns the first problem, and null when every field is clean", () => {
    expect(rejectionReasonForAll(["ترميم حمام", "الرياض"])).toBeNull();
    expect(rejectionReasonForAll(["ترميم حمام", "shit", "الرياض"])).not.toBeNull();
    expect(rejectionReasonForAll([null, undefined, ""])).toBeNull();
  });
});

describe("normalizeArabic", () => {
  it("folds the variants typed input actually varies in", () => {
    expect(normalizeArabic("أحمد")).toBe("احمد");
    expect(normalizeArabic("إسمنت")).toBe("اسمنت");
    expect(normalizeArabic("قحبة")).toBe("قحبه");
    expect(normalizeArabic("مصطفى")).toBe("مصطفي");
    expect(normalizeArabic("كهربائي")).toBe("كهربايي");
    expect(normalizeArabic("مُحَمَّد")).toBe("محمد");
    expect(normalizeArabic("الريـــاض")).toBe("الرياض");
  });
});

describe("drift against the Dart filter", () => {
  const dart = readFileSync(
    join(process.cwd(), "../mobile-app/lib/logic/moderation/content_filter.dart"),
    "utf8",
  );

  it("the blocked lists match exactly, in both halves", () => {
    // The Arabic half is written folded-on-load in both files, so both sides
    // are compared after folding.
    const arabic = dart
      .slice(dart.indexOf("..._fold(<String>["), dart.indexOf("]),"))
      .match(/'([^']+)'/g)!
      .map((q) => q.slice(1, -1))
      .map((w) => normalizeArabic(w.toLowerCase()));

    const latinBlock = dart.slice(
      dart.indexOf("// English profanity and slurs."),
      dart.indexOf("};", dart.indexOf("// English profanity and slurs.")),
    );
    const latin = latinBlock.match(/'([a-z]+)'/g)!.map((q) => q.slice(1, -1));

    const fromDart = new Set([...arabic, ...latin]);
    expect([...fromDart].sort()).toEqual([...BLOCKED].sort());
  });

  it("the proclitic list matches", () => {
    // Missing one lets every blocked word through behind that particle.
    const fromDart = dart
      .slice(dart.indexOf("_proclitics = <String>["))
      .match(/'([^']+)'/g)!
      .slice(0, 11)
      .map((q) => q.slice(1, -1));
    expect(fromDart).toEqual(
      ["وال", "فال", "بال", "كال", "لل", "ال", "و", "ف", "ب", "ل", "ك"],
    );
  });
});
