// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A SIGNED-IN PRESS ON A PROPERTY ADVERT, A LISTING AND A PROJECT SAYS THE APP'S WORDS (round 17, round 2; the lead's decision on batch S's
// report). The toggle on those pages (`SaveToggleLive`) said nothing after a press, and the project's said «حفظ هذا المشروع» where the app's
// bookmark says «حفظ الطلب». Now each says what the app's button says, from the one definition the heart on a contractor and the bookmark on
// a card share (`lib/models/savedWords.ts`): the heart's two tooltips and its two SnackBars (save_property_button.dart,
// save_listing_button.dart, save_contractor_button.dart: one pair, two seconds), and the bookmark's (save_request_button.dart). A press the
// list took says its word; one it refused puts the toggle back and says nothing, so the word never contradicts the toggle (the contractor's
// heart, which keeps a refused press as the app's does, is keptPress.test.ts's). No guest SAVING: this half is the signed-in visitor's alone
// (`SaveToggle`'s gate hands a guest the button that only says «سجل الدخول لاستخدام حسابك», saveToggle.test.ts). Held by value: the toggle runs as a function with React's state stood in, its engine stood in,
// and the toast recorded.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Set<number>(), e: 0, held: false }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
  // The page's held context (`HiddenFromOwner readsEarly`): what the toggle reads; true while the owner-only read is out.
  useContext: () => hooks.held,
}));
const said = vi.hoisted(() => ({ calls: [] as Array<[string, { tone?: string; duration?: number }]> }));
vi.mock("@/components/ui/toastStore", () => ({
  toast: (message: string, options: { tone?: string; duration?: number }) => { said.calls.push([message, options]); },
}));
const engine = vi.hoisted(() => ({ opened: false as boolean | null, setTo: true as boolean | null, open: vi.fn(), set: vi.fn() }));
vi.mock("@/components/save/saveChoice", () => ({ loadSaveEngine: async () => engine }));

import { SaveToggleLive, sayPressed } from "@/components/SaveToggleLive";
import type { SavedKind } from "@/lib/models/saved";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib/ui", p), "utf8");
const site = (p: string) => readFileSync(join(ROOT, "webapp/src", p), "utf8");
const ID = "01890a5d-ac96-774b-bcce-b302099d0001";
const settle = () => new Promise((r) => setTimeout(r, 0));

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  // The button the toggle hands to the one button component (`SaveToggleButton`, shared with the guest's) has no state: run in place.
  if (typeof el.type === "function" && (el.type as { name?: string }).name === "SaveToggleButton") all((el.type as (p: object) => unknown)(el.props), pick, out);
  all(el.props.children, pick, out);
  return out;
}

beforeEach(() => {
  hooks.states = []; hooks.effects.clear(); said.calls.length = 0; hooks.held = false;
  engine.opened = false; engine.setTo = true;
  engine.open.mockReset().mockImplementation(async () => engine.opened);
  engine.set.mockReset().mockImplementation(async () => engine.setTo);
});
afterEach(() => { vi.unstubAllGlobals(); });

/** The toggle of a kind, mounted and opened: what it draws, as a function of its state. */
async function toggle(kind: SavedKind) {
  const draw = () => { hooks.i = 0; hooks.e = 0; return SaveToggleLive({ kind, itemId: ID }); };
  draw();
  await settle(); await settle();
  const button = () => all(draw(), (e) => e.type === "button")[0];
  return { button, press: async () => { await (button().props.onClick as () => Promise<void>)(); } };
}

