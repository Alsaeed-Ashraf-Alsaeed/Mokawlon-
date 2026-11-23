// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The district's spot is looked up ONE request at a time per district (place_geo.dart's `districtCentre` and `_inFlight`, from the
// app's review of 2068655fd, F2): a second ask while the first is out JOINS it. A rebuild that removed the pin AND changed the place,
// and a place picked while the map was still being made, each asked the geocoder twice for the same spot. A lookup that ends,
// answered or failed, gives up its place in line, so a failure is not remembered and the next ask asks again. The site half of
// the app's place_geo_test.dart «TWO ASKS FOR ONE DISTRICT» and «an ask that FAILED releases its place in line».
//
// And a lookup that OUTLIVED a forget (place_geo.dart's `_generation` and `identical(_inFlight[key], lookup)`, the app's review of
// 53d9fe11a, L1): it neither takes the place in line of the one started after it, nor writes its old answer into the cache.
// `fetch` is a stand-in held at a gate, and nothing here makes a request.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});

import { cachedDistrictSpot, districtCentre, forgetDistrictSpots } from "@/lib/mapbox/placeGeo";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");
const GEO = readFileSync(join(ROOT, "mobile-app/lib/data/properties/place_geo.dart"), "utf8");
const GEO_TEST = readFileSync(join(ROOT, "mobile-app/test/place_geo_test.dart"), "utf8");
const SITE = readFileSync(join(SRC, "lib/mapbox/placeGeo.ts"), "utf8");

/** Fails by name in five seconds, as the app's `.timeout(_fast)`: a lookup that waits on itself must not hang the suite. */
const within = <T>(p: Promise<T>, what: string): Promise<T> =>
  Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error(`${what} did not finish in 5 s`)), 5000))]);

const feature = (text: string, lng: number, lat: number) => ({ text, center: [lng, lat] });
const answer = (features: unknown[], status = 200) =>
  new Response(JSON.stringify({ features }), { status, headers: { "content-type": "application/json" } });

/** A gate a request waits at until the test lets it go. */
const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  return { opened, open };
};

beforeEach(() => forgetDistrictSpots());
afterEach(() => vi.unstubAllGlobals());

