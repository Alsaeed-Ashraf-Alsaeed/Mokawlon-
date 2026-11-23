// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The property form asks for no pasted maps link (the app's property form since the owner, 10 Nov 2026: «remove google maps link
// from there too»; the project form's already dropped it on the site). The pin is the location. A link a stored advert already
// carries is kept as it is: it stays in the form's state from the advert, in the draft, and in what is sent (the API write keeps
// only a maps link, `mapsUrlOrEmpty`), so an edit does not wipe it, and the advert's page builds «افتح في الخرائط» from the pin
// when there is none (`propertyMapsUrl`). Found by the Opus review's follow-up to the maps batch (the lead decided 24 Nov 2026).
// The form is drawn to a string with its own state; the lines the stored link rides on are held to the Dart's, one by one.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/me/properties/new" }));

import { PropertyForm } from "@/components/properties/PropertyForm";
import { draftOf, readDraft, restoreDraft, writeDraft, type DraftFields } from "@/components/properties/propertyDraft";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");
const FORM = readFileSync(join(SRC, "components/properties/PropertyForm.tsx"), "utf8");
const ENGINE = readFileSync(join(SRC, "components/properties/apiPropertyEngine.ts"), "utf8");
const PICKER = readFileSync(join(SRC, "components/map/LocationPicker.tsx"), "utf8");
const DART_FORM = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");
const DART_PICKER = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/location_picker.dart"), "utf8");
const DART_WRITES = readFileSync(join(ROOT, "mobile-app/lib/data/api/properties_writes.dart"), "utf8");

const STORED = "https://maps.app.goo.gl/stored123";
/** An advert as the owner's edit opens it, holding a link the author once pasted. */
const EXISTING = {
  id: "01890a5d-ac96-774b-bcce-b302099a9001", propertyType: "villa", offerType: "sale", offerGroup: "sale", city: "الرياض",
  district: "العزيزية", locationUrl: STORED, lat: 24.7, lng: 46.6, specs: {}, price: 1500000, area: 300, priceNegotiable: false,
  images: [], title: "فيلا للاختبار", description: "وصف فيلا للاختبار يكفي عشرين حرفاً", advertiserRole: "owner", contactPhone: "",
  adLicenseNumber: "", adLicenseExpiry: "", falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "",
  adLicenceChecked: false, falVerified: false, nafathVerified: false, falHidden: false,
};
const draw = (existing?: object) =>
  renderToStaticMarkup(createElement(PropertyForm, { phone: "+966500000001", owner: null, existing } as never));

describe("the property form draws no maps-link field", () => {
  it("a new advert: no box, no label, no placeholder for a link", () => {
    const html = draw();
    expect(html.length, "the form drew").toBeGreaterThan(1000);
    for (const gone of ["prop-maps", "رابط الموقع من الخرائط", "من خرائط قوقل أو آبل", "maps.app.goo.gl"]) expect(html, gone).not.toContain(gone);
  });

  it("an advert that holds a link: the link is not drawn in a box either, and is not lost from the form's state", () => {
    const html = draw(EXISTING);
    expect(html.length).toBeGreaterThan(1000);
    expect(html).not.toContain("prop-maps");
    expect(html, "the stored link is no field's value").not.toContain(STORED);
    // It rides on the state: the same advert opened from the form's own source, below.
  });

  it("LM4: no comment in the picker still names a maps-link field around it", () => {
    expect(PICKER).not.toMatch(/maps-link/i);
    expect(PICKER).toContain("the city and district fields around\n * it carry the step alone");
  });

  it("the source: no input is bound to the link, and no label is for one", () => {
    expect(FORM).not.toContain('htmlFor="prop-maps"');
    expect(FORM).not.toContain("setLocationUrl(e.target.value)");
    expect(FORM).not.toContain("value={locationUrl}");
    expect(FORM).not.toContain("رابط الموقع");
  });
});

describe("a stored link survives an edit and a draft, as the app's form keeps it", () => {
  it("the site: it starts from the advert, goes into the draft, is restored from it, and is sent", () => {
    expect(FORM).toContain('const [locationUrl, setLocationUrl] = useState(existing?.locationUrl ?? "");');
    expect(FORM).toContain("typeKey, offer, title, description, city, district, lat, lng, locationUrl, specs, price, area, negotiable,");
    expect(FORM).toContain("setLocationUrl(d.locationUrl);");
    expect(FORM).toContain("typeKey, offer, city, district, locationUrl, lat, lng, specs: askedSpecs, price, negotiable,");
    // The write keeps only a maps link, as the app's.
    expect(ENGINE).toContain("locationUrl: mapsUrlOrEmpty(f.locationUrl),");
  });

  it("the app: the same four steps, and the write through the maps-only filter", () => {
    expect(DART_FORM).toContain("locationUrl: existing?.locationUrl ?? '',");
    expect(DART_FORM).toContain("'locationUrl': _location.locationUrl,");
    expect(DART_FORM).toContain("_location.locationUrl = (d['locationUrl'] ?? '').toString();");
    expect(DART_FORM).toContain("locationUrl: _location.locationUrl.trim(),");
    expect(DART_WRITES).toContain("'locationUrl': AskedService.mapsUrlOrEmpty(p.locationUrl),");
  });
});

describe("the app's property form draws no maps-link field (pinned to the Dart)", () => {
  it("the location step is the picker alone, and neither the form nor the picker has a word for a pasted link", () => {
    expect(DART_FORM).toContain(
      "      PropertyLocationPicker(\n        value: _location,\n        enabled: !_busy,\n        pinRequired: !_isWanted,\n",
    );
    expect(DART_FORM).toContain('(owner, 10 Nov 2026: "remove\n        // google maps link from there too")');
    for (const word of ["رابط الموقع", "locationUrl.text", "_locationUrl"]) {
      expect(DART_FORM, word).not.toContain(word);
      expect(DART_PICKER, word).not.toContain(word);
    }
  });
});

describe("LM1: a draft keeps a stored maps link, as the app's does (the Opus review of batch M)", () => {
  const NOW = Date.parse("2026-11-19T09:00:00+03:00");
  const FIELDS: DraftFields = {
    typeKey: "villa", offer: "sale", title: "فيلا حي النرجس", description: "", city: "الرياض", district: "", lat: 24.8, lng: 46.6,
    locationUrl: STORED, specs: {}, price: "850000", area: "400", negotiable: false,
    photos: [{ url: "https://x/1.jpg", uploadId: null }],
    role: "owner", adLicense: "", falLicense: "", extraLicense: "", rightsNotes: "", hasDisputes: false,
  };

  it("the draft's JSON holds the link, and what it restores is the link, untouched", () => {
    const draft = draftOf(FIELDS, null, NOW);
    expect(draft, "the draft as it is written").toMatchObject({ locationUrl: STORED });
    expect(restoreDraft(JSON.stringify(draft), NOW)).toMatchObject({ locationUrl: STORED });
  });

  it("through the store: written for an account, read back for it, with the link", () => {
    const data = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: {
      getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    } });
    try {
      writeDraft("a1", draftOf(FIELDS, null, NOW));
      expect(readDraft("a1", NOW)).toMatchObject({ locationUrl: STORED, title: FIELDS.title });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a draft with no link comes back with none (the field is a string, never undefined)", () => {
    expect(restoreDraft(JSON.stringify(draftOf({ ...FIELDS, locationUrl: "" }, null, NOW)), NOW)).toMatchObject({ locationUrl: "" });
    expect(restoreDraft(JSON.stringify({ ...draftOf(FIELDS, null, NOW), locationUrl: undefined }), NOW)).toMatchObject({ locationUrl: "" });
  });
});
