// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A RATING BOX WHOSE CODE CANNOT BE FETCHED DOES NOT TAKE THE PAGE DOWN (the Opus review of batch P, L1 and answer 3). `next/dynamic` is
// React.lazy with no catch, so a chunk that fails to load is rethrown while the page renders, to the nearest error boundary, which was
// the route's `error.tsx`: the whole plan page, or the hired card's page, became the error screen. LazyBoxBoundary is the boundary
// between them and the box. It is not a retry (the bundler never fetches a failed chunk again, and React keeps the lazy's rejection):
// on a failure it draws nothing and tells its opener, which closes the box (ending the button's spinner) and says its sentence.
// Held in three layers: the boundary itself, run by REAL React (react-dom/client over a tiny stand-in for the DOM, with a lazy
// component that rejects, as next/dynamic's is); the finished plan's card and the hired card's door, run as functions with their
// hooks stood in, handed what the boundary calls.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Component, Suspense, act, createElement, lazy, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { fakeDocument, html, type FakeNode } from "./fakeDom";

import { LazyBoxBoundary } from "@/components/LazyBoxBoundary";

let root: Root | null = null;
let container: FakeNode;

beforeEach(() => {
  const doc = fakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = doc.createElement("div");
  // A route's own error screen, which the box's failure must not reach.
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The route's own error boundary (`error.tsx`): it must never be reached. */
class RouteError extends Component<{ children?: ReactNode; reached: () => void }, { hit: boolean }> {
  state = { hit: false };
  static getDerivedStateFromError() { return { hit: true }; }
  componentDidCatch() { this.props.reached(); }
  render() { return this.state.hit ? createElement("main", null, "ERROR SCREEN") : this.props.children; }
}

/** What next/dynamic draws: a lazy component inside its own Suspense, its import rejected. */
const FAILING: ComponentType = lazy(() => Promise.reject(new Error("ChunkLoadError")));
const Dynamic = () => createElement(Suspense, { fallback: null }, createElement(FAILING));

async function mount(page: (open: boolean) => ReactNode, open = true) {
  root = createRoot(container as unknown as Element);
  await act(async () => root!.render(page(open) as never));
  return async (next: boolean) => { await act(async () => root!.render(page(next) as never)); };
}

describe("the boundary, run by real React over a lazy component whose import rejects", () => {
  it("the page does not throw: the route's error screen is not reached, the rest of the page stays, the box draws nothing, and the opener is told once", async () => {
    const reached = vi.fn();
    const failed = vi.fn();
    await mount((open) =>
      createElement(RouteError, { reached },
        createElement("main", null,
          createElement("p", null, "the plan page"),
          createElement(LazyBoxBoundary, { open, onFailed: failed }, createElement(Dynamic)))));
    expect(reached, "the route's error boundary").not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(html(container)).toBe("<div><main><p>the plan page</p></main></div>");
  });

  it("CONTROL: without it the same failure reaches the route's error boundary and the page is gone", async () => {
    const reached = vi.fn();
    await mount(() => createElement(RouteError, { reached }, createElement("main", null, createElement("p", null, "the plan page"), createElement(Dynamic))));
    expect(reached).toHaveBeenCalledTimes(1);
    expect(html(container)).toBe("<div><main>ERROR SCREEN</main></div>");
  });

  it("it is not a retry: closed, then pressed again, the box fails at once, in the same way, and the opener is told again; closed again, it is not", async () => {
    const failed = vi.fn();
    const page = (open: boolean) => createElement("main", null, createElement(LazyBoxBoundary, { open, onFailed: failed }, createElement(Dynamic)));
    const set = await mount(page, true);
    expect(failed).toHaveBeenCalledTimes(1);
    await set(false);
    expect(failed, "closing is not a failure").toHaveBeenCalledTimes(1);
    await set(true);
    expect(failed, "a press after the failure").toHaveBeenCalledTimes(2);
    await set(true);
    expect(failed, "nothing changed: nothing said").toHaveBeenCalledTimes(2);
    expect(html(container)).toBe("<div><main></main></div>");
  });

  it("next/dynamic itself, with its import rejecting, is that lazy: caught here too (the App Router's own build of it, app-dynamic, which `next/dynamic` is there)", async () => {
    const dynamic = (await import("next/dist/shared/lib/app-dynamic")).default;
    const FromNext = dynamic(() => Promise.reject(new Error("ChunkLoadError")), { ssr: false }) as ComponentType;
    const reached = vi.fn();
    const failed = vi.fn();
    await mount((open) =>
      createElement(RouteError, { reached },
        createElement("main", null, createElement("p", null, "the plan page"),
          createElement(LazyBoxBoundary, { open, onFailed: failed }, createElement(FromNext)))));
    expect(reached).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(html(container)).toBe("<div><main><p>the plan page</p></main></div>");
  });

  // P-L4 (the Opus review of batch P, round 2): the box says one sentence for a chunk that would not load and for a bug in the box,
  // so the boundary tells the console what failed (as `app/error.tsx` does) and hands the error to its opener.
  it("the error goes to the console, with the boundary's own label, once, and to the opener, once", async () => {
    const failed = vi.fn();
    await mount((open) => createElement(LazyBoxBoundary, { open, onFailed: failed }, createElement(Dynamic)));
    const told = (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => c[0] === "lazy box failed");
    expect(told).toEqual([["lazy box failed", "ChunkLoadError"]]);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed.mock.calls[0][0]).toBeInstanceOf(Error);
    expect((failed.mock.calls[0][0] as Error).message).toBe("ChunkLoadError");
  });

  it("a thrown value that is no Error is told as it is, and handed on as it is", async () => {
    const failed = vi.fn();
    const Throws = () => { throw "no error object"; };
    await mount((open) => createElement(LazyBoxBoundary, { open, onFailed: failed }, createElement(Throws)));
    const told = (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => c[0] === "lazy box failed");
    expect(told).toEqual([["lazy box failed", "no error object"]]);
    expect(failed).toHaveBeenCalledWith("no error object");
  });

  it("an opener with nothing to say hands none: the box still draws nothing, the page stays, the console is told, and nothing throws", async () => {
    const reached = vi.fn();
    await mount((open) =>
      createElement(RouteError, { reached },
        createElement("main", null, createElement("p", null, "the profile"),
          createElement(LazyBoxBoundary, { open }, createElement(Dynamic)))));
    expect(reached, "the route's error boundary").not.toHaveBeenCalled();
    expect(html(container)).toBe("<div><main><p>the profile</p></main></div>");
    const told = (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => c[0] === "lazy box failed");
    expect(told).toHaveLength(1);
  });

  it("a box that loads is drawn, and the opener is told nothing", async () => {
    const failed = vi.fn();
    const Fine = () => createElement("section", null, "the box");
    await mount((open) => createElement(LazyBoxBoundary, { open, onFailed: failed }, createElement(Fine)));
    expect(html(container)).toBe("<div><section>the box</section></div>");
    expect(failed).not.toHaveBeenCalled();
  });
});
