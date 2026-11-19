// منصة مقاولون — the property form's draft and its five steps, as property_form_page.dart keeps and walks them
// (83ddc56a: `_draftJson`, `_saveDraft`, `_restoreDraft`, A9's kept check; `_stepTitles`, `_validateStep`, `_next`,
// `_submit`'s jump to the first wrong step). The draft is pure functions over a store; the form is called as a function,
// its state held by stand-ins that record each set, as propertyFormLicence.test.ts does.
import { askedFields, TYPE_AREA } from "@/lib/models/propertyAsked";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sets = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, (v: unknown) => { sets.calls.push(v); }],
  useMemo: (f: () => unknown) => f(),
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: () => {},
  useSyncExternalStore: (_s: unknown, _c: unknown, server?: () => unknown) => server?.(),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock("next/image", () => ({ default: function Image() { return null; } }));
vi.mock("@/components/properties/propertyChoice", () => ({ loadPropertyEngine: async () => ({}) }));

import {
  clearDraft, DRAFT_KEPT_FOR_MS, DRAFT_SAVE_AFTER_MS, draftOf, draftStorageKey, readDraft, restoreDraft, writeDraft,
  type DraftFields,
} from "@/components/properties/propertyDraft";
import { LAST_STEP, STEP_TITLES, stepLine } from "@/components/properties/PropertySteps";
import { AD_CHECK_KEPT_FOR_MS, adCheckKey } from "@/lib/rega";
import { MAX_PROPERTY_IMAGES, typeSpec } from "@/lib/generated/propertySchema";
import { FORM_HINTS, OFFER_HINTS, priceHint, specHint, TYPE_DESCRIPTIONS } from "@/lib/models/propertyHints";
import { REGA_WORDS } from "@/lib/rega";

const ROOT = join(__dirname, "..", "..", "..", "..");
const FORM = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");
const SITE = readFileSync(join(__dirname, "..", "..", "components/properties/PropertyForm.tsx"), "utf8");
const PAGE = readFileSync(join(__dirname, "..", "..", "app/me/properties/new/page.tsx"), "utf8");

const NOW = Date.parse("2026-11-19T09:00:00+03:00");
const fields = (over: Partial<DraftFields> = {}): DraftFields => ({
  typeKey: "villa", offer: "sale", title: "فيلا حي النرجس", description: "", city: "الرياض", district: "", lat: 24.8, lng: 46.6,
  locationUrl: "", specs: { rooms: 5 }, price: "850000", area: "400", negotiable: true,
  photos: [{ url: "https://x/1.jpg", uploadId: "u1" }, { url: "https://x/2.jpg", uploadId: null }],
  role: "broker", adLicense: "7200012345", falLicense: "", extraLicense: "", rightsNotes: "", hasDisputes: false, ...over,
});
const check = (over: Record<string, unknown> = {}) =>
  ({ checkId: "c1", expiresOn: "2027-01-01", key: adCheckKey("7200012345", "villa", "الرياض"), at: NOW, ...over });
const round = (f: DraftFields, c: ReturnType<typeof check> | null = null, savedAt = NOW, at = NOW) =>
  restoreDraft(JSON.stringify(draftOf(f, c, savedAt)), at);

