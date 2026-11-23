// منصة مقاولون — «قيّم العميل» driven as the browser drives it (C2): the card asked once the sign-in's mark is held, the
// button opening the stars, a send filed through F4 and the card redrawn by its answer. React's state, effect and store
// are stand-ins here, so a tap is the handler the browser calls and each draw is what the browser would draw.
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, deps: [] as unknown[][], e: 0, marked: false }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // Run when its inputs change, as React runs it after a render.
  useEffect: (fn: () => void, deps: unknown[]) => {
    const k = hooks.e++;
    const last = hooks.deps[k];
    if (last && last.length === deps.length && last.every((d, j) => Object.is(d, deps[j]))) return;
    hooks.deps[k] = deps;
    fn();
  },
  useSyncExternalStore: () => hooks.marked,
}));
const net = vi.hoisted(() => ({
  side: null as null | { side: "customer" | "contractor"; quotedTotal: number },
  mine: [] as unknown[],
  rate: [] as unknown[],
  calls: [] as string[],
}));
vi.mock("@/components/PlanEntry", () => ({
  planSideShared: async (p: string) => { net.calls.push(`side ${p}`); return net.side; },
}));
vi.mock("@/lib/api/reviews", () => ({
  myCounterpartyReview: async (p: string) => { net.calls.push(`F5 ${p}`); return net.mine.shift(); },
  // F4 as «قيّم العميل» files it: the scores ride with it by name, and are said only when there are any.
  fileCustomerReview: async (p: string, d: { rate: number; body?: string; criteria?: Record<string, number> }) => {
    net.calls.push(`F4 ${p} ${d.rate} ${d.body}${d.criteria && Object.keys(d.criteria).length > 0 ? ` ${JSON.stringify(d.criteria)}` : ""}`);
    return net.rate.shift();
  },
}));

import { RateCustomerCard, RATE_CUSTOMER_ALREADY } from "@/components/RateCustomerCard";
import { apiMessage } from "@/lib/api/messages";

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5d";
const ok = (data: unknown) => ({ ok: true, status: 200, data });
const no = (status: number, code: string) => ({ ok: false, status, error: { code } });
const REVIEW = { id: "01a16801-0000-7000-8000-000000000002", rate: 5, body: "", reply: null, repliedAt: null, writtenAt: "2026-11-10T08:00:00.000Z", raterName: "مقاول", legacy: false, criteria: {} };
type View = { props: { standing: string | null; open: boolean; busy: boolean; notice: string | null; error: string | null; status: string; onOpen: () => void; onRate: (s: number, b: string, c?: Record<string, number>) => void } };
/** One render: the card, then the reader it mounts while the mark is held, to the view it draws. */
function draw(status: "completed" | "closed" = "completed"): View | null {
  hooks.i = 0;
  hooks.e = 0;
  const card = RateCustomerCard({ requestId: P, status }) as unknown as { type: (p: unknown) => unknown; props: unknown } | null;
  return card ? (card.type(card.props) as View) : null;
}
const settle = async () => { for (let k = 0; k < 10; k++) await Promise.resolve(); };

beforeEach(() => {
  hooks.states = []; hooks.deps = []; hooks.marked = false;
  net.side = null; net.mine = []; net.rate = []; net.calls = [];
});

describe("asked once the mark is held, of the approved contractor", () => {
  it("a guest's page draws nothing and asks nothing", async () => {
    expect(draw()).toBeNull();
    await settle();
    expect(net.calls).toEqual([]);
  });

  it("signed in: the side, then F5; the card drawn by F5's answer, with the project's status", async () => {
    hooks.marked = true;
    net.side = { side: "contractor", quotedTotal: 15000 };
    net.mine = [ok({ review: null, canReview: true })];
    expect(draw("closed")!.props.standing).toBeNull();
    await settle();
    const v = draw("closed")!;
    expect(v.props).toMatchObject({ standing: "owed", status: "closed", open: false, busy: false, notice: null, error: null });
    expect(net.calls).toEqual([`side ${P}`, `F5 ${P}`]);
    // Redrawn, it does not ask again.
    draw("closed");
    await settle();
    expect(net.calls).toHaveLength(2);
  });

  it("the customer, or a visitor with no approved quote: nothing drawn, F5 never asked", async () => {
    hooks.marked = true;
    net.side = { side: "customer", quotedTotal: 0 };
    draw();
    await settle();
    expect(draw()!.props.standing).toBeNull();
    expect(net.calls).toEqual([`side ${P}`]);
  });
});

describe("the send", () => {
  const owed = async () => {
    hooks.marked = true;
    net.side = { side: "contractor", quotedTotal: 0 };
    net.mine = [ok({ review: null, canReview: true })];
    draw();
    await settle();
    draw()!.props.onOpen();
    expect(draw()!.props.open).toBe(true);
    net.calls = [];
  };

  it("filed: busy while it goes, then the thanks", async () => {
    await owed();
    net.rate = [ok({ id: REVIEW.id })];
    draw()!.props.onRate(4, "تعامل راقٍ", { paymentCommitment: 5, responsiveness: 3 });
    expect(draw()!.props.busy).toBe(true);
    // A second press while it goes sends nothing.
    draw()!.props.onRate(4, "تعامل راقٍ", { paymentCommitment: 5, responsiveness: 3 });
    await settle();
    expect(draw()!.props).toMatchObject({ standing: "rated", busy: false, error: null, notice: null });
    // The customer's scores go with it, by name.
    expect(net.calls).toEqual([`F4 ${P} 4 تعامل راقٍ ${JSON.stringify({ paymentCommitment: 5, responsiveness: 3 })}`]);
  });

  it("already on record: the app's sentence, F5 asked again, and the card drawn by it", async () => {
    await owed();
    net.rate = [no(409, "already_reviewed")];
    net.mine = [ok({ review: REVIEW, canReview: false })];
    draw()!.props.onRate(5, "");
    await settle();
    expect(draw()!.props).toMatchObject({ standing: "rated", notice: RATE_CUSTOMER_ALREADY, error: null, busy: false });
    expect(net.calls).toEqual([`F4 ${P} 5 `, `F5 ${P}`]);
  });

  it("a failure worth another try: said in the box, which stays open with the stars, and it can be sent again", async () => {
    await owed();
    net.rate = [no(503, "unavailable"), ok({ id: REVIEW.id })];
    draw()!.props.onRate(3, "");
    await settle();
    expect(draw()!.props).toMatchObject({ standing: "owed", open: true, error: apiMessage({ code: "unavailable" }), notice: null, busy: false });
    draw()!.props.onRate(3, "");
    expect(draw()!.props.error).toBeNull();
    await settle();
    expect(draw()!.props.standing).toBe("rated");
    expect(net.calls).toEqual([`F4 ${P} 3 `, `F4 ${P} 3 `]);
  });

  it("a refusal by name: the box closes and the card says why, the ask kept; opened again, the sentence goes", async () => {
    await owed();
    net.rate = [no(403, "not_hired")];
    draw()!.props.onRate(3, "");
    await settle();
    expect(draw()!.props).toMatchObject({ standing: "owed", open: false, error: null, notice: apiMessage({ code: "not_hired" }), busy: false });
    draw()!.props.onOpen();
    expect(draw()!.props).toMatchObject({ open: true, notice: null });
    expect(net.calls).toEqual([`F4 ${P} 3 `]);
  });
});