describe("the words are the app's, each in its Dart line", () => {
  const property = dart("widgets/properties/save_property_button.dart");
  const listing = dart("widgets/marketplace/save_listing_button.dart");
  const contractor = dart("widgets/request/save_contractor_button.dart");
  const request = dart("widgets/request/save_request_button.dart");

  it("the three hearts say one pair of tooltips and one pair of SnackBars, for two seconds", async () => {
    const { HEART_TIP, HEART_SAID, HEART_SAID_MS } = await import("@/lib/models/savedWords");
    expect([HEART_TIP.on, HEART_TIP.off, HEART_SAID.on, HEART_SAID.off, HEART_SAID_MS])
      .toEqual(["إزالة من المفضلة", "حفظ في المفضلة", "تمت الإضافة إلى المفضلة", "تمت الإزالة من المفضلة", 2000]);
    for (const [name, src] of [["property", property], ["listing", listing], ["contractor", contractor]] as const) {
      expect(src, name).toContain(`tooltip: saved ? '${HEART_TIP.on}' : '${HEART_TIP.off}',`);
      expect(src, name).toMatch(new RegExp(`nowSaved\\s+\\? '${HEART_SAID.on}'\\s+: '${HEART_SAID.off}',`));
      expect(src, name).toContain("duration: const Duration(seconds: 2),");
    }
  });

  it("the project's bookmark says «حفظ الطلب» and «إزالة من الطلبات المحفوظة», and «حُفظ الطلب — تجده في «الطلبات المحفوظة»» / «أُزيل الطلب من المحفوظة»", async () => {
    const { SAVE_TIP, SAVED_SAID, SAVED_SAID_MS } = await import("@/lib/models/savedWords");
    expect([SAVE_TIP.on, SAVE_TIP.off, SAVED_SAID.on, SAVED_SAID.off, SAVED_SAID_MS])
      .toEqual(["إزالة من الطلبات المحفوظة", "حفظ الطلب", "حُفظ الطلب — تجده في «الطلبات المحفوظة»", "أُزيل الطلب من المحفوظة", 2000]);
    expect(request).toContain(`tooltip: saved ? '${SAVE_TIP.on}' : '${SAVE_TIP.off}',`);
    expect(request).toMatch(new RegExp(`nowSaved\\s+\\? '${SAVED_SAID.on}'\\s+: '${SAVED_SAID.off}',`));
    expect(request).toContain("duration: const Duration(seconds: 2),");
  });

  it("one definition: the toggle, the contractor's heart and the card's bookmark read `savedWords.ts`, and none keeps a copy of its own", () => {
    const words = site("lib/models/savedWords.ts");
    for (const w of ["HEART_TIP", "HEART_SAID", "SAVE_TIP", "SAVED_SAID"]) expect(words, w).toContain(`export const ${w} =`);
    expect(site("components/SaveToggleLive.tsx")).toContain('from "@/lib/models/savedWords";');
    expect(site("components/contractors/savedContractors.ts")).toContain('import { HEART_SAID, HEART_SAID_MS, HEART_TIP } from "@/lib/models/savedWords";');
    expect(site("components/requests/CardSaveButton.tsx")).toContain('import { SAVE_TIP, SAVED_SAID, SAVED_SAID_MS } from "@/lib/models/savedWords";');
    for (const file of ["components/SaveToggleLive.tsx", "components/contractors/savedContractors.ts", "components/requests/CardSaveButton.tsx"]) {
      // As a string of code (a comment may name them).
      expect(site(file), file).not.toContain('"تمت الإضافة إلى المفضلة"');
      expect(site(file), file).not.toContain('"حُفظ الطلب — تجده في «الطلبات المحفوظة»"');
      expect(site(file), file).not.toContain('"حفظ الطلب"');
    }
  });
});

