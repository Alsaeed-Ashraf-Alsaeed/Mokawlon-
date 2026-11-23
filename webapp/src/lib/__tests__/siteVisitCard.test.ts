// منصة مقاولون — «معاينة الموقع», the visit card, as the app's site_visit_card.dart draws it: its words in their Dart
// lines; its headline, its line and its one button by the app's own rules; an owed answer is «يناسبني» / «لا يناسبني»
// alone; a time picked as `pickSiteVisit` picks it, the day and then the hour, sent on «تأكيد» and said as the app's
// SnackBar says it; and «معاينة» at an offer's end opening that pick straight away (`_pickVisit`), the drawer closed
// with it. SiteVisitCard and OffersList run as functions, React's state held by stand-ins, so a press is the handler the
// browser calls and each draw is what the browser would draw.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => router }));
const offers = vi.hoisted(() => ({ step: { ok: true } as { ok: true } | { ok: false; message: string }, setVisit: vi.fn() }));
vi.mock("@/components/offers/offersChoice", () => ({ loadOffersEngine: async () => ({ setVisit: offers.setVisit }) }));
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/toastStore", async (original) => ({ ...(await original<object>()), toast: said.toast }));

import { SITE_VISIT, SiteVisitCard, proposeLabel, visitDetail, visitHeadline } from "@/components/offers/SiteVisitCard";
import { OfferCard, OffersList } from "@/components/me/OffersList";
import { MorphButton } from "@/components/ui/MorphButton";
import { applicationFromJson } from "@/lib/models/application";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const CARD = repo("mobile-app/lib/ui/widgets/quotes/site_visit_card.dart");
const SECTION = repo("mobile-app/lib/ui/widgets/applications_section.dart");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  // The list's own card and its doors are drawn here by calling them, as React would; nothing else of React's is.
  if (el.type === OfferCard || (typeof el.type === "function" && el.type.name === "Door")) {
    return all((el.type as (p: unknown) => unknown)(el.props), pick, out);
  }
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  // The visit's card sits in the offer path's visit step, a prop of the thread (the app's NegotiationThread.visit, 23 Nov 2026).
  if (el.props.visit) all(el.props.visit, pick, out);
  return out;
}
const text = (node: unknown): string =>
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" || typeof node === "number" ? String(node)
    : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
const HOUR = 3_600_000;
const offer = (extra: Record<string, unknown> = {}) => ({
  ...applicationFromJson({ contractorName: "مؤسسة السباكة", contractorPhone: "", message: "عرضي", status: "pending", price: 9000,
    visitStatus: "none", visitAt: "", visitProposedBy: "", ...extra }, "+966590008011"),
  apiId: "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a11", visitProposedByMe: false,
});
let props: Record<string, unknown> = {};
const draw = () => { hooks.i = 0; return SiteVisitCard(props as Parameters<typeof SiteVisitCard>[0]) as unknown; };
const buttons = () => all(draw(), (el) => el.type === "button" || el.type === MorphButton).map((b) => text(b.props.children));
const press = async (label: string) => {
  const b = all(draw(), (el) => (el.type === "button" || el.type === MorphButton) && text(el.props.children) === label);
  expect(b, label).toHaveLength(1);
  (b[0].props.onClick as () => unknown)();
  await settle();
};
const labels = () => all(draw(), (el) => el.type === "label").map((l) => text(l.props.children));
const field = (type: string) => all(draw(), (el) => el.type === "input" && el.props.type === type)[0];

beforeEach(() => {
  hooks.states = [];
  router.refresh.mockClear();
  offers.step = { ok: true };
  offers.setVisit.mockReset().mockImplementation(async () => offers.step);
  said.toast.mockClear();
  props = { offer: offer(), myPhone: "", customerPhone: "+966590008020", serviceDate: P };
});