describe("TWO ASKS FOR ONE DISTRICT while the first is out are ONE request: the second joins it", () => {
  it("the same district, spelt with spaces round it: one request, the same spot for both; a different district is its own request", async () => {
    const at = gate();
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls++;
      await at.opened;
      return answer([feature("الملقا", 46.5975, 24.799)]);
    });
    const a = districtCentre("الرياض", "الملقا");
    const b = districtCentre("الرياض", " الملقا ");
    at.open();
    const both = await within(Promise.all([a, b]), "the two asks");
    expect(calls).toBe(1);
    expect(both[0]?.[0]).toBe(24.799);
    expect(both[1]?.[0]).toBe(24.799);
    // A DIFFERENT district is its own request.
    vi.stubGlobal("fetch", async () => answer([feature("النرجس", 46.627, 24.921)]));
    expect((await within(districtCentre("الرياض", "النرجس"), "another district"))?.[0]).toBe(24.921);
  });

  it("the second ask is the very promise of the first, not a second one waiting on it", async () => {
    const at = gate();
    vi.stubGlobal("fetch", async () => {
      await at.opened;
      return answer([feature("الملقا", 46.5975, 24.799)]);
    });
    const a = districtCentre("الرياض", "الملقا");
    expect(districtCentre("الرياض", "الملقا")).toBe(a);
    at.open();
    await within(a, "the ask");
  });

  it("the same district of ANOTHER city is its own request (the key is the pair)", async () => {
    const at = gate();
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls++;
      await at.opened;
      return answer([feature("الشاطئ", 39.1, 21.6)]);
    });
    const a = districtCentre("الرياض", "الشاطئ");
    const b = districtCentre("جدة", "الشاطئ");
    at.open();
    await within(Promise.all([a, b]), "the two asks");
    expect(calls).toBe(2);
  });

  it("once the lookup is over its answer is the cache's, and a later ask makes no request", async () => {
    vi.stubGlobal("fetch", async () => answer([feature("الملقا", 46.5975, 24.799)]));
    await within(districtCentre("الرياض", "الملقا"), "the ask");
    const f = vi.fn(async () => answer([]));
    vi.stubGlobal("fetch", f);
    expect((await within(districtCentre("الرياض", "الملقا"), "the later ask"))?.[0]).toBe(24.799);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("an ask that FAILED releases its place in line: the next one asks again, and joiners of the failed one all get «no spot»", () => {
  it("two joiners both get null, one request; the next ask after it asks again", async () => {
    const at = gate();
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls++;
      await at.opened;
      return answer([], 500);
    });
    const a = districtCentre("الرياض", "الملقا");
    const b = districtCentre("الرياض", "الملقا");
    at.open();
    expect(await within(a, "the first")).toBeNull();
    expect(await within(b, "the joiner")).toBeNull();
    expect(calls).toBe(1);
    expect(cachedDistrictSpot("الرياض", "الملقا"), "an outage stayed in the cache").toBeNull();
    expect(await within(districtCentre("الرياض", "الملقا"), "the next ask")).toBeNull();
    expect(calls, "a failure stayed in line and was never asked again").toBe(2);
  });

  it("a request that throws releases its place too (an offline browser)", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", () => {
      calls++;
      return Promise.reject(new TypeError("offline"));
    });
    expect(await within(districtCentre("الرياض", "الملقا"), "the first")).toBeNull();
    expect(await within(districtCentre("الرياض", "الملقا"), "the next")).toBeNull();
    expect(calls).toBe(2);
  });
});

describe("A LOOKUP THAT OUTLIVED forget() takes neither the newer lookup's place in line nor writes its old answer", () => {
  /** Two requests, each held at its own gate; the Nth answers with the Nth latitude (the lookup is asked for الملقا of الرياض). */
  function twoLookups() {
    const gates = [gate(), gate()];
    const lats = [24.7, 24.78];
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      const n = calls++;
      await gates[n].opened;
      return answer([feature("الملقا", 46.67, lats[n])]);
    });
    return { gates, calls: () => calls };
  }

  it("the OLD lookup ends first: a third ask still JOINS the new one, and the old one cached nothing", async () => {
    const t = twoLookups();
    const a = districtCentre("الرياض", "الملقا");
    forgetDistrictSpots();
    const b = districtCentre("الرياض", "الملقا");
    expect(t.calls(), "a forgotten lookup was joined").toBe(2);
    t.gates[0].open();
    expect((await within(a, "the old lookup"))?.[0]).toBe(24.7);
    const c = districtCentre("الرياض", "الملقا");
    expect(t.calls(), "the old lookup's release took the new lookup's place in line: a third request").toBe(2);
    expect(c, "the third ask is the new lookup").toBe(b);
    expect(cachedDistrictSpot("الرياض", "الملقا"), "the old lookup wrote its answer after forget()").toBeNull();
    t.gates[1].open();
    expect((await within(b, "the new lookup"))?.[0]).toBe(24.78);
    expect((await within(c, "the third ask"))?.[0]).toBe(24.78);
    expect(cachedDistrictSpot("الرياض", "الملقا")?.[0]).toBe(24.78);
  });

  it("and the OLD lookup finishing LAST does not overwrite the new one's answer in the cache", async () => {
    const t = twoLookups();
    const a = districtCentre("الرياض", "الملقا");
    forgetDistrictSpots();
    const b = districtCentre("الرياض", "الملقا");
    t.gates[1].open();
    await within(b, "the new lookup");
    expect(cachedDistrictSpot("الرياض", "الملقا")?.[0]).toBe(24.78);
    t.gates[0].open();
    await within(a, "the old lookup");
    expect(cachedDistrictSpot("الرياض", "الملقا")?.[0], "the forgotten lookup's old answer replaced the new one").toBe(24.78);
  });

  it("a lookup that is NOT outlived by a forget caches its answer as before", async () => {
    const t = twoLookups();
    const a = districtCentre("الرياض", "الملقا");
    t.gates[0].open();
    await within(a, "the lookup");
    expect(cachedDistrictSpot("الرياض", "الملقا")?.[0]).toBe(24.7);
  });
});

