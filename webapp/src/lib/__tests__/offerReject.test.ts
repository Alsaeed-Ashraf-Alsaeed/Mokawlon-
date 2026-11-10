// منصة مقاولون — «رفض» on one offer, as the app's applications_section.dart asks it (phone's batch B1, item 4): the
// customer asked first, the contractor named, in the app's words; declined, nothing sent; accepted, the engine's
// refusal, the list read again and «تم رفض العرض» said; a refusal by name is the API's sentence and the list read
// again; a failure the app's «تعذر رفض العرض». OffersList runs as a function, its state held by stand-ins for React's
// hooks, so a tap is the handler the browser calls.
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

import { OffersList } from "@/components/me/OffersList";
import { applicationFromJson } from "@/lib/models/application";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}
const text = (el: El) => [el.props.children].flat().filter((c) => typeof c === "string").join("");
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };
function confirmer(yes: boolean) {
  const asked: string[] = [];
  vi.stubGlobal("window", { confirm: (q: string) => (asked.push(q), yes) });
  return asked;
}

const OFFER = applicationFromJson({ contractorName: "مؤسسة السباكة", status: "pending", price: 9000 }, "+966590008011");
const draw = () => {
  hooks.i = 0;
  return OffersList({ offers: [OFFER], customerPhone: "+966590008020", serviceDate: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a09", requestIsOpen: true, projectStatus: "open" }) as unknown;
};
const tapReject = async () => {
  const b = all(draw(), "button").find((x) => text(x) === "رفض");
  expect(b, "«رفض»").toBeDefined();
  (b!.props.onClick as () => void)();
  await settle();
};
const said = () => all(draw(), "p").filter((p) => p.props.role).map((p) => `${p.props.role as string}: ${[p.props.children].flat().join("")}`);

beforeEach(() => { Object.assign(hooks, { states: [], i: 0, refreshed: 0 }); Object.assign(engine, { asked: [], answer: { ok: true }, throws: false }); });
afterEach(() => vi.unstubAllGlobals());

describe("«رفض» on one offer, as the app's", () => {
  it("asked first, the contractor named, in the app's words; declined, nothing sent and nothing said", async () => {
    const asked = confirmer(false);
    await tapReject();
    expect(asked).toEqual(["رفض العرض\n\nسيتم رفض عرض مؤسسة السباكة وإبلاغه بذلك، ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟"]);
    expect([engine.asked, hooks.refreshed, said()]).toEqual([[], 0, []]);
  });

  it("accepted: the engine's refusal, the list read again, and «تم رفض العرض» said as a status", async () => {
    confirmer(true);
    await tapReject();
    expect([engine.asked, hooks.refreshed, said()]).toEqual([["reject مؤسسة السباكة"], 1, ["status: تم رفض العرض"]]);
  });

  it("a refusal by name is the API's sentence and the list read again; a failure the app's «تعذر رفض العرض»", async () => {
    confirmer(true);
    engine.answer = { ok: false, message: "انسحب المقاول من هذا العرض" };
    await tapReject();
    expect([hooks.refreshed, said()]).toEqual([1, ["alert: انسحب المقاول من هذا العرض"]]);
    Object.assign(hooks, { states: [], refreshed: 0 });
    engine.throws = true;
    await tapReject();
    expect([hooks.refreshed, said()]).toEqual([0, ["alert: تعذر رفض العرض"]]);
  });

  it("held to the app's _reject: the title, the body, the buttons, the toasts", () => {
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/applications_section.dart"), "utf8");
    expect(app).toContain("title: Text('رفض العرض',");
    expect(app).toContain("'سيتم رفض عرض ${application.contractorName} وإبلاغه بذلك، ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟',");
    expect(app).toContain("child: const Text('رفض'),");
    expect(app).toContain("said = 'تم رفض العرض';");
    expect(app).toContain("said = 'تعذر رفض العرض';");
  });
});
