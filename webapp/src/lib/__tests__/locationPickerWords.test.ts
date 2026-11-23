// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The picker's words are the app's, byte for byte (location_picker.dart's `PropertyLocationPicker`; the Opus review of the maps
// batch, L3, 23 Nov 2026): the site had made up five lines («ابحث عن الموقع أو حدّده على الخريطة», «اكتب اسم الحي أو الشارع أو معلماً
// قريباً…», «تم تحديد الموقع — اسحب الدبوس…», «اضغط على الخريطة لوضع الدبوس…» and the required line) and drew one label where the app
// has two. The picker is drawn as a string (Mapbox loads in an effect, which a render never runs), once per state the app words differ
// in, and each word is held to the Dart's own literal.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/maps", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/maps")>()), mapsConfigured: () => true }));

import { LocationPicker } from "@/components/map/LocationPicker";
import { LOCATION_PICKER_WORDS as W } from "@/lib/models/locationPickerWords";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/location_picker.dart"), "utf8");
const PROPERTY_FORM = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");

const PIN = { lat: 24.7136, lng: 46.6753 };
const draw = (props: { lat: number | null; lng: number | null; required?: boolean; onClear?: () => void }) =>
  renderToStaticMarkup(createElement(LocationPicker, { onChange: () => {}, ...props })).replaceAll("&quot;", '"').replaceAll("&#x27;", "'");
/** The text of every element, one per line, markup gone. */
const texts = (html: string) => html.replace(/<[^>]+>/g, "\n").split("\n").map((t) => t.trim()).filter(Boolean);

describe("the words are the app's literals", () => {
  it("the search: its label, the line under it (two literals in the Dart), the placeholder", () => {
    expect(DART).toContain("_label('البحث عن الموقع', 'اكتب العنوان واختر من الاقتراحات لتحديد '\n              'الموقع على الخريطة'),");
    expect(W.searchLabel).toBe("البحث عن الموقع");
    expect(W.searchHint).toBe("اكتب العنوان واختر من الاقتراحات لتحديد " + "الموقع على الخريطة");
    expect(DART).toContain("hintText: 'مثال: حي النرجس، الرياض',");
    expect(W.searchPlaceholder).toBe("مثال: حي النرجس، الرياض");
  });

  it("the map: its label, with the star where the pin is required, and the two lines under it", () => {
    expect(DART).toContain("widget.pinRequired ? 'الموقع على الخريطة *' : 'الموقع على الخريطة',");
    expect(W.mapLabelRequired).toBe("الموقع على الخريطة *");
    expect(W.mapLabel).toBe("الموقع على الخريطة");
    expect(DART).toContain("widget.pinRequired && !widget.value.hasPin\n                ? 'مطلوب — بدون تحديد الموقع لن يظهر إعلانك للباحثين على الخريطة'\n                : 'اضغط لوضع الدبوس، أو اختر من نتائج البحث أعلاه',");
    expect(W.mapRequired).toBe("مطلوب — بدون تحديد الموقع لن يظهر إعلانك للباحثين على الخريطة");
    expect(W.mapEmpty).toBe("اضغط لوضع الدبوس، أو اختر من نتائج البحث أعلاه");
  });

  it("the pin row: the line, and the button that takes the pin off", () => {
    expect(DART).toContain("'تم تحديد الموقع على الخريطة',");
    expect(W.placed).toBe("تم تحديد الموقع على الخريطة");
    expect(DART).toContain("child: Text('إزالة', style: TextStyle(fontSize: 12.r)),");
    expect(W.remove).toBe("إزالة");
  });

  it("the property form requires the pin unless the advert is a «مطلوب»; the project form's picker is the same one with its own subject", () => {
    expect(PROPERTY_FORM).toContain("pinRequired: !_isWanted,");
    expect(readFileSync(join(SRC, "components/properties/PropertyForm.tsx"), "utf8")).toContain("required={!isWanted}");
    expect(readFileSync(join(ROOT, "mobile-app/lib/ui/pages/request_form_page.dart"), "utf8")).toContain("subject: 'المشروع',");
  });
});

describe("the picker says them, in the app's order and states", () => {
  it("a required pin not placed: the star, the requirement, no pin row", () => {
    const t = texts(draw({ lat: null, lng: null, required: true, onClear: () => {} }));
    expect(t).toContain(W.searchLabel);
    expect(t).toContain(W.searchHint);
    expect(t).toContain(W.mapLabelRequired);
    expect(t).toContain(W.mapRequired);
    expect(t).not.toContain(W.mapEmpty);
    expect(t).not.toContain(W.placed);
    expect(t).not.toContain("إزالة");
    // The search first, then the map's label, then its line: the app's column.
    expect(t.indexOf(W.searchLabel)).toBeLessThan(t.indexOf(W.mapLabelRequired));
    expect(t.indexOf(W.mapLabelRequired)).toBeLessThan(t.indexOf(W.mapRequired));
  });

  it("a required pin placed: the requirement goes, the way to place one stays, the pin row says it and takes it off", () => {
    const t = texts(draw({ ...PIN, required: true, onClear: () => {} }));
    expect(t).toContain(W.mapLabelRequired);
    expect(t).not.toContain(W.mapRequired);
    expect(t).toContain(W.mapEmpty);
    expect(t).toContain(W.placed);
    expect(t).toContain("إزالة");
    expect(t.indexOf(W.mapEmpty)).toBeLessThan(t.indexOf(W.placed));
  });

  it("a pin not required (a «مطلوب» advert, the project): no star and no requirement, with or without a pin", () => {
    const none = texts(draw({ lat: null, lng: null, onClear: () => {} }));
    expect(none).toContain(W.mapLabel);
    expect(none).not.toContain(W.mapLabelRequired);
    expect(none).not.toContain(W.mapRequired);
    expect(none).toContain(W.mapEmpty);
    const placed = texts(draw({ ...PIN, onClear: () => {} }));
    expect(placed).toContain(W.mapLabel);
    expect(placed).toContain(W.placed);
  });

  it("the placeholder is in the search box", () => {
    expect(draw({ lat: null, lng: null })).toContain(`placeholder="${W.searchPlaceholder}"`);
  });

  it("a form that gives no way to remove the pin gets no «إزالة»", () => {
    expect(texts(draw({ ...PIN }))).not.toContain("إزالة");
  });

  it("none of the site's own lines is left, in the picker or the project form", () => {
    const html = draw({ lat: null, lng: null, required: true, onClear: () => {} });
    for (const old of [
      "ابحث عن الموقع أو حدّده على الخريطة",
      "اكتب اسم الحي أو الشارع أو معلماً قريباً",
      "تم تحديد الموقع — اسحب الدبوس",
      "اضغط على الخريطة لوضع الدبوس، أو ابحث بالاسم",
      "موقع العقار على الخريطة مطلوب",
    ]) {
      expect(html, old).not.toContain(old);
      expect(readFileSync(join(SRC, "components/map/LocationPicker.tsx"), "utf8"), old).not.toContain(old);
    }
  });
});
