// منصة مقاولون — a project's trades follow its type, as the app's form has them (phone's batch B1, items 3 and 3';
// mobile-app/lib/data/projects/trades_follow_type.dart since c56ef692 and af95422d). The site's form seeded the trades
// only while the list was empty, so a type changed in the same form, or a restored draft, kept the earlier type's: the
// walk's steel hangar, filed after a maintenance job in the same form, went out to plumbers and electricians. Each
// type's trades are written out here as the app's test writes them, never read from the catalogue.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_TYPES } from "@/lib/generated/projectSchema";
import { tradesFromSaved, tradesOnTypeChange } from "@/lib/models/tradesFollowType";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");

const MAINTENANCE = ["صيانة و تشغيل", "سباك", "كهربائي", "فني تكييف", "كشف تسربات المياه"];
const STEEL = ["هناجر و مستودعات", "مظلات و سواتر", "ساندوتش بانل", "حدادة", "بيوت شعر و خيام"];
const t = (key: string) => PROJECT_TYPES[key];

describe("tradesOnTypeChange: the app's rule when the type changes", () => {
  it("the catalogue still files these types under the trades written here", () => {
    expect(t("maintenance").trades).toEqual(MAINTENANCE);
    expect(t("steelStructure").trades).toEqual(STEEL);
    expect(t("bathroom").trades).toEqual(["سباك", "مبلط", "عزل مائي و حراري"]);
  });

  it("THE WALK'S CASE: maintenance, then steel in the same form — the steel trades, none of maintenance's", () => {
    const first = tradesOnTypeChange({ current: [], from: undefined, to: t("maintenance"), max: 5 });
    expect(first).toEqual(MAINTENANCE);
    expect(tradesOnTypeChange({ current: first, from: t("maintenance"), to: t("steelStructure"), max: 5 })).toEqual(STEEL);
  });

  it("a trade added by hand stays across a type change, first; one the old type seeded goes", () => {
    expect(tradesOnTypeChange({ current: ["صيانة و تشغيل", "سباك", "دهان"], from: t("maintenance"), to: t("steelStructure"), max: 5 }))
      .toEqual(["دهان", "هناجر و مستودعات", "مظلات و سواتر", "ساندوتش بانل", "حدادة"]);
  });

  it("the cut at five takes suggestions, never the customer's own trades", () => {
    expect(tradesOnTypeChange({ current: ["دهان", "مبلط"], from: t("moving"), to: t("maintenance"), max: 5 }))
      .toEqual(["دهان", "مبلط", "صيانة و تشغيل", "سباك", "كهربائي"]);
  });

  it("a trade both types file under is kept once", () => {
    expect(tradesOnTypeChange({ current: MAINTENANCE, from: t("maintenance"), to: t("bathroom"), max: 5 }))
      .toEqual(["سباك", "مبلط", "عزل مائي و حراري"]);
  });

  it("a trade added by hand that the new type also files under is kept once, where the customer put it", () => {
    expect(tradesOnTypeChange({ current: ["مبلط"], from: undefined, to: t("bathroom"), max: 5 }))
      .toEqual(["مبلط", "سباك", "عزل مائي و حراري"]);
  });

  it("the first pick keeps what the form held and adds the type's", () => {
    expect(tradesOnTypeChange({ current: ["حدادة"], from: undefined, to: t("maintenance"), max: 5 }))
      .toEqual(["حدادة", "صيانة و تشغيل", "سباك", "كهربائي", "فني تكييف"]);
  });

  it("the same type picked again changes nothing; an empty list is seeded again", () => {
    expect(tradesOnTypeChange({ current: ["سباك", "دهان"], from: t("maintenance"), to: t("maintenance"), max: 5 }))
      .toEqual(["سباك", "دهان"]);
    expect(tradesOnTypeChange({ current: [], from: t("maintenance"), to: t("maintenance"), max: 5 })).toEqual(MAINTENANCE);
  });
});

