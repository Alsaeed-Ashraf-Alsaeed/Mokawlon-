// منصة مقاولون — the sponsored-ad composer's contact number (the W-5b review's F1, then the owner's rule of 10 Nov 2026:
// contact is through the app only): the app's form asks no number since a1a4eb79 — a new advert carries none and an edit
// sends the stored one back (`_contact` in sponsored_ad_form_page.dart), never the publisher's login number. The site's
// form is the same: no field, and the number it sends is the advert's own or none. The form runs as a function, its
// state held by a stand-in for React's useState that keeps each initial value.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, () => {}],
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ replace: () => {} }) }));
vi.mock("next/image", () => ({ default: function Image() { return null; } }));
const sent = vi.hoisted(() => ({ fields: [] as { contactPhone: string }[] }));
vi.mock("@/components/me/adFormChoice", () => ({
  loadAdFormEngine: async () => ({
    publish: async (f: { contactPhone: string }) => { sent.fields.push(f); return { ok: true }; },
    resubmit: async (_e: unknown, f: { contactPhone: string }) => { sent.fields.push(f); return { ok: true }; },
    upload: async () => ({ url: "", uploadId: null }),
  }),
}));

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

// Declared in backend/etl/fixtures/known-numbers.txt.
const LOGIN = "+966590008011";
const TYPED = "+966552170043";

const APP_FORM = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/sponsored_ad_form_page.dart"), "utf8");

/** Every box the form draws that could take a number: none is the contact's. */
async function contactInputs(props: Record<string, unknown>): Promise<El[]> {
  const { AdForm } = await import("@/components/me/AdForm");
  const { AD_LIMITS } = await import("@/lib/models/sponsoredAd");
  const form = AdForm(props as never);
  const texts = all(form, (e) => typeof e.props.children === "string" && (e.props.children as string).includes("رقم التواصل"));
  expect(texts, "no «رقم التواصل» caption").toHaveLength(0);
  return all(form, (e) => e.type === "input" && (e.props.maxLength === AD_LIMITS.contactPhone || e.props.inputMode === "tel"));
}

/** What a send of this form hands its engine, as the contact. */
async function sentContact(props: Record<string, unknown>): Promise<string> {
  const { AdForm } = await import("@/components/me/AdForm");
  sent.fields.length = 0;
  const [form] = all(AdForm(props as never), (e) => e.type === "form");
  (form.props.onSubmit as (e: { preventDefault(): void }) => void)({ preventDefault() {} });
  await vi.waitFor(() => expect(sent.fields).toHaveLength(1));
  return sent.fields[0].contactPhone;
}

describe("the contact number", () => {
  it("the app's form asks none: no field, no hint, nothing typed — what it sends is the stored one", () => {
    expect(APP_FORM).not.toContain("رقم التواصل");
    expect(APP_FORM).toContain("_contact = TextEditingController(text: existing?.contactPhone ?? '');");
    expect(APP_FORM).toContain("contactPhone: _contact.text.trim(),");
    expect(APP_FORM).not.toMatch(/controller: _contact\b/);
  });

  it("the site's form draws no contact field, for a new ad or an edit, on either build's owner", async () => {
    const { adFromMine } = await import("@/lib/data/myAdDetail");
    const mine = {
      id: "a-1", slug: "s", title: "سباكة الرياض", details: "تمديدات وصيانة شاملة للمنازل والفلل", kind: "offering" as const, priceText: "",
      price: null, status: "approved", reviewNote: "", isActive: true, ownerVisible: true, cityId: 10, tradeIds: [],
      postedAt: "2026-10-20T10:00:00.000Z", expiresAt: null, contactPhone: TYPED, photos: [],
    };
    const edit = adFromMine(mine as never, { place: "الرياض", trades: [] }).ad;
    expect(await contactInputs({ owner: null })).toHaveLength(0);
    expect(await contactInputs({ owner: { phone: LOGIN, name: "مؤسسة", imageUrl: "" } })).toHaveLength(0);
    expect(await contactInputs({ owner: null, existing: edit })).toHaveLength(0);
  });

  it("an edit sends the advert's own number back; one with none sends none — never the publisher's login number", async () => {
    const { adFromMine } = await import("@/lib/data/myAdDetail");
    const mine = {
      id: "a-1", slug: "s", title: "سباكة الرياض", details: "تمديدات وصيانة شاملة للمنازل والفلل", kind: "offering" as const, priceText: "",
      price: null, status: "approved", reviewNote: "", isActive: true, ownerVisible: true, cityId: 10, tradeIds: [],
      postedAt: "2026-10-20T10:00:00.000Z", expiresAt: null, contactPhone: null, photos: [],
    };
    const none = adFromMine(mine as never, { place: "الرياض", trades: [] }).ad;
    expect([none.contactPhone, none.publisherPhone], "nothing of the publisher's number carried").toEqual(["", ""]);
    expect(await sentContact({ owner: null, existing: none })).toBe("");
    expect(await sentContact({ owner: { phone: LOGIN, name: "", imageUrl: "" }, existing: none })).toBe("");
    expect(await sentContact({ owner: null, existing: adFromMine({ ...mine, contactPhone: TYPED } as never, { place: "الرياض", trades: [] }).ad })).toBe(TYPED);
  });

  it("a new ad starts with none, and the page hands the form no number of the visitor's", () => {
    const form = readFileSync(join(__dirname, "..", "..", "components/me/AdForm.tsx"), "utf8");
    expect(form).toContain('const contactPhone = existing?.contactPhone ?? "";');
    expect(form).not.toMatch(/setContactPhone|^\s*phone,$|phone: string;/m);
  });
});
