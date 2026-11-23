// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE TWO PAGES THAT OPEN THE RATING BOX SURVIVE ITS CODE NOT LOADING (the Opus review of batch P, answer 3; lazyBoxBoundary.test.ts holds
// the boundary itself). The finished plan's card and the hired card's review door are run for REAL (react-dom/client over fakeDom.ts)
// with the box's chunk rejecting, as a failed fetch does (`next/dynamic` is its App Router build, `app-dynamic`, and
// the module the box lives in throws when it is imported): the page does not throw, so the route's error screen (`error.tsx`) is never
// reached; the box closes, which also ends the button's spinner; and the app's sentence is said once per press, because React keeps the
// lazy's rejection and the bundler never fetches the chunk again (nothing here retries it).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Component, act, createElement, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { elements, fakeDocument, html, press, type FakeNode } from "./fakeDom";

// The App Router's own `next/dynamic` (what the build aliases it to), and a box module that cannot be loaded.
vi.mock("next/dynamic", async () => ({ default: (await import("next/dist/shared/lib/app-dynamic")).default }));
vi.mock("@/components/chat/RateInChat", () => { throw new Error("ChunkLoadError: Failed to load chunk"); });
const said = vi.hoisted(() => ({ toasts: [] as Array<[string, unknown]> }));
vi.mock("@/components/ui/toastStore", () => ({ toast: (text: string, options: unknown) => { said.toasts.push([text, options]); } }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }) }));

import { PLAN_RATING_FAILED, type ProjectPlan } from "@/lib/models/projectPlan";
import { RATE_SEND_FAILED } from "@/lib/models/chatAbout";
import { reviewDoorAfter, reviewDoorFirst, type ReviewDoor, type ReviewEvent } from "@/lib/models/hireClose";

type CardType = typeof import("@/components/me/PlanCompletionCard").PlanCompletionCard;
type DoorType = typeof import("@/components/me/CompleteProject").ReviewDoorView;
let PlanCompletionCard: CardType;
let ReviewDoorView: DoorType;

let root: Root | null = null;
let container: FakeNode;
let routeErrors = 0;

/** The route's own error boundary (`error.tsx`): it must never be reached. */
class RouteError extends Component<{ children?: ReactNode }, { hit: boolean }> {
  state = { hit: false };
  static getDerivedStateFromError() { return { hit: true }; }
  componentDidCatch() { routeErrors++; }
  render() { return this.state.hit ? createElement("main", null, "ERROR SCREEN") : this.props.children; }
}

beforeAll(async () => {
  vi.stubGlobal("document", fakeDocument());
  vi.stubGlobal("window", globalThis);
  ({ PlanCompletionCard } = await import("@/components/me/PlanCompletionCard"));
  ({ ReviewDoorView } = await import("@/components/me/CompleteProject"));
});
afterAll(() => { vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.stubGlobal("document", fakeDocument());
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = (document as unknown as ReturnType<typeof fakeDocument>).createElement("div") as unknown as FakeNode;
  vi.spyOn(console, "error").mockImplementation(() => {});
  routeErrors = 0;
  said.toasts = [];
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  vi.restoreAllMocks();
});

const render = async (tree: ReactNode) => {
  root = createRoot(container as unknown as Element);
  await act(async () => root!.render(createElement(RouteError, null, tree) as never));
};
const button = (key: string) => elements(container).find((e) => key in e.attrs);
const tap = async (node: FakeNode) => { await act(async () => press(container, node)); };

const PLAN: ProjectPlan = {
  contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", completedAt: "2026-11-08T12:00:00.000Z", canReview: true,
  stages: [{ id: "s1", title: "الهدم", amount: 5000, status: "paid", updatedAt: "", note: "", dueAt: "", photos: [] }],
};

