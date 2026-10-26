// منصة مقاولون — where the sponsored-ad composer's contact field starts (the W-5b review's F1): as the app's form starts
// it (`_contact` in sponsored_ad_form_page.dart), the ad's own number on an edit and empty otherwise, never the
// publisher's login number. On the new backend an advert with none shows no call button (0100, the owner's decision
// BC), so a pre-filled login number was published by a save that typed nothing. The form runs as a function, its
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

async function contactField(props: Record<string, unknown>): Promise<unknown> {
  const { AdForm } = await import("@/components/me/AdForm");
  const { AD_LIMITS } = await import("@/lib/models/sponsoredAd");
  const inputs = all(AdForm(props as never), (e) => e.type === "input" && e.props.maxLength === AD_LIMITS.contactPhone);
  expect(inputs, "one contact field").toHaveLength(1);
  return inputs[0].props.value;
}

describe("the contact field's first value", () => {
  it("a new ad: empty, in a build for the new backend (no owner) and in a Firebase build (the owner's snapshot holds the login number)", async () => {
    expect(await contactField({ owner: null })).toBe("");
    expect(await contactField({ owner: { phone: LOGIN, name: "مؤسسة", imageUrl: "" } })).toBe("");
  });

  it("an edit: the advert's own number; an advert with none stays empty, so a save that types nothing sends none", async () => {
    const { adFromMine } = await import("@/lib/data/myAdDetail");
    const mine = {
      id: "a-1", slug: "s", title: "سباكة", details: "د", kind: "offering" as const, priceText: "", price: null, status: "approved", reviewNote: "",
      isActive: true, ownerVisible: true, cityId: 10, tradeIds: [], postedAt: "2026-10-20T10:00:00.000Z", expiresAt: null, contactPhone: null,
      photos: [],
    };
    const none = adFromMine(mine as never, { place: "الرياض", trades: [] }).ad;
    expect([none.contactPhone, none.publisherPhone], "nothing of the publisher's number carried").toEqual(["", ""]);
    expect(await contactField({ owner: null, existing: none })).toBe("");
    expect(await contactField({ owner: null, existing: adFromMine({ ...mine, contactPhone: TYPED } as never, { place: null, trades: [] }).ad })).toBe(TYPED);
    expect(await contactField({ owner: { phone: LOGIN, name: "", imageUrl: "" }, existing: none })).toBe("");
  });

  it("the page hands the form no number of the visitor's: the form takes none", () => {
    const form = readFileSync(join(__dirname, "..", "..", "components/me/AdForm.tsx"), "utf8");
    expect(form).toContain('const [contactPhone, setContactPhone] = useState(existing?.contactPhone ?? "");');
    expect(form).not.toMatch(/^\s*phone,$|phone: string;/m);
  });
});
