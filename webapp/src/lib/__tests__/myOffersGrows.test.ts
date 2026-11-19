// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «عروضي» grows as the app's does (my_offers_page.dart): ONE list, fifteen a fetch, the next page read once the list's end
// is within a screen (`_onScroll`) and on «عرض المزيد» (its ListEndFooter), «تعذر تحميل المزيد من العروض» when a page did not
// come, «لا توجد عروض أخرى» at the end; a chip or an order starts its own list from the first page (`_reloadFromTop`). The
// board runs here as a function, with React's hooks stood in (state and memos kept between draws, as React keeps them for
// one mounted board), so the list it hands V's AppendList can be read whole: its key, its props, its first page's rows.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  i: 0,
  memos: [] as ({ deps: unknown[]; value: unknown } | undefined)[],
  m: 0,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // React's memo: the last value while every dependency is the same one (Object.is), else computed again.
  useMemo: (make: () => unknown, deps: unknown[]) => {
    const k = hooks.m++;
    const last = hooks.memos[k];
    if (last && deps.length === last.deps.length && deps.every((d, j) => Object.is(d, last.deps[j]))) return last.value;
    const value = make();
    hooks.memos[k] = { deps, value };
    return value;
  },
  useEffect: () => {},
  useRef: (current: unknown) => ({ current }),
  useTransition: () => [false, (run: () => void) => run()],
  useOptimistic: (state: unknown) => [state, () => {}],
  useSyncExternalStore: (_subscribe: unknown, _get: unknown, server?: () => unknown) => server?.(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

import { OffersBoard } from "@/components/me/myOffers/OffersBoard";
import { OfferRow } from "@/components/me/myOffers/OfferRow";
import { AppendList } from "@/components/layout/AppendList";
import type { LoadMore } from "@/components/layout/appendWalk";

type El = ReactElement<Record<string, unknown>>;
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const n of node) all(n, pick, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");
const Q = (n: number) => `01a1681${n}-aaaa-7e4f-8a9b-0c1d2e3f4a5b`;
const load: LoadMore = async () => ({ rows: null, next: null, href: null });
const cards = (...ns: number[]) => ns.map((n) => ({ key: Q(n), card: createElement("p", { "data-card": n }) }));
type Props = Parameters<typeof OffersBoard>[0];
const props = (over: Partial<Props> = {}): Props => ({
  filter: "open", sort: "oldest", counts: null, items: cards(1, 2, 3), cursor: "c1",
  more: "/me/offers?chip=open&sort=oldest&cursor=c1", load, ...over,
});

/** One draw of the board, as React draws a mounted one again: its hooks' state kept, read in the same order. */
function draw(p: Props) {
  hooks.i = 0;
  hooks.m = 0;
  const tree = (OffersBoard as (p: Props) => unknown)(p);
  const lists = all(tree, (el) => el.type === AppendList);
  const ends = all(tree, (el) => el.type === "p" && "data-offer-end" in el.props);
  return { tree, list: lists[0], lists, ends };
}

beforeEach(() => {
  hooks.states.length = 0;
  hooks.memos.length = 0;
});

describe("«عروضي» grows by itself, fifteen at a time", () => {
  it("THE LIST GROWS BY ITSELF: V's AppendList with `auto`, read by the page's own function from the first page's cursor, its control a link to the next page's own address, in the app's foot words", () => {
    const { list, lists } = draw(props());
    expect(lists).toHaveLength(1);
    expect(list.props).toMatchObject({
      auto: true,
      listClassName: "relative grid grid-cols-1 gap-5 xl:grid-cols-2",
      initialNext: "c1",
      initialHref: "/me/offers?chip=open&sort=oldest&cursor=c1",
      label: "عرض المزيد",
      endLabel: "لا توجد عروض أخرى",
      failedLabel: "تعذر تحميل المزيد من العروض",
      retryLabel: "إعادة المحاولة",
    });
    expect(list.props.load).toBe(load);
    // The app's: the next page asked from the scroll, and «عرض المزيد» kept under the list for one too short to scroll.
    const page = dart("ui/pages/my_offers_page.dart");
    expect(page).toContain("_scrollController.addListener(_onScroll);");
    expect(page).toContain("onLoadMore: () => _loadMore(),");
    expect(page).toContain("endLabel: 'لا توجد عروض أخرى',");
    // A page that did not come: the foot's sentence, and the foot's own «إعادة المحاولة», drawn because the page hands it onRetry.
    expect(page).toContain(": 'تعذر تحميل المزيد من العروض',\n                              onRetry: () => _loadMore(),");
    expect(dart("ui/widgets/list_footer.dart")).toContain("if (onRetry != null)\n              TextButton(\n                onPressed: onRetry,\n                child: Text(\n                  'إعادة المحاولة',");
  });

  it("A LIST OF ITS OWN PER CHIP AND ORDER: a chip or an order starts again from its first page (the app's _reloadFromTop), the same chip and order drawn again keeps its list (and how deep it went)", () => {
    const keys = [
      draw(props()).list.key,
      draw(props({ sort: "latest" })).list.key,
      draw(props({ filter: "accepted" })).list.key,
      draw(props({ filter: "accepted", sort: "latest" })).list.key,
    ];
    expect(keys).toEqual(["open.oldest", "open.latest", "accepted.oldest", "accepted.latest"]);
    // The same chip and order, drawn again by the server (new rows): the same list.
    expect(draw(props({ items: cards(4, 5), cursor: "c9", more: "/me/offers?chip=open&sort=oldest&cursor=c9" })).list.key).toBe("open.oldest");
    expect(dart("ui/pages/my_offers_page.dart")).toContain("Future<void> _reloadFromTop() async {\n    await _loadMore(reset: true);");
  });

  it("THE FIRST PAGE'S ROWS, each card in its row by its key, in order; the SAME nodes while only the board draws again (a chip pressed, its answer pending), so AppendList reads nothing again; new ones when the server draws the page again", () => {
    const p = props();
    const first = draw(p).list;
    const rows = all(first.props.children, (el) => el.type === OfferRow);
    expect(rows.map((r) => [r.key, r.props.index, (r.props.children as El).props["data-card"]])).toEqual([[Q(1), 0, 1], [Q(2), 1, 2], [Q(3), 2, 3]]);
    // The leavers of the first page fade out while the rest close up: they stand in a presence that keeps them.
    expect((first.props.children as El).props).toMatchObject({ mode: "popLayout", initial: false });
    // The board alone drawn again, its props the same: AppendList is handed the very same first page.
    expect(draw(p).list.props.children).toBe(first.props.children);
    expect(draw({ ...p, counts: { all: 3, open: 3, accepted: 0, done: 0, notPicked: 0, notAccepted: 0, withdrawn: 0, cancelled: 0, closed: 0 } }).list.props.children)
      .toBe(first.props.children);
    // The server drew the page again (the same offers, a new answer): a new first page, which AppendList reads again under.
    const again = draw({ ...p, items: cards(1, 2, 3) }).list;
    expect(again.props.children).not.toBe(first.props.children);
  });

  it("«لا توجد عروض أخرى» SAID ONCE: by the list when it runs out under the reader (a first page with a next), by the board under a first page that is the last, never both", () => {
    const paged = draw(props());
    expect([paged.list.props.endLabel, paged.ends.length]).toEqual(["لا توجد عروض أخرى", 0]);
    const last = draw(props({ cursor: null, more: null }));
    expect([last.list.props.endLabel, last.list.props.initialNext, last.list.props.initialHref]).toEqual([undefined, null, null]);
    expect(last.ends.map((e) => e.props.children)).toEqual(["لا توجد عروض أخرى"]);
    // No offers under the chip: its empty line, and no list or foot.
    const none = draw(props({ items: [], cursor: null, more: null }));
    expect([none.lists.length, none.ends.length]).toEqual([0, 0]);
  });
});