describe("tradesFromSaved: a restored draft, or a project opened for editing", () => {
  it("a saved list that is exactly another type's seed is the old form's leftover: the type's trades (the walk's A15)", () => {
    expect(tradesFromSaved({ saved: MAINTENANCE, type: t("steelStructure"), max: 5 })).toEqual(STEEL);
    expect(tradesFromSaved({ saved: ["مبلط", "سباك", "عزل مائي و حراري"], type: t("steelStructure"), max: 5 })).toEqual(STEEL);
    expect(tradesFromSaved({ saved: [], type: t("steelStructure"), max: 5 })).toEqual(STEEL);
  });

  it("a list the customer chose comes back as saved — even one with none of the type's own trades", () => {
    expect(tradesFromSaved({ saved: ["حدادة", "دهان"], type: t("steelStructure"), max: 5 })).toEqual(["حدادة", "دهان"]);
    expect(tradesFromSaved({ saved: ["دهان"], type: t("steelStructure"), max: 5 })).toEqual(["دهان"]);
    expect(tradesFromSaved({ saved: ["سباك", "مبلط"], type: t("steelStructure"), max: 5 })).toEqual(["سباك", "مبلط"]);
    expect(tradesFromSaved({ saved: STEEL, type: t("steelStructure"), max: 5 })).toEqual(STEEL);
    // Its own seed in the customer's order stays in that order; another type's seed with one more trade is a choice.
    expect(tradesFromSaved({ saved: [...STEEL].reverse(), type: t("steelStructure"), max: 5 })).toEqual([...STEEL].reverse());
    expect(tradesFromSaved({ saved: ["سباك", "مبلط", "عزل مائي و حراري", "دهان"], type: t("steelStructure"), max: 5 }))
      .toEqual(["سباك", "مبلط", "عزل مائي و حراري", "دهان"]);
    expect(tradesFromSaved({ saved: MAINTENANCE, type: undefined, max: 5 })).toEqual(MAINTENANCE);
  });

  it("the cap holds on the way back", () => {
    expect(tradesFromSaved({ saved: ["دهان", "مبلط", "حدادة", "سباك", "كهربائي", "نجار"], type: t("steelStructure"), max: 5 }))
      .toEqual(["دهان", "مبلط", "حدادة", "سباك", "كهربائي"]);
    expect(tradesFromSaved({ saved: ["دهان", "مبلط", "حدادة", "سباك", "كهربائي", "نجار"], type: undefined, max: 5 }))
      .toEqual(["دهان", "مبلط", "حدادة", "سباك", "كهربائي"]);
  });

  it("is the app's rule: both functions, their tests' cases, in the app's files", () => {
    const dart = repo("mobile-app/lib/data/projects/trades_follow_type.dart");
    expect(dart).toContain("if (from?.key == to.key && current.isNotEmpty) return List<String>.of(current);");
    expect(dart).toContain("...current.where((String t) => !seededByOld.contains(t)), ...to.trades");
    expect(dart).toContain("held.length == other.trades.take(max).length && held.containsAll(other.trades.take(max))");
    expect(dart).toContain("if (saved.isEmpty || anotherTypesSeed) return type.trades.take(max).toList();");
    const test = repo("mobile-app/test/trades_follow_type_test.dart");
    expect(test).toContain("<String>['دهان', 'هناجر و مستودعات', 'مظلات و سواتر', 'ساندوتش بانل', 'حدادة']");
    expect(test).toContain("<String>['دهان', 'مبلط', 'صيانة و تشغيل', 'سباك', 'كهربائي']");
    expect(test).toContain("<String>['حدادة', 'صيانة و تشغيل', 'سباك', 'كهربائي', 'فني تكييف']");
  });
});

describe("the site's project form follows it, as the app's form does", () => {
  const form = read("components/me/RequestForm.tsx");
  const pick = form.slice(form.indexOf("function pickType("), form.indexOf("function toggleTrade("));

  it("a type picked: the trades go from the type it replaces to the new one's, through tradesOnTypeChange", () => {
    expect(pick).toMatch(/const from = spec;/);
    expect(pick).toMatch(/setServices\(\(current\) => tradesOnTypeChange\(\{ current, from, to: next, max: MAX_TRADES \}\)\)/);
    expect(form).not.toMatch(/current\.length > 0 \? current : next\.trades/);
    // The app's own call, the same arguments.
    expect(repo("mobile-app/lib/ui/pages/request_form_page.dart")).toMatch(
      /_services = tradesOnTypeChange\(\s*current: _services,\s*from: kProjectTypes\[_typeKey\],\s*to: spec,/);
  });

  it("«—» once a type is chosen keeps the type: nothing is applied for a key the catalogue does not hold", () => {
    expect(pick).toMatch(/const next = typeOf\(key\);\s*\/\/[^\n]*\n\s*if \(!next\) return;/);
    expect(form).toMatch(/const typeOf = \(key: string\) => \(Object\.hasOwn\(PROJECT_TYPES, key\) \? PROJECT_TYPES\[key\] : undefined\);/);
  });

  it("a restored draft and a project opened for editing bring their trades back through tradesFromSaved", () => {
    expect(form).toMatch(/setServices\(tradesFromSaved\(\{ saved: arr\("services"\), type: restoredType, max: MAX_TRADES \}\)\)/);
    expect(form).toMatch(/useState<string\[\]>\(\(\) =>\s*existing\s*\? tradesFromSaved\(\{ saved: existing\.services, type: typeOf\(existing\.projectType\), max: MAX_TRADES \}\)\s*: \(start\?\.services \?\? \[\]\)\.slice\(0, MAX_TRADES\),/);
    const dart = repo("mobile-app/lib/ui/pages/request_form_page.dart");
    expect(dart).toMatch(/_services = tradesFromSaved\(\s*saved: <String>\[\.\.\.existing\.services\], type: kProjectTypes\[_typeKey\]/);
    expect(dart).toMatch(/_services = tradesFromSaved\(saved: _strings\(d\['services'\]\), type: kProjectTypes\[_typeKey\]/);
  });

  it("Object.hasOwn: a draft's key such as «constructor» names no type", () => {
    expect(Object.hasOwn(PROJECT_TYPES, "constructor")).toBe(false);
    expect(Boolean((PROJECT_TYPES as Record<string, unknown>)["constructor"])).toBe(true);
  });
});
