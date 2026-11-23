// منصة مقاولون — «رفض» on one offer, as the app's applications_section.dart asks it (phone's batch B1, item 4): the
// customer asked first, the contractor named, in the app's words; declined, nothing sent; accepted, the engine's
// refusal, the list read again and «تم رفض العرض» said; a refusal by name is the API's sentence and the list read
// again; a failure the app's «تعذر رفض العرض». OffersList runs as a function, its state held by stand-ins for React's
// hooks, so a tap is the handler the browser calls. «رفض» is a door of the offer's own card (design C's row of icons that
// ends it, the app's `offerReject-…` cell): the walk draws OfferCard and its Door by calling them, as React would.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, refreshed: 0 }));
const engine = vi.hoisted(() => ({ asked: [] as string[], answer: { ok: true } as unknown, throws: false }));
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
  useRouter: () => ({ refresh: () => { hooks.refreshed++; }, push: () => {} }),
}));
vi.mock("@/components/offers/offersChoice", () => ({
  loadOffersEngine: async () => ({
    reject: async (_p: unknown, o: { contractorName: string }) => {
      engine.asked.push(`reject ${o.contractorName}`);
      if (engine.throws) throw new Error("chunk");
      return engine.answer;
    },
  }),
}));

import { OfferCard, OffersList } from "@/components/me/OffersList";
import { MorphButton } from "@/components/ui/MorphButton";
import { Dialog } from "@/components/ui/Dialog";
import { applicationFromJson } from "@/lib/models/application";

type El = { type: unknown; props: Record<string, unknown> };
/** The card and its doors are the list's own components: drawn here by calling them, nothing else of React's is. */
const drawn = (el: El) => el.type === OfferCard || (typeof el.type === "function" && el.type.name === "Door");
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (drawn(el)) return all((el.type as (p: unknown) => unknown)(el.props), type, out);
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  // The Dialog's answers are a prop of its own, not its children.
  if (el.props.actions) all(el.props.actions, type, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };
/** The question «رفض» asks, in V's Dialog as React would draw it: open or not, its title, its body, its answers' words. */
const question = () => {
  const d = all(draw(), Dialog).find((x) => x.props.title === "رفض العرض");
  expect(d, "«رفض العرض»").toBeDefined();
  return { open: d!.props.open, title: d!.props.title, body: d!.props.description, answers: all(d!.props.actions, "button").map(text) };
};
/** «رفض» pressed, then the question answered: «رفض» to go on, «إلغاء» to leave it. */
async function confirmer(yes: boolean) {
  await tapReject();
  const d = all(draw(), Dialog).find((x) => x.props.title === "رفض العرض")!;
  const b = all(d.props.actions, "button").find((x) => text(x) === (yes ? "رفض" : "إلغاء"));
  expect(b).toBeDefined();
  (b!.props.onClick as () => void)();
  await settle();
}

