// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A glyph per trade (TradeIcon; the app's service_icons.dart): the services list grew, and a name with no drawing fell back to the
// house, so a wall of trade tiles differing only by their Arabic label was back — 55 of the list's 86 icon names (the 14 added
// since among them: the fridge, the heater, the air conditioner, the screen, the router, the remote, the curtains, the chair,
// the drop, the sofa, the bolt, the waves, the key, the sparkle). Every icon name in the trades list is drawn; a name the list
// does not have is still the house, and a drawing is a well-formed path of the file's own kind.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TradeIcon } from "@/components/TradeIcon";
import { TRADES } from "@/lib/generated/services";

const ROOT = join(__dirname, "..", "..", "..", "..");
const drawn = (icon: string): string => {
  const html = renderToStaticMarkup(createElement(TradeIcon, { icon }));
  const d = html.match(/<path d="([^"]*)"/);
  expect(d, icon).not.toBeNull();
  return d![1];
};
const HOUSE = drawn("no_such_icon");
const ICONS = [...new Set(TRADES.map((t) => t.icon))];

describe("every icon name in the trades list has a drawing", () => {
  it("the list names icons, and none draws the house a name falls back to", () => {
    expect(ICONS.length).toBeGreaterThan(80);
    const bare = ICONS.filter((icon) => drawn(icon) === HOUSE);
    expect(bare).toEqual([]);
  });

  it("the 14 trades the list added since each have their own drawing", () => {
    const added = [
      "kitchen_outlined", "hot_tub_outlined", "air_outlined", "tv_outlined", "router_outlined", "settings_remote_outlined",
      "curtains_outlined", "chair_outlined", "water_drop_outlined", "weekend_outlined", "bolt_outlined", "water_outlined",
      "key_outlined", "auto_awesome_outlined",
    ];
    for (const icon of added) {
      expect(ICONS, icon).toContain(icon);
      expect(drawn(icon), icon).not.toBe(HOUSE);
    }
  });

  it("a name the list does not have is the house, as before", () => {
    expect(HOUSE).toBe("M4 20h16M6 20V9l6-4 6 4v11M10 20v-6h4v6");
    expect(drawn("")).toBe(HOUSE);
  });

  it("different icons are different drawings: no two names share a path", () => {
    const seen = new Map<string, string>();
    const same: string[] = [];
    for (const icon of ICONS) {
      const d = drawn(icon);
      const was = seen.get(d);
      if (was) same.push(`${was} = ${icon}`);
      else seen.set(d, icon);
    }
    expect(same).toEqual([]);
  });

  it("each drawing is a path of the file's own kind: moves and strokes only, in the 24-unit box", () => {
    for (const icon of ICONS) {
      const d = drawn(icon);
      expect(d, icon).toMatch(/^M[-\d.]/);
      expect(d, icon).toMatch(/^[MmLlHhVvCcSsAaZz\d\s.,-]+$/);
      // The absolute numbers of a path never leave the box (a relative step is a small one): a stray digit draws off the tile.
      for (const n of d.match(/-?\d*\.?\d+/g) ?? []) expect(Math.abs(Number(n)), `${icon}: ${n}`).toBeLessThanOrEqual(24);
    }
  });
});

describe("the list is the app's", () => {
  it("each icon name in the list is one the app's service_icons.dart maps a trade to, trade by trade", () => {
    const dart = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/service_icons.dart"), "utf8");
    for (const t of TRADES) expect(dart, `${t.label}: ${t.icon}`).toContain(`'${t.label}': Icons.${t.icon},`);
  });
});
