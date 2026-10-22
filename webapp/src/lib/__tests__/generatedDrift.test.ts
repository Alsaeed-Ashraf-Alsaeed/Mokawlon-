// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CITIES } from "@/lib/generated/geo";
import { CENTRES, DISTRICTS } from "@/lib/generated/places";
import { PLACES, REGIONS } from "@/lib/cities";
import { TRADES } from "@/lib/generated/services";
import { PRIVACY, TERMS } from "@/lib/generated/legal";
import { LEGAL_VERSIONS } from "@/lib/legalVersions";

/**
 * `src/lib/generated/` is copied by hand from the Flutter source. Its headers
 * say "GENERATED" and "Do not hand-edit … Regenerate rather than tidy", but
 * there is no generator: no script in `backend/tools/`, no npm script, no CI step. The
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

describe("cities.ts REGIONS", () => {
  it("mirrors AllCities.regions in the Dart", () => {
    // Hand-copied like the rest of the vocabulary, so it needs the same guard.
    // A region that gains a city in the app but not here means the site's
    // region filter silently stops returning contractors in that city.
    const dart = readFileSync(repo("mobile-app/lib/data.dart"), "utf8");
    const start = dart.indexOf(
      "static const Map<String, List<String>> regions",
    );
    expect(start).toBeGreaterThan(0);
    const block = dart.slice(start, dart.indexOf("\n  };", start));

    const parsed: Record<string, string[]> = {};
    let current: string | null = null;
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      const open = /^'(.+)': <String>\[$/.exec(line);
      if (open) {
        current = open[1];
        parsed[current] = [];
        continue;
      }
      const entry = /^'(.+)',$/.exec(line);
      if (entry && current) parsed[current].push(entry[1]);
    }

    expect(Object.keys(parsed)).toHaveLength(13);
    expect(REGIONS).toEqual(parsed);
  });
});

describe("generated/places.ts", () => {
  const dart = () => readFileSync(repo("mobile-app/lib/data/places.dart"), "utf8");

  /** A `Map<String, List<String>>` literal, as the Dart declares it. */
  function dartMapOfLists(source: string, declaration: string) {
    const start = source.indexOf(declaration);
    expect(start).toBeGreaterThan(0);
    const block = source.slice(start, source.indexOf("\n  };", start));
    const parsed: Record<string, string[]> = {};
    let current: string | null = null;
    for (const raw of block.split("\n")) {
      const line = raw.replace(/\/\/.*$/, "").trim();
      const open = /^'(.+)': <String>\[$/.exec(line);
      if (open) {
        current = open[1];
        parsed[current] = [];
        continue;
      }
      if (line === "],") {
        current = null;
        continue;
      }
      const entry = /^'(.+)',$/.exec(line);
      if (entry && current) parsed[current].push(entry[1]);
    }
    return parsed;
  }

  it("holds exactly Districts.byCity, in order", () => {
    // Same stakes as the city list one level down: a district the app can
    // offer and the site cannot is a listing filed under a value the site's
    // picker can never produce, and so a listing the site's finest filter
    // cannot return.
    expect(DISTRICTS).toEqual(
      dartMapOfLists(dart(), "static const Map<String, List<String>> byCity"),
    );
  });

  it("keys every district list on a real city", () => {
    // A key that is not an `AllCities.cities` entry is unreachable: no cascade
    // can ever select the city that would open it.
    for (const city of Object.keys(DISTRICTS)) {
      expect(PLACES, `district list keyed on unknown city ${city}`).toContain(city);
    }
  });

  it("keys every centre on a real place", () => {
    for (const place of Object.keys(CENTRES)) {
      expect(PLACES, `centre keyed on unknown place ${place}`).toContain(place);
    }
  });

  it("holds exactly PlaceCentres.byPlace", () => {
    const source = dart();
    const start = source.indexOf("static const Map<String, PlaceCentre> byPlace");
    expect(start).toBeGreaterThan(0);
    const block = source.slice(start, source.indexOf("\n  };", start));
    const parsed: Record<string, [number, number, number]> = {};
    for (const raw of block.split("\n")) {
      const line = raw.replace(/\/\/.*$/, "").trim();
      const m = /^'(.+)': PlaceCentre\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\),$/.exec(line);
      if (m) parsed[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
    }
    expect(Object.keys(parsed).length).toBeGreaterThan(100);
    expect(CENTRES).toEqual(parsed);
  });

  it("puts every centre inside the Kingdom's box", () => {
    // The same box `firestore.rules` refuses a pin outside of. A centre outside
    // it would fly the composer's camera somewhere no listing can be filed.
    for (const [place, [lat, lng]] of Object.entries(CENTRES)) {
      expect(lat, place).toBeGreaterThanOrEqual(15);
      expect(lat, place).toBeLessThanOrEqual(33);
      expect(lng, place).toBeGreaterThanOrEqual(34);
      expect(lng, place).toBeLessThanOrEqual(56);
    }
  });
});

