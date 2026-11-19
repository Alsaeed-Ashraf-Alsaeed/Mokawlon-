// منصة مقاولون — the deal banner (S-H, and 5d906f2e's ×): the rows and lists of deal_tasks.dart, the store's reads, answers and
// ratings, the refusals of deals_api.dart, the three doors, and what the banner draws — each word held to the Dart it is
// copied from.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as M from "@/lib/models/dealTasks";
import type { ApiResult } from "@/lib/api/wire";

vi.mock("next/link", async () => {
  const react = await import("react");
  return { default: ({ href, className, children }: { href: string; className?: string; children: unknown }) => react.createElement("a", { href, className }, children as never) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const banner = dart("ui/widgets/deals/deal_tasks_banner.dart");
const strip = dart("ui/widgets/chat/deal_strip.dart");
const sheet = dart("ui/widgets/chat/deal_review_sheet.dart");
const api = dart("data/api/deals_api.dart");
const tasks = dart("data/api/deal_tasks.dart");
const box = dart("ui/widgets/reviews/review_widgets.dart");

const row = (dealId: string, extra: Record<string, unknown> = {}) => ({ dealId, kind: "property", title: " بيت ", threadId: `t-${dealId}`, at: "2026-11-19T08:00:00Z", ...extra });
const okDeal = (kind = "property"): ApiResult<unknown> => ({ ok: true, status: 200, data: { deal: { id: "d", kind, [kind === "good" ? "goodId" : "propertyId"]: "a", mine: "taker" } } });
const refused = (status: number, code: string, reason?: string): ApiResult<unknown> => ({ ok: false, status, error: { code, reason } });

function doors(list: unknown = { toAnswer: [row("q1"), row("q2")], toRate: [row("r1")] }) {
  return {
    read: vi.fn(async (): Promise<ApiResult<unknown>> => ({ ok: true, status: 200, data: list })),
    answer: vi.fn(async (): Promise<ApiResult<unknown>> => okDeal()),
    review: vi.fn(async (): Promise<ApiResult<unknown>> => okDeal()),
  };
}

describe("the words are the app's", () => {
  it("deal_tasks_banner.dart, deal_strip.dart, deal_review_sheet.dart, review_widgets.dart, deal_tasks.dart", () => {
    const t = M.parseDealTask(row("x", { title: "فيلا" }))!;
    const g = { ...t, thing: "good" as const };
    expect(banner).toContain(`'هل أخذت السلعة\${_ad(task.title)}؟' : 'هل أخذت العقار\${_ad(task.title)}؟'`);
    expect(M.dealTaskQuestion(t)).toBe("هل أخذت العقار «فيلا»؟");
    expect(M.dealTaskQuestion({ ...g, title: "" })).toBe("هل أخذت السلعة؟");
    expect(banner).toContain(`'${M.DEAL_TASK_WAITING}'`);
    expect(banner).toContain(`task.title.isEmpty ? 'ناشر الإعلان' : 'ناشر «\${task.title}»'`);
    expect(M.dealTaskRateTitle(t)).toBe("قيّم ناشر «فيلا»");
    expect(M.dealTaskRateTitle({ ...t, title: "" })).toBe("قيّم ناشر الإعلان");
    expect(banner).toContain(`'+$others أخرى'`);
    expect(M.dealTaskMore(2)).toBe("+2 أخرى");
    expect(banner).toContain(`kDealTaskDismiss = '${M.DEAL_TASK_DISMISS}'`);
    expect(strip).toContain(`'نعم، أخذت \${dealThingWord(thing)}'`);
    expect(strip).toContain(`thing == DealThing.good ? 'السلعة' : 'العقار'`);
    expect(M.dealTaskYes(g)).toBe("نعم، أخذت السلعة");
    for (const [name, word] of [["kDealNo", M.DEAL_NO], ["kDealRateNote", M.DEAL_RATE_NOTE], ["kDealRateButton", M.DEAL_RATE_BUTTON], ["kDealRateThanks", M.DEAL_RATE_THANKS]])
      expect(strip).toContain(`${name} = '${word}'`);
    for (const [name, word] of [["kDealReviewHint", M.DEAL_REVIEW_HINT], ["kDealReviewNote", M.DEAL_REVIEW_NOTE], ["kDealReviewSend", M.DEAL_REVIEW_SEND]])
      expect(sheet).toContain(`${name} = '${word}'`);
    expect(sheet).toContain(`'قيّم $name'`);
    expect(box).toContain(`kBoxSending = '${M.BOX_SENDING}'`);
    expect(tasks).toContain(`kDealTaskGone = '${M.DEAL_TASK_GONE}'`);
    expect(tasks).toContain(`maxPerList = ${M.DEAL_TASKS_MAX_PER_LIST};`);
  });

  it("deals_api.dart's refusals, by reason, a good's own two, 404 and 429", () => {
    for (const [reason, said] of Object.entries(M.DEAL_REASON_MESSAGES)) expect(api).toContain(`'${reason}': '${said}'`);
    for (const [reason, said] of Object.entries(M.DEAL_GOOD_REASON_MESSAGES)) expect(api).toContain(`'${reason}': '${said}'`);
    expect(Object.keys(M.DEAL_REASON_MESSAGES)).toHaveLength(9);
    expect(api).toContain(`kDealNotFound = '${M.DEAL_NOT_FOUND}'`);
    expect(api).toContain(`kDealRateLimited = '${M.DEAL_RATE_LIMITED}'`);
  });
});

describe("rows and lists (DealTasksData)", () => {
  it("a row with no deal id, no chat or an unknown kind is dropped; a repeated deal once; ten at most; titles trimmed", () => {
    const d = M.dealTasksFromJson({
      toAnswer: [row("a"), row(""), row("b", { threadId: "" }), row("c", { kind: "car" }), row("a"), { dealId: 5 }, null,
        ...Array.from({ length: 12 }, (_, i) => row(`n${i}`))],
      toRate: "nope",
    });
    expect(d.toAnswer.map((t) => t.dealId)).toEqual(["a", "n0", "n1", "n2", "n3", "n4", "n5", "n6", "n7", "n8"]);
    expect(d.toAnswer[0].title).toBe("بيت");
    expect(d.toRate).toEqual([]);
    expect(M.dealTasksFromJson(null)).toEqual(M.NO_DEAL_TASKS);
    expect(M.parseDealTask(row("g", { kind: "good", at: "bad" }))?.at.getTime()).toBe(0);
  });

  it("the first is a question when one waits, else a rating; the total counts both; without drops from either", () => {
    const d = M.dealTasksFromJson({ toAnswer: [row("q")], toRate: [row("r")] });
    expect(M.firstDealTask(d)?.dealId).toBe("q");
    expect(M.firstIsQuestion(d)).toBe(true);
    expect(M.dealTasksTotal(d)).toBe(2);
    const r = M.dealTasksWithout(d, "q");
    expect(M.firstDealTask(r)?.dealId).toBe("r");
    expect(M.firstIsQuestion(r)).toBe(false);
    expect(M.dealTasksWithout(r, "r")).toEqual(M.NO_DEAL_TASKS);
    expect(M.firstDealTask(M.NO_DEAL_TASKS)).toBeNull();
  });
});

describe("the store (DealTasks)", () => {
  it("the × closes it until the next read, landed or failed; the rows stay", async () => {
    const d = doors();
    const s = new M.DealTasksStore(d);
    await s.refresh();
    s.dismiss();
    expect(s.getSnapshot().dismissed).toBe(true);
    expect(M.dealTasksTotal(s.getSnapshot().data)).toBe(3);
    await s.refresh();
    expect(s.getSnapshot().dismissed).toBe(false);
    s.dismiss();
    d.read.mockResolvedValueOnce(refused(0, "network"));
    await s.refresh();
    expect(s.getSnapshot().dismissed).toBe(false);
    expect(M.dealTasksTotal(s.getSnapshot().data)).toBe(3);
  });

  it("a read that comes back after a newer one, or after a clear, is dropped", async () => {
    const d = doors();
    const s = new M.DealTasksStore(d);
    let late!: (v: ApiResult<unknown>) => void;
    d.read.mockReturnValueOnce(new Promise((r) => (late = r)));
    const first = s.refresh();
    await s.refresh();
    late({ ok: true, status: 200, data: { toAnswer: [row("old")], toRate: [] } });
    await first;
    expect(M.firstDealTask(s.getSnapshot().data)?.dealId).toBe("q1");
    d.read.mockReturnValueOnce(new Promise((r) => (late = r)));
    const out = s.refresh();
    s.clear();
    late({ ok: true, status: 200, data: { toAnswer: [row("q9")], toRate: [] } });
    await out;
    expect(s.getSnapshot().data).toEqual(M.NO_DEAL_TASKS);
  });

  it("an answer taken: the row leaves at once, the lists are read again, nothing is said", async () => {
    const d = doors();
    const s = new M.DealTasksStore(d);
    await s.refresh();
    d.read.mockClear();
    d.read.mockReturnValueOnce(new Promise(() => {})); // the read that follows is still out
    const said: string[] = [];
    await M.answerFromBanner(s, "q1", true, (t) => said.push(t));
    expect(d.answer).toHaveBeenCalledWith("q1", true);
    expect(M.firstDealTask(s.getSnapshot().data)?.dealId).toBe("q2");
    expect(d.read).toHaveBeenCalledTimes(1);
    expect(said).toEqual([]);
    expect(s.getSnapshot().busy).toBeNull();
  });

  it("one call at a time; a row it no longer holds sends nothing and says so", async () => {
    const d = doors();
    const s = new M.DealTasksStore(d);
    await s.refresh();
    let hold!: (v: ApiResult<unknown>) => void;
    d.answer.mockReturnValueOnce(new Promise((r) => (hold = r)));
    const first = s.answer("q1", false);
    expect(s.getSnapshot().busy).toBe("q1");
    expect(await s.answer("q2", true)).toBeNull();
    expect(await s.rate("r1", 5, "")).toBeNull();
    hold(okDeal());
    await first;
    expect(d.answer).toHaveBeenCalledTimes(1);
    expect(d.review).not.toHaveBeenCalled();
    expect(await s.answer("r1", true)).toBe(M.DEAL_TASK_GONE);
    expect(await s.rate("q2", 5, "")).toBe(M.DEAL_TASK_GONE);
    expect(d.answer).toHaveBeenCalledTimes(1);
    expect(d.review).not.toHaveBeenCalled();
  });

  it("a refusal keeps the row, is said in the deal's words, and the lists are read again", async () => {
    const d = doors({ toAnswer: [row("q1", { kind: "good" })], toRate: [row("r1", { kind: "good" })] });
    const s = new M.DealTasksStore(d);
    await s.refresh();
    d.read.mockClear();
    d.answer.mockResolvedValueOnce(refused(409, "conflict", "deal_settled"));
    expect(await s.answer("q1", true)).toBe("سبق الرد على هذا الطلب");
    expect(d.read).toHaveBeenCalledTimes(1);
    d.review.mockResolvedValueOnce(refused(409, "conflict", "already_rated"));
    expect(await s.rate("r1", 4, "")).toBe(M.DEAL_GOOD_REASON_MESSAGES.already_rated);
    expect(s.lastFailure).toEqual({ status: 409, error: { code: "conflict", reason: "already_rated" } });
    d.review.mockResolvedValueOnce({ ok: true, status: 200, data: { deal: { id: "d", kind: "good", propertyId: "x", mine: "taker" } } });
    expect(await s.rate("r1", 4, "")).toBe(M.dealFailureText({ code: "network" }));
    expect(s.lastFailure?.status).toBe(0);
  });
});

describe("the sign-in (followSignIn)", () => {
  it("a sign-in begun reads, one ended clears, the same sign-in on the next page reads nothing", async () => {
    const d = doors();
    const s = new M.DealTasksStore(d);
    expect(M.followSignIn(s, null, false)).toBe(false);
    expect(d.read).not.toHaveBeenCalled();
    expect(M.followSignIn(s, false, true)).toBe(true);
    expect(d.read).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(M.followSignIn(s, true, true)).toBe(true);
    expect(d.read).toHaveBeenCalledTimes(1);
    expect(M.dealTasksTotal(s.getSnapshot().data)).toBe(3);
    expect(M.followSignIn(s, true, false)).toBe(false);
    expect(s.getSnapshot().data).toEqual(M.NO_DEAL_TASKS);
  });
});

describe("refusals (dealFailureText) and the box's send (_rate)", () => {
  it("a reason by the thing, then 404 and 429, then the API's table", async () => {
    const { apiMessage } = await import("@/lib/api/messages");
    expect(M.dealFailureText({ code: "conflict", reason: "not_confirmed" }, "good")).toBe("لا يمكن التقييم إلا بعد تأكيد أخذ السلعة");
    expect(M.dealFailureText({ code: "conflict", reason: "not_confirmed" })).toBe("لا يمكن التقييم إلا بعد تأكيد أخذ العقار");
    expect(M.dealFailureText({ code: "conflict", reason: "voided" }, "good")).toBe(M.DEAL_REASON_MESSAGES.voided);
    expect(M.dealFailureText({ code: "not_found" })).toBe(M.DEAL_NOT_FOUND);
    expect(M.dealFailureText({ code: "rate_limited" })).toBe(M.DEAL_RATE_LIMITED);
    expect(M.dealFailureText({ code: "conflict", reason: "who" })).toBe(apiMessage({ code: "conflict", reason: "who" }));
    expect(M.mayBeTriedAgain({ status: 0, error: { code: "network" } })).toBe(true);
    expect(M.mayBeTriedAgain({ status: 503, error: { code: "unavailable" } })).toBe(true);
    expect(M.mayBeTriedAgain({ status: 429, error: { code: "rate_limited" } })).toBe(true);
    expect(M.mayBeTriedAgain({ status: 409, error: { code: "conflict" } })).toBe(false);
    expect(M.mayBeTriedAgain({ status: 499, error: { code: "x" } })).toBe(false);
  });

  it("a try worth repeating stays in the box; a refusal or a gone row closes it and is said; a rating taken is thanked", async () => {
    const d = doors();
    const s = new M.DealTasksStore(d);
    await s.refresh();
    const said: string[] = [];
    d.review.mockResolvedValueOnce(refused(0, "network"));
    expect(await M.rateFromBox(s, "r1", 5, "ممتاز", (t) => said.push(t))).toBe(M.dealFailureText({ code: "network" }));
    expect(said).toEqual([]);
    d.review.mockResolvedValueOnce(refused(409, "conflict", "already_rated"));
    expect(await M.rateFromBox(s, "r1", 5, "", (t) => said.push(t))).toBeNull();
    expect(said).toEqual([M.DEAL_REASON_MESSAGES.already_rated]);
    expect(await M.rateFromBox(s, "r1", 4.5, "x", (t) => said.push(t))).toBeNull();
    expect(d.review).toHaveBeenLastCalledWith("r1", 4.5, "x");
    expect(said[1]).toBe(M.DEAL_RATE_THANKS);
    await M.answerFromBanner(s, "nope", true, (t) => said.push(t));
    expect(said[2]).toBe(M.DEAL_TASK_GONE);
  });
});

describe("the doors", () => {
  beforeEach(() => vi.stubGlobal("document", { cookie: "mk_in=1" }));
  afterEach(() => vi.unstubAllGlobals());

  it("GET /me/deal-tasks; the answer's {accept}; the rating's words trimmed, cut to 400 code points, left out when none", async () => {
    const { readDealTasks, answerDeal, reviewDeal } = await import("@/lib/api/dealTasks");
    const sent: { url: string; method?: string; body?: unknown }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      sent.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({ toAnswer: [], toRate: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    await readDealTasks(f);
    await answerDeal("d/1", false, f);
    await reviewDeal("d1", 5, "   ", f);
    await reviewDeal("d1", 4, ` ${"😀".repeat(401)} `, f);
    expect(sent.map((s) => [s.method, s.url.replace(/^.*\/api\/v1/, "")])).toEqual([
      ["GET", "/me/deal-tasks"], ["POST", "/deals/d%2F1/answer"], ["POST", "/deals/d1/review"], ["POST", "/deals/d1/review"],
    ]);
    expect(sent[1].body).toEqual({ accept: false });
    expect(sent[2].body).toEqual({ rate: 5 });
    expect(Array.from((sent[3].body as { body: string }).body)).toHaveLength(400);
  });
});

describe("what the banner draws (deal_tasks_banner.dart)", () => {
  const snap = (data: unknown, extra: Partial<M.DealTasksSnapshot> = {}): M.DealTasksSnapshot =>
    ({ data: M.dealTasksFromJson(data), dismissed: false, busy: null, ...extra });
  const draw = async (s: M.DealTasksSnapshot) => {
    const { DealTasksBannerView } = await import("@/components/deals/DealTasksBanner");
    const noop = () => {};
    return renderToStaticMarkup(createElement(DealTasksBannerView, { snap: s, onYes: noop, onNo: noop, onRate: noop, onDismiss: noop }));
  };

  it("the first question, its note, yes and no, «+N أخرى», the ×, and the words open its chat", async () => {
    const html = await draw(snap({ toAnswer: [row("q1", { title: "شقة" }), row("q2")], toRate: [row("r1")] }));
    expect(html).toContain("هل أخذت العقار «شقة»؟");
    expect(html).toContain(M.DEAL_TASK_WAITING);
    expect(html).toContain("نعم، أخذت العقار");
    expect(html).toContain(`>${M.DEAL_NO}</button>`);
    expect(html).toContain("+2 أخرى");
    expect(html).toContain(`aria-label="${M.DEAL_TASK_DISMISS}"`);
    expect(html).toContain('href="/me/chats/t-q1"');
    expect(html).not.toContain(M.DEAL_RATE_NOTE);
  });

  it("a rating when no question waits: «قيّم ناشر …», its note and «قيّم»; no «أخرى» for one row; buttons wait while busy", async () => {
    const html = await draw(snap({ toAnswer: [], toRate: [row("r1", { title: "" })] }, { busy: "r1" }));
    expect(html).toContain("قيّم ناشر الإعلان");
    expect(html).toContain(M.DEAL_RATE_NOTE);
    expect(html).toMatch(/data-deal-rate="" disabled=""/);
    expect(await draw(snap({ toAnswer: [], toRate: [row("r1")] }))).not.toMatch(/data-deal-rate="" disabled=""/);
    const asked = await draw(snap({ toAnswer: [row("q1")], toRate: [] }, { busy: "q1" }));
    expect(asked).toMatch(/data-deal-yes="" disabled=""/);
    expect(asked).toMatch(/data-deal-no="" disabled=""/);
    expect(await draw(snap({ toAnswer: [row("q1")], toRate: [] }))).not.toMatch(/disabled=""/);
    expect(html).not.toContain("أخرى");
    expect(html).not.toContain(M.DEAL_TASK_WAITING);
  });

  it("the list is read again when the page is shown again (the tab back in view, a back-forward restore), only while signed in", async () => {
    const { readTasksWhenShown } = await import("@/components/deals/DealTasksBanner");
    const target = () => {
      const on = new Map<string, (e: Event) => void>();
      return { on, visibilityState: "hidden" as DocumentVisibilityState,
        addEventListener: (t: string, f: (e: Event) => void) => void on.set(t, f), removeEventListener: (t: string) => void on.delete(t) };
    };
    const watch = (signedIn: boolean) => {
      const doc = target(), win = target(), store = { refresh: vi.fn(async () => {}) };
      return { doc, win, store, stop: readTasksWhenShown(store, () => signedIn, doc, win) };
    };
    const tab = watch(true);
    tab.doc.on.get("visibilitychange")?.(new Event("visibilitychange"));
    expect(tab.store.refresh, "a tab hidden reads nothing").toHaveBeenCalledTimes(0);
    tab.doc.visibilityState = "visible";
    tab.doc.on.get("visibilitychange")?.(new Event("visibilitychange"));
    expect(tab.store.refresh).toHaveBeenCalledTimes(1);
    tab.stop();
    expect(tab.doc.on.size + tab.win.on.size, "the stop lets go of both").toBe(0);
    const back = watch(true);
    back.win.on.get("pageshow")?.({ persisted: false } as unknown as Event);
    expect(back.store.refresh, "a fresh load is the mount's read, not a second").toHaveBeenCalledTimes(0);
    back.win.on.get("pageshow")?.({ persisted: true } as unknown as Event);
    expect(back.store.refresh).toHaveBeenCalledTimes(1);
    const out = watch(false);
    out.doc.visibilityState = "visible";
    out.doc.on.get("visibilitychange")?.(new Event("visibilitychange"));
    out.win.on.get("pageshow")?.({ persisted: true } as unknown as Event);
    expect(out.store.refresh, "nobody signed in reads nothing").toHaveBeenCalledTimes(0);
    // The banner listens through it, with the page's document and window, on a build for the new backend alone.
    const source = readFileSync(join(ROOT, "webapp/src/components/deals/DealTasksBanner.tsx"), "utf8");
    expect(source).toContain("return readTasksWhenShown(store, () => signedInNow.current, document, window);");
    expect(source).not.toMatch(/visibilitychange|NoticesReadAgain/);
  });

  it("refreshDealTasks: the banner's tasks read again now, as a deal strip's call has them in the app; signed in, a build for the new backend, never a failure", async () => {
    // The exported one reads the banner's own list (its doors' GET /me/deal-tasks), with the sign-in the banner's gate last
    // heard, and takes nothing from a caller that hands it something (`moved(deal)`).
    vi.resetModules();
    const read = vi.fn(async (): Promise<ApiResult<unknown>> => ({ ok: true, status: 200, data: { toAnswer: [], toRate: [] } }));
    vi.doMock("@/lib/api/dealTasks", () => ({ dealTasksDoors: { read, answer: vi.fn(), review: vi.fn() } }));
    vi.doMock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
    try {
      const { refreshDealTasks, refreshTasksNow, heardSignIn } = await import("@/components/deals/DealTasksBanner");
      const store = { refresh: vi.fn(async () => {}) };
      refreshTasksNow(store, () => false);
      expect(store.refresh, "nobody signed in reads nothing").toHaveBeenCalledTimes(0);
      refreshTasksNow(store, () => true);
      expect(store.refresh).toHaveBeenCalledTimes(1);
      expect(() => refreshTasksNow({ refresh: () => { throw new Error("no API address"); } }, () => true), "never its caller's failure").not.toThrow();
      expect(refreshDealTasks.length).toBe(0);
      refreshDealTasks();
      expect(read, "before the gate heard a sign-in: nothing").toHaveBeenCalledTimes(0);
      heardSignIn(true);
      (refreshDealTasks as (x?: unknown) => void)({ dealId: "d1" });
      expect(read).toHaveBeenCalledTimes(1);
      heardSignIn(false);
      refreshDealTasks();
      expect(read, "signed out: nothing").toHaveBeenCalledTimes(1);
      vi.resetModules();
      vi.doMock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "firebase" }));
      const firebase = await import("@/components/deals/DealTasksBanner");
      firebase.heardSignIn(true);
      firebase.refreshDealTasks();
      expect(read, "a build for Firebase: nothing").toHaveBeenCalledTimes(1);
    } finally {
      vi.doUnmock("@/lib/api/dealTasks");
      vi.doUnmock("@/lib/auth/builtSignIn");
      vi.resetModules();
    }
    // The banner tells it what its listening gate hears, each time it hears it.
    const source = readFileSync(join(ROOT, "webapp/src/components/deals/DealTasksBanner.tsx"), "utf8");
    expect(source).toMatch(/held\.current = followSignIn\(store, held\.current, signedIn\);\n\s*heardSignIn\(signedIn\);\n\s*\}, \[signedIn, store\]\);/);
    expect(source.match(/\bholdsSignIn\(/g), "the mark read in the gate alone").toHaveLength(1);
    const app = dart("logic/deal_cubit/deal_cubit.dart");
    expect(app.match(/DealTasks\.refreshShared\(\);/g), "after a strip call, landed or refused").toHaveLength(2);
  });

  it("nothing when nothing waits, or when it was closed", async () => {
    expect(await draw(snap({ toAnswer: [], toRate: [] }))).toBe("");
    expect(await draw(snap({ toAnswer: [row("q1")], toRate: [] }, { dismissed: true }))).toBe("");
  });

  it("the rating box: a sheet from below on a phone, a dialog on a wide screen (the site's ui/), its title, the hint, the note, «أرسل التقييم» off until a star is chosen, and focus on the first star", async () => {
    type P = { open: boolean; title: unknown; children: unknown; placement?: string };
    const drawn = async (wide: boolean, open = true) => {
      vi.resetModules();
      vi.doMock("@/components/ui/useMedia", () => ({ WIDE: "(min-width: 640px)", useMediaQuery: (q: string) => q === "(min-width: 640px)" && wide }));
      vi.doMock("@/components/ui/Sheet", () => ({
        Sheet: (p: P) => createElement("div", { "data-sheet": p.placement, "data-open": String(p.open) }, createElement("h2", null, p.title as never), p.children as never),
      }));
      vi.doMock("@/components/ui/Dialog", () => ({
        Dialog: (p: P) => createElement("div", { "data-dialog": "", "data-open": String(p.open) }, createElement("h2", null, p.title as never), p.children as never),
      }));
      const { DealReviewBox } = await import("@/components/deals/DealTasksBanner");
      return renderToStaticMarkup(createElement(DealReviewBox, { open, dealId: "d1", name: "ناشر «شقة»", onClose: () => {}, onSend: async () => null }));
    };
    try {
      const phone = await drawn(false);
      const wide = await drawn(true);
      expect(phone).toMatch(/^<div data-sheet="bottom" data-open="true">/);
      expect(wide).toMatch(/^<div data-dialog="" data-open="true">/);
      // Closed, it is still drawn shut, so it can leave by its own exit rather than vanish.
      expect(await drawn(false, false)).toMatch(/^<div data-sheet="bottom" data-open="false">/);
      expect(await drawn(true, false)).toMatch(/^<div data-dialog="" data-open="false">/);
      for (const html of [phone, wide]) {
        expect(html).toContain("<h2>قيّم ناشر «شقة»</h2>");
        expect(html).toContain(M.DEAL_REVIEW_HINT);
        expect(html).toContain(M.DEAL_REVIEW_NOTE);
        // The send is the site's MorphButton, at rest and off until a star is chosen: «أرسل التقييم» beside the send arrow.
        expect(html).toMatch(/<button data-deal-review-send="" type="button" disabled="" data-state="idle" class="btn btn-primary [^"]*"><span class="grid"><span class="col-start-1 row-start-1 [^"]*"><svg [^>]*><path d="M2\.01 21 23 12 2\.01 3 2 10l15 2-15 2z"><\/path><\/svg>أرسل التقييم<\/span>/);
        expect((html.match(/<button[^>]*data-autofocus=""[^>]*>/g) ?? []).map((b) => /aria-label="1 من ٥"/.test(b))).toEqual([true]);
      }
    } finally {
      vi.doUnmock("@/components/ui/useMedia");
      vi.doUnmock("@/components/ui/Sheet");
      vi.doUnmock("@/components/ui/Dialog");
      vi.resetModules();
    }
  });

  it("the box's send while it is out: the spinner and «جارٍ الإرسال…» on its face (the app's sendingFace), its colour and focus kept; a failure back at rest, said above it", async () => {
    const { DealReviewFormView } = await import("@/components/deals/DealTasksBanner");
    const noop = () => {};
    const view = (over: Partial<{ stars: number; sending: boolean; failure: string | null }>) =>
      renderToStaticMarkup(createElement(DealReviewFormView, { stars: 4, words: "", sending: false, failure: null, onStar: noop, onWords: noop, onSend: noop, ...over }));
    const send = (html: string) => /<button data-deal-review-send=""[^>]*>[^]*?<\/button>/.exec(html)?.[0] ?? "";
    // The faces of the one cell, in order: rest, busy, ✓.
    const faces = (button: string) => [...button.matchAll(/<span (?:aria-hidden="true" )?class="col-start-1 row-start-1 ([^"]*)">/g)].map((m) => !/opacity-0/.test(m[1]));
    const busy = send(view({ sending: true }));
    expect(busy).toMatch(/^<button data-deal-review-send="" type="button" data-state="busy" aria-disabled="true" aria-busy="true" class="btn btn-primary /);
    expect(busy, "busy is not disabled: its colour and the focus stay").not.toContain('disabled=""');
    expect(faces(busy)).toEqual([false, true, false]);
    expect(busy).toMatch(/animate-spin[^"]*"><\/span>جارٍ الإرسال…<\/span>/);
    expect(busy).toContain('<span class="sr-only" aria-live="polite">جارٍ الإرسال…</span>');
    const rest = view({ failure: "تعذر الاتصال بالإنترنت، حاول مرة أخرى" });
    expect(faces(send(rest))).toEqual([true, false, false]);
    expect(send(rest)).toMatch(/^<button data-deal-review-send="" type="button" data-state="idle" class=/);
    expect(rest.indexOf('role="alert"'), "the failure above the button").toBeLessThan(rest.indexOf("data-deal-review-send"));
    expect(rest).toContain(">تعذر الاتصال بالإنترنت، حاول مرة أخرى</p>");
    expect(send(view({ stars: 0 }))).toContain('disabled=""');
    // No ✓ words: the toast says what the send came to.
    expect(busy).not.toContain(M.DEAL_RATE_THANKS);
  });

  it("what it says goes out as the site's toast (the layout's <Toaster />) for the app's four seconds: a rating taken thanked, a refusal an error", async () => {
    vi.resetModules();
    const { sayDealToast, TOAST_MS } = await import("@/components/deals/DealTasksBanner");
    const { toasts } = await import("@/components/ui/toastStore");
    sayDealToast(M.DEAL_RATE_THANKS);
    sayDealToast(M.DEAL_TASK_GONE);
    try {
      expect(TOAST_MS).toBe(4000);
      expect(toasts.snapshot().map((t) => [t.message, t.tone, t.duration])).toEqual([[M.DEAL_RATE_THANKS, "success", 4000], [M.DEAL_TASK_GONE, "error", 4000]]);
      // The banner says through it alone: its answers and its box's sends, and no toast of its own beside it.
      const source = readFileSync(join(ROOT, "webapp/src/components/deals/DealTasksBanner.tsx"), "utf8");
      expect(source).toContain("const say = sayDealToast;");
      expect(source.match(/answerFromBanner\(store, task\.dealId, (true|false), say\)/g)).toHaveLength(2);
      expect(source).toMatch(/rateFromBox\(store, box\.task\.dealId, stars, words, say\)/);
      expect(source).not.toMatch(/role="status"|aria-live="polite" className="pointer-events-none fixed/);
    } finally {
      for (const t of toasts.snapshot()) toasts.dismiss(t.id);
    }
  });
});
