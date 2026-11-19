// منصة مقاولون — the property form's last step on the new backend (0484; the owner, 18 Nov 2026), as
// property_form_page.dart asks it (b5043e46, 2cb319ce, 83ddc56a): «تحقق الآن» on the ad licence for the number, type and
// city the ad is sent with, the edited ad's own check standing while those are its own, a broker's FAL once per account,
// «مفوّض عن المالك» only on an ad that has it, no date asked, no contact number asked, and the cap of five said first.
// The rules are a pure function; the form is called as a function, its state held by stand-ins that record each set.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sets = vi.hoisted(() => ({ calls: [] as unknown[], engine: 0 }));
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
vi.mock("@/components/properties/propertyChoice", () => ({ loadPropertyEngine: async () => { sets.engine++; return {}; } }));

import { licenceState, type AdCheck } from "@/components/properties/PropertyForm";
import { MAX_PENDING_PROPERTIES, TOO_MANY_PENDING_PROPERTIES } from "@/components/properties/propertyCap";
import { adCheckKey } from "@/lib/rega";
import { MAX_PENDING_PROPERTIES as CORE_CAP } from "../../../../backend/core/src/property-write.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const FORM = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");

const NOW = Date.parse("2026-11-19T09:00:00+03:00");
const base = { number: "7200012345", typeKey: "villa", city: "الرياض", role: "owner" as const, isWanted: false, check: null, fal: null, now: NOW };
const fits = (over: Partial<AdCheck> = {}): AdCheck => ({ checkId: "c1", expiresOn: "2027-01-01", key: adCheckKey("7200012345", "villa", "الرياض"), at: NOW, ...over });
const theirs = {
  adLicenceChecked: true, adLicenseNumber: "7200012345", propertyType: "villa", city: "الرياض", advertiserRole: "owner" as const,
  offerGroup: "sale" as const, adLicenseExpiry: "2027-01-01T00:00:00+03:00",
};

describe("the licence rules (licenceState)", () => {
  it("a new ad: unchecked until a check fits, and the send names that check", () => {
    expect(licenceState(base)).toMatchObject({ adOk: false, checkId: null, roles: ["owner", "broker"], falNeeded: false });
    expect(licenceState({ ...base, check: fits() })).toMatchObject({ adOk: true, fits: true, checkId: "c1" });
  });

  it("the ✓ goes the moment the number, the type or the city changes", () => {
    for (const change of [{ number: "7200099999" }, { typeKey: "duplex" }, { city: "جدة" }]) {
      expect(licenceState({ ...base, ...change, check: fits() }), JSON.stringify(change)).toMatchObject({ adOk: false, checkId: null });
    }
  });

  it("an edit's own check stands while its licence is live and the number, type and city are its own: no check is named", () => {
    expect(licenceState({ ...base, existing: theirs })).toMatchObject({ stands: true, adOk: true, checkId: null });
    expect(licenceState({ ...base, existing: theirs, check: fits() }).checkId).toBeNull();
    expect(licenceState({ ...base, existing: { ...theirs, adLicenseExpiry: "2026-11-19T00:00:00+03:00" } }).stands).toBe(false);
    expect(licenceState({ ...base, existing: { ...theirs, adLicenceChecked: false } }).stands).toBe(false);
    expect(licenceState({ ...base, existing: theirs, city: "جدة" }).stands).toBe(false);
  });

  it("a broker's FAL is asked when an ad BECOMES a broker's, never on a «مطلوب», and is ok once current", () => {
    expect(licenceState({ ...base, role: "broker" }).falNeeded).toBe(true);
    expect(licenceState({ ...base, role: "broker", existing: theirs }).falNeeded).toBe(true);
    expect(licenceState({ ...base, role: "broker", existing: { ...theirs, advertiserRole: "broker" } }).falNeeded).toBe(false);
    expect(licenceState({ ...base, role: "broker", isWanted: true }).falNeeded).toBe(false);
    const fal = { number: "1100", current: true, expiresOn: null, lapsed: false };
    expect(licenceState({ ...base, role: "broker", fal }).falOk).toBe(true);
    expect(licenceState({ ...base, role: "broker", fal: { ...fal, current: false } }).falOk).toBe(false);
  });

  it("«مفوّض عن المالك» only on an ad that already has it", () => {
    expect(licenceState({ ...base, existing: { ...theirs, advertiserRole: "agent" } }).roles).toEqual(["owner", "broker", "agent"]);
  });

  it("a «مطلوب» names no check", () => {
    expect(licenceState({ ...base, isWanted: true, check: fits() }).checkId).toBeNull();
  });
});

