// منصة مقاولون — what the property and ad forms say of an empty contact number, by the build (W-5d). On the new
// backend an advert with no number has no call and no WhatsApp (0080, 0090, 0100; the owner's answer BC), so the
// property form's «اتركه فارغًا لاستخدام رقم حسابك» and the account's number as the field's hint promised a fallback no
// page of that build makes. Each form now says what an empty field does there: the ad form, in the words the app's ad
// form says on its API build (agreed with the phone lane, P-23) — an ad page has no other door; the property form, in
// the app's property form's words since J-2a, «اختياري — بدونه لا يظهر في الإعلان إلا زر المراسلة», since the property
// page offers «مراسلة» by the advert there (W-14c), its one door with no number. Both read against the app's own files.
// A Firebase build keeps its words — the CONTROL, so the build is what decides. The forms run as functions, their
// state held by stand-ins for React's hooks.
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, () => {}],
  useMemo: (f: () => unknown) => f(),
  useRef: (initial: unknown) => ({ current: initial }),
  // Effects do not run when the form is called as a function.
  useEffect: () => {},
  // As the server renders it: the server's snapshot (the property form's licence bounds, drawn once hydrated).
  useSyncExternalStore: (_subscribe: unknown, _client: unknown, server?: () => unknown) => server?.(),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ replace: () => {}, push: () => {} }) }));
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
function text(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  if (!node || typeof node !== "object" || !("props" in node)) return "";
  return text((node as El).props.children);
}

// Declared in backend/etl/fixtures/known-numbers.txt.
const LOGIN = "+966590008011";
const AGREED = "اختياري — بدونه لا تظهر أزرار التواصل في الإعلان";
const PROPERTY = "اختياري — بدونه لا يظهر في الإعلان إلا زر المراسلة";
const APP = join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages");
const FIREBASE_PROMISE = "اختياري — اتركه فارغًا لاستخدام رقم حسابك";

async function built(as: string) {
  vi.resetModules();
  vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", as);
  const { PropertyForm } = await import("@/components/properties/PropertyForm");
  const { AdForm } = await import("@/components/me/AdForm");
  const { AD_LIMITS } = await import("@/lib/models/sponsoredAd");
  const property = PropertyForm({ phone: LOGIN, owner: as === "api" ? null : { phone: LOGIN, name: "مؤسسة", imageUrl: "" } } as never);
  const labels = all(property, (e) => e.type === "label" && e.props.htmlFor === "prop-contact");
  const inputs = all(property, (e) => e.type === "input" && e.props.id === "prop-contact");
  // The new backend's property form asks no number, as the app's (owner, 10 Nov 2026: contact through the app only);
  // a Firebase build keeps its one field and its label.
  expect([labels.length, inputs.length], "the property form's contact fields and labels").toEqual(as === "api" ? [0, 0] : [1, 1]);
  const ad = AdForm({ owner: null } as never);
  const field = all(ad, (e) => e.type === "label" && all(e.props.children, (c) => c.type === "input" && c.props.maxLength === AD_LIMITS.contactPhone).length === 1);
  expect(field, "the ad form's one contact field").toHaveLength(1);
  const caption = all(field[0].props.children, (e) => e.type === "span" && String(e.props.className).includes("font-medium"));
  expect(caption, "its caption").toHaveLength(1);
  return { propertyLabel: labels[0] ? text(labels[0]) : null, placeholder: inputs[0]?.props.placeholder, adLabel: text(caption[0]) };
}

describe("the contact field says what an empty number does", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("the agreed words are the module's, character for character, and the app's forms say them", async () => {
    const { CONTACT_HINT_NEW_BACKEND, CONTACT_HINT_PROPERTY_NEW_BACKEND } = await import("@/lib/contactHint");
    expect(CONTACT_HINT_NEW_BACKEND).toBe(AGREED);
    expect(CONTACT_HINT_PROPERTY_NEW_BACKEND).toBe(PROPERTY);
    // The app's ad form stopped asking for the number too (owner, 10 Nov 2026: contact is through the app only; the
    // sponsored advert's page opens «مراسلة» by the advert now). The site's ad form still asks it: its half is parked,
    // the site being paused until the app ships. Pinned as it stands, so the app's field coming back is seen.
    expect(readFileSync(join(APP, "sponsored_ad_form_page.dart"), "utf8"), "the app's ad form no longer asks").not.toContain(`'${AGREED}'`);
    // The app's property form stopped asking for the number (owner, 10 Nov 2026: contact is through the app only —
    // no call, no WhatsApp between users), and the site's, on the new backend, with it (phase 2): pinned, so the app's
    // field coming back is seen.
    expect(readFileSync(join(APP, "property_form_page.dart"), "utf8"), "the app's property form no longer asks").not.toContain(`'${PROPERTY}'`);
  });

  it("a build for the new backend: the ad form says no number means no contact buttons; the property form asks no number at all, as the app's", async () => {
    const f = await built("api");
    expect(f.propertyLabel, "no contact field on the property form").toBeNull();
    expect(f.placeholder, "no account's number as the hint").toBeUndefined();
    expect(f.adLabel.replace(/\s+/g, " ").trim()).toBe(`رقم التواصل (${AGREED})`);
  });

  // The review of W-5d, W1: with the hint gone the new backend's composer had no use for the visitor's number, and a prop
  // of a client component is in the page — so it hands the form none, in either of its two returns, nor in the edited
  // advert it builds. Read from the page's source, as adFormContact.test.ts reads AdForm's: the composer runs a database
  // read this file has no stand-in for.
  it("the new backend's composer hands the form no number of the visitor's; Firebase's still does", () => {
    const page = readFileSync(join(__dirname, "..", "..", "app/me/properties/new/page.tsx"), "utf8");
    const api = page.slice(page.indexOf("async function apiComposer("), page.indexOf("export default async function"));
    expect(api.length, "apiComposer was not found").toBeGreaterThan(200);
    expect(api.match(/\bphone: "",/g) ?? [], "both returns hand an empty number").toHaveLength(2);
    expect(api).toContain('propertyFromMine(mine, place, "")');
    expect(api, "the composer reads the visitor's number").not.toMatch(/\bme\.phone\b/);
    const firebase = page.slice(page.indexOf("async function firebaseComposer("), page.indexOf("async function apiComposer("));
    expect(firebase, "control: Firebase's composer hands the account's number, as its placeholder there").toMatch(/\n\s+phone,\n/);
  });

  it("CONTROL, a Firebase build: the property form keeps its promise and the account's number as its hint, the ad form its bare label", async () => {
    for (const as of ["firebase", ""]) {
      const f = await built(as);
      expect(f.propertyLabel, as).toContain(`(${FIREBASE_PROMISE})`);
      expect(f.propertyLabel, as).not.toContain(AGREED);
      expect(f.propertyLabel, as).not.toContain(PROPERTY);
      expect(f.placeholder, as).toBe(LOGIN);
      expect(f.adLabel.trim(), as).toBe("رقم التواصل");
    }
  });
});
