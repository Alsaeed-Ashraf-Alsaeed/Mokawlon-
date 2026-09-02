import { test, expect } from "vitest";
import { asBool, asNum, asString, asNonEmptyString, asStringList } from "@/lib/models/parse";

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

import { allowsType, channelFor, type NotificationChannel } from "@/lib/prefs";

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
  expect(channelFor("system")).toBe("myWork");
  expect(channelFor("matchingProject")).toBe("matchingProjects");
  // An unknown type stays visible rather than being swallowed.
  expect(channelFor("somethingAddedLater")).toBe("myWork");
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
