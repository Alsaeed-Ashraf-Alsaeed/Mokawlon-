// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The camera-follow rule, held to the app's FINAL PinMap lines. The app's fix landed on origin as three commits (the first, «after
// إزالة الدبوس the camera follows the CURRENT place», 785ea4de0; then dea44d977, «the follow flies at most once per update and one
// lookup per district at a time; a new pin placed while the spot is being looked up is not flown away from»; then 8ecdcea7c for the
// lookup that outlived a forget, which place_geo.dart's pins are in placeGeoInFlight.test.ts). This file reads pin_map.dart and
// the app's own tests as they stand after all three. The behaviour of the site's picker is run in locationPickerFollow.test.ts.
//
// What the app does (pin_map.dart): the map follows a place change only when no pin stands (the pin wins over the place); when a
// pin that was there is gone (the question's «إزالة الدبوس», the pin row's «إزالة», any path) it follows the CURRENT place: the
// district's spot, which the question's own lookup cached, else the city's frame; at most ONCE per update, however many reasons
// there are (a rebuild that removes the pin AND changes the place flew twice); and an answer that arrives to a pin placed meanwhile
// is dropped. The site's effect is the same rule: ONE effect, which runs on the place, on the map being ready and on whether a pin
// stands, and returns while one does.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");
const PIN_MAP = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/pin_map.dart"), "utf8");
const APP_TEST = readFileSync(join(ROOT, "mobile-app/test/location_pin_check_test.dart"), "utf8");
const PICKER = readFileSync(join(SRC, "components/map/LocationPicker.tsx"), "utf8");
const FOLLOW_TEST = readFileSync(join(SRC, "lib/__tests__/locationPickerFollow.test.ts"), "utf8");

describe("the app's PinMap follows the place when its pin is taken away, at most once per update (pin_map.dart)", () => {
  it("a pin that was there and is gone is a reason to follow, unless the map is read-only", () => {
    expect(PIN_MAP).toContain("    bool follow = false;\n    if (old.lat != widget.lat || old.lng != widget.lng) {\n      _syncPin(recentre: true);");
    expect(PIN_MAP).toContain("if (MapsConfig.insideKingdom(old.lat, old.lng) && !_hasPin && !widget.readOnly) follow = true;");
  });

  it("a change of the place is a reason too, as before", () => {
    expect(PIN_MAP).toContain("    if (old.city != widget.city || old.district != widget.district) follow = true;");
  });

  it("ONCE per update, however many reasons there are: the update follows through one call", () => {
    expect(PIN_MAP).toContain("    if (follow) unawaited(_followPlace());\n  }");
    // The other caller is the style-loaded handler, for a place picked while the map was still being made.
    expect(PIN_MAP.match(/unawaited\(_followPlace\(\)\)/g)).toHaveLength(2);
    expect(PIN_MAP).toContain("    // A place picked while the map was still being made had nobody to fly it there.\n    if (!_hasPin && !widget.readOnly) unawaited(_followPlace());");
  });

  it("the pin wins over the place: with one standing the follow returns before it asks the geocoder anything, and an answer that arrives to a pin placed meanwhile is dropped", () => {
    expect(PIN_MAP).toContain("Future<void> _followPlace() async {\n    if (_hasPin) return;\n    final String city = widget.city, district = widget.district;");
    expect(PIN_MAP).toContain("final PlaceCentre? centre = await PlaceGeo.centreFor(city, district);");
    expect(PIN_MAP).toContain("if (!mounted || _hasPin || widget.city != city || widget.district != district) return;");
  });

  it("the app's own tests: the camera is not moved while the pin stands, «إزالة الدبوس» and «إزالة» send it to the current place", () => {
    for (const line of [
      "'«إزالة الدبوس» after a place change: the camera FOLLOWS THE CURRENT PLACE (it stayed over the old district, pathwalk 23 Nov)'",
      "'and «إزالة» on the pin row (no place change) does the same: the camera goes to the place'",
      "expect(followed, isEmpty, reason: 'the pin was still there: it wins over the place');",
      "expect(followed.last.lat, closeTo(24.7990, 1e-6), reason: 'it follows الملقا, the CURRENT district, not العليا');",
      "expect(followed.last.lng, closeTo(46.5975, 1e-6));",
      "expect(followed.single.lat, closeTo(24.6931, 1e-6));",
      "PlaceGeo.client = () => _geocoder(<String, List<double>>{'العليا': <double>[46.6845, 24.6931], 'الملقا': <double>[46.5975, 24.7990]});",
    ]) {
      expect(APP_TEST, line).toContain(line);
    }
  });

  it("the app's tests of the review: a new pin placed while the spot is looked up is not flown away from; one rebuild is one flight and one request", () => {
    for (const line of [
      "testWidgets('a NEW PIN placed while the spot is still being looked up is not flown away from (review of 2068655fd, F1)', (WidgetTester tester) async {",
      "expect(asked, hasLength(1), reason: 'the spot was not cached, so the follow is waiting on the geocoder');",
      "expect(followed, isEmpty, reason: 'the camera flew away from the pin the author had just placed');",
      "testWidgets('a rebuild that removes the pin AND changes the place follows ONCE, with one request (review of 2068655fd, F2)', (WidgetTester tester) async {",
      "expect(followed, hasLength(1), reason: 'two flights to the same spot');",
      "expect(asked, hasLength(1), reason: 'two requests for one district');",
    ]) {
      expect(APP_TEST, line).toContain(line);
    }
  });
});

describe("the site's picker is the same rule", () => {
  it("one effect: it runs on the place, the map being ready and whether a pin stands, returns while one does, and asks once", () => {
    expect(PICKER).toContain("const pinStands = insideKingdom(lat, lng);");
    expect(PICKER).toContain("if (!ready || hasPinRef.current) return;");
    expect(PICKER).toContain("void centreFor(city, district).then((centre) => {");
    expect(PICKER).toContain("}, [city, district, ready, pinStands]);");
    expect(PICKER.match(/centreFor\(/g), "one place in the picker follows the place").toHaveLength(1);
  });

  it("an answer that arrives to a pin placed meanwhile, or to another place, is dropped", () => {
    expect(PICKER).toContain("if (!current || !centre || hasPinRef.current) return;");
    expect(PICKER).toContain("    return () => {\n      current = false;\n    };\n  }, [city, district, ready, pinStands]);");
  });

  it("the behaviour tests fly to the spots the app's test names, count the requests, and run the app's two reviewed cases (F1, F2)", () => {
    expect(FOLLOW_TEST).toContain("const SPOTS: Record<string, [number, number]> = { الملقا: [46.5975, 24.799], العليا: [46.6845, 24.6931] };");
    expect(FOLLOW_TEST).toContain('expect(gl.flights[0].center, "الملقا, the CURRENT district, [longitude, latitude]").toEqual([46.5975, 24.799]);');
    expect(FOLLOW_TEST).toContain("expect(requests, \"the pin wins over the place: the lookup is not made\").toEqual([]);");
    expect(FOLLOW_TEST).toContain('expect(gl.flights, "two flights to the same spot").toHaveLength(1);');
    expect(FOLLOW_TEST).toContain('expect(requests, "two requests for one district").toHaveLength(1);');
    expect(FOLLOW_TEST).toContain('it("F1: a NEW PIN placed while the spot is still being looked up is not flown away from", async () => {');
  });
});
