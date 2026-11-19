// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «إعلاناتي»'s two questions, as my_sponsored_ads_page.dart asks them: «حذف» and «إعادة النشر» ask first in the app's
// words (showConfirmDialog) and V's Dialog, «إلغاء» sends nothing, and what each answer does is the app's: the engine
// asked by the ad's id, the app's toast, the list read again.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// React's useState stood in, so the controls run as a function and a tap is the handler the browser calls.
const hooks = vi.hoisted(() => ({ slots: new Map<number, unknown>(), i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!hooks.slots.has(k)) hooks.slots.set(k, initial);
    return [hooks.slots.get(k), (v: unknown) => {
      hooks.slots.set(k, typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.slots.get(k)) : v);
    }];
  },
}));
const engine = vi.hoisted(() => ({ asked: [] as string[], answer: { ok: true } as unknown, throws: false, renews: true }));
vi.mock("@/components/me/myAdChoice", () => ({
  loadMyAdEngine: async () => {
    const run = (what: string) => async (id: string) => {
      engine.asked.push(`${what} ${id}`);
      if (engine.throws) throw new Error("chunk");
      return engine.answer;
    };
    return { setActive: run("setActive"), remove: run("remove"), ...(engine.renews ? { renew: run("renew") } : {}) };
  },
}));
const said = vi.hoisted(() => ({ toasts: [] as string[][], refreshed: 0 }));
vi.mock("@/components/properties/sayToast", () => ({
  sayDone: (m: string) => said.toasts.push(["done", m]),
  sayAlert: (m: string) => said.toasts.push(["alert", m]),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { said.refreshed++; }, push: () => {}, replace: () => {} }),
}));
vi.mock("@/components/ui/Dialog", () => ({ Dialog: () => null }));