describe("the card's words are the app's", () => {
  it("each in its Dart line: the card's, its pickers', and the answers' SnackBars", () => {
    const { sent, agreed, told, failed, ...card } = SITE_VISIT;
    for (const [k, w] of Object.entries(card)) {
      // The introduction is written across two literals in the Dart.
      if (k === "intro") continue;
      expect(CARD, k).toContain(`'${w}'`);
    }
    expect(CARD).toContain("return 'معاينة الموقع هي ما يحوّل السعر التقديري إلى سعر حقيقي. حدد موعدًا '\n        'يبقى مكتوبًا عند الطرفين.';");
    expect(SITE_VISIT.intro).toBe("معاينة الموقع هي ما يحوّل السعر التقديري إلى سعر حقيقي. حدد موعدًا يبقى مكتوبًا عند الطرفين.");
    expect(SECTION).toContain(`done: '${sent}',`);
    expect(SECTION).toContain(`done: accepted ? '${agreed}' : '${told}',`);
    expect(SECTION).toContain(`const SnackBar(content: Text('${failed}')),`);
  });

  it("the headline, the line and the one button by the app's own rules", () => {
    expect(CARD).toContain("if (confirmed) return 'معاينة الموقع: ${formatVisitMoment(at!)}';\n    if (proposed) return formatVisitMoment(at!);");
    expect(visitHeadline(true, false, "الأحد 6 ديسمبر، 4:00 م")).toBe("معاينة الموقع: الأحد 6 ديسمبر، 4:00 م");
    expect(visitHeadline(false, true, "الأحد 6 ديسمبر، 4:00 م")).toBe("الأحد 6 ديسمبر، 4:00 م");
    expect(visitHeadline(false, false, "")).toBe("معاينة الموقع");
    const line = (o: Partial<Parameters<typeof visitDetail>[0]>) =>
      visitDetail({ confirmed: false, proposed: false, owesAnswer: false, upcoming: false, declined: false, ...o });
    expect(CARD).toContain("return application.visitIsUpcoming\n          ? 'الموعد مؤكد من الطرفين.'\n          : 'انتهى موعد المعاينة المتفق عليه.';");
    expect([line({ confirmed: true, upcoming: true }), line({ confirmed: true }), line({ proposed: true, owesAnswer: true }),
      line({ proposed: true }), line({ declined: true }), line({})]).toEqual([
      "الموعد مؤكد من الطرفين.", "انتهى موعد المعاينة المتفق عليه.", "الطرف الآخر يقترح هذا الموعد — هل يناسبك؟",
      "بانتظار رد الطرف الآخر على الموعد المقترح.", "لم يناسب الموعد السابق. اقترح موعدًا جديدًا.", SITE_VISIT.intro,
    ]);
    expect(CARD).toContain("label: at == null\n                  ? 'اقترح موعد معاينة'\n                  : (confirmed ? 'تغيير الموعد' : 'اقترح موعدًا آخر'),");
    expect([proposeLabel(false, false), proposeLabel(true, true), proposeLabel(true, false)]).toEqual(["اقترح موعد معاينة", "تغيير الموعد", "اقترح موعدًا آخر"]);
  });
});

describe("the card as drawn", () => {
  const ahead = new Date(Date.UTC(2099, 11, 6, 13, 0)).toISOString(); // Sunday 6 December 2099, 4:00 PM in Riyadh.

  it("an answer owed is «يناسبني» / «لا يناسبني» alone, under the moment itself", () => {
    props.offer = offer({ visitStatus: "proposed", visitAt: ahead });
    const tree = draw();
    expect(all(tree, (el) => el.type === "p").map((p) => text(p.props.children)).slice(0, 2))
      .toEqual(["الأحد 6 ديسمبر، 4:00 م", "الطرف الآخر يقترح هذا الموعد — هل يناسبك؟"]);
    expect(buttons()).toEqual(["يناسبني", "لا يناسبني"]);
  });

  it("the two answers are never on two lines each: side by side while both fit, one under the other once they do not (V11's 390 shot: «لا يناسبني» broke in two)", () => {
    props.offer = offer({ visitStatus: "proposed", visitAt: ahead });
    const own = (el: El) => [el.props.children].flat().filter((c): c is El => !!c && typeof c === "object" && (c as El).type === "button");
    const rows = all(draw(), (el) => el.type === "div" && own(el).length === 2);
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(String(row.props.className).split(" ")).toEqual(expect.arrayContaining(["flex", "flex-wrap"]));
    expect(String(row.props.className)).not.toMatch(/grid-cols-2/);
    for (const b of own(row)) {
      expect(String(b.props.className).split(" "), text(b.props.children)).toEqual(expect.arrayContaining(["flex-1", "whitespace-nowrap"]));
    }
  });

  it("one button otherwise: «اقترح موعد معاينة» with no moment (whatever the status), «اقترح موعدًا آخر» on one's own or a declined one, «تغيير الموعد» once agreed", () => {
    for (const [extra, label] of [
      [{}, "اقترح موعد معاينة"],
      // By the moment, not the status: a declined one whose moment will not parse asks for the first one (`at == null`).
      [{ visitStatus: "declined", visitAt: "" }, "اقترح موعد معاينة"],
      [{ visitStatus: "proposed", visitAt: ahead, own: true }, "اقترح موعدًا آخر"],
      [{ visitStatus: "declined", visitAt: ahead }, "اقترح موعدًا آخر"],
      [{ visitStatus: "confirmed", visitAt: ahead }, "تغيير الموعد"],
    ] as const) {
      hooks.states = [];
      const { own, ...rest } = extra as Record<string, unknown>;
      props.offer = { ...offer(rest), visitProposedByMe: own === true };
      expect(buttons(), JSON.stringify(extra)).toEqual([label]);
    }
    hooks.states = [];
    props.offer = offer({ visitStatus: "confirmed", visitAt: ahead });
    expect(text(all(draw(), (el) => el.type === "p")[0].props.children)).toBe("معاينة الموقع: الأحد 6 ديسمبر، 4:00 م");
  });

  it("an answer: the engine's write, said as the app's SnackBar says it, the page read again", async () => {
    props.offer = offer({ visitStatus: "proposed", visitAt: ahead });
    await press("يناسبني");
    expect(offers.setVisit.mock.calls.map((c) => c[2])).toEqual(["confirmed"]);
    hooks.states = [];
    await press("لا يناسبني");
    expect(offers.setVisit.mock.calls.map((c) => c[2])).toEqual(["confirmed", "declined"]);
    expect(said.toast.mock.calls.map((c) => c[0])).toEqual(["تم تأكيد الموعد", "تم إبلاغ الطرف الآخر"]);
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });
});

