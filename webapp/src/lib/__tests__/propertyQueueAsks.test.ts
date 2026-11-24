// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// WHEN A READ FIRES on «قيد المراجعة» (the owner, 10 Nov 2026): the app asks the server once per submitted search, applied filter,
// chosen order or «مسح التصفية» — never per keystroke, and never for a question with a problem, which is said instead. The site's
// question is its address, so each of those is ONE navigation (`router.replace`) under G13's own names. The half is drawn as a
// function with its state held by stand-ins for React's hooks (as moderationQueuesReadAgain.test.ts draws the seven halves), and
// the bar's and the sheet's callbacks are pressed as a moderator presses them.
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  i: 0,
  pending: false,
  replaced: [] as { href: string; options: unknown }[],
  refreshes: 0,
  toasts: [] as { message: string; options: unknown }[],
  places: null as unknown,
  posts: [] as { path: string; body: unknown }[],
  answer: null as unknown,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useTransition: () => [hooks.pending, (run: () => void) => run()],
  // A ref keeps its cell across draws, in the same order as the state does.
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = { current: initial };
    return hooks.states[k];
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({
    push: () => {}, refresh: () => { hooks.refreshes++; },
    replace: (href: string, options: unknown) => { hooks.replaced.push({ href, options }); },
  }),
}));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ useReadsAgainWhenShown: () => {} }));
vi.mock("@/components/ui/toastStore", () => ({
  toast: (message: string, options: unknown) => { hooks.toasts.push({ message, options }); return 1; },
}));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<object>()),
  apiPost: async (path: string, body: unknown) => { hooks.posts.push({ path, body }); return hooks.answer; },
}));
vi.mock("@/lib/api/placeNames", async (original) => ({
  ...(await original<object>()),
  loadPlaceNames: async () => hooks.places,
}));

import { PropertyQueueApi } from "@/components/admin/PropertyQueueApi";
import { PropertyQueueFilterBar } from "@/components/admin/PropertyQueueFilterBar";
import { PropertyQueueFilterSheet } from "@/components/admin/PropertyQueueFilterSheet";
import { apiMessage } from "@/lib/api/messages";
import { placeNamesFrom } from "@/lib/api/placeNames";
import { PROPERTY_QUEUE_COPY as COPY, type PropertyRowApi } from "@/lib/models/propertyQueueApi";
import { QUEUE_PROBLEM_COPY, queueFilter, type PropertyQueueFilter } from "@/lib/models/propertyQueueFilter";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

type Props = Parameters<typeof PropertyQueueApi>[0];
const draw = (props: Props = { initial: [] }) => {
  hooks.i = 0;
  return PropertyQueueApi(props);
};
/** A render that sets state while drawing is drawn again by React before anything shows; the stand-ins do not, so it is drawn twice. */
const settle = (props: Props = { initial: [] }) => {
  draw(props);
  return draw(props);
};
const bar = (tree: unknown) => all(tree, (e) => e.type === PropertyQueueFilterBar)[0].props as {
  filter: PropertyQueueFilter; text: string; opening: boolean;
  onText: (t: string) => void; onSearch: (t: string) => void; onFilters: () => void; onSort: (s: never) => void; onClear: () => void;
};
const sheet = (tree: unknown) => all(tree, (e) => e.type === PropertyQueueFilterSheet)[0]?.props as
  | { current: PropertyQueueFilter; onApply: (f: PropertyQueueFilter) => void; onClose: () => void }
  | undefined;
/** The address the last navigation went to, as the query G13 reads it. */
const lastQuery = () => Object.fromEntries(new URLSearchParams(hooks.replaced.at(-1)!.href.split("?")[1] ?? ""));

beforeEach(() => {
  Object.assign(hooks, { states: [], i: 0, pending: false, replaced: [], refreshes: 0, toasts: [], places: null, posts: [], answer: null });
});

