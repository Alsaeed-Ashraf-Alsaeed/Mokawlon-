// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, it, test, expect } from "vitest";
import { asBool, asNum, asString, asNonEmptyString, asStringList } from "@/lib/models/parse";
import { goodFromJson, goodPriceLabel, type GoodModel } from "@/lib/models/good";
import { keepDigits, toLatinDigits } from "@/lib/digits";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * These pin the parsers to `json_parsing.dart`. A field the app reads as
 * `false` and the website reads as `true` is not a rendering difference — for
 * `isAvailable` it is a contractor who looks open for work on one and closed on
 * the other.
 */
test("asBool matches the Dart for every encoding in production", () => {
  expect(asBool(true)).toBe(true);
  expect(asBool(false)).toBe(false);
  // Numbers: anything non-zero is true, so `isAvailable: 0` means NOT available.
  expect(asBool(0)).toBe(false);
  expect(asBool(1)).toBe(true);
  expect(asBool(-1)).toBe(true);
  // Strings are trimmed and lowercased before comparison.
  expect(asBool("true")).toBe(true);
  expect(asBool("True")).toBe(true);
  expect(asBool(" false ")).toBe(false);
  // Anything else falls back, and the fallback is honoured.
  expect(asBool(undefined)).toBe(false);
  expect(asBool(undefined, true)).toBe(true);
  expect(asBool("nonsense", true)).toBe(true);
  // NaN is corrupt, not "non-zero therefore true".
  expect(asBool(NaN, true)).toBe(true);
});

test("asString stringifies numbers and booleans, drops non-finite", () => {
  expect(asString("x")).toBe("x");
  expect(asString(5)).toBe("5");
  expect(asString(true)).toBe("true");
  expect(asString(NaN)).toBe("");
  expect(asString(Infinity, "fb")).toBe("fb");
  expect(asString(null, "fb")).toBe("fb");
  expect(asNonEmptyString("", "fb")).toBe("fb");
  expect(asNonEmptyString("v", "fb")).toBe("v");
});

test("asNum accepts numeric strings and booleans, rejects corrupt values", () => {
  expect(asNum(3)).toBe(3);
  expect(asNum("3")).toBe(3);
  expect(asNum(" 3.5 ")).toBe(3.5);
  expect(asNum(true)).toBe(1);
  expect(asNum(false)).toBe(0);
  expect(asNum("abc", 7)).toBe(7);
  expect(asNum("", 7)).toBe(7);
  expect(asNum(NaN, 7)).toBe(7);
  expect(asNum(Infinity, 7)).toBe(7);
});

test("asStringList keeps only non-empty strings", () => {
  expect(asStringList(["a", "", "  ", "b", 3, null])).toEqual(["a", "b", "3"]);
  expect(asStringList(null)).toEqual([]);
});

/* ------------------------------------------------------- notification routing */

import {
  CHANNEL_OF,
  allowsType,
  channelFor,
  type NotificationChannel,
} from "@/lib/prefs";

/**
 * `channelFor` is total by construction in the Dart — every wire type maps
 * somewhere, so a type added later cannot silently become unmutable *or*
 * unroutable. These pin the mapping, including the one the app's own comment
 * records as having been broken: while `serviceRequested` still carried
 * matching projects, `matchingProjects` was reachable from no type at all and
 * the first switch on the settings screen was wired to nothing.
 */
test("every wire type routes to the channel the app routes it to", () => {
  expect(channelFor("newMessage")).toBe("messages");
  expect(channelFor("newRating")).toBe("reputationAndLeads");
  expect(channelFor("newComment")).toBe("reputationAndLeads");
  expect(channelFor("goodInterest")).toBe("reputationAndLeads");
  expect(channelFor("contactRequest")).toBe("reputationAndLeads");
  expect(channelFor("applicationUpdate")).toBe("myWork");
  expect(channelFor("requestUpdate")).toBe("myWork");
  expect(channelFor("serviceRequested")).toBe("myWork");
  expect(channelFor("sponsoredAdUpdate")).toBe("myWork");
  expect(channelFor("propertyUpdate")).toBe("myWork");
  expect(channelFor("listingUpdate")).toBe("myWork");
  expect(channelFor("system")).toBe("myWork");
  expect(channelFor("matchingProject")).toBe("matchingProjects");
  // An unknown type stays visible rather than being swallowed.
  expect(channelFor("somethingAddedLater")).toBe("myWork");
});

