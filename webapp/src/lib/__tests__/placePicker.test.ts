// منصة مقاولون — the drawers' place picker, as it renders: the app's place sheet (place_picker.dart,
// showPlacePicker(includeAll: true)) — the stage it opens on, its words, its first row — and each stage a list of
// its own (5b11bfac: a region picked after a scroll opened its cities scrolled as far down).
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PlacePicker } from "@/components/boards/PlacePicker";
import { REGIONS, citiesOf, districtsOf, hasDistricts } from "@/lib/cities";
import { PLACE_WORDS } from "@/lib/models/boardWords";

const render = (city: string, district = "") =>
  renderToStaticMarkup(createElement(PlacePicker, { selected: { city, district }, onPick: () => {}, onBack: () => {} }));

/** The rows' labels, in order: the first row, then the list. */
const rows = (html: string) =>
  [...html.matchAll(/<li><button type="button"[^>]*>(?:<svg[\s\S]*?<\/svg>)?(?:<span class="flex-1">)?([^<]+)/g)].map((m) => m[1]);

describe("the place picker", () => {
  it("opens on the regions with nothing chosen: «كل المناطق» first, then the thirteen", () => {
    const html = render("");
    expect(html).toContain(PLACE_WORDS.pickRegion);
    expect(html).toContain(`placeholder="${PLACE_WORDS.findRegion}"`);
    expect(html).toContain('data-stage="region"');
    const r = rows(html);
    expect(r[0]).toBe(PLACE_WORDS.everyRegion);
    expect(r.slice(1)).toEqual(Object.keys(REGIONS));
  });

  it("opens on a region's cities when the region is chosen: «كل مدن …» first, the seat named as a city", () => {
    const html = render("الرياض");
    expect(html).toContain(PLACE_WORDS.pickCity);
    expect(html).toContain('data-stage="city"');
    const r = rows(html);
    expect(r[0]).toBe(PLACE_WORDS.everyCity("الرياض"));
    expect(r[1]).toBe(PLACE_WORDS.seat("الرياض"));
    expect(r.length).toBe(citiesOf("الرياض").length + 1);
  });

  it("opens on a city's districts when a حي is chosen under it, the حي marked", () => {
    const city = Object.keys(REGIONS).find((c) => hasDistricts(c))!;
    const district = districtsOf(city)[0];
    const html = render(city, district);
    expect(html).toContain(PLACE_WORDS.pickDistrict);
    expect(html).toContain('data-stage="district"');
    expect(rows(html)[0]).toBe(PLACE_WORDS.everyDistrict(city));
    expect(html).toMatch(new RegExp(`aria-current="true"[^>]*>(<svg[\\s\\S]*?</svg>)?<span class="flex-1">${district}<`));
  });

  it("each stage draws a list of its own, keyed by the stage, so each opens at its top", () => {
    const src = readFileSync(join(process.cwd(), "src/components/boards/PlacePicker.tsx"), "utf8");
    expect(src).toMatch(/<motion\.div\s+key=\{stage\}\s+data-stage=\{stage\}/);
    expect(src).toMatch(/className="absolute inset-0 overflow-y-auto overscroll-contain"/);
    const dart = readFileSync(join(process.cwd(), "../mobile-app/lib/ui/widgets/place_picker.dart"), "utf8");
    expect(dart).toContain("key: ValueKey<_Stage>(_stage),");
  });
});