describe("one read per intent, as one navigation under G13's own names", () => {
  it("TYPING asks nothing; SUBMITTING asks once, the search trimmed; the default order sends no sort", () => {
    let tree = draw();
    bar(tree).onText("فيلا");
    tree = draw();
    expect(bar(tree).text).toBe("فيلا");
    expect(hooks.replaced).toEqual([]);
    bar(tree).onSearch("  فيلا ");
    expect(hooks.replaced).toHaveLength(1);
    expect(hooks.replaced[0].href).toBe(`/admin/properties?q=${encodeURIComponent("فيلا")}`);
    expect(lastQuery()).toEqual({ q: "فيلا" });
    // The page stays where it is: a refinement is not a new page to scroll to the top of.
    expect(hooks.replaced[0].options).toEqual({ scroll: false });
  });

  it("THE SORT carries the search as typed, even unsubmitted, and the oldest again sends no sort", () => {
    let tree = draw();
    bar(tree).onText("دوبلكس");
    tree = draw();
    bar(tree).onSort("newest" as never);
    expect(lastQuery()).toEqual({ q: "دوبلكس", sort: "newest" });
    tree = draw();
    expect(bar(tree).filter.sort).toBe("newest");
    bar(tree).onSort("oldest" as never);
    expect(lastQuery()).toEqual({ q: "دوبلكس" });
    bar(draw()).onSort("ownerAsc" as never);
    expect(lastQuery()).toEqual({ q: "دوبلكس", sort: "ownerAsc" });
    expect(hooks.replaced).toHaveLength(3);
  });

  it("A QUESTION WITH A PROBLEM is said and asks nothing: a search of marks only, in the app's words, as an alert", () => {
    bar(draw()).onSearch("\u0640\u064E");
    expect(hooks.replaced).toEqual([]);
    expect(hooks.toasts).toEqual([{ message: QUEUE_PROBLEM_COPY.emptyQuery, options: { tone: "error" } }]);
    expect(hooks.toasts[0].message).toBe("اكتب حرفاً أو رقماً للبحث");
    // Nothing was asked, so the question is what it was.
    expect(bar(draw()).filter).toEqual(queueFilter());
  });

  it("«×» in the box clears the text and asks at once, with every other narrowing kept", () => {
    const asked = queueFilter({ q: "فيلا", licence: "lapsed" });
    let tree = draw({ initial: [], filter: asked });
    expect(bar(tree).text).toBe("فيلا");
    bar(tree).onText("");
    bar(tree).onSearch("");
    expect(lastQuery()).toEqual({ licence: "lapsed" });
    tree = draw({ initial: [], filter: asked });
    expect(bar(tree).filter).toEqual(queueFilter({ licence: "lapsed" }));
  });

  it("«مسح التصفية» clears the search and every narrowing and keeps the order", () => {
    const asked = queueFilter({ q: "فيلا", licence: "lapsed", priceMax: 9, sort: "priceAsc" });
    bar(draw({ initial: [], filter: asked })).onClear();
    expect(lastQuery()).toEqual({ sort: "priceAsc" });
    expect(bar(draw({ initial: [], filter: asked })).text).toBe("");
    bar(settle({ initial: [], filter: queueFilter({ q: "x" }) })).onClear();
    expect(hooks.replaced.at(-1)!.href).toBe("/admin/properties");
  });
});