test("the channel map is total against the allowlist in firestore.rules", () => {
  // The map's own doc says "total by construction", and it had stopped being
  // true: `propertyUpdate` and `listingUpdate` were both absent and got the
  // right channel only from the `?? "myWork"` fallback. Nothing failed, which
  // is the problem — an accident and a decision look identical from outside.
  //
  // Read off the rules rather than restated here, so a type added to the
  // allowlist and forgotten here breaks this instead of routing by luck.
  const rules = readFileSync(
    join(process.cwd(), "..", "firestore.rules"),
    "utf8",
  );
  const anchor = rules.indexOf("request.resource.data.type in [");
  expect(anchor, "the type allowlist moved in firestore.rules").toBeGreaterThan(0);
  const block = rules.slice(anchor);
  const list = block.slice(block.indexOf("["), block.indexOf("]") + 1);
  const types = [...list.matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);

  expect(types.length).toBeGreaterThan(10);
  expect(types).toContain("listingUpdate");
  for (const type of types) {
    expect(CHANNEL_OF, type).toHaveProperty(type);
  }
});

test("messages can never be filtered out, whatever is muted", () => {
  const all = new Set<NotificationChannel>([
    "matchingProjects",
    "myWork",
    "reputationAndLeads",
    "messages",
  ]);
  // A direct message is a person waiting for an answer; muting it is refused
  // at the switch and again here.
  expect(allowsType("newMessage", all)).toBe(true);
  expect(allowsType("matchingProject", all)).toBe(false);
  expect(allowsType("applicationUpdate", all)).toBe(false);
  expect(allowsType("applicationUpdate", new Set())).toBe(true);
});

describe("goodPriceLabel", () => {
  const g = (price: string): GoodModel =>
    goodFromJson({ price }, { id: "d", sellerPhone: "+966500000000" });

  it("appends the unit to a bare number, which otherwise renders unitless", () => {
    expect(goodPriceLabel(g("120"))).toBe("120 ريال");
    expect(goodPriceLabel(g("٥٠٠٠"))).toBe("٥٠٠٠ ريال");
    expect(goodPriceLabel(g("5.000.000"))).toBe("5.000.000 ريال");
  });

  it("leaves the seller's own wording alone", () => {
    expect(goodPriceLabel(g("٥٠٠٠ ريال"))).toBe("٥٠٠٠ ريال");
    expect(goodPriceLabel(g("قابل للتفاوض"))).toBe("قابل للتفاوض");
    expect(goodPriceLabel(g("من ٥٠٠ إلى ١٠٠٠"))).toBe("من ٥٠٠ إلى ١٠٠٠");
    expect(goodPriceLabel(g("120 SAR"))).toBe("120 SAR");
  });

  it("does not invent a unit for something that is not a price", () => {
    expect(goodPriceLabel(g("1.2.3"))).toBe("1.2.3");
    expect(goodPriceLabel(g("0"))).toBe("0");
    expect(goodPriceLabel(g("  "))).toBe("");
  });
});

describe("keepDigits", () => {
  it("accepts Arabic-Indic digits, which \\d silently deleted", () => {
    // The exact failure reported from the live site: a WhatsApp code typed on
    // an Arabic-numeral keyboard produced an empty field.
    expect("٦٥٤٣٢١".replace(/\D/g, "")).toBe(""); // the old behaviour
    expect(keepDigits("٦٥٤٣٢١")).toBe("654321");
  });

  it("accepts Persian/Urdu digits too", () => {
    expect(keepDigits("۰۹۸۷۶۵")).toBe("098765");
  });

  it("still strips everything that is not a digit", () => {
    expect(keepDigits("+966 55 902-0008")).toBe("966559020008");
    expect(keepDigits("١٢ab٣٤")).toBe("1234");
    expect(keepDigits("")).toBe("");
  });

  it("leaves non-digit characters alone when only folding", () => {
    expect(toLatinDigits("الكود ٦٥٤٣٢١")).toBe("الكود 654321");
  });
});
