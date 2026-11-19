// منصة مقاولون — the composer's preview, «معاينة الإعلان — هكذا سيظهر إعلانك في قسم العقارات» (property_form_page.dart's
// `_preview()`, the last step, after the disputes): the board's own card of the draft, the ad licence's number and its
// «إعلان موثّق» only once checked at REGA. The rules are a pure function; the form is called as a function, its state held by
// stand-ins, and walked to the preview it mounts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, () => {}],
  useMemo: (f: () => unknown) => f(),
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: () => {},
  useSyncExternalStore: (_s: unknown, _c: unknown, server?: () => unknown) => server?.(),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock("next/image", () => ({ default: function Image() { return null; } }));
vi.mock("@/components/properties/propertyChoice", () => ({ loadPropertyEngine: async () => ({}) }));
// What the form hands the preview, each time it draws it: the card is the real one's.
const seen = vi.hoisted(() => ({ drafts: [] as unknown[] }));
vi.mock("@/components/properties/previewCard", async (original) => {
  const real = await original<typeof import("@/components/properties/previewCard")>();
  return { ...real, previewCardOf: (d: PreviewDraft, now?: number) => { seen.drafts.push(d); return real.previewCardOf(d, now); } };
});
import { PREVIEW_WORDS, previewCardOf, previewLicenceLapsed, type PreviewDraft } from "@/components/properties/previewCard";
import { checksFrom, propertyFromJson, type CheckedProperty } from "@/lib/models/property";

const ROOT = join(__dirname, "..", "..", "..", "..");
const FORM = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");
const CARD = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/property_card.dart"), "utf8");
const NOW = Date.parse("2026-11-19T09:00:00+03:00");
const draft = (over: Partial<PreviewDraft> = {}): PreviewDraft => ({
  title: "", typeKey: "", offer: "", city: "", district: "", price: "", area: "", images: [], specs: {},
  licence: { checked: false, number: "", expiry: "" }, ...over,
});