describe("THE SHEET opens on the places catalogue, and applies once", () => {
  const names = placeNamesFrom({
    regions: [], cities: [{ id: 7, name: "الرياض", regionId: 1, isRegion: false }], districts: [{ id: 70, name: "النرجس", cityId: 7 }],
  });

  it("it does not open without the catalogue: the refusal is said in the API's words and nothing is asked", async () => {
    hooks.places = { ok: false, error: { code: "network" } };
    let tree = draw();
    await bar(tree).onFilters();
    tree = draw();
    expect(sheet(tree)).toBeUndefined();
    expect(hooks.toasts).toEqual([{ message: apiMessage({ code: "network" }), options: { tone: "error" } }]);
    expect(hooks.replaced).toEqual([]);
  });

  it("it opens on the question as it stands, the search box's text with it; «تطبيق» closes it and asks once", async () => {
    hooks.places = { ok: true, names };
    let tree = draw({ initial: [], filter: queueFilter({ sort: "newest" }) });
    bar(tree).onText("حي النرجس");
    tree = draw({ initial: [], filter: queueFilter({ sort: "newest" }) });
    await bar(tree).onFilters();
    tree = draw({ initial: [], filter: queueFilter({ sort: "newest" }) });
    const open = sheet(tree)!;
    expect(open.current).toEqual(queueFilter({ q: "حي النرجس", sort: "newest" }));
    expect(hooks.replaced).toEqual([]);
    open.onApply(queueFilter({ q: "حي النرجس", sort: "newest", cityId: 7, districtId: 70, hasPhotos: true }));
    expect(lastQuery()).toEqual({ q: "حي النرجس", sort: "newest", cityId: "7", districtId: "70", hasPhotos: "true" });
    expect(hooks.replaced).toHaveLength(1);
    expect(sheet(draw({ initial: [], filter: queueFilter() }))).toBeUndefined();
  });

  it("it is dismissed without asking, and applying a question with a problem (the empty search) is said and asks nothing", async () => {
    hooks.places = { ok: true, names };
    await bar(draw()).onFilters();
    const open = sheet(draw())!;
    open.onClose();
    expect(sheet(draw())).toBeUndefined();
    expect(hooks.replaced).toEqual([]);
    await bar(draw()).onFilters();
    sheet(draw())!.onApply(queueFilter({ q: "\u0640", hasPhotos: true }));
    expect(hooks.replaced).toEqual([]);
    expect(hooks.toasts.map((t) => t.message)).toEqual([QUEUE_PROBLEM_COPY.emptyQuery]);
  });
});

describe("while the server answers, and when it has", () => {
  it("the list dims, the progress runs, and nothing is decided on the list it is about to replace; a quiet re-read dims nothing", () => {
    bar(draw()).onSearch("فيلا");
    hooks.pending = true;
    const dimmed = JSON.stringify(draw());
    expect(dimmed).toContain("opacity-50");
    expect(dimmed).toContain('"on":true');
    // The same transition is a quiet re-read (a decision's, or the page shown again): no question was asked, so nothing dims.
    Object.assign(hooks, { states: [], pending: true });
    const quiet = JSON.stringify(draw());
    expect(quiet).not.toContain("opacity-50");
    // ... nor does the site's progress bar run for it: that is a question changed, a navigation, and this is not.
    expect(quiet).toContain('"on":false');
    expect(quiet).not.toContain('"on":true');
    // Answered: the dimming ends with the transition.
    hooks.pending = false;
    expect(JSON.stringify(draw())).not.toContain("opacity-50");
  });

  it("an answer to another question than the last one put (Back, a link) is what the bar shows", () => {
    bar(draw()).onSearch("فيلا");
    // The address went somewhere else meanwhile: the server's answer is for it.
    const tree = settle({ initial: [], filter: queueFilter({ licence: "valid" }) });
    expect(bar(tree).filter).toEqual(queueFilter({ licence: "valid" }));
    expect(bar(tree).text).toBe("");
    // The answer to the question that was put leaves what the moderator has typed since alone.
    Object.assign(hooks, { states: [], replaced: [] });
    bar(draw()).onSearch("فيلا");
    bar(draw()).onText("فيلا مع");
    const answered = settle({ initial: [], filter: queueFilter({ q: "فيلا" }) });
    expect(bar(answered).text).toBe("فيلا مع");
  });
});

const ROW = (i: number): PropertyRowApi => ({
  id: `01890a5d-ac96-774b-bcce-b302099d00${String(i).padStart(2, "0")}`, title: `فيلا ${i}`, description: "", photos: [],
  typeLabel: "فيلا", offerLabel: "للبيع", city: "الرياض", district: null, price: "1,800,000", meta: "", advertiser: "مكتب",
  contactPhone: null, pin: null, licence: null, fal: null, falVerified: false, dispute: null, checks: [],
});
const ROWS = (n: number) => Array.from({ length: n }, (_, i) => ROW(i));
/** The count line as drawn, or null where none is. */
const countLine = (tree: unknown): unknown => all(tree, (e) => "data-queue-count" in e.props)[0]?.props.children ?? null;
const approves = (tree: unknown) => all(tree, (e) => e.type === "button" && e.props.children === COPY.approve);
const press = async (el: El) => { await (el.props.onClick as () => Promise<void>)(); };

