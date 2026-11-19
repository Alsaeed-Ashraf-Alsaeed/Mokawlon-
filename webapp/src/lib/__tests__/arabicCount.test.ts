// منصة مقاولون — a count in Arabic as the app says it (arabic_relative_time.dart's arabicCounted, profile_rating_card.dart's
// ratingsCounted): one and two by their own words, 3–10 the plural, 11 up the accusative singular, and past a hundred the last two
// digits decide («100 عرض», «103 تقييمات», «112 تقييمًا»; the app's d34c6c5e, 15 Nov 2026). Expectations are written out; the Dart is
// read only to hold the words to it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARABIC_DAY_FORMS, ARABIC_HOUR_FORMS, ARABIC_OFFER_FORMS, arabicCount, ratingCountInBrackets, ratingsCounted, withoutTanween,
} from "@/lib/arabicCount";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

describe("ratingsCounted, the app's", () => {
  it("one, two, two after a preposition, the plural, the accusative, and past a hundred the last two digits", () => {
    expect(ratingsCounted(1)).toBe("تقييم واحد");
    expect(ratingsCounted(2)).toBe("تقييمان");
    expect(ratingsCounted(2, { afterPreposition: true })).toBe("تقييمين");
    expect(ratingsCounted(7)).toBe("7 تقييمات");
    expect(ratingsCounted(10)).toBe("10 تقييمات");
    expect(ratingsCounted(11)).toBe("11 تقييمًا");
    expect(ratingsCounted(12)).toBe("12 تقييمًا");
    expect(ratingsCounted(99)).toBe("99 تقييمًا");
    expect(ratingsCounted(100)).toBe("100 تقييم");
    expect(ratingsCounted(101)).toBe("101 تقييم");
    expect(ratingsCounted(102)).toBe("102 تقييم");
    expect(ratingsCounted(103)).toBe("103 تقييمات");
    expect(ratingsCounted(112)).toBe("112 تقييمًا");
    expect(ratingsCounted(200)).toBe("200 تقييم");
    expect(ratingsCounted(0)).toBe("0 تقييم");
    expect(ratingCountInBrackets(3)).toBe("(3 تقييمات)");
  });

  it("held to the Dart", () => {
    const card = dart("ui/widgets/profile/profile_rating_card.dart");
    for (const bit of [
      "if (n == 1) return 'تقييم واحد';",
      "if (n == 2) return afterPreposition ? 'تقييمين' : 'تقييمان';",
      "final int tail = n % 100;",
      "if (tail >= 3 && tail <= 10) return '$n تقييمات';",
      "if (tail >= 11) return '$n تقييمًا';",
      "return '$n تقييم';",
      "String kPublisherRatingCount(int n) => '(${ratingsCounted(n)})';",
    ]) expect(card).toContain(bit);
  });
});

describe("arabicCount, the app's arabicCounted", () => {
  it("below a hundred as before, a word with tanween and one without", () => {
    expect(arabicCount(1, ARABIC_DAY_FORMS)).toBe("يوم");
    expect(arabicCount(2, ARABIC_DAY_FORMS)).toBe("يومين");
    expect(arabicCount(5, ARABIC_DAY_FORMS)).toBe("5 أيام");
    expect(arabicCount(15, ARABIC_DAY_FORMS)).toBe("15 يومًا");
    expect(arabicCount(23, ARABIC_HOUR_FORMS)).toBe("23 ساعة");
  });

  it("past a hundred: «100 عرض», never «100 عرضًا»; «105 عروض»; «150 عرضًا»", () => {
    expect(arabicCount(100, ARABIC_OFFER_FORMS)).toBe("100 عرض");
    expect(arabicCount(105, ARABIC_OFFER_FORMS)).toBe("105 عروض");
    expect(arabicCount(150, ARABIC_OFFER_FORMS)).toBe("150 عرضًا");
    expect(arabicCount(1000, ARABIC_DAY_FORMS)).toBe("1000 يوم");
    expect(arabicCount(200, ARABIC_HOUR_FORMS)).toBe("200 ساعة");
  });

  it("the tanween goes in both spellings and only the tanween; a word with none stays whole", () => {
    expect(withoutTanween("تقييمًا")).toBe("تقييم");
    expect(withoutTanween("تقييماً")).toBe("تقييم");
    expect(withoutTanween("خطأً")).toBe("خطأ");
    expect(withoutTanween("دقيقة")).toBe("دقيقة");
  });

  it("equal to ratingsCounted from 0 to 1200, as the app's test holds the two together", () => {
    const forms = { one: "تقييم واحد", two: "تقييمان", few: "تقييمات", many: "تقييمًا" };
    for (let n = 0; n <= 1200; n++) expect(arabicCount(n, forms)).toBe(ratingsCounted(n));
  });

  it("the rule is the Dart's", () => {
    const counted = dart("ui/widgets/notifications/arabic_relative_time.dart");
    for (const bit of [
      "final int tail = count % 100;",
      "if (tail >= 3 && tail <= 10) return '$count ${forms[2]}';",
      "if (tail >= 11) return '$count ${forms[3]}';",
      "return '$count ${_withoutTanween(forms[3])}';",
    ]) expect(counted).toContain(bit);
  });
});