// Addressed by the API's quote id: «رفض» is drawn only on a quote the API can name (the app's `_canReject`,
// `application.apiId.isNotEmpty`).
const OFFER = {
  ...applicationFromJson({ contractorName: "مؤسسة السباكة", status: "pending", price: 9000 }, "+966590008011"),
  apiId: "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a11",
};
const draw = () => {
  hooks.i = 0;
  return OffersList({ offers: [OFFER], customerPhone: "+966590008020", serviceDate: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a09", requestIsOpen: true, projectStatus: "open" }) as unknown;
};
const tapReject = async () => {
  // V's MorphButton, the icon over «رفض» at rest; its ✓ face's «تم رفض العرض» is its `doneLabel`, not its words.
  const b = all(draw(), MorphButton).find((x) => text(x) === "رفض" && x.props["data-door"] === "reject");
  expect(b, "«رفض»").toBeDefined();
  (b!.props.onClick as () => void)();
  await settle();
};
const said = () => all(draw(), "p").filter((p) => p.props.role).map((p) => `${p.props.role as string}: ${[p.props.children].flat().join("")}`);

beforeEach(() => { Object.assign(hooks, { states: [], i: 0, refreshed: 0 }); Object.assign(engine, { asked: [], answer: { ok: true }, throws: false }); });
afterEach(() => vi.unstubAllGlobals());

describe("«رفض» on one offer, as the app's", () => {
  it("asked first, the contractor named, in the app's words and V's Dialog (never the browser's box); «إلغاء», nothing sent and nothing said", async () => {
    vi.stubGlobal("window", { confirm: () => { throw new Error("the browser's confirm box was asked"); } });
    expect(question().open).toBe(false);
    await tapReject();
    expect(question()).toEqual({
      open: true, title: "رفض العرض", answers: ["رفض", "إلغاء"],
      body: "سيتم رفض عرض مؤسسة السباكة وإبلاغه بذلك، ويُغلق العرض: لا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك، ولا يمكنك دعوته إليه مرة أخرى. ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟",
    });
    expect(engine.asked).toEqual([]);
    Object.assign(hooks, { states: [], i: 0 });
    await confirmer(false);
    expect([question().open, engine.asked, hooks.refreshed, said()]).toEqual([false, [], 0, []]);
  });

  it("accepted: the engine's refusal, the list read again, and «تم رفض العرض» said as a status", async () => {
    await confirmer(true);
    expect([engine.asked, hooks.refreshed, said()]).toEqual([["reject مؤسسة السباكة"], 1, ["status: تم رفض العرض"]]);
  });

  it("a refusal by name is the API's sentence and the list read again; a failure the app's «تعذر رفض العرض»", async () => {
    engine.answer = { ok: false, message: "انسحب المقاول من هذا العرض" };
    await confirmer(true);
    expect([hooks.refreshed, said()]).toEqual([1, ["alert: انسحب المقاول من هذا العرض"]]);
    Object.assign(hooks, { states: [], refreshed: 0 });
    engine.throws = true;
    await confirmer(true);
    expect([hooks.refreshed, said()]).toEqual([0, ["alert: تعذر رفض العرض"]]);
  });

  it("held to the app's _reject: the title, the body, the buttons, the toasts", () => {
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/applications_section.dart"), "utf8");
    expect(app).toContain("title: Text('رفض العرض',");
    // The question says the offer closes (0506, 0510) and that the contractor is not invited again (the app's 4a6279ca9). The sentence
    // is rejectConfirmLine, which the dialog draws by name.
    expect(app.replace(/\s+/g, " ")).toContain(
      "String rejectConfirmLine(String contractorName) => 'سيتم رفض عرض $contractorName وإبلاغه بذلك، ويُغلق العرض: ' "
      + "'لا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك، ولا يمكنك دعوته إليه مرة أخرى. ' "
      + "'ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟';");
    expect(app).toContain("rejectConfirmLine(application.contractorName),");
    expect(app).toContain("child: const Text('رفض'),");
    // The door that asks it: the card's own cell, only while there is something to decide.
    expect(app).toContain("key: ValueKey<String>('offerReject-$key'),");
    expect(app).toContain("application.isPending && application.apiId.isNotEmpty;");
    expect(app).toContain("said = 'تم رفض العرض';");
    expect(app).toContain("said = 'تعذر رفض العرض';");
  });
});

describe("each decision morphs its own button (V's MorphButton)", () => {
  const faces = () => all(draw(), MorphButton).map((b) => [
    (b.props["data-decision"] ?? b.props["data-door"]) as string, b.props.state as string, b.props.doneLabel as string, b.props.disabled === true,
  ]);

  it("«رفض» out: its door turns and «قبول» waits at rest; landed: ✓ «تم رفض العرض» on the door, never «تم قبول العرض»", async () => {
    expect(faces()).toEqual([["accept", "idle", "تم قبول العرض", false], ["reject", "idle", "تم رفض العرض", false]]);
    let release: (v: unknown) => void = () => {};
    engine.answer = new Promise((r) => { release = r; });
    await confirmer(true);
    expect(faces()).toEqual([["accept", "idle", "تم قبول العرض", true], ["reject", "busy", "تم رفض العرض", false]]);
    release({ ok: true });
    await settle();
    expect(faces()).toEqual([["accept", "idle", "تم قبول العرض", true], ["reject", "done", "تم رفض العرض", false]]);
  });
});