describe("the finished plan's card", () => {
  const page = (told: string[]) =>
    createElement("main", null,
      createElement("p", null, "the plan page"),
      createElement(PlanCompletionCard, {
        role: "customer", plan: PLAN, requestId: "req-1", busy: false, onRate: async () => ({ kind: "taken" as const }),
        onRated: () => told.push("thanks"), onNotTaken: (say: string) => told.push(say),
      }));

  it("a press whose box cannot load: the page stays, the route's error screen is not reached, the box is closed and the button is at rest, and the plan's failure sentence is said", async () => {
    const told: string[] = [];
    await render(page(told));
    expect(button("data-plan-rate")?.attrs["data-state"]).toBe("idle");
    await tap(button("data-plan-rate")!);
    expect(routeErrors, "the route's error boundary").toBe(0);
    expect(html(container)).toContain("<p>the plan page</p>");
    expect(html(container)).not.toContain("ERROR SCREEN");
    expect(told).toEqual([PLAN_RATING_FAILED]);
    // The box is closed, which ends the spinner: the button is at rest and can be pressed again.
    const rate = button("data-plan-rate")!;
    expect(rate.attrs["data-state"]).toBe("idle");
    expect(rate.attrs.disabled).toBeUndefined();
  });

  it("pressed again it says it again, in the same way: the bundler never fetches the chunk twice, so it fails at once", async () => {
    const told: string[] = [];
    await render(page(told));
    await tap(button("data-plan-rate")!);
    await tap(button("data-plan-rate")!);
    expect(told).toEqual([PLAN_RATING_FAILED, PLAN_RATING_FAILED]);
    expect(routeErrors).toBe(0);
    expect(button("data-plan-rate")?.attrs["data-state"]).toBe("idle");
  });
});

describe("the hired card's review door", () => {
  /** The card's door as its owner keeps it: the standing, the box open, a send out, moved by the events the door sends. */
  const Harness = ({ first }: { first: ReviewDoor }) => {
    const [door, setDoor] = useState<ReviewDoor>(first);
    const act2 = (event: ReviewEvent) => setDoor((d) => reviewDoorAfter(d, event));
    return createElement("main", null,
      createElement("p", null, "the project page"),
      createElement("i", { "data-open": String(door.open) }),
      createElement(ReviewDoorView, { door, act: act2, review: { written: false, mayWrite: true, account: "acc-1" }, name: "سلطان", projectId: "req-1", projectTitle: "ترميم" }));
  };
  const shut = reviewDoorFirst({ written: false, mayWrite: true, account: "acc-1" }, false);
  const openAtFirst = reviewDoorFirst({ written: false, mayWrite: true, account: "acc-1" }, true);

  it("a press whose box cannot load: the page stays, the door closes, and the box's own failure sentence is said as an error", async () => {
    await render(createElement(Harness, { first: shut }));
    await tap(button("data-hire-step")!);
    expect(routeErrors, "the route's error boundary").toBe(0);
    expect(html(container)).toContain("<p>the project page</p>");
    expect(button("data-hire-step")).toBeDefined();
    expect(elements(container).find((e) => "data-open" in e.attrs)?.attrs["data-open"]).toBe("false");
    expect(said.toasts).toEqual([[RATE_SEND_FAILED, { tone: "error", duration: 4000 }]]);
  });

  it("the box that opens by itself the moment the project is finished (the store asks for the rating at once) fails the same way, at first paint", async () => {
    expect(openAtFirst.open).toBe(true);
    await render(createElement(Harness, { first: openAtFirst }));
    expect(routeErrors).toBe(0);
    expect(html(container)).toContain("<p>the project page</p>");
    expect(elements(container).find((e) => "data-open" in e.attrs)?.attrs["data-open"]).toBe("false");
    expect(said.toasts.map(([text]) => text)).toEqual([RATE_SEND_FAILED]);
  });

  it("pressed again it says it again", async () => {
    await render(createElement(Harness, { first: shut }));
    await tap(button("data-hire-step")!);
    await tap(button("data-hire-step")!);
    expect(said.toasts.map(([text]) => text)).toEqual([RATE_SEND_FAILED, RATE_SEND_FAILED]);
    expect(routeErrors).toBe(0);
  });
});