describe("a time picked as the app's `pickSiteVisit` picks it", () => {
  it("the day, then the hour, then sent on «تأكيد» as one instant on Riyadh's clock; said, and the pick closed", async () => {
    const closed = vi.fn();
    props = { ...props, onPickerClose: closed };
    await press("اقترح موعد معاينة");
    expect([labels(), buttons()]).toEqual([["اختر يوم المعاينة"], ["التالي", "إلغاء"]]);
    (field("date").props.onChange as (e: unknown) => void)({ target: { value: "2099-12-06" } });
    await press("التالي");
    expect([labels(), buttons()]).toEqual([["اختر وقت المعاينة"], ["تأكيد", "إلغاء"]]);
    // On the hour, as the app's time picker opens: tomorrow's base is 10:00.
    expect(field("time").props.value).toBe("10:00");
    (field("time").props.onChange as (e: unknown) => void)({ target: { value: "16:30" } });
    await press("تأكيد");
    expect(offers.setVisit).toHaveBeenCalledTimes(1);
    expect(offers.setVisit.mock.calls[0].slice(2, 4)).toEqual(["proposed", "2099-12-06T13:30:00.000Z"]);
    expect(said.toast.mock.calls.map((c) => c[0])).toEqual(["تم إرسال موعد المعاينة"]);
    expect([closed.mock.calls.length, labels(), buttons()]).toEqual([1, [], ["اقترح موعد معاينة"]]);
  });

  it("«إلغاء» at either step sends nothing and closes the pick; a refusal keeps it open, its sentence under it", async () => {
    const closed = vi.fn();
    props = { ...props, startOpen: true, onPickerClose: closed };
    // Open on the day's pick at once.
    expect(labels()).toEqual(["اختر يوم المعاينة"]);
    await press("إلغاء");
    expect([offers.setVisit.mock.calls.length, closed.mock.calls.length, labels()]).toEqual([0, 1, []]);
    hooks.states = [];
    await press("التالي");
    await press("إلغاء");
    expect([offers.setVisit.mock.calls.length, closed.mock.calls.length]).toEqual([0, 2]);
    hooks.states = [];
    offers.step = { ok: false, message: "لم يعد هذا العرض قائمًا لترتيب معاينة" };
    (field("date").props.onChange as (e: unknown) => void)({ target: { value: "2099-12-06" } });
    await press("التالي");
    await press("تأكيد");
    expect([closed.mock.calls.length, labels(), said.toast.mock.calls.length]).toEqual([2, ["اختر وقت المعاينة"], 0]);
    expect(all(draw(), (el) => el.props.role === "alert").map((p) => text(p.props.children))).toEqual(["لم يعد هذا العرض قائمًا لترتيب معاينة"]);
  });
});

describe("«معاينة» at an offer's end, as the app's `_pickVisit`", () => {
  let shown = offer();
  const list = () => {
    hooks.i = 0;
    return OffersList({ offers: [shown], customerPhone: "+966590008020", serviceDate: P, requestIsOpen: true, projectStatus: "open" }) as unknown;
  };
  beforeEach(() => { shown = offer(); });
  const cards = () => all(list(), (el) => el.type === SiteVisitCard);

  it("opens the card on its day's pick at once, and the drawer closes with the pick", async () => {
    expect(SECTION).toContain("final DateTime? at = await pickSiteVisit(context, initial: application.visitDateTime);");
    expect(cards()).toEqual([]);
    const door = all(list(), (el) => el.props["data-door"] === "visit");
    expect(door).toHaveLength(1);
    (door[0].props.onClick as () => void)();
    const [card] = cards();
    expect(card.props).toMatchObject({ startOpen: true, offer: expect.objectContaining({ contractorName: "مؤسسة السباكة" }) });
    (card.props.onPickerClose as () => void)();
    expect(cards()).toEqual([]);
  });

  it("once the visit is in play the card above says it: the drawer is not drawn a second time, even still open", () => {
    (all(list(), (el) => el.props["data-door"] === "visit")[0].props.onClick as () => void)();
    expect(cards().map((c) => c.props.startOpen)).toEqual([true]);
    // Sent, and the page read again before the drawer heard: the offer now holds the proposal.
    shown = offer({ visitStatus: "proposed", visitAt: new Date(Date.now() + 48 * HOUR).toISOString(), visitProposedBy: "+966590008020" });
    expect(cards().map((c) => c.props.startOpen)).toEqual([undefined]);
    expect(all(list(), (el) => el.props["data-door"] === "visit")).toEqual([]);
  });
});