describe("the lines that hold it: the site's, and the app's final ones", () => {
  it("the site: the lookup is shared by its key, and releases its place when it ends", () => {
    expect(SITE).toContain("const joined = inFlight.get(key);\n  if (joined) return joined;");
    expect(SITE).toContain("inFlight.set(key, lookup);\n  return lookup;");
    expect(SITE).toContain("if (inFlight.get(key) === lookup) inFlight.delete(key);");
    expect(SITE).toContain("generation++;\n  spots.clear();\n  inFlight.clear();");
    expect(SITE).toContain("const started = generation;");
    expect(SITE).toContain("if (answered && started === generation) spots.set(key, found);");
    expect(SITE).toContain("const keyOf = (city: string, district: string) => `${city.trim()}|${district.trim()}`;");
  });

  it("the app: a second ask joins the first, the key is the trimmed pair, and a lookup is stored under it", () => {
    expect(GEO).toContain("  static Future<PlaceCentre?> districtCentre(String city, String district) {");
    expect(GEO).toContain("    final Future<PlaceCentre?>? joined = _inFlight[key];\n    if (joined != null) return joined;");
    expect(GEO).toContain("    _inFlight[key] = lookup;\n    return lookup;");
    expect(GEO).toContain("  static String _key(String city, String district) => '${city.trim()}|${district.trim()}';");
    expect(GEO).toContain("  static final Map<String, Future<PlaceCentre?>> _inFlight = <String, Future<PlaceCentre?>>{};");
    // forget() bumps a generation that a lookup checks before it writes the cache, and a lookup removes only its OWN entry.
    expect(GEO).toContain("  static void forget() {\n    _generation++;\n    _cache.clear();\n    _inFlight.clear();\n  }");
    expect(GEO).toContain("      if (identical(_inFlight[key], lookup)) _inFlight.remove(key);");
    expect(GEO).toContain("  static int _generation = 0;");
    expect(GEO).toContain("    final int generation = _generation;\n    PlaceCentre? found;");
    expect(GEO).toContain("    if (answered && generation == _generation) _cache[key] = found;");
    // A block, not `=> remove(key)`: the app's own note on why a lookup must not return the future it belongs to.
    expect(GEO).toContain("      // A block, not `=> remove(key)`: `remove` returns the very future this callback belongs to");
  });

  it("the app's own tests: two asks are one request, a different district is its own, a failed ask releases its place, a forgotten lookup is neither joined nor cached", () => {
    for (const line of [
      "test('TWO ASKS FOR ONE DISTRICT while the first is out are ONE request: the second joins it (review of 2068655fd, F2)', () async {",
      "final Future<PlaceCentre?> b = PlaceGeo.districtCentre('الرياض', ' الملقا ');",
      "test('an ask that FAILED releases its place in line: the next one asks again, and joiners of the failed one all get «no spot»', () async {",
      "expect(calls, 2, reason: 'a failure stayed in line and was never asked again');",
      "test('A LOOKUP THAT OUTLIVED forget() does not take the place in line of the one started after it, nor write its old answer into the cache (review of 53d9fe11a, L1)', () async {",
      "expect(PlaceGeo.cached('الرياض', 'الملقا'), isNull, reason: 'the old lookup wrote its answer after forget()');",
      "test('and the OLD lookup finishing LAST does not overwrite the new one\\'s answer in the cache', () async {",
    ]) {
      expect(GEO_TEST, line).toContain(line);
    }
  });
});