describe("the words are the app's", () => {
  it("the cap: five, the server's and the app's, in the app's sentence", () => {
    expect(MAX_PENDING_PROPERTIES).toBe(CORE_CAP);
    expect(readFileSync(join(ROOT, "mobile-app/lib/logic/properties_cubit/properties_cubit.dart"), "utf8"))
      .toContain(`static const int maxPendingPerUser = ${MAX_PENDING_PROPERTIES};`);
    expect(FORM).toContain("'لديك ${PropertiesCubit.maxPendingPerUser} إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد'");
    expect(TOO_MANY_PENDING_PROPERTIES).toBe(`لديك ${MAX_PENDING_PROPERTIES} إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد`);
  });

  it("the agent's FAL, the hints", () => {
    for (const w of ["رقم رخصة فال مطلوب للمفوّض عن المالك", "مثال: 7200012345", "مثال: 1100012345", "'رقم الترخيص'"]) {
      expect(FORM).toContain(w.startsWith("'") ? w : `'${w}'`);
    }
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

async function form(as: string, props: Record<string, unknown> = {}) {
  vi.resetModules();
  vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", as);
  const { PropertyForm } = await import("@/components/properties/PropertyForm");
  return PropertyForm({ phone: "", owner: null, ...props } as never);
}

describe("the form, on the new backend", () => {
  afterEach(() => { vi.unstubAllEnvs(); sets.calls = []; sets.engine = 0; });

  it("no date, no contact number; the «تحقق الآن» row; no «مفوّض» on a new ad", async () => {
    const tree = await form("api");
    expect(all(tree, (e) => e.type === "input" && e.props.type === "date")).toHaveLength(0);
    expect(all(tree, (e) => e.type === "input" && e.props.id === "prop-contact")).toHaveLength(0);
    expect(all(tree, (e) => name(e.type) === "RegaCheckRow").map((e) => e.props.name)).toEqual(["adLicence"]);
    const chips = all(tree, (e) => e.type === "button" && (e.props.children === "مفوّض عن المالك"));
    expect(chips).toHaveLength(0);
  });

  it("CONTROL, a Firebase build: its date, its contact field and all three roles", async () => {
    const tree = await form("firebase");
    expect(all(tree, (e) => e.type === "input" && e.props.type === "date")).toHaveLength(1);
    expect(all(tree, (e) => e.type === "input" && e.props.id === "prop-contact")).toHaveLength(1);
    expect(all(tree, (e) => name(e.type) === "RegaCheckRow")).toHaveLength(0);
    expect(all(tree, (e) => e.type === "button" && e.props.children === "مفوّض عن المالك")).toHaveLength(1);
  });

  it("at the cap, a send says so first and loads nothing; under it, it goes on to the checks", async () => {
    vi.stubGlobal("window", { scrollTo: () => {} });
    try {
      const send = async (pendingCount: number) => {
        sets.calls = [];
        const tree = await form("api", { pendingCount });
        const [el] = all(tree, (e) => e.type === "form");
        await (el.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
        return sets.calls;
      };
      expect(await send(MAX_PENDING_PROPERTIES)).toContain(TOO_MANY_PENDING_PROPERTIES);
      expect(sets.engine).toBe(0);
      const under = await send(MAX_PENDING_PROPERTIES - 1);
      expect(under).not.toContain(TOO_MANY_PENDING_PROPERTIES);
      expect(under).toContain("اختر نوع العقار");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the composer page hands the form the count the server caps", () => {
  // Read from the page's source, as contactHint.test.ts reads it: the composer runs a database read this file has no
  // stand-in for. The count is core's own statement, in the visitor's one transaction (currentMe's `also`).
  it("a new ad's count, by core's PROPERTY_PENDING_CAP_SQL, reaches the form", () => {
    const page = readFileSync(join(__dirname, "..", "..", "app/me/properties/new/page.tsx"), "utf8");
    const api = page.slice(page.indexOf("async function apiComposer("), page.indexOf("export default async function"));
    expect(api).toMatch(/currentMe\(async \(tx\) => \{\s*const \{ rows: \[waiting\] \} = await tx\.query\(PROPERTY_PENDING_CAP_SQL, \[MAX_PENDING_PROPERTIES\]\);/);
    expect(api).toContain("pendingCount: found.also,");
    expect(page).toContain("pendingCount={pendingCount}");
  });
});
