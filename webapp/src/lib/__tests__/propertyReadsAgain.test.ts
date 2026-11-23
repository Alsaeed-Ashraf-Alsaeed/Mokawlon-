// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, effects: [] as (() => void)[], shown: null as null | (() => void) }));
const fal = vi.hoisted(() => ({ reads: [] as string[], answer: { ok: true, value: { number: "1100123456", current: true, expiresOn: null, lapsed: false } } as unknown }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.slots)) hooks.slots[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.slots[k], (v: unknown) => { hooks.slots[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.slots[k]) : v; }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.slots)) hooks.slots[k] = { current: initial };
    return hooks.slots[k];
  },
  useCallback: (f: unknown) => f,
  useEffect: (fn: () => void) => { hooks.effects.push(fn); },
}));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ useReadsAgainWhenShown: (read: () => void) => { hooks.shown = read; } }));
vi.mock("@/lib/rega", async (original) => ({
  ...(await original<object>()),
  readFal: async () => { fal.reads.push("GET /rega/fal"); return fal.answer; },
}));

// «عقاراتي» and the two boards read again when shown, as the app's my_properties_page, properties_page and
// marketplace_page do (ReadsAgainWhenShown): through D's one site helper (components/nav/ReadsAgainWhenShown.tsx), which
// hears the tab back in view, a back-forward restore and a return inside the site, at most once per QUIET_MS — where
// each had a visibilitychange listener of its own that heard the first alone.
const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (f: string) => readFileSync(join(ROOT, "mobile-app/lib/ui/pages", f), "utf8");
const site = (f: string) => readFileSync(join(__dirname, "..", "..", f), "utf8");

describe("the property lists read again through D's ReadsAgainWhenShown", () => {
  it("the app's three pages carry the mixin", () => {
    for (const f of ["my_properties_page.dart", "properties_page.dart", "marketplace_page.dart"]) {
      expect(dart(f), f).toMatch(/with [\w<>, ]*ReadsAgainWhenShown/);
    }
  });

  it("«عقاراتي» draws D's component, and its own stand-in is gone", () => {
    const page = site("app/me/properties/page.tsx");
    expect(page).toContain('import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
    expect(page).toContain("<ReadsAgainWhenShown />");
    expect(page).not.toContain("ReadsAgainOnReturn");
    expect(site("components/properties/MyPropertiesChrome.tsx")).not.toContain("visibilitychange");
  });

  it("both boards' scope reads again through the hook, a plain transition that does not dim the board", () => {
    const scope = site("components/boards/BoardScope.tsx");
    expect(scope).toContain("useReadsAgainWhenShown(() => startTransition(() => router.refresh()));");
    expect(scope).not.toContain("visibilitychange");
    for (const board of ["app/properties/(board)/page.tsx", "app/marketplace/(board)/page.tsx"]) {
      expect(site(board), board).toContain("BoardScope");
    }
  });
});

describe("the map, the FAL card and the property form read again through D's helper too (290645dd's siblings)", () => {
  it("the app's three carry the mixin, and each has its readAgain", () => {
    const appFal = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/rega/fal_check_card.dart"), "utf8");
    expect(dart("properties_map_page.dart")).toMatch(/with ReadsAgainWhenShown<PropertiesMapPage>/);
    expect(dart("properties_map_page.dart")).toContain("Future<void> readAgain() => _load(reset: true, quiet: true);");
    expect(dart("property_form_page.dart")).toMatch(/with ReadsAgainWhenShown<PropertyFormPage>/);
    expect(appFal).toMatch(/with ReadsAgainWhenShown<FalCheckCard>/);
  });

  it("the map's pins quietly, through the hook, and no listener of its own", () => {
    const map = site("components/map/PropertiesMap.tsx");
    expect(map).toContain("useReadsAgainWhenShown(() => {\n    read(keyRef.current, true).catch(() => {});\n  });");
    expect(map).not.toContain("visibilitychange");
  });

  it("the form: its Nafath offer and the account read again while Nafath asks (an element beside the form), and no listener", () => {
    const form = site("components/properties/PropertyForm.tsx");
    expect(form).toContain("<ShownAgain read={nafathShownAgain} />");
    // An edit's account too since c4013f8db (its readAgain: `if (_nafathDone) return;`, no longer `_isEditing ||`); the offer a
    // new ad's alone.
    expect(form).toMatch(/const nafathShownAgain = \(\) => \{\s+if \(!api \|\| nafathDone\) return;\s+router\.refresh\(\);\s+if \(nafathAsked\) void askNafathOffer\(\);/);
    expect(form).not.toContain("visibilitychange");
    expect(site("components/properties/ShownAgain.tsx")).toContain("useReadsAgainWhenShown(read);");
  });

  it("the FAL card: its first read its own, then shown again a quiet read that keeps the card on a failure", async () => {
    const card = site("components/properties/FalCheckCard.tsx");
    expect(card).not.toContain("visibilitychange");
    const { FalCheckCard } = await import("@/components/properties/FalCheckCard");
    const told: unknown[] = [];
    const draw = () => { hooks.i = 0; hooks.effects = []; return FalCheckCard({ enabled: true, onChanged: (f) => void told.push(f) }); };
    draw();
    for (const fn of hooks.effects) fn();
    await new Promise((r) => setTimeout(r, 0));
    expect(fal.reads).toEqual(["GET /rega/fal"]);
    expect(told).toHaveLength(1);
    draw();
    fal.answer = { ok: false, code: "unavailable" };
    hooks.shown!();
    await new Promise((r) => setTimeout(r, 0));
    expect(fal.reads).toEqual(["GET /rega/fal", "GET /rega/fal"]);
    // Quiet: a failure tells nobody and keeps what the card holds.
    expect(told).toHaveLength(1);
    expect(hooks.slots[0]).toMatchObject({ number: "1100123456", current: true });
  });
});

