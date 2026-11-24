// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Each moderation queue on screen reads «قيد المراجعة» again, quietly, when its page is shown again: the site half of the app's fixB
// (915391f3f; mobile-app/test/reads_again_queues_test.dart «a moderation push heard while the queue is shown», the owner's «5-fix
// it», 22 Nov 2026). The server now writes each moderator a notice of its own when a refused or published item is edited and sent back
// to the queue (0507), and the app's open queue reads again on that push; the site has no push inside a page, so its moment is the
// return the site's one mechanism for it hears (`useReadsAgainWhenShown`: the tab back in view, the back-forward restore).
//
// Each of the seven queue halves is drawn as a function, its state held by stand-ins for React's hooks (the way requestTypeSwitch.test.ts
// draws the project form), and the hook that hears the return is a stand-in that keeps what it was given. Then the return is heard:
// the page is read again (`router.refresh()`, the merge that keeps what the moderator typed); and not while a decision is out or a read
// is under way, since a read taken before the decision landed would draw the decided row again (rev11's QB-b).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  i: 0,
  pending: false,
  refreshes: 0,
  heard: null as null | (() => void),
  hears: 0,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // A transition runs at once, and says it is pending while the test says so.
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
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => { hooks.refreshes++; } }),
}));
// The site's one mechanism for «shown again» (ReadsAgainWhenShown.tsx, pinned by its own tests): here it only keeps the read it was given.
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({
  useReadsAgainWhenShown: (read: () => void) => { hooks.heard = read; hooks.hears++; },
}));

import { AdQueueApi } from "@/components/admin/AdQueueApi";
import { ComplaintQueueApi } from "@/components/admin/ComplaintQueueApi";
import { ListingQueueApi } from "@/components/admin/ListingQueueApi";
import { ProjectQueueApi } from "@/components/admin/ProjectQueueApi";
import { PropertyQueueApi } from "@/components/admin/PropertyQueueApi";
import { ReportQueueApi } from "@/components/admin/ReportQueueApi";
import { VerificationQueueApi } from "@/components/admin/VerificationQueueApi";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");

/** The seven halves, each with the page that draws it and the queue it is. Every one draws an empty list at first: the first draw of a
 *  queue with nothing waiting is the state a moderator leaves open until the item sent back arrives. */
const QUEUES: [name: string, page: string, draw: () => unknown][] = [
  ["projects", "app/admin/projects/page.tsx", () => ProjectQueueApi({ initial: [] })],
  ["properties", "app/admin/properties/page.tsx", () => PropertyQueueApi({ initial: [] })],
  ["goods", "app/admin/listings/page.tsx", () => ListingQueueApi({ initial: [] })],
  ["sponsored ads", "app/admin/ads/page.tsx", () => AdQueueApi({ initial: [] })],
  ["reports", "app/admin/reports/page.tsx", () => ReportQueueApi({ initial: [], tab: "pending", next: null, paged: false })],
  ["verification", "app/admin/verification/page.tsx", () => VerificationQueueApi({ initial: [], next: null, paged: false })],
  ["complaints", "app/admin/complaints/page.tsx", () => ComplaintQueueApi({ initial: [], view: "open", next: null, paged: false })],
];

const mount = (draw: () => unknown) => {
  hooks.i = 0;
  draw();
};

beforeEach(() => {
  hooks.states = [];
  hooks.i = 0;
  hooks.pending = false;
  hooks.refreshes = 0;
  hooks.heard = null;
  hooks.hears = 0;
});

describe.each(QUEUES)("the %s queue, shown again", (_name, _page, draw) => {
  it("hears the page shown again, once per draw, and a fresh visit reads nothing (the server just read it)", () => {
    mount(draw);
    expect(hooks.hears).toBe(1);
    expect(typeof hooks.heard).toBe("function");
    expect(hooks.refreshes).toBe(0);
  });

  it("reads the page again when it is shown again: the item sent back to «قيد المراجعة» appears without a pull", () => {
    mount(draw);
    hooks.heard!();
    expect(hooks.refreshes).toBe(1);
    hooks.heard!();
    expect(hooks.refreshes).toBe(2);
  });

  it("reads nothing while a read is already under way (its answer is the read)", () => {
    hooks.pending = true;
    mount(draw);
    hooks.heard!();
    expect(hooks.refreshes).toBe(0);
  });

  it("reads nothing while a decision is out: a read taken before it landed would draw the decided row again", () => {
    mount(draw);
    // CONTROL: the same draw, nothing out, reads.
    hooks.heard!();
    expect(hooks.refreshes).toBe(1);
    // The second state of every half is the row whose decision is out (`busy`).
    hooks.states[1] = "the-row-being-decided";
    mount(draw);
    hooks.heard!();
    expect(hooks.refreshes).toBe(1);
    // Answered: the queue is free again and the next return reads.
    hooks.states[1] = null;
    mount(draw);
    hooks.heard!();
    expect(hooks.refreshes).toBe(2);
  });
});

describe("what draws each queue", () => {
  const read = (path: string) => readFileSync(join(SRC, path), "utf8");

  it.each(QUEUES)("the %s page draws the half that reads again, and its half takes the one hook (`useQueueReadsAgain(held, readAgain)`)", (_name, page) => {
    const half = /<(\w+QueueApi)\b/.exec(read(page))?.[1];
    expect(half, page).toBeTruthy();
    const src = read(`components/admin/${half}.tsx`);
    expect(src).toContain('import { useQueueReadsAgain } from "./useQueueReadsAgain";');
    // After `held` is known, and once.
    expect(src.split("useQueueReadsAgain(held, readAgain);").length - 1).toBe(1);
    expect(src.indexOf("useQueueReadsAgain(held, readAgain);")).toBeGreaterThan(src.indexOf("const held = busy !== null || reading;"));
  });

  it("the hook is the site's own «shown again» and nothing of its own: no timer, no listener, no second reader", () => {
    const src = read("components/admin/useQueueReadsAgain.ts");
    expect(src).toContain('import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
    expect(src).not.toMatch(/setInterval|setTimeout|addEventListener|EventSource|fetch\(/);
  });

  it("every queue's page reads «قيد المراجعة» from the server each time (force-dynamic), so a read again is a new read", () => {
    for (const [, page] of QUEUES) expect(read(page), page).toContain('export const dynamic = "force-dynamic";');
  });

  it("holds what the app held: the app's queues read again on a push through its mixin and nudge (the Dart this pin answers to)", () => {
    const dart = readFileSync(join(ROOT, "mobile-app/test/reads_again_queues_test.dart"), "utf8");
    expect(dart).toContain("a moderation push heard while the queue is shown");
    for (const place of ["projectQueue", "propertyQueue", "listingQueue", "adQueue", "reportQueue"]) expect(dart).toContain(`push('${place}'`);
    for (const title of ["مشروع أُعيد إرساله للمراجعة", "عقار أُعيد إرساله للمراجعة", "عرض أُعيد إرساله للمراجعة", "إعلان أُعيد إرساله للمراجعة"]) {
      expect(dart).toContain(title);
    }
  });
});
