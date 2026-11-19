// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The route error's «إعادة المحاولة» (app/error.tsx, worker V11): Next 16's `retry`, which reads the segment again, as the
// inbox's boundary does (app/me/notifications/(inbox)/error.tsx). `reset` alone draws again from the payload that failed.
import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isValidElement } from "react";

// Effects are recorded, not run, so the boundary can be called as the function it is.
const effects = vi.hoisted(() => ({ run: [] as Array<() => void> }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useEffect: (effect: () => void) => {
    effects.run.push(effect);
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, refresh() {}, prefetch() {} }) }));

import RouteError from "@/app/error";

type El = { type: unknown; props: Record<string, unknown> };
function find(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const n of node) find(n, pick, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const el = node as unknown as El;
  if (pick(el)) out.push(el);
  find(el.props.children, pick, out);
  return out;
}
const words = (el: El): string =>
  ([el.props.children].flat(9) as unknown[]).map((c) => (typeof c === "string" ? c : isValidElement(c) ? words(c as unknown as El) : "")).join("");

describe("the route error page's «إعادة المحاولة»", () => {
  it("asks Next to read the segment again (`retry`), with no argument, and never calls `reset`", () => {
    const retry = vi.fn();
    const reset = vi.fn();
    const drawn = RouteError({ error: Object.assign(new Error("the read failed"), { digest: "d9" }), retry, reset } as never);
    const buttons = find(drawn, (e) => e.type === "button");
    expect(buttons).toHaveLength(1);
    expect(words(buttons[0]).trim()).toBe("إعادة المحاولة");
    (buttons[0].props.onClick as (e: unknown) => void)({ type: "click" });
    expect(retry).toHaveBeenCalledTimes(1);
    // The click event is not handed on: Next's retry takes nothing.
    expect(retry).toHaveBeenCalledWith();
    expect(reset).not.toHaveBeenCalled();
  });

  it("logs the digest, not the message, as before", () => {
    effects.run.length = 0;
    RouteError({ error: Object.assign(new Error("a document path"), { digest: "d7" }), retry: () => {} });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const effect of effects.run) effect();
    expect(logged).toHaveBeenCalledWith("route error", "d7");
    logged.mockRestore();
  });

  it("no error boundary in the site still takes Next's old `reset` prop: each one's default export takes `retry`", () => {
    const APP = join(__dirname, "..", "..", "app");
    const boundaries = (readdirSync(APP, { recursive: true }) as string[]).filter((f) => /(^|\/)(global-)?error\.(tsx|jsx|ts|js)$/.test(f));
    // CONTROL: the two the site has today are both found.
    expect(boundaries.sort()).toEqual(expect.arrayContaining(["error.tsx", "me/notifications/(inbox)/error.tsx"]));
    for (const file of boundaries) {
      const props = /export default function \w*\(\s*\{([^}]*)\}/.exec(readFileSync(join(APP, file), "utf8"))?.[1] ?? "";
      expect(props, file).toMatch(/\bretry\b/);
      expect(props, file).not.toMatch(/\breset\b/);
    }
  });
});
