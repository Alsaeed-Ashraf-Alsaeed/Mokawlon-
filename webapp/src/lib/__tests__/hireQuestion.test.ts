// منصة مقاولون — «قبول» on an offer asks first, as the app's applications_section.dart `_approve` asks (7ae3a4f6, 0489):
// while the customer's own price still waits on the contractor, «سعرك المقترح X ريال لم يُرد عليه بعد، سيتم القبول بسعر
// المقاول Y ريال. متابعة؟» with «إلغاء» / «متابعة»; then «قبول المقاول» with the figure, «إلغاء» / «قبول»; only the last
// «قبول» files the hire. Both are V's Dialog. OffersList runs as a function, its state held by stand-ins for React's
// hooks, so a press is the handler the browser calls; the Dialog is read off the tree by its props, as React would draw it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
const engine = vi.hoisted(() => ({ asked: [] as string[] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/components/offers/offersChoice", () => ({
  loadOffersEngine: async () => ({
    approve: async (_p: unknown, o: { contractorName: string }) => (engine.asked.push(`approve ${o.contractorName}`), { ok: true }),
  }),
}));

import { OfferCard, OffersList } from "@/components/me/OffersList";
import { Dialog } from "@/components/ui/Dialog";
import { applicationFromJson } from "@/lib/models/application";

type El = { type: unknown; props: Record<string, unknown> };
const drawn = (el: El) => el.type === OfferCard || (typeof el.type === "function" && el.type.name === "Door");
function all(node: unknown, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, match, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (drawn(el)) return all((el.type as (p: unknown) => unknown)(el.props), match, out);
  if (match(el)) out.push(el);
  all(el.props.children, match, out);
  // The Dialog's answers are a prop of its own, not its children.
  if (el.props.actions) all(el.props.actions, match, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

const at = new Date(Date.now() - 3_600_000).toISOString();
const offer = (rounds: Array<{ by: string; kind: string; price: number }>) => ({
  ...applicationFromJson({
    contractorName: "مؤسسة السباكة", status: "pending", price: 200000, date: at,
    rounds: rounds.map((r) => ({ ...r, durationDays: 0, note: "", at })),
  }, "+966590008011"),
  apiId: "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a11",
});
let shown = offer([]);
let pages: { wholeList?: boolean } = {};
const draw = () => {
  hooks.i = 0;
  return OffersList({ offers: [shown], customerPhone: "+966590008020", serviceDate: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a09", requestIsOpen: true, projectStatus: "open", ...pages }) as unknown;
};
const dialog = () => all(draw(), (el) => el.type === Dialog)[0];
/** The Dialog as it stands: open or not, its title, its description, its answers' words. */
const asked = () => {
  const d = dialog();
  // The hire's question is its words, as the Dialog is given them: the Dialog's description scrolls (df21c3a70).
  const body = d.props.description == null ? null : typeof d.props.description === "string" ? d.props.description : text(d.props.description);
  return { open: d.props.open, title: d.props.title, body, answers: all(d.props.actions, (el) => el.props.type === "button").map(text) };
};
const press = async (word: string) => {
  const b = all(draw(), (el) => el.props.type === "button").find((x) => text(x).includes(word));
  expect(b, word).toBeDefined();
  (b!.props.onClick as () => void)();
  await settle();
};

beforeEach(() => { Object.assign(hooks, { states: [], i: 0 }); engine.asked = []; pages = {}; vi.stubGlobal("window", { confirm: () => { throw new Error("the browser's confirm box was asked"); } }); });
afterEach(() => vi.unstubAllGlobals());

describe("«قبول» asks first, in the app's two questions", () => {
  it("the customer's own price waiting: «متابعة؟» first, then «قبول المقاول»; only its «قبول» files the hire", async () => {
    shown = offer([{ by: "customer", kind: "counter", price: 190000 }]);
    expect(asked().open).toBe(false);
    await press("قبول");
    expect(asked()).toEqual({
      open: true, title: "سعرك المقترح 190,000 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 200,000 ريال. متابعة؟", body: null,
      answers: ["متابعة", "إلغاء"],
    });
    expect(engine.asked).toEqual([]);
    await press("متابعة");
    expect(asked()).toMatchObject({ open: true, title: "قبول المقاول", answers: ["قبول", "إلغاء"] });
    expect(asked().body).toContain("سيتم قبول عرض مؤسسة السباكة بمبلغ 200,000 ريال");
    // Taller than the room it has (the largest text in a small window), it scrolls inside the dialog, the answers under it
    // (df21c3a70): not a box of the list's own with a height worked out from the dialog's frame, but the Dialog's description,
    // which scrolls inside a panel the height of the screen (dialogScrolls.test.ts) — so the question is the words alone.
    expect(typeof dialog().props.description).toBe("string");
    expect(dialog().props.description).toBe(asked().body);
    expect(readFileSync(join(__dirname, "../../components/me/OffersList.tsx"), "utf8")).not.toContain("data-hire-question");
    expect(engine.asked).toEqual([]);
    const yes = all(dialog().props.actions, (el) => el.props.type === "button").find((b) => text(b) === "قبول")!;
    (yes.props.onClick as () => void)();
    await settle();
    expect(engine.asked).toEqual(["approve مؤسسة السباكة"]);
    expect(asked().open).toBe(false);
  });

  it("«إلغاء» on either question files nothing and closes it", async () => {
    shown = offer([{ by: "customer", kind: "counter", price: 190000 }]);
    await press("قبول");
    const no = () => (all(dialog().props.actions, (el) => el.props.type === "button").find((b) => text(b) === "إلغاء")!.props.onClick as () => void)();
    no();
    expect([asked().open, engine.asked]).toEqual([false, []]);
    await press("قبول");
    await press("متابعة");
    no();
    expect([asked().open, engine.asked]).toEqual([false, []]);
  });

  it("no price of the customer's waiting — none yet, the contractor's waiting, or one refused: «قبول المقاول» straight away", async () => {
    for (const rounds of [[], [{ by: "contractor", kind: "counter", price: 210000 }],
      [{ by: "customer", kind: "counter", price: 190000 }, { by: "contractor", kind: "declined", price: 0 }]]) {
      Object.assign(hooks, { states: [], i: 0 });
      shown = offer(rounds);
      await press("قبول");
      expect(asked(), JSON.stringify(rounds)).toMatchObject({ open: true, title: "قبول المقاول", answers: ["قبول", "إلغاء"] });
    }
  });

  it("with pages of offers left, the hire says it turns the rest down even when the page drawn holds no other (the app's `!_wholeList ||`)", async () => {
    const REST = "سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال عروض جديدة.";
    for (const [wholeList, said] of [[false, true], [true, false]] as const) {
      Object.assign(hooks, { states: [], i: 0 });
      shown = offer([]);
      pages = { wholeList };
      await press("قبول");
      expect(asked().title).toBe("قبول المقاول");
      expect(String(asked().body).includes(REST), `wholeList ${wholeList}`).toBe(said);
    }
  });
});
