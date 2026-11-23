// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The property form's location step draws the app's place-field words where the app draws them (the Opus review of batch M, LM3,
// 23 Nov 2026): «الموقع» over the place field, and «اختر المنطقة ثم المدينة ثم الحي» in it while no place is picked
// (place_picker.dart's `PlaceField`, handed these by location_picker.dart). The site's field is the three selects of
// `PlaceCascade`; its rung labels stay, and these two lines are the app's. The one line the site had made up, «الحي اختياري — لكنه
// أكثر ما يبحث به المشترون داخل <city>.» (no copy in mobile-app/lib, from the first property commit), is gone.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/me/properties/new" }));

import { PropertyForm } from "@/components/properties/PropertyForm";
import { PLACE_FIELD_WORDS } from "@/lib/models/locationPickerWords";

const ROOT = join(__dirname, "..", "..", "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const FORM = read("webapp/src/components/properties/PropertyForm.tsx");
const REQUEST_FORM = read("webapp/src/components/me/RequestForm.tsx");
const DART_PICKER = read("mobile-app/lib/ui/widgets/properties/location_picker.dart");
const DART_PLACE = read("mobile-app/lib/ui/widgets/place_picker.dart");
const DART_FORM = read("mobile-app/lib/ui/pages/property_form_page.dart");
const DART_REQUEST = read("mobile-app/lib/ui/pages/request_form_page.dart");

/** An advert as the owner's edit opens it, in a city that lists districts, and with none picked. */
const EXISTING = {
  id: "01890a5d-ac96-774b-bcce-b302099a9001", propertyType: "villa", offerType: "sale", offerGroup: "sale", city: "الرياض",
  district: "", locationUrl: "", lat: null, lng: null, specs: {}, price: 1500000, area: 300, priceNegotiable: false,
  images: [], title: "فيلا للاختبار", description: "وصف فيلا للاختبار يكفي عشرين حرفاً", advertiserRole: "owner", contactPhone: "",
  adLicenseNumber: "", adLicenseExpiry: "", falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "",
  adLicenceChecked: false, falVerified: false, nafathVerified: false, falHidden: false,
};
const draw = (existing?: object) =>
  renderToStaticMarkup(createElement(PropertyForm, { phone: "+966500000001", owner: null, existing } as never));
const LABEL = `>${PLACE_FIELD_WORDS.label}</p>`;
const HINT = `>${PLACE_FIELD_WORDS.hint}</p>`;

describe("the place field's words are the app's, where the app draws them", () => {
  it("no place picked: the label over the field, then the hint in its place, then the three selects", () => {
    const html = draw();
    expect(html.split(HINT), "one hint").toHaveLength(2);
    const label = html.indexOf(LABEL);
    const hint = html.indexOf(HINT);
    const region = html.indexOf(">المنطقة</span>");
    expect(label).toBeGreaterThan(-1);
    expect(hint).toBeGreaterThan(label);
    expect(region, "the cascade follows").toBeGreaterThan(hint);
    // Nothing else stands between the label and the cascade but the hint.
    expect(html.slice(label, region).match(/<p /g), "the hint alone").toHaveLength(1);
  });

  it("a place picked: the label stays, the hint gives way (the app's field shows the place instead)", () => {
    const html = draw(EXISTING);
    expect(html).toContain(LABEL);
    expect(html).not.toContain(HINT);
  });

  it("the site-only line about the district is gone, with a city that lists districts and none picked", () => {
    for (const html of [draw(EXISTING), draw()]) {
      expect(html).not.toContain("الحي اختياري");
      expect(html).not.toContain("أكثر ما يبحث به المشترون");
    }
    expect(FORM).not.toContain("الحي اختياري");
    expect(FORM).not.toContain("districtsOf");
  });

  it("the site's lines: the label always, the hint while there is no city, before the cascade", () => {
    expect(FORM).toContain("<p className={label}>{PLACE_FIELD_WORDS.label}</p>");
    expect(FORM).toContain('{!city && <p className="-mt-1 mb-2 text-sm text-ink-faint">{PLACE_FIELD_WORDS.hint}</p>}');
    expect(FORM.indexOf("PLACE_FIELD_WORDS.hint")).toBeLessThan(FORM.indexOf("<PlaceCascade"));
    // The project form asks its own city step, as the app's hides the place field there.
    expect(REQUEST_FORM).not.toContain("PLACE_FIELD_WORDS");
    expect(DART_REQUEST).toContain("showPlaceField: false,");
  });
});

describe("pinned to the Dart", () => {
  it("the picker hands the place field these two words, and draws it when the form asks the place itself", () => {
    expect(DART_PICKER).toContain("          label: 'الموقع',\n          hint: 'اختر المنطقة ثم المدينة ثم الحي',");
    expect(DART_PICKER).toContain("        if (widget.showPlaceField)\n        PlaceField(");
    expect(PLACE_FIELD_WORDS).toEqual({ label: "الموقع", hint: "اختر المنطقة ثم المدينة ثم الحي" });
  });

  it("the field draws its label over it and its hint only while it is empty; the place stands in its place when picked", () => {
    expect(DART_PLACE).toContain("    this.label = 'الموقع',");
    expect(DART_PLACE).toContain("        Text(\n          label,");
    expect(DART_PLACE).toContain("empty ? hint : value.city,");
    expect(DART_PLACE).toContain("final bool empty = value.isEmpty;");
  });

  it("the property form asks the place through the picker (no showPlaceField: false), and the app has no sentence about the district being optional", () => {
    expect(DART_FORM).toContain("      PropertyLocationPicker(\n        value: _location,\n        enabled: !_busy,\n        pinRequired: !_isWanted,\n");
    expect(DART_FORM).not.toContain("showPlaceField: false");
    for (const [name, dart] of [["form", DART_FORM], ["picker", DART_PICKER], ["place field", DART_PLACE]] as const) {
      expect(dart, name).not.toContain("الحي اختياري");
      expect(dart, name).not.toContain("أكثر ما يبحث به المشترون");
    }
  });
});
