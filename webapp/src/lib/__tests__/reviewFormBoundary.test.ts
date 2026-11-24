// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROFILE PAGE'S REVIEW FORM SURVIVES ITS CODE NOT LOADING (the lead's item 6 of round 17; lazyBoxBoundaryPages.test.ts holds the
// two cards that open the same box, and lazyBoxBoundary.test.ts the boundary). `ReviewForm` is the gate in front of `ReviewFormLive`,
// whose code is fetched by `next/dynamic` (React.lazy) for a signed-in visitor. A chunk that fails to load is rethrown while the page
// renders, to the nearest error boundary, which was the route's `error.tsx`: the whole contractor page became the error screen. Run
// for REAL (react-dom/client over fakeDom.ts) with the form's module throwing as a failed fetch does: the page stays, the route's
// error screen is not reached, the form is not drawn, and NOTHING is said (nobody pressed anything; the app draws nothing when what
// its profile needs cannot be had), while the console is told by the boundary.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Component, act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fakeDocument, html, type FakeNode } from "./fakeDom";

// The App Router's own `next/dynamic` (what the build aliases it to), and a form module that cannot be loaded.
vi.mock("next/dynamic", async () => ({ default: (await import("next/dist/shared/lib/app-dynamic")).default }));
vi.mock("@/components/ReviewFormLive", () => { throw new Error("ChunkLoadError: Failed to load chunk"); });
// A signed-in visitor in a build for the new backend: the gate lets the form through.
vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
vi.mock("@/lib/auth/signedInMark", async (original) => ({ ...(await original<object>()), holdsSignIn: () => true, subscribeToMark: () => () => {} }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => "" }));
const said = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/toastStore", () => ({ toast: (text: string) => { said.toasts.push(text); } }));

const WEB = join(__dirname, "..", "..", "..");
const REPO = join(WEB, "..");
const SUBJECT = { from: "api" as const, account: "acc-1" };

let ReviewForm: typeof import("@/components/ReviewForm").ReviewForm;
let Bare: () => ReactNode;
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
  ({ ReviewForm } = await import("@/components/ReviewForm"));
  // The same lazy form with NO boundary round it: the control that the mocked module really fails, as a fetch does.
  const dynamic = (await import("next/dist/shared/lib/app-dynamic")).default;
  Bare = dynamic(() => import("@/components/ReviewFormLive").then((m) => m.ReviewFormLive), { ssr: false }) as unknown as () => ReactNode;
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
const told = () => (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => c[0] === "lazy box failed");

describe("the profile's review form, its code failing to load", () => {
  it("CONTROL: without the boundary the same failure reaches the route's error boundary and the whole page is gone", async () => {
    await render(createElement("main", null, createElement("p", null, "the contractor page"), createElement(Bare)));
    expect(routeErrors).toBe(1);
    expect(html(container)).toContain("ERROR SCREEN");
  });

  it("the page stays, the route's error screen is not reached, the form is not drawn, nothing is said, and the console is told once", async () => {
    await render(createElement("main", null, createElement("p", null, "the contractor page"),
      createElement(ReviewForm, { subject: SUBJECT, subjectName: "مؤسسة البناء" })));
    expect(routeErrors, "the route's error boundary").toBe(0);
    expect(html(container)).toBe("<div><main><p>the contractor page</p></main></div>");
    expect(said.toasts, "nobody pressed anything: nothing is said").toEqual([]);
    // The message is vitest's own wrapping of the module that throws, so it is the boundary's line that is held, not its words.
    expect(told()).toHaveLength(1);
    expect(typeof told()[0][1]).toBe("string");
    expect((told()[0][1] as string).length).toBeGreaterThan(0);
  });
});

describe("the lines it is held to", () => {
  const source = readFileSync(join(WEB, "src/components/ReviewForm.tsx"), "utf8");
  const app = readFileSync(join(REPO, "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");

  it("the site: the form is drawn inside the boundary, which has no opener to tell", () => {
    expect(source).toContain('import { LazyBoxBoundary } from "@/components/LazyBoxBoundary";');
    expect(source).toContain("<LazyBoxBoundary open>\n      <Live {...props} />\n    </LazyBoxBoundary>");
    expect(source).not.toContain("onFailed");
    expect(source).not.toContain("toast");
  });

  it("the app, on the same page: nothing is drawn until the hire lookup has answered, and the button opens the composer", () => {
    expect(app).toContain("    if (!canAssess || !hireChecked) return null;\n");
    expect(app).toContain("        onPressed: _openReviewComposer,\n");
  });
});