describe("the draft is the app's", () => {
  it("its key, its moment and its week are the app's", () => {
    expect(FORM).toContain("const Duration kDraftSaveAfter = Duration(milliseconds: 600);");
    expect(DRAFT_SAVE_AFTER_MS).toBe(600);
    expect(FORM).toContain("DateTime.now().difference(savedAt) > const Duration(days: 7)");
    expect(DRAFT_KEPT_FOR_MS).toBe(7 * 24 * 3600 * 1000);
    expect(FORM).toContain("'propertyDraft|$phone'");
    expect(draftStorageKey("a1")).toBe("propertyDraft|a1");
    expect(FORM).toContain("const Duration kAdCheckKeptFor = Duration(hours: 24);");
    expect(AD_CHECK_KEPT_FOR_MS).toBe(24 * 3600 * 1000);
  });

  it("an empty form is no draft; a type, a title or a photo is", () => {
    const empty = fields({ typeKey: "", title: " ", photos: [] });
    expect(draftOf(empty, null, NOW)).toBeNull();
    expect(draftOf({ ...empty, typeKey: "villa" }, null, NOW)).not.toBeNull();
    expect(draftOf({ ...empty, title: "x" }, null, NOW)).not.toBeNull();
    expect(draftOf({ ...empty, photos: [{ url: "https://x/1.jpg", uploadId: null }] }, null, NOW)).not.toBeNull();
  });

  it("comes back as it was left, the photos with their uploads", () => {
    const back = round(fields());
    expect(back).toMatchObject({ ...fields(), group: "residential", adCheck: null });
  });

  it("«مفوّض» comes back as the owner; a broker stays a broker", () => {
    expect(round(fields({ role: "agent" }))).toMatchObject({ role: "owner" });
    expect(round(fields({ role: "broker" }))).toMatchObject({ role: "broker" });
  });

  it("older than 7 days is stale (the caller removes it); a moment younger comes back", () => {
    expect(round(fields(), null, NOW - DRAFT_KEPT_FOR_MS - 1)).toBe("stale");
    expect(round(fields(), null, NOW - DRAFT_KEPT_FOR_MS + 1000)).toMatchObject({ title: "فيلا حي النرجس" });
    expect(restoreDraft("{not json", NOW)).toBeNull();
    expect(restoreDraft(null, NOW)).toBeNull();
  });

  it("a type the catalogue does not hold, or a city that is not a place, comes back unpicked", () => {
    expect(round(fields({ typeKey: "castle" }))).toMatchObject({ typeKey: "", group: null });
    expect(round(fields({ city: "أتلانتس" }))).toMatchObject({ city: "" });
  });

  it("A9: the kept check comes back for its own number, type and city, under 24 hours; anything else is asked again", () => {
    expect(round(fields(), check())).toMatchObject({ adCheck: { checkId: "c1", expiresOn: "2027-01-01", at: NOW } });
    expect(round(fields(), check({ at: NOW - AD_CHECK_KEPT_FOR_MS + 1000 }))).toMatchObject({ adCheck: { checkId: "c1" } });
    expect(round(fields(), check({ at: NOW - AD_CHECK_KEPT_FOR_MS }))).toMatchObject({ adCheck: null });
    // Not kept at all once the number, type or city it was made for changed.
    for (const change of [{ adLicense: "7200099999" }, { typeKey: "duplex" }, { city: "جدة" }]) {
      expect(draftOf(fields(change), check(), NOW), JSON.stringify(change)).not.toHaveProperty("adCheck");
    }
    // And a kept one whose key names another ad is dropped on the way back.
    const forged = { ...draftOf(fields(), null, NOW), adCheck: { checkId: "c9", key: adCheckKey("1", "villa", "الرياض"), at: new Date(NOW).toISOString() } };
    expect(restoreDraft(JSON.stringify(forged), NOW)).toMatchObject({ adCheck: null });
  });

  it("photos in either shape, at most the ceiling, anything else dropped", () => {
    const many = { ...draftOf(fields(), null, NOW), images: ["https://x/a.jpg", { url: "https://x/b.jpg", uploadId: "u" }, 7, "", ...Array(20).fill("https://x/c.jpg")] };
    const back = restoreDraft(JSON.stringify(many), NOW);
    expect(back).not.toBe("stale");
    const photos = (back as { photos: unknown[] }).photos;
    expect(photos).toHaveLength(MAX_PROPERTY_IMAGES);
    expect(photos.slice(0, 2)).toEqual([{ url: "https://x/a.jpg", uploadId: null }, { url: "https://x/b.jpg", uploadId: "u" }]);
  });

  it("the store: kept, read, a stale one removed, cleared; a store that throws breaks nothing", () => {
    const data = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: {
      getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    } });
    try {
      writeDraft("a1", draftOf(fields(), null, NOW));
      expect(readDraft("a1", NOW)).toMatchObject({ title: "فيلا حي النرجس" });
      expect(readDraft("a2", NOW)).toBeNull();
      expect(readDraft("a1", NOW + DRAFT_KEPT_FOR_MS + 1)).toBeNull();
      expect(data.has("propertyDraft|a1")).toBe(false);
      writeDraft("a1", draftOf(fields(), null, NOW));
      clearDraft("a1");
      expect(data.size).toBe(0);
      vi.stubGlobal("window", { get localStorage(): Storage { throw new Error("blocked"); } });
      expect(() => writeDraft("a1", draftOf(fields(), null, NOW))).not.toThrow();
      expect(readDraft("a1", NOW)).toBeNull();
      expect(() => clearDraft("a1")).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("the form keeps a NEW ad's draft only, keyed by the account's id on the new backend, never its number", () => {
    expect(SITE).toContain("const drafts = !existing && draftKey ? draftKey : null;");
    expect(SITE).toMatch(/const soon = window\.setTimeout\(\(\) => saveLatest\.current\(\), DRAFT_SAVE_AFTER_MS\);/);
    const api = PAGE.slice(PAGE.indexOf("async function apiComposer("), PAGE.indexOf("export default async function"));
    expect(api).toContain("draftKey: found.me.id,");
    expect(api).not.toMatch(/draftKey: .*phone/);
    expect(PAGE).toContain("draftKey={draftKey}");
  });
});

describe("the five steps are the app's", () => {
  it("their titles, the line over them and the buttons, word for word", () => {
    const titles = FORM.slice(FORM.indexOf("static const List<String> _stepTitles"), FORM.indexOf("];", FORM.indexOf("_stepTitles")));
    expect([...titles.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...STEP_TITLES]);
    expect(LAST_STEP).toBe(4);
    expect(FORM).toContain("'الخطوة ${_step + 1} من ${_stepTitles.length} — ${_stepTitles[_step]}'");
    expect(stepLine(0)).toBe("الخطوة 1 من 5 — النوع والعرض");
    expect(stepLine(4)).toBe("الخطوة 5 من 5 — الترخيص والإرسال");
    for (const w of ["السابق", "التالي", "اختر نوع العقار ونوع العرض أولًا", "اختر المدينة من القائمة", "اختر نوع العقار أولًا",
      "سطر واحد يظهر على البطاقة: النوع، أهم ميزة، الحي", "يشترط النظام تحديد صفة المعلن في كل إعلان عقاري"]) {
      expect(FORM, w).toContain(`'${w}'`);
    }
    // The title's hint as the app's aedc0800 reworded it, drawn under «عنوان الإعلان» on the site's form too, as the
    // app's `_label(text, hint)` draws it (propertyHints.test.ts holds every FORM_HINTS line to its `_label`).
    expect(FORM_HINTS.title).toBe("سطر واحد يظهر على البطاقة: النوع، أهم ميزة، الحي");
    expect(SITE).toMatch(/<FieldHeading htmlFor="prop-title" hintId="prop-title-hint" hint=\{FORM_HINTS\.title\}>\s*عنوان الإعلان\s*<\/FieldHeading>/);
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

// An edit whose first step is whole and whose place is not: the send goes back to the place's step.
const edited = {
  id: "p1", propertyType: "villa", offerType: "sale", city: "", district: "", locationUrl: "", lat: null, lng: null, specs: {},
  price: 0, priceNegotiable: false, area: 0, images: [], title: "", description: "", advertiserRole: "owner", contactPhone: "",
  adLicenseNumber: "", adLicenseExpiry: "", falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "",
};

describe("the form walks them", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); sets.calls = []; });

  it("all five panels are drawn, one shown at a time; the nav moves on through «التالي»", async () => {
    const tree = await form();
    const panels = all(tree, (e) => name(e.type) === "StepPanel");
    expect(panels.map((p) => p.props.index)).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(panels.map((p) => p.props.step))).toEqual(new Set([0]));
    const [nav] = all(tree, (e) => name(e.type) === "StepNav");
    // «التالي» on a first step with nothing picked: its own problem, and no move.
    (nav.props.onNext as () => void)();
    expect(sets.calls).toEqual(["اختر نوع العقار"]);
  });

  it("the specs step asks every question of the type under the offer, each with its line and ending with «أخرى» (`allowOther: true`)", async () => {
    const tree = await form({ existing: edited });
    const questions = all(tree, (e) => name(e.type) === "SpecQuestion");
    expect(questions.map((q) => (q.props.field as { key: string }).key)).toEqual(askedFields(typeSpec("villa")!, "sale", edited.specs).map((f) => f.key));
    for (const q of questions) {
      const key = (q.props.field as { key: string }).key;
      expect(q.props.hint, key).toBe(specHint("villa", key));
      expect(q.props.hint, key).toBeTruthy();
      const [input] = all((q.type as (p: unknown) => unknown)(q.props), (e) => name(e.type) === "SpecInput");
      expect(input.props.allowOther, key).toBe(true);
    }
  });

  it("the send checks every step and goes back to the first wrong one, saying why", async () => {
    vi.stubGlobal("window", { scrollTo: () => {} });
    const tree = await form({ existing: edited });
    const [el] = all(tree, (e) => e.type === "form");
    await (el.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    // The problem, then the move (`goTo`): forward (travel 1) to step 1, the problem said on it.
    // The photo wait is asked first (the app's _submit: uploads, then the cap, then every step): its own state update.
    expect(typeof sets.calls[0]).toBe("function");
    expect(sets.calls.slice(1)).toEqual(["اختر المدينة من القائمة", 1, 1, "اختر المدينة من القائمة"]);
  });
});

describe("the form draws the app's hints (aedc0800), each under its own label", () => {
  afterEach(() => { vi.unstubAllEnvs(); sets.calls = []; });
  const lines = (tree: unknown) =>
    all(tree, (e) => name(e.type) === "ChosenLine").map((l) => [l.props.name, l.props.children]);
  const heads = (tree: unknown) => all(tree, (e) => name(e.type) === "FieldHeading").map((h) => h.props.hint);

  it("under the type chips, what the picked type is; under the offer chips, what the offer means", async () => {
    expect(lines(await form({ existing: edited }))).toEqual([["type", TYPE_DESCRIPTIONS.villa], ["offer", OFFER_HINTS.sale.hint]]);
    // A new form has picked nothing: no line under either.
    expect(lines(await form())).toEqual([]);
  });

  it("no offer line on «مطلوب», whose own box says the same and more", async () => {
    const tree = await form({ existing: { ...edited, offerType: "wantedBuy" } });
    expect(lines(tree)).toEqual([["type", TYPE_DESCRIPTIONS.villa]]);
    expect(all(tree, (e) => e.type === "p" && String(e.props.children).includes("إعلان «مطلوب» يصف ما تبحث عنه"))).toHaveLength(1);
  });

  it("the form's own fields, in the app's order: the classification, the type, the offer, the type's own area question opening «المواصفات», the price by its offer, the title, the description, the role, the ad licence", async () => {
    expect(heads(await form({ existing: edited }))).toEqual([
      FORM_HINTS.group, FORM_HINTS.type, FORM_HINTS.offer, TYPE_AREA.villa!.hint, priceHint("villa", "sale"),
      FORM_HINTS.title, FORM_HINTS.description, FORM_HINTS.role, REGA_WORDS.adLabelHint,
    ]);
    expect(priceHint("villa", "sale")).toBe("السعر الإجمالي المطلوب للعقار — اتركه فارغًا ليظهر «على السوم»");
  });

  it("a daily rent's tourism licence says who issues it and that a viewer reads a badge; a bed is priced per bed", async () => {
    const daily = heads(await form({ existing: { ...edited, propertyType: "apartment", offerType: "dailyRent" } }));
    expect(daily.at(-1)).toBe(OFFER_HINTS.dailyRent.extraLicenceHint);
    // A flat's area question opens «المواصفات», before the price; a bed is asked no area, so its price follows the offer.
    expect(daily[3]).toBe(TYPE_AREA.apartment!.hint);
    expect(daily[4]).toBe("سعر الليلة الواحدة — اتركه فارغًا ليظهر «على السوم»");
    const bed = heads(await form({ existing: { ...edited, propertyType: "bedSpace", offerType: "monthlyRent" } }));
    expect(bed[3]).toBe("سعر السرير الواحد — اتركه فارغًا ليظهر «على السوم»");
  });

  it("«السعر قابل للتفاوض» says what it shows the viewer, beside its switch", async () => {
    const tree = await form({ existing: edited });
    const [negotiable] = all(tree, (e) => e.type === "span" && e.props.children === FORM_HINTS.negotiable);
    expect(negotiable).toBeDefined();
  });
});
