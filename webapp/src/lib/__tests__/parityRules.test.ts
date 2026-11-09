// منصة مقاولون — P1: the app's form rules on the site's forms (the parity sweep of 9 Nov), each pinned to the app's
// value and sentence; the app's file is named beside each.
import { describe, expect, it } from "vitest";
import {
  ABOUT_ME_MAX,
  PROFILE_NAME_MAX,
  PROFILE_RULE_COPY,
  PROFILE_TRADES_MAX,
  aboutError,
  profileRuleError,
  rateError,
  rateTyped,
  tradesOverCap,
  wordCount,
} from "@/lib/models/profileRules";
import { parseSpecNumber, shownNumber, specTyped } from "@/components/catalogue/SpecInput";
import { licenceDayBounds, propertyTextRefusal } from "@/lib/models/property";
import { listingTextRefusal } from "@/lib/models/listing";
import { adTextRefusal } from "@/lib/models/sponsoredAd";
import { MAX_OFFER_MESSAGE } from "@/lib/models/application";
import { BLOCKED } from "@/lib/moderation/contentFilter";

const blockedWord = [...BLOCKED][0];

describe("the profile's rules (profile_sheets.dart, profile_sub_pages.dart)", () => {
  it("names the app's limits", () => {
    expect(PROFILE_NAME_MAX).toBe(60);
    expect(ABOUT_ME_MAX).toBe(600);
    expect(PROFILE_TRADES_MAX).toBe(10);
  });

  it("counts words as a reader does, a newline included", () => {
    expect(wordCount("  واحد\nاثنان\t ثلاثة  ")).toBe(3);
    expect(wordCount("")).toBe(0);
  });

  it("refuses an empty about, one past 40 words, and a filtered one, in that order", () => {
    expect(aboutError("   ")).toBe(PROFILE_RULE_COPY.aboutEmpty);
    expect(aboutError(Array(41).fill("كلمة").join(" "))).toBe(PROFILE_RULE_COPY.aboutWords);
    expect(aboutError(Array(40).fill("كلمة").join(" "))).toBeNull();
    expect(aboutError(`مقاول ${blockedWord}`)).not.toBeNull();
  });

  it("asks the rate to be a number above zero, as `_priceError` says it", () => {
    expect(rateError("")).toBe("الحقل مطلوب");
    expect(rateError(".")).toBe("أدخل رقماً صحيحاً");
    expect(rateError("1.2.3")).toBe("أدخل رقماً صحيحاً");
    expect(rateError("0")).toBe("يجب أن يكون الرقم أكبر من صفر");
    expect(rateError("150")).toBeNull();
    expect(rateError("150.5")).toBeNull();
  });

  it("keeps digits and the point of a typed rate, nine at most", () => {
    expect(rateTyped("150 ريال")).toBe("150");
    expect(rateTyped("1234567890")).toBe("123456789");
    expect(rateTyped("12.5")).toBe("12.5");
  });

  it("asks a rule of a field only when the save changes it", () => {
    const before = { name: "مؤسسة البناء", aboutMe: "", hourlyRate: "150 ريال" };
    // A legacy free-text rate and an empty about, both left as they were: the save is taken.
    expect(profileRuleError(before, before, true)).toBeNull();
    expect(profileRuleError({ ...before, hourlyRate: "abc" }, before, true)).toBe("أدخل رقماً صحيحاً");
    expect(profileRuleError({ ...before, hourlyRate: "" }, before, true)).toBe("الحقل مطلوب");
    expect(profileRuleError({ ...before, aboutMe: "x" }, { ...before, aboutMe: "y" }, true)).toBeNull();
    expect(profileRuleError({ ...before, aboutMe: "" }, { ...before, aboutMe: "نبذة" }, true)).toBe(
      PROFILE_RULE_COPY.aboutEmpty,
    );
    expect(profileRuleError({ ...before, name: `اسم ${blockedWord}` }, before, false)).not.toBeNull();
    // A customer is asked neither the about nor the rate: the app offers them to a contractor only.
    expect(profileRuleError({ ...before, hourlyRate: "abc" }, before, false)).toBeNull();
  });

  it("caps the trades at ten, each counted once", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    expect(tradesOverCap(ten)).toBe(false);
    expect(tradesOverCap([...ten, "t0 "])).toBe(false);
    expect(tradesOverCap([...ten, "t10"])).toBe(true);
  });
});

describe("a typed catalogue number (spec_field_input.dart)", () => {
  it("reads a whole-number field as `int.tryParse` does", () => {
    expect(parseSpecNumber("integer", "3")).toBe(3);
    expect(parseSpecNumber("integer", "٣")).toBe(3);
    expect(parseSpecNumber("integer", "2.5")).toBeNull();
    expect(parseSpecNumber("integer", "")).toBeNull();
  });

  it("reads a decimal field as `num.tryParse` does", () => {
    expect(parseSpecNumber("decimal", "2.5")).toBe(2.5);
    expect(parseSpecNumber("decimal", "2.")).toBe(2);
    expect(parseSpecNumber("decimal", "1.2.3")).toBeNull();
  });

  it("keeps digits only in a whole-number field, and the point in a decimal one", () => {
    expect(specTyped("integer", "2.5")).toBe("25");
    expect(specTyped("decimal", "2.5x")).toBe("2.5");
  });

  it("shows what was typed while it reads as the held value, so «2.» can become «2.5»", () => {
    expect(shownNumber("decimal", "2.", 2)).toBe("2.");
    expect(shownNumber("decimal", "3", undefined)).toBe("");
    expect(shownNumber("integer", "", 4)).toBe("4");
  });
});

describe("the licence's expiry (property_form_page.dart's date picker)", () => {
  it("runs from today to 366 × 3 days ahead", () => {
    const now = new Date(2026, 10, 9, 15, 0, 0);
    expect(licenceDayBounds(now)).toEqual({ min: "2026-11-09", max: "2029-11-11" });
  });
});

describe("the offer's message (quote_form.dart)", () => {
  it("takes 500, as the app's form does", () => {
    expect(MAX_OFFER_MESSAGE).toBe(500);
  });
});

describe("each advert's content gate covers the app's fields, each on its own", () => {
  const clean = "نص نظيف";
  const dirty = `نص ${blockedWord}`;
  it("a property: title, description, district, rights notes (property_form_page.dart)", () => {
    const base = { title: clean, description: clean, district: clean, rightsNotes: clean };
    expect(propertyTextRefusal(base)).toBeNull();
    for (const k of Object.keys(base) as (keyof typeof base)[]) {
      expect(propertyTextRefusal({ ...base, [k]: dirty }), k).not.toBeNull();
    }
  });
  it("a listing: title, description, brand, model, district (listing_form_page.dart)", () => {
    const base = { title: clean, description: clean, brand: clean, model: clean, district: clean };
    expect(listingTextRefusal(base)).toBeNull();
    for (const k of Object.keys(base) as (keyof typeof base)[]) {
      expect(listingTextRefusal({ ...base, [k]: dirty }), k).not.toBeNull();
    }
  });
  it("a sponsored ad: title, details, price (sponsored_ad_form_page.dart)", () => {
    const base = { title: clean, details: clean, price: clean };
    expect(adTextRefusal(base)).toBeNull();
    for (const k of Object.keys(base) as (keyof typeof base)[]) {
      expect(adTextRefusal({ ...base, [k]: dirty }), k).not.toBeNull();
    }
  });
});
