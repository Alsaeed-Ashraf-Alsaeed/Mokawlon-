// منصة مقاولون — the boards' words are the app's words.
//
// Every string the two boards, their drawers, the property map and the place picker draw is in
// src/lib/models/boardWords.ts, and each is found here in the Dart file it was copied from. A word the
// app changes turns this red until the site says the new one; a word retyped with a different
// letter, a different dash or a different ellipsis is not found.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BOARD_DRAWER, FILTER_BAR, MAP_WORDS, MARKET_BOARD, MARKET_DRAWER, PLACE_WORDS, PROPERTY_BOARD,
} from "@/lib/models/boardWords";

const dart = (path: string) => readFileSync(join(process.cwd(), "../mobile-app/lib", path), "utf8");

/** Every single-quoted literal in a Dart source, adjacent literals joined as Dart joins them. */
function literals(source: string): Set<string> {
  const joined = source.replace(/'\s*\n\s*'/g, "");
  return new Set([...joined.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]));
}

function holds(label: string, path: string, words: Record<string, unknown>) {
  describe(`${label} (${path})`, () => {
    const found = literals(dart(path));
    for (const [key, value] of Object.entries(words)) {
      if (typeof value !== "string") continue;
      it(`${key}: «${value}»`, () => {
        expect(found.has(value), `«${value}» is not a literal of ${path}`).toBe(true);
      });
    }
  });
}

holds("the property board", "ui/pages/properties_page.dart", PROPERTY_BOARD);
holds("the filter bar", "ui/widgets/properties/board_filter_bar.dart", FILTER_BAR);
holds("the property drawer", "ui/widgets/properties/board_filters_sheet.dart", BOARD_DRAWER);
holds("the goods drawer", "ui/widgets/marketplace/market_filters_sheet.dart", MARKET_DRAWER);
holds("the goods board", "ui/pages/marketplace_page.dart", MARKET_BOARD);
holds("the property map", "ui/pages/properties_map_page.dart", MAP_WORDS);
holds("the place picker", "ui/widgets/place_picker.dart", PLACE_WORDS);

describe("the words that take a value are the Dart's templates", () => {
  const cases: [string, string, string][] = [
    ["ui/widgets/properties/board_filter_bar.dart", "'الفلاتر، $active مفعّلة'", FILTER_BAR.filtersOn(3).replace("3", "$active")],
    ["ui/widgets/properties/board_filters_sheet.dart", "'الحد الأدنى $what أكبر من الحد الأعلى'",
      BOARD_DRAWER.spanError("للسعر").replace("للسعر", "$what")],
    ["ui/widgets/properties/board_filters_sheet.dart", "'للسعر'", "للسعر"],
    ["ui/widgets/properties/board_filters_sheet.dart", "'للمساحة'", "للمساحة"],
    ["ui/widgets/properties/board_filters_sheet.dart", "'أنواع ${group.label}'", BOARD_DRAWER.typesOf("${group.label}")],
    ["ui/widgets/properties/board_filters_sheet.dart", "'مواصفات ${type.label}'", BOARD_DRAWER.specsOf("${type.label}")],
    ["ui/widgets/properties/board_filters_sheet.dart", "'حتى $n'", BOARD_DRAWER.upTo(7).replace("7", "$n")],
    ["ui/widgets/properties/board_filters_sheet.dart", "'${f.field.label} (${f.field.unit})'",
      BOARD_DRAWER.withUnit("${f.field.label}", "${f.field.unit}")],
    ["ui/widgets/properties/board_filters_sheet.dart", "'$n+'", "$n+"],
    ["ui/widgets/marketplace/market_filters_sheet.dart", "'فئات ${family.label}'", MARKET_DRAWER.groupsOf("${family.label}")],
    ["ui/widgets/marketplace/market_filters_sheet.dart", "'أنواع ${group.label}'", BOARD_DRAWER.typesOf("${group.label}")],
    ["ui/pages/properties_map_page.dart", "'من أول ${shown.length} إعلاناً'", MAP_WORDS.ofAll(7, true).replace("7", "${shown.length}")],
    ["ui/pages/properties_map_page.dart", "'من ${shown.length} إعلاناً'", MAP_WORDS.ofAll(7, false).replace("7", "${shown.length}")],
    ["ui/pages/properties_map_page.dart", "'${items.length} إعلانات في هذه المنطقة'", MAP_WORDS.cluster(7).replace("7", "${items.length}")],
    ["ui/widgets/place_picker.dart", "'كل مدن $_region'", PLACE_WORDS.everyCity("$_region")],
    ["ui/widgets/place_picker.dart", "'كل أحياء $_city'", PLACE_WORDS.everyDistrict("$_city")],
    ["ui/widgets/place_picker.dart", "'$value (المدينة)'", PLACE_WORDS.seat("$value")],
  ];
  it.each(cases)("%s: %s", (path, inDart, ours) => {
    expect(dart(path)).toContain(inDart);
    expect(`'${ours}'`).toBe(inDart);
  });
});
