// منصة مقاولون — the sponsored-ad form is the app's (sponsored_ad_form_page.dart): the intro box above the first field,
// the banner a refused send says why in at the top, each field's caption, line and hint word for word in the app's
// order, the live preview (`_previewAd`, the home page's own card) and the cover picker once there is more than one
// photo. The words are read from the Dart; the order is held on both sides; the rules run.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, () => {}],
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ replace: () => {} }) }));
vi.mock("next/image", () => ({ default: function Image(p: { src: string }) { return `img:${p.src}`; } }));

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/sponsored_ad_form_page.dart"), "utf8");
/** The Dart with its adjacent literals joined, as a sentence reads on screen. */
const JOINED = DART.replace(/'\s*\n\s*'/g, "");
/** JOINED without its whole-line comments: the app's 4d4f45039 put one inside the photos `_label(…)`, between its strings. */
const CODE = JOINED.replace(/^[ \t]*\/\/.*\n/gm, "");
const MODEL = readFileSync(join(ROOT, "mobile-app/lib/data/models/sponsored_ad_model.dart"), "utf8");
const FORM = readFileSync(join(__dirname, "..", "..", "components/me/AdForm.tsx"), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

describe("the words are the Dart's", () => {
  it("the intro, every caption and line, the hints in the boxes, the cover picker's, word for word", async () => {
    const w = await import("@/lib/models/adFormWords");
    const literal = (s: string) => expect(JOINED, s).toContain(`'${s}'`);
    literal(w.AD_INTRO.title);
    literal(w.AD_INTRO.body);
    for (const f of [w.AD_FIELD.kind, w.AD_FIELD.details, w.AD_FIELD.city]) literal(f.label);
    for (const f of [w.AD_FIELD.title, w.AD_FIELD.price, w.AD_FIELD.preview]) {
      expect(JOINED, f.label).toMatch(new RegExp(`_label\\(\\s*'${f.label}',\\s*'${f.hint}',?\\s*\\)`));
    }
    expect(CODE.replace(/\s+/g, " ")).toContain(`_label( '${w.AD_FIELD.photos.label}', '${w.AD_FIELD.photos.hint.replace(" 4 ", " $kMaxAdImages ")}', )`);
    expect(MODEL).toContain("const int kMaxAdImages = 4;");
    expect(JOINED).toContain(`_label('${w.AD_FIELD.trades.label}', '${w.AD_FIELD.trades.hint.replace("3", "${_Limits.trades}")}')`);
    expect(DART).toContain("static const int trades = 3;");
    expect(JOINED).toMatch(new RegExp(`_kind == SponsoredAdKind\\.offering\\n\\s*\\? '${w.AD_PLACEHOLDER.title.offering}'\\n\\s*: '${w.AD_PLACEHOLDER.title.seeking}',`));
    expect(JOINED).toContain(`hint: '${w.AD_PLACEHOLDER.details}',`);
    expect(JOINED).toContain(`perText: '${w.AD_PLACEHOLDER.priceUnit}',\n                hint: '${w.AD_PLACEHOLDER.price}',`);
    literal(w.AD_COVER.hint);
    literal(w.AD_COVER.badge);
    expect(JOINED).toContain(`title: title.isEmpty ? '${w.PREVIEW_TITLE}' : title,`);
    expect(MODEL).toMatch(new RegExp(`String get formLabel \\{[\\s\\S]*?offering:\\n\\s*return '${w.AD_KIND_FORM_LABEL.offering}';[\\s\\S]*?seeking:\\n\\s*return '${w.AD_KIND_FORM_LABEL.seeking}';`));
  });
});

describe("the app's order", () => {
  it("intro, banner, kind, title, details, trades, city, price, photos, preview, cover picker, send — on both sides", () => {
    const dartOrder = [
      "_intro(),", "_errorBanner(_error!),", "_label('نوع الإعلان')", "_label('عنوان الإعلان'", "_label('تفاصيل الإعلان')",
      "_label('التخصصات'", "label: 'المدينة',", "_label('السعر أو الميزانية'", "'صور الإعلان',", "'معاينة الإعلان',",
      "_preview(),", "_coverPicker(),", "ProfileActionButton(",
    ].map((s) => JOINED.indexOf(s));
    expect(dartOrder.every((at, i) => at > -1 && (i === 0 || at > dartOrder[i - 1])), `the Dart's order ${dartOrder}`).toBe(true);
    const siteOrder = [
      "<AdIntro />", "<AdErrorBanner message={error} said={said} />", "{AD_FIELD.kind.label}", "{AD_FIELD.title.label}",
      "{AD_FIELD.details.label}", "{AD_FIELD.trades.label}", "{AD_FIELD.city.label}", "{AD_FIELD.price.label}",
      "{AD_FIELD.photos.label}", "{AD_FIELD.preview.label}", "<AdPreview card={card} />", "{coverPickerShown(photos) && (",
      "<SendButton",
    ].map((s) => FORM.indexOf(s));
    expect(siteOrder.every((at, i) => at > -1 && (i === 0 || at > siteOrder[i - 1])), `the site's order ${siteOrder}`).toBe(true);
    // One banner, at the top: no second line for a refused send by the button.
    expect(FORM.match(/role="alert"/g) ?? []).toHaveLength(1);
    expect(FORM).toContain("{photoError && (");
  });

  it("the form as drawn: the intro first, the banner under it, the preview fed from the fields, no cover picker for one photo", async () => {
    const { AdForm } = await import("@/components/me/AdForm");
    const parts = await import("@/components/me/AdFormParts");
    const { PREVIEW_TITLE, AD_PLACEHOLDER } = await import("@/lib/models/adFormWords");
    const { NO_PUBLISHER } = await import("@/lib/models/adCard");
    const form = AdForm({ owner: null } as never) as unknown as El;
    const kids = (form.props.children as unknown[]).filter((k) => k && typeof k === "object");
    expect((kids[0] as El).type).toBe(parts.AdIntro);
    expect((kids[1] as El).type).toBe(parts.AdErrorBanner);
    expect((kids[1] as El).props).toEqual({ message: null, said: 0 });
    const [preview] = all(form, (e) => e.type === parts.AdPreview);
    expect(preview.props.card).toMatchObject({ title: PREVIEW_TITLE, coverImage: null, publisher: NO_PUBLISHER, postedAt: null, price: null });
    expect(all(form, (e) => e.type === parts.CoverPicker)).toHaveLength(0);
    const [title] = all(form, (e) => e.type === "input" && e.props.id === "ad-title");
    expect(title.props.placeholder).toBe(AD_PLACEHOLDER.title.offering);

    const { adFromJson } = await import("@/lib/models/sponsoredAd");
    const two = { ...adFromJson({ kind: "seeking", title: "  نجار  ", images: ["https://x/a.jpg", "https://x/b.jpg"], date: "2026-10-20 10:00:00.000" }, "a-1") };
    const edit = AdForm({ owner: { phone: "", name: "مؤسسة البناء", imageUrl: "" }, existing: two } as never) as unknown as El;
    const [card] = all(edit, (e) => e.type === parts.AdPreview);
    expect(card.props.card).toMatchObject({ title: "نجار", coverImage: "https://x/a.jpg", publisher: "مؤسسة البناء" });
    expect((card.props.card as { postedAt: Date | null }).postedAt).toBeInstanceOf(Date);
    const [picker] = all(edit, (e) => e.type === parts.CoverPicker);
    expect(picker.props.photos).toEqual([{ url: "https://x/a.jpg", uploadId: null }, { url: "https://x/b.jpg", uploadId: null }]);
    expect(all(edit, (e) => e.type === "input" && e.props.id === "ad-title")[0].props.placeholder).toBe(AD_PLACEHOLDER.title.seeking);
  });
});

describe("the preview's card and the cover's rule", () => {
  it("previewCard: the Dart's title for none, the first photo as the cover, two trades, blanks as none, the build's speaker", async () => {
    const { previewCard, PREVIEW_TITLE } = await import("@/lib/models/adFormWords");
    const { NO_PUBLISHER } = await import("@/lib/models/adCard");
    const { AD_KIND_LABEL } = await import("@/lib/models/sponsoredAd");
    const base = { kind: "offering" as const, title: "   ", price: " ", location: "", services: ["سباكة", "كهرباء", "دهان"], photos: [] };
    const blank = previewCard(base, { publisher: null, postedAt: null, href: "/me/ads" });
    expect(blank).toEqual({
      href: "/me/ads", title: PREVIEW_TITLE, coverImage: null, publisher: NO_PUBLISHER, kindLabel: AD_KIND_LABEL.offering,
      postedAt: null, price: null, place: null, trades: ["سباكة", "كهرباء"],
    });
    const at = new Date("2026-11-01T10:00:00Z");
    const full = previewCard(
      { ...base, kind: "seeking", title: " مطلوب نجار ", price: " 5000 ", location: " جدة ", photos: [{ url: "https://x/b.jpg" }, { url: "https://x/c.jpg" }] },
      { publisher: "  ", postedAt: at, href: "/me/ads" },
    );
    expect(full).toMatchObject({ title: "مطلوب نجار", coverImage: "https://x/b.jpg", publisher: NO_PUBLISHER, kindLabel: AD_KIND_LABEL.seeking, postedAt: at, price: "5000", place: "جدة" });
    expect(previewCard(base, { publisher: "مؤسسة", postedAt: null, href: "/me/ads" }).publisher).toBe("مؤسسة");
  });

  it("promoteCover moves the pressed photo to the front and keeps the rest in order; the cover or a stray index changes nothing", async () => {
    const { promoteCover, coverPickerShown } = await import("@/lib/models/adFormWords");
    const list = ["a", "b", "c", "d"];
    expect(promoteCover(list, 2)).toEqual(["c", "a", "b", "d"]);
    expect(promoteCover(list, 3)).toEqual(["d", "a", "b", "c"]);
    expect(promoteCover(list, 0)).toEqual(list);
    expect(promoteCover(list, 4)).toEqual(list);
    expect(promoteCover(list, -1)).toEqual(list);
    expect(list).toEqual(["a", "b", "c", "d"]);
    // `if (_images.length > 1)`: a choice needs two.
    expect(JOINED).toContain("if (_images.length > 1) ...<Widget>[");
    expect(JOINED).toMatch(/final PickedPhoto promoted = _images\.removeAt\(index\);\n\s*_images\.insert\(0, promoted\);/);
    expect([0, 1, 2, 4].map((n) => coverPickerShown(Array(n).fill("x")))).toEqual([false, false, true, true]);
  });
});

describe("the pieces as drawn", () => {
  it("the intro's words; a banner only with a sentence; the cover marked and pressed, the others pressable; the preview inert", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { AdIntro, AdErrorBanner, CoverPicker, AdPreview } = await import("@/components/me/AdFormParts");
    const { AD_INTRO, AD_COVER, previewCard } = await import("@/lib/models/adFormWords");
    const intro = renderToStaticMarkup(createElement(AdIntro));
    expect(intro).toContain(AD_INTRO.title);
    expect(intro).toContain(AD_INTRO.body);
    expect(renderToStaticMarkup(createElement(AdErrorBanner, { message: null, said: 0 }))).toBe("");
    const banner = renderToStaticMarkup(createElement(AdErrorBanner, { message: "اكتب عنوانًا واضحًا للإعلان", said: 1 }));
    expect(banner).toMatch(/role="alert"[^>]*>[\s\S]*اكتب عنوانًا واضحًا للإعلان/);
    const picker = renderToStaticMarkup(createElement(CoverPicker, { photos: [{ url: "https://x/a.jpg" }, { url: "https://x/b.jpg" }], disabled: false, onPromote: () => {} }));
    const buttons = picker.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toMatch(/disabled=""/);
    expect(buttons[0]).toContain('aria-pressed="true"');
    expect(buttons[1]).not.toMatch(/disabled=""/);
    expect(buttons[1]).toContain('aria-pressed="false"');
    expect(picker.match(new RegExp(`>${AD_COVER.badge}<`, "g")) ?? []).toHaveLength(1);
    expect(picker).toContain(AD_COVER.hint);
    const busy = renderToStaticMarkup(createElement(CoverPicker, { photos: [{ url: "https://x/a.jpg" }, { url: "https://x/b.jpg" }], disabled: true, onPromote: () => {} }));
    expect((busy.match(/<button[^>]*>/g) ?? []).every((b) => /disabled=""/.test(b))).toBe(true);
    const card = previewCard({ kind: "offering", title: "تشطيب فلل", price: "", location: "", services: [], photos: [] }, { publisher: null, postedAt: null, href: "/me/ads" });
    const preview = renderToStaticMarkup(createElement(AdPreview, { card }));
    expect(preview).toMatch(/<ul inert=""/);
    expect(preview).toContain("تشطيب فلل");
  });
});