describe("THE COUNT FALLS with each decision, where the page draws it", () => {
  it("one fewer waiting after an approval, and after a row that was already gone, until the page's own re-read lands", async () => {
    hooks.answer = { ok: true, status: 200, data: { status: "approved" } };
    const props = { initial: ROWS(50), total: 120 };
    let tree = draw(props);
    expect(countLine(tree)).toBe("يظهر 50 من 120، ضيّق البحث");
    await press(approves(tree)[0]);
    expect(hooks.posts.map((p) => p.path)).toEqual([`/admin/properties/${ROW(0).id}/decision`]);
    expect(hooks.refreshes).toBe(1);
    tree = draw(props);
    expect(countLine(tree)).toBe("يظهر 49 من 119، ضيّق البحث");
    hooks.answer = { ok: false, status: 404, error: { code: "not_found" } };
    await press(approves(tree)[0]);
    tree = draw(props);
    expect(countLine(tree)).toBe("يظهر 48 من 118، ضيّق البحث");
  });

  it("a narrowed queue that showed all says how many are left; the page's new read (another array) starts the count again", async () => {
    hooks.answer = { ok: true, status: 200, data: { status: "approved" } };
    const narrowed = queueFilter({ q: "فيلا" });
    const same = { initial: ROWS(3), total: 3, filter: narrowed };
    let tree = draw(same);
    expect(countLine(tree)).toBe("عدد النتائج: 3");
    await press(approves(tree)[0]);
    expect(countLine(draw(same))).toBe("عدد النتائج: 2");
    // The same three rows read again: the new read is drawn as it came, none decided on it yet.
    tree = settle({ initial: ROWS(3), total: 3, filter: narrowed });
    expect(countLine(tree)).toBe("عدد النتائج: 3");
    const next = { initial: ROWS(3), total: 3, filter: narrowed };
    await press(approves(settle(next))[0]);
    await press(approves(draw(next))[0]);
    expect(countLine(draw(next))).toBe("عدد النتائج: 1");
  });
});

describe("THE DECIDED ROW's sentence ends with the list it was decided on", () => {
  it("it stands through the page's re-read, and a changed question takes it away", async () => {
    hooks.answer = { ok: true, status: 200, data: { status: "approved" } };
    let tree = draw({ initial: ROWS(3), total: 3 });
    await press(approves(tree)[0]);
    tree = draw({ initial: ROWS(3), total: 3 });
    expect(JSON.stringify(tree)).toContain(COPY.approved);
    // The page read again (another array of rows, the same question): the sentence keeps its place.
    tree = draw({ initial: ROWS(3), total: 3 });
    expect(JSON.stringify(tree)).toContain(COPY.approved);
    bar(tree).onSort("newest" as never);
    tree = draw({ initial: ROWS(3), total: 3 });
    expect(JSON.stringify(tree)).not.toContain(COPY.approved);
  });

  it("a question with a problem asks nothing, so it takes nothing away", async () => {
    hooks.answer = { ok: true, status: 200, data: { status: "approved" } };
    let tree = draw({ initial: ROWS(3), total: 3 });
    await press(approves(tree)[0]);
    tree = draw({ initial: ROWS(3), total: 3 });
    bar(tree).onSearch(String.fromCharCode(0x640));
    expect(hooks.replaced).toEqual([]);
    expect(JSON.stringify(draw({ initial: ROWS(3), total: 3 }))).toContain(COPY.approved);
  });
});