describe("what each page's toggle says and draws", () => {
  const WORDS: Record<SavedKind, { off: string; on: string; said: [string, string] }> = {
    savedProperties: { off: "حفظ في المفضلة", on: "إزالة من المفضلة", said: ["تمت الإضافة إلى المفضلة", "تمت الإزالة من المفضلة"] },
    savedGoods: { off: "حفظ في المفضلة", on: "إزالة من المفضلة", said: ["تمت الإضافة إلى المفضلة", "تمت الإزالة من المفضلة"] },
    saved: { off: "حفظ في المفضلة", on: "إزالة من المفضلة", said: ["تمت الإضافة إلى المفضلة", "تمت الإزالة من المفضلة"] },
    savedRequests: { off: "حفظ الطلب", on: "إزالة من الطلبات المحفوظة", said: ["حُفظ الطلب — تجده في «الطلبات المحفوظة»", "أُزيل الطلب من المحفوظة"] },
  };

  for (const kind of Object.keys(WORDS) as SavedKind[]) {
    it(`${kind}: its tooltip, then the word for a save the list took (two seconds), then the other word for the unsave`, async () => {
      const w = WORDS[kind];
      const t = await toggle(kind);
      expect([t.button().props["aria-label"], t.button().props.title, t.button().props["aria-pressed"]]).toEqual([w.off, w.off, false]);
      expect(said.calls, "nothing is said before a press").toEqual([]);
      await t.press();
      expect(engine.set).toHaveBeenLastCalledWith(kind, ID, true);
      expect(said.calls).toEqual([[w.said[0], { tone: "success", duration: 2000 }]]);
      expect([t.button().props["aria-label"], t.button().props["aria-pressed"]]).toEqual([w.on, true]);
      engine.setTo = false;
      await t.press();
      expect(engine.set).toHaveBeenLastCalledWith(kind, ID, false);
      expect(said.calls[1]).toEqual([w.said[1], { tone: "info", duration: 2000 }]);
      expect([t.button().props["aria-label"], t.button().props["aria-pressed"]]).toEqual([w.off, false]);
    });
  }

  it("a press the list refused puts the toggle back and says nothing: the word never contradicts what the toggle shows", async () => {
    const t = await toggle("savedProperties");
    engine.setTo = false; // L2 refused: the engine answers «not saved»
    await t.press();
    expect(said.calls).toEqual([]);
    expect(t.button().props["aria-pressed"]).toBe(false);
  });

  it("a press refused as one's own profile takes the toggle away and says nothing", async () => {
    const t = await toggle("saved");
    engine.setTo = null;
    await t.press();
    expect(said.calls).toEqual([]);
    expect(all((() => { hooks.i = 0; hooks.e = 0; return SaveToggleLive({ kind: "saved", itemId: ID }); })(), (e) => e.type === "button")).toEqual([]);
  });

  it("sayPressed is the toast's own shape: success for a save, info for an unsave, the app's two seconds", () => {
    const calls: Array<[string, unknown]> = [];
    sayPressed("savedRequests", true, (m, o) => calls.push([m, o]));
    sayPressed("savedGoods", false, (m, o) => calls.push([m, o]));
    expect(calls).toEqual([
      ["حُفظ الطلب — تجده في «الطلبات المحفوظة»", { tone: "success", duration: 2000 }],
      ["تمت الإزالة من المفضلة", { tone: "info", duration: 2000 }],
    ]);
  });
});

describe("held while the owner-only read is out (INT-L2, the review's L1): the list is read at once, nothing is drawn", () => {
  it("under the page's hold the toggle has already asked its list, draws nothing, and draws as soon as the hold lifts, with no second read", async () => {
    hooks.held = true;
    const t = await toggle("savedProperties");
    expect(engine.open, "the saved read went out beside the owner's").toHaveBeenCalledTimes(1);
    expect(t.button(), "and nothing is drawn").toBeUndefined();
    hooks.held = false;
    expect(t.button().props["aria-pressed"]).toBe(false);
    expect(engine.open, "lifting the hold reads nothing").toHaveBeenCalledTimes(1);
  });

  it("the same for the project's toggle, which the review measured on its own page", async () => {
    hooks.held = true;
    const t = await toggle("savedRequests");
    expect(engine.open).toHaveBeenCalledWith("savedRequests", ID);
    expect(t.button()).toBeUndefined();
  });
});

describe("signed-in only: the live half saves for an account alone, and no guest saving is added", () => {
  it("the live half is reached for an account alone, and the engines are the build's, not the browser's storage", () => {
    const gate = site("components/SaveToggle.tsx");
    expect(gate).toContain('if (builtSignIn === "api" ? !marked : !uid) return null;');
    const live = site("components/SaveToggleLive.tsx");
    expect(live).not.toContain("localStorage");
    expect(live).not.toContain("guestSaved");
  });
});