import { MyAdActions } from "@/components/me/MyAdActions";
import { Dialog } from "@/components/ui/Dialog";
import { DELETE_FAILED, MY_AD_DELETE, MY_AD_RENEW, RENEW_FAILED, type MyAdRow } from "@/components/me/myAdEngine";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const APP = dart("ui/pages/my_sponsored_ads_page.dart");
const ID = "01890a5d-ac96-774b-bcce-b302099e0007";
/** An approved ad whose run has ended, on the new backend: every control is drawn. */
const ENDED: MyAdRow = { id: ID, isActive: false, approved: true, ended: true, renewable: true };

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const n of node) all(n, pick, out);
    return out;
  }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  if (el.props.actions) all(el.props.actions, pick, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

/** The controls drawn now, as the browser would draw them after the last tap. */
const drawn = (ad: MyAdRow = ENDED) => {
  hooks.i = 0;
  return MyAdActions({ ad }) as unknown;
};
const row = (ad?: MyAdRow) => all(drawn(ad), (e) => e.type === "button");
const tap = (label: string, ad?: MyAdRow) => {
  const button = row(ad).find((b) => text(b.props.children).trim() === label);
  expect(button, label).toBeDefined();
  (button!.props.onClick as () => void)();
};
const questions = (ad?: MyAdRow) => all(drawn(ad), (e) => e.type === Dialog).map((e) => e.props);
const open = (ad?: MyAdRow) => questions(ad).filter((q) => q.open);
async function answer(label: string, ad?: MyAdRow) {
  const [q] = open(ad);
  const pick = all(q.actions, (e) => e.type === "button").find((b) => text(b) === label);
  expect(pick, label).toBeDefined();
  (pick!.props.onClick as () => void)();
  await settle();
}
function start(over: Partial<typeof engine> = {}) {
  hooks.slots = new Map();
  Object.assign(engine, { asked: [], answer: { ok: true }, throws: false, renews: true, ...over });
  Object.assign(said, { toasts: [], refreshed: 0 });
}

describe("«إعلاناتي»'s questions, in the app's words", () => {
  it("«حذف»: _delete's showConfirmDialog and its toast, its cancel the dialog's default «إلغاء»", () => {
    const del = APP.slice(APP.indexOf("Future<void> _delete(SponsoredAd ad) async {"), APP.indexOf("void _open(SponsoredAd ad) {"));
    expect(del).toContain(`title: '${MY_AD_DELETE.title}',`);
    expect(del).toContain(`message: '${MY_AD_DELETE.body}',`);
    expect(del).toContain(`confirmText: '${MY_AD_DELETE.confirm}',`);
    expect(del).not.toContain("cancelText:");
    expect(del).toContain(`showDoneToast('${MY_AD_DELETE.done}', context);`);
    expect(del).toContain(`otherwise: '${DELETE_FAILED}'`);
    expect(dart("ui/widgets/home/home_dialogs.dart")).toContain(`String cancelText = '${MY_AD_DELETE.cancel}',`);
  });

  it("«إعادة النشر»: _renew's showConfirmDialog, its days the app's constant, and its toast", () => {
    const renew = APP.slice(APP.indexOf("Future<void> _renew(SponsoredAd ad) async {"), APP.indexOf("Future<void> _delete(SponsoredAd ad) async {"));
    expect(renew).toContain(`title: '${MY_AD_RENEW.title}',`);
    expect(renew).toContain(`confirmText: '${MY_AD_RENEW.confirm}',`);
    expect(renew).not.toContain("cancelText:");
    expect(renew).toContain(`showDoneToast('${MY_AD_RENEW.done}', context);`);
    const parts = /message: ((?:'[^']*'\s*)+),/.exec(renew)?.[1];
    expect(parts, "the message").toBeDefined();
    const days = /const int kSponsoredAdDurationDays = (\d+);/.exec(dart("data/models/sponsored_ad_model.dart"))?.[1];
    const message = [...parts!.matchAll(/'([^']*)'/g)].map((m) => m[1]).join("").replace("$kSponsoredAdDurationDays", String(days));
    expect(message).toBe(MY_AD_RENEW.body);
    expect(MY_AD_RENEW.cancel).toBe(MY_AD_DELETE.cancel);
  });
});

describe("«إعلاناتي»'s «حذف»", () => {
  it("asks first, in V's Dialog (danger), and «إلغاء» sends nothing", async () => {
    start();
    expect(open()).toEqual([]);
    tap("حذف");
    const [q] = open();
    expect([q.title, q.description, q.tone]).toEqual([MY_AD_DELETE.title, MY_AD_DELETE.body, "danger"]);
    expect(all(q.actions, (e) => e.type === "button").map(text)).toEqual([MY_AD_DELETE.confirm, MY_AD_DELETE.cancel]);
    await answer(MY_AD_DELETE.cancel);
    expect(open()).toEqual([]);
    expect([engine.asked, said.toasts, said.refreshed]).toEqual([[], [], 0]);
  });

  it("«حذف» withdraws it by its id: «تم حذف الإعلان», and the list read again", async () => {
    start();
    tap("حذف");
    await answer(MY_AD_DELETE.confirm);
    expect(open()).toEqual([]);
    expect(engine.asked).toEqual([`remove ${ID}`]);
    expect(said.toasts).toEqual([["done", MY_AD_DELETE.done]]);
    expect(said.refreshed).toBe(1);
  });

  it("a refusal says the engine's sentence and reads nothing again; a failure says «تعذر حذف الإعلان»", async () => {
    start({ answer: { ok: false, message: "لم يعد هذا الإعلان موجودًا" } });
    tap("حذف");
    await answer(MY_AD_DELETE.confirm);
    expect([said.toasts, said.refreshed]).toEqual([[["alert", "لم يعد هذا الإعلان موجودًا"]], 0]);
    start({ throws: true });
    tap("حذف");
    await answer(MY_AD_DELETE.confirm);
    expect([said.toasts, said.refreshed]).toEqual([[["alert", DELETE_FAILED]], 0]);
  });
});

describe("«إعلاناتي»'s «إعادة النشر»", () => {
  it("asks first, in V's Dialog in the brand's tone, and «إلغاء» sends nothing", async () => {
    start();
    tap("إعادة النشر");
    const [q] = open();
    expect([q.title, q.description, q.tone]).toEqual([MY_AD_RENEW.title, MY_AD_RENEW.body, "default"]);
    expect(all(q.actions, (e) => e.type === "button").map(text)).toEqual([MY_AD_RENEW.confirm, MY_AD_RENEW.cancel]);
    await answer(MY_AD_RENEW.cancel);
    expect([open(), engine.asked, said.toasts, said.refreshed]).toEqual([[], [], [], 0]);
  });

  it("«إعادة النشر» renews it by its id: the app's toast, and the list read again", async () => {
    start();
    tap("إعادة النشر");
    await answer(MY_AD_RENEW.confirm);
    expect(engine.asked).toEqual([`renew ${ID}`]);
    expect(said.toasts).toEqual([["done", MY_AD_RENEW.done]]);
    expect(said.refreshed).toBe(1);
  });

  it("a refusal's sentence, with the list read again only when the ad moved; a failure, or no renewal on the build, «تعذر إعادة النشر»", async () => {
    start({ answer: { ok: false, message: "انتهت مدة عرض هذا الإعلان", reload: true } });
    tap("إعادة النشر");
    await answer(MY_AD_RENEW.confirm);
    expect([said.toasts, said.refreshed]).toEqual([[["alert", "انتهت مدة عرض هذا الإعلان"]], 1]);
    start({ answer: { ok: false, message: "تعذر" } });
    tap("إعادة النشر");
    await answer(MY_AD_RENEW.confirm);
    expect([said.toasts, said.refreshed]).toEqual([[["alert", "تعذر"]], 0]);
    for (const over of [{ throws: true }, { renews: false }]) {
      start(over);
      tap("إعادة النشر");
      await answer(MY_AD_RENEW.confirm);
      expect([said.toasts, said.refreshed], JSON.stringify(over)).toEqual([[["alert", RENEW_FAILED]], 0]);
    }
  });

  it("is asked only where «إعادة النشر» is drawn, and the two questions never open together", () => {
    start();
    const live: MyAdRow = { ...ENDED, ended: false, isActive: true };
    expect(questions(live).map((q) => q.title)).toEqual([MY_AD_DELETE.title]);
    expect(questions().map((q) => q.title)).toEqual([MY_AD_DELETE.title, MY_AD_RENEW.title]);
    tap("إعادة النشر");
    tap("حذف");
    expect(open().map((q) => q.title)).toEqual([MY_AD_DELETE.title]);
  });
});