describe("generated/legal.ts", () => {
  // The published consent versions (`app_config.legal`, 0170) are fingerprints
  // of these two texts, so a copy that drifts from the app records consent to
  // words nobody was shown. The privacy copy had drifted already: it still said a
  // contractor's city is typed, under the same «آخر تحديث» as the corrected text
  // (`mokawlon-2f`). Both are compared with the Dart itself.
  const tripleQuoted = (source: string, declaration: string): string => {
    const open = source.indexOf(declaration);
    if (open < 0) throw new Error(`'${declaration}' not found — the Dart moved`);
    const from = open + declaration.length;
    const to = source.indexOf("''';", from);
    if (to < 0) throw new Error(`unterminated '${declaration}'`);
    return source.slice(from, to);
  };

  it("holds the terms the sign-up screen shows, character for character", () => {
    const dart = readFileSync(repo("mobile-app/lib/data.dart"), "utf8");
    expect(TERMS).toBe(tripleQuoted(dart, "String conditions = '''"));
  });

  it("holds the privacy policy the app shows, as backend/tools/build_site.mjs extracts it", () => {
    const dart = readFileSync(repo("mobile-app/lib/data/privacy_policy.dart"), "utf8");
    const stamp = /const String privacyPolicyUpdatedAt = '([^']+)'/.exec(dart);
    if (!stamp) throw new Error("privacyPolicyUpdatedAt not found — the Dart moved");
    const body = tripleQuoted(dart, "const String privacyPolicy = '''")
      .replaceAll("$privacyPolicyUpdatedAt", stamp[1])
      .trim();
    expect(PRIVACY).toBe(body);
  });

  // A3 records an acceptance by the version of the text the screen showed (T-1), and the app names its own: each
  // constant beside its text has to be that text's fingerprint, as app_config.legal names it (0170) and the
  // database's test holds the published version to. An edit to a text is red here until its version moves, and
  // there until a migration publishes it — the moment everybody has to accept again.
  it("the app names each text by its fingerprint, the version its sign-up sends", () => {
    const sha12 = (t: string) => createHash("sha256").update(t, "utf8").digest("hex").slice(0, 12);
    const declared = (path: string, name: string) => {
      const m = new RegExp(`const String ${name} = '([^']+)';`).exec(readFileSync(repo(path), "utf8"));
      if (!m) throw new Error(`${name} not found in ${path} — the Dart moved`);
      return m[1];
    };
    expect(declared("mobile-app/lib/data.dart", "termsVersion"), "the terms changed: move termsVersion to this")
      .toBe(`terms-${sha12(TERMS)}`);
    expect(declared("mobile-app/lib/data/privacy_policy.dart", "privacyPolicyVersion"),
      "the privacy policy changed: move privacyPolicyVersion to this").toBe(`privacy-${sha12(PRIVACY)}`);
  });

  it("and so does the site, for the texts /terms and /privacy publish (src/lib/legalVersions.ts)", () => {
    const sha12 = (t: string) => createHash("sha256").update(t, "utf8").digest("hex").slice(0, 12);
    expect(LEGAL_VERSIONS).toEqual({ terms: `terms-${sha12(TERMS)}`, privacy: `privacy-${sha12(PRIVACY)}` });
  });
});