describe("the words and the place are the app's", () => {
  it("«معاينة الإعلان», its line, and «عنوان الإعلان» while the draft has no title", () => {
    expect(FORM).toContain(`_label('${PREVIEW_WORDS.title}', '${PREVIEW_WORDS.hint}'),`);
    expect(FORM).toContain(`title: _title.text.trim().isEmpty ? '${PREVIEW_WORDS.untitled}' : _title.text.trim(),`);
  });

  it("the number only once checked, and the card drawn untouchable", () => {
    expect(FORM).toContain("adLicenseNumber: _adLicenceOk ? _adLicense.text.trim() : '',");
    expect(FORM).toContain("adLicenseExpiry: _adLicenceOk ? (_adCheckFits ? _adCheck!.expiresOn ?? '' : widget.existing?.adLicenseExpiry ?? '') : '',");
    expect(FORM).toMatch(/return IgnorePointer\(\s*child: PropertyCard\(property: preview/);
  });

  it("at the last step, after the disputes", () => {
    const step = FORM.slice(FORM.indexOf("Widget _stepLicenceAndReview()"));
    expect(step.indexOf("_hasDisputes")).toBeGreaterThan(0);
    expect(step.indexOf(`_label('${PREVIEW_WORDS.title}'`)).toBeGreaterThan(step.indexOf("_hasDisputes"));
  });
});

describe("the draft as the board's card (previewCardOf)", () => {
  it("an empty draft: «عنوان الإعلان», a flat for sale, «على السوم», no photo, no place, no licence", () => {
    expect(previewCardOf(draft(), NOW)).toEqual({
      href: "/properties", title: PREVIEW_WORDS.untitled, coverImage: null, propertyType: "apartment", offerType: "sale",
      offerGroup: "sale", dealStatus: "available", city: null, district: null, price: null,
      rooms: null, bedrooms: null, bathrooms: null, floors: null, area: null, adLicenseNumber: null,
    });
  });

  it("the draft's own title, type, offer, first photo, place, price and area", () => {
    const card = previewCardOf(draft({
      title: "  فيلا للبيع  ", typeKey: "villa", offer: "monthlyRent", city: "الرياض", district: "العليا",
      price: "4500", area: "320", images: ["https://x/1.webp", "https://x/2.webp"],
    }), NOW);
    expect(card).toMatchObject({
      title: "فيلا للبيع", propertyType: "villa", offerType: "monthlyRent", offerGroup: "rent", coverImage: "https://x/1.webp",
      city: "الرياض", district: "العليا", price: 4500, area: 320,
    });
    expect(previewCardOf(draft({ price: "abc", area: "0" }), NOW)).toMatchObject({ price: null, area: null });
  });

  it("a typed number is not a licence yet: no number, so no «إعلان موثّق · ترخيص …», until checked", () => {
    const live = { number: " 7200012345 ", expiry: "2027-01-01" };
    expect(previewCardOf(draft({ licence: { checked: false, ...live } }), NOW).adLicenseNumber).toBeNull();
    // A wanted ad's licence never lapses on a card, so only the check keeps a typed number off it.
    expect(previewCardOf(draft({ offer: "wantedBuy", licence: { checked: false, ...live } }), NOW).adLicenseNumber).toBeNull();
    expect(previewCardOf(draft({ licence: { checked: true, ...live } }), NOW).adLicenseNumber).toBe("7200012345");
  });

  it("checked, the card still reads it as any ad's: lapsed or with no date, no number; a wanted ad's never lapses", () => {
    const at = (expiry: string, offer = "sale") =>
      previewCardOf(draft({ offer, licence: { checked: true, number: "7200012345", expiry } }), NOW).adLicenseNumber;
    expect(at("2026-11-19")).toBeNull();
    expect(at("2026-11-20")).toBe("7200012345");
    expect(at("")).toBeNull();
    expect(at("2027-01-01T00:00:00+03:00")).toBe("7200012345");
    expect(at("2020-01-01T00:00:00+03:00")).toBeNull();
    expect(at("", "wantedBuy")).toBe("7200012345");
  });

  it("a bare date lapses at the start of its day in Riyadh", () => {
    expect(previewLicenceLapsed("2026-11-20", false, Date.parse("2026-11-19T23:59:59+03:00"))).toBe(false);
    expect(previewLicenceLapsed("2026-11-20", false, Date.parse("2026-11-20T00:00:00+03:00"))).toBe(true);
    expect(previewLicenceLapsed("not a date", false, NOW)).toBe(true);
  });
});

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const name = (t: unknown) => (typeof t === "function" ? t.name : String(t));
async function form(props: Record<string, unknown> = {}) {
  vi.resetModules();
  vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
  const { PropertyForm } = await import("@/components/properties/PropertyForm");
  return PropertyForm({ phone: "", owner: null, ...props } as never);
}
/** The edited ad as the composer hands it: the stored fields, and its own licence check beside them (0484). */
const theirs = (over: Record<string, unknown> = {}): CheckedProperty => {
  const e = {
    title: "فيلا الاختبار", propertyType: "villa", offerType: "sale", offerGroup: "sale", city: "الرياض", district: "العليا",
    price: 2500000, area: 400, images: ["https://x/a.webp"], advertiserRole: "owner", adLicenceChecked: true,
    adLicenseNumber: "7200012345", adLicenseExpiry: "2027-01-01T00:00:00+03:00", status: "approved", ...over,
  };
  return { ...propertyFromJson(e, "prop-c5"), ...checksFrom(e) };
};

describe("the form mounts it at the last step, after the disputes", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("in the fifth panel, after the disputes' box, with the form's label", async () => {
    const tree = await form();
    const [last] = all(tree, (e) => name(e.type) === "StepPanel" && e.props.index === 4);
    const kids = (last.props.children as unknown[]).flat();
    const at = kids.findIndex((k) => !!k && typeof k === "object" && name((k as El).type) === "PropertyPreview");
    const disputes = kids.findIndex((k) => all(k, (e) => e.type === "input" && e.props.type === "checkbox").length > 0);
    expect(at).toBeGreaterThan(disputes);
    expect(disputes).toBeGreaterThan(-1);
    expect(all(tree, (e) => name(e.type) === "PropertyPreview")).toHaveLength(1);
  });

  it("an edit whose own check stands: the card carries its number; changed from its own, none", async () => {
    const [mine] = all(await form({ existing: theirs() }), (e) => name(e.type) === "PropertyPreview");
    expect(mine.props.card).toMatchObject({ title: "فيلا الاختبار", adLicenseNumber: "7200012345", price: 2500000 });
    const [unchecked] = all(await form({ existing: theirs({ adLicenceChecked: false }) }), (e) => name(e.type) === "PropertyPreview");
    expect((unchecked.props.card as { adLicenseNumber: unknown }).adLicenseNumber).toBeNull();
  });

  it("a new ad, nothing checked: «عنوان الإعلان» and no number", async () => {
    const [fresh] = all(await form(), (e) => name(e.type) === "PropertyPreview");
    expect(fresh.props.card).toMatchObject({ title: PREVIEW_WORDS.untitled, adLicenseNumber: null });
  });

  it("only what the write sends (`_askedSpecs`): the asked answers, and the area typed under the type's own question", async () => {
    // The app's preview is the board's card of the draft: it draws the counts, which no offer or parent holds back, and no
    // area of a type the form asks none (property_card.dart's `hasAreaQuestion`). The site's hands its preview only what
    // the write sends (`_askedSpecs`, `areaToSend`'s question), so its card cannot draw more than the app's.
    expect(FORM).toContain("return askedAnswers(spec, _offer!, _specs)..removeWhere((String key, dynamic value) => value == null);");
    expect(CARD).toContain("if (property.area > 0 && property.hasAreaQuestion) {");
    const last = async (existing: CheckedProperty) => {
      seen.drafts = [];
      const [preview] = all(await form({ existing }), (e) => name(e.type) === "PropertyPreview");
      return { draft: seen.drafts.at(-1) as PreviewDraft, card: preview.props.card as { area: unknown; rooms: unknown } };
    };
    // A sale's «مسبح مدفأ» under «مسبح: لا», and its «السكن مخصص لـ», a rental's: kept by the advert, never sent, never drawn.
    const villa = await last(theirs({ specs: { rooms: 5, pool: false, heatedPool: true, allowedOccupants: "عوائل" } }));
    expect(villa.draft.specs).toEqual({ rooms: 5, pool: false });
    expect([villa.draft.area, villa.card.area, villa.card.rooms]).toEqual(["400", 400, 5]);
    // A bed is asked no area: the one an older advert holds is kept unseen, and the preview's card draws none.
    const bed = await last(theirs({ propertyType: "bedSpace", offerType: "monthlyRent", offerGroup: "rent", area: 12 }));
    expect([bed.draft.area, bed.card.area]).toEqual(["", null]);
  });
});
