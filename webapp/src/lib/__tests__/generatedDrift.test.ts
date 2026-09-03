import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CITIES } from "@/lib/generated/geo";
import { TRADES } from "@/lib/generated/services";

/**
 * `src/lib/generated/` is copied by hand from the Flutter source. Its headers
 * say "GENERATED" and "Do not hand-edit … Regenerate rather than tidy", but
 * there is no generator: no script in `tools/`, no npm script, no CI step. The
 * copy is a person remembering.
 *
 * That is only safe if divergence is loud, and it was not. The guard was
 * `expect(CITIES.length).toBe(139)` — a number with no stated provenance, which
 * fails as a puzzle rather than an instruction and gets edited to 140 by
 * whoever hits it, defeating itself. These tests compare against the Dart
 * itself, so the failure names the missing city.
 *
 * The stakes: append a city to `AllCities.cities` and, until the copy is
 * updated, the website's picker cannot offer it while the app can — so accounts
 * created in the app under that city exist and are invisible to every filter on
 * the site. The same for a trade.
 */

const repo = (p: string) => resolve(__dirname, "../../../..", p);

/** The entries of a `static const` Dart list literal, in order. */
function dartStringList(source: string, declaration: string): string[] {
  const start = source.indexOf(declaration);
  if (start < 0) throw new Error(`'${declaration}' not found — the Dart moved`);
  const open = source.indexOf("[", start);
  const close = source.indexOf("];", open);
  if (open < 0 || close < 0) throw new Error(`'${declaration}' is not a list`);

  return source
    .slice(open + 1, close)
    .split("\n")
    // Drop the `//` region comments that group the cities.
    .map((line) => line.replace(/\/\/.*$/, "").trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const m = /^'(.*)',?$/.exec(line);
      if (!m) throw new Error(`unparsed entry in ${declaration}: ${line}`);
      return m[1];
    });
}

describe("generated/geo.ts", () => {
  it("holds exactly AllCities.cities, in order", () => {
    const dart = dartStringList(
      readFileSync(repo("mobile-app/lib/data.dart"), "utf8"),
      "static const cities = ",
    );
    // Not a length check: this names the entry that drifted. `AllCities.cities`
    // is append-only, so in practice a failure here means the app gained a city
    // the site has not been told about.
    expect(CITIES).toEqual(dart);
  });

  it("keeps the sentinel first, where the filters look for it", () => {
    expect(CITIES[0]).toBe("الكل");
  });
});

describe("generated/services.ts", () => {
  it("holds exactly the trades of service_icons.dart, in order", () => {
    // `service_icons.dart` is the canonical list rather than `data.dart`'s
    // `jobs`, because it is the one that has to stay in step with the icons.
    const source = readFileSync(
      repo("mobile-app/lib/ui/widgets/service_icons.dart"),
      "utf8",
    );
    const labels = [...source.matchAll(/'((?:[^'\\]|\\.)+)':\s*Icons?\./g)].map(
      (m) => m[1].trim(),
    );
    expect(labels.length).toBeGreaterThan(0);
    expect(TRADES.map((t) => t.label)).toEqual(labels);
  });
});