describe("Q-L8: a decision still out when a question is put draws its sentence into no list, and says it as the app does, a toast", () => {
  const NOASK = (): void => {};
  const rejects = (tree: unknown) => all(tree, (e) => e.type === "button" && e.props.children === COPY.reject);
  /** Press the decision and let it be out (its POST not answered yet); then put a question; then let the decision land. */
  async function decisionOutWhenAsked(answer: unknown, put: (tree: unknown) => void, which: "approve" | "reject" = "approve") {
    hooks.answer = answer;
    const props = { initial: ROWS(3), total: 3 };
    const out = press((which === "approve" ? approves : rejects)(draw(props))[0]);
    if (put !== NOASK) put(draw(props));
    await out;
    return props;
  }
  const asksNewest = (tree: unknown) => bar(tree).onSort("newest" as never);
  const NEWEST = { initial: ROWS(3), total: 3, filter: queueFilter({ sort: "newest" }) };
  /** The new answer when the row pressed on (row 0) is not in it. */
  const WITHOUT_FIRST = { initial: ROWS(3).slice(1), total: 2, filter: queueFilter({ sort: "newest" }) };
  const cardsOf = (tree: unknown) => all(tree, (e) => e.type === "li" && String(e.props.className ?? "").includes("card"));
  const OK = { ok: true, status: 200, data: { status: "approved" } };

  it("an approval that lands after the question was put leaves its sentence out of the answer to that question, and toasts it", async () => {
    await decisionOutWhenAsked(OK, asksNewest);
    expect(hooks.replaced).toHaveLength(1);
    expect(JSON.stringify(settle(NEWEST))).not.toContain(COPY.approved);
    // The app's: showDoneToast, which belongs to no list.
    expect(hooks.toasts).toEqual([{ message: COPY.approved, options: { tone: "success" } }]);
    // The row did leave: the decision was taken, and the page reads again (the new list says what it holds).
    expect(hooks.refreshes).toBe(1);
  });

  it("a refusal that lands after the question was put toasts the refusal's sentence", async () => {
    await decisionOutWhenAsked({ ok: true, status: 200, data: { status: "rejected" } }, asksNewest, "reject");
    expect(hooks.toasts).toEqual([{ message: COPY.rejected, options: { tone: "success" } }]);
    expect(JSON.stringify(settle(NEWEST))).not.toContain(COPY.rejected);
  });

  it("CONTROL: the same approval with no question put draws its sentence where the row stood, and toasts nothing", async () => {
    const props = await decisionOutWhenAsked(OK, NOASK);
    expect(hooks.replaced).toEqual([]);
    expect(JSON.stringify(draw(props))).toContain(COPY.approved);
    expect(hooks.toasts).toEqual([]);
  });

  it("a row already gone (404), found after the question was put, is toasted as the app does (showAlertToast) and not drawn into the new list; with none put it is drawn and not toasted", async () => {
    await decisionOutWhenAsked({ ok: false, status: 404, error: { code: "not_found" } }, asksNewest);
    expect(JSON.stringify(settle(NEWEST))).not.toContain(COPY.gone);
    expect(hooks.toasts).toEqual([{ message: COPY.gone, options: { tone: "error" } }]);
    Object.assign(hooks, { states: [], replaced: [], refreshes: 0, toasts: [] });
    const props = await decisionOutWhenAsked({ ok: false, status: 404, error: { code: "not_found" } }, NOASK);
    expect(JSON.stringify(draw(props))).toContain(COPY.gone);
    expect(hooks.toasts).toEqual([]);
  });

  describe("SHOULD-1: a decision that FAILS while a question is out is said, whatever the new answer holds", () => {
    const REFUSED = { ok: false, status: 500, error: { code: "server_error" } };
    const LOST = { ok: false, status: 0, error: { code: "network" } };

    it.each([["a refusal of the door", REFUSED], ["a lost connection", LOST]])("%s, the new answer without the row: the app's words are toasted, and nothing is left unsaid", async (_name, answer) => {
      await decisionOutWhenAsked(answer, asksNewest);
      const tree = settle(WITHOUT_FIRST);
      expect(hooks.toasts).toEqual([{ message: "تعذر اعتماد الإعلان", options: { tone: "error" } }]);
      expect(JSON.stringify(tree)).not.toContain("تعذر اعتماد الإعلان");
      expect(cardsOf(tree)).toHaveLength(2);
    });

    it("a refusal pressed is a refusal's words", async () => {
      await decisionOutWhenAsked(REFUSED, asksNewest, "reject");
      expect(hooks.toasts).toEqual([{ message: "تعذر رفض الإعلان", options: { tone: "error" } }]);
    });

    // LATER-R3-1 (the Opus review of round 17): the app says a failed decision ONCE, as a toast. A question put since the press has
    // replaced the list the decision was made on, so the failure is the toast and nothing beside any row, even where the new answer
    // still holds the row; drawn beside the row AND toasted would say it twice.
    it("the new answer still holds the row: the failure is toasted ONCE and drawn beside no row", async () => {
      await decisionOutWhenAsked(REFUSED, asksNewest);
      expect(hooks.toasts).toEqual([{ message: "تعذر اعتماد الإعلان", options: { tone: "error" } }]);
      const tree = settle(NEWEST);
      expect(cardsOf(tree)).toHaveLength(3);
      expect(cardsOf(tree).map((c) => JSON.stringify(c).includes("تعذر اعتماد الإعلان"))).toEqual([false, false, false]);
      expect(JSON.stringify(tree)).not.toContain("تعذر اعتماد الإعلان");
    });

    it("a refusal pressed, the new answer still holding the row: the refusal's words are toasted once and drawn nowhere", async () => {
      await decisionOutWhenAsked(REFUSED, asksNewest, "reject");
      expect(hooks.toasts).toEqual([{ message: "تعذر رفض الإعلان", options: { tone: "error" } }]);
      expect(JSON.stringify(settle(NEWEST))).not.toContain("تعذر رفض الإعلان");
    });

    it("CONTROL: with no question put the failure is drawn beside its row and not toasted", async () => {
      const props = await decisionOutWhenAsked(REFUSED, NOASK);
      expect(hooks.toasts).toEqual([]);
      expect(cardsOf(draw(props)).map((c) => JSON.stringify(c).includes("تعذر اعتماد الإعلان"))).toEqual([true, false, false]);
    });
  });

  it("a question with a PROBLEM asks nothing, so the decision still out draws its sentence, and the only toast is the question's own", async () => {
    const props = await decisionOutWhenAsked(OK, (tree) => bar(tree).onSearch(String.fromCharCode(0x640)));
    expect(hooks.replaced).toEqual([]);
    expect(JSON.stringify(draw(props))).toContain(COPY.approved);
    expect(hooks.toasts.map((t) => t.message)).toEqual([QUEUE_PROBLEM_COPY.emptyQuery]);
  });
});

describe("THE CAPTIONS read the question the rows answer, not the one just put", () => {
  it("while «فيلا» is asked of a queue that answered empty, the dimmed rows still say the plain queue is empty; answered, they say nothing matches", () => {
    let tree = settle({ initial: [], total: 0 });
    bar(tree).onSearch("فيلا");
    hooks.pending = true;
    tree = draw({ initial: [], total: 0 });
    const reading = JSON.stringify(tree);
    expect(reading).toContain("data-queue-empty");
    expect(reading).not.toContain("data-queue-no-match");
    hooks.pending = false;
    tree = settle({ initial: [], total: 0, filter: queueFilter({ q: "فيلا" }) });
    const answered = JSON.stringify(tree);
    expect(answered).toContain("data-queue-no-match");
    expect(answered).not.toContain("data-queue-empty");
  });

  it("the count line says «عدد النتائج» only for the question that was answered", () => {
    let tree = settle({ initial: ROWS(3), total: 3 });
    bar(tree).onSearch("فيلا");
    hooks.pending = true;
    expect(countLine(draw({ initial: ROWS(3), total: 3 }))).toBeNull();
    hooks.pending = false;
    tree = settle({ initial: ROWS(3), total: 3, filter: queueFilter({ q: "فيلا" }) });
    expect(countLine(tree)).toBe("عدد النتائج: 3");
  });

  it("a refused address offers «مسح التصفية» for the question that was read, and the bar shows the question put", () => {
    const tree = settle({ initial: [], refused: true, filter: queueFilter({ q: "فيلا" }) });
    expect(JSON.stringify(tree)).toContain("data-queue-clear-filters");
    expect(JSON.stringify(settle({ initial: [], refused: true }))).not.toContain("data-queue-clear-filters");
    // A question just put while the refusal is still on screen is not the question that was refused.
    bar(settle({ initial: [], refused: true })).onSearch("فيلا");
    hooks.pending = true;
    expect(JSON.stringify(draw({ initial: [], refused: true }))).not.toContain("data-queue-clear-filters");
  });
});
