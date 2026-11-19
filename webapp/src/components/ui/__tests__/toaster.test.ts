// منصة مقاولون — the toasts as the page draws them (19 Nov 2026): an action is a real button beside the message, ahead
// of the close, both with the site's focus ring. The server draws no toast (its snapshot is empty), so the client's
// snapshot is read here, the way the page reads it once it is live.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("react", async (original) => {
  const react = (await original()) as typeof import("react");
  return { ...react, useSyncExternalStore: (_subscribe: unknown, client: () => unknown) => client() };
});

import { Toaster } from "../Toaster";
import { toasts, toast } from "../toastStore";

afterEach(() => toasts.snapshot().forEach((t) => toasts.dismiss(t.id)));

describe("a toast that offers an action", () => {
  it("draws it as a button after the message and before the close, marked for Alt+T; a plain toast draws none", () => {
    const undo = toast("تم حذف الإشعار", { tone: "info", duration: 0, action: { label: "تراجع", onAction: () => {} } });
    const plain = toast("تم الحفظ", { duration: 0 });
    const html = renderToStaticMarkup(createElement(Toaster));
    const part = (id: number) => html.slice(html.indexOf(`data-toast="${id}"`), html.indexOf("</button></div>", html.indexOf(`data-toast="${id}"`)));
    const mine = part(undo);
    expect(mine).toMatch(/تم حذف الإشعار<\/span><button type="button" data-toast-action="" aria-keyshortcuts="Alt\+T" class="focus-ring [^"]*">تراجع<\/button><button type="button" data-toast-close="" aria-label="إغلاق" class="focus-ring /);
    expect(part(plain)).not.toContain("data-toast-action");
    expect(part(plain)).toContain('data-toast-close="" aria-label="إغلاق" class="focus-ring ');
    expect(html.match(/data-toast="\d+"/g)).toHaveLength(2);
  });

  // WCAG contrast of a colour laid at an alpha over the white page a toast floats on.
  const lum = (rgb: number[]) => rgb.map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const over = (fg: number[], alpha: number) => fg.map((c) => c * alpha + 255 * (1 - alpha));

  it("reads over a white page: the message in white and the action in tint, each 4.5:1 or more on its surface", () => {
    toast("تم حذف الإشعار", { tone: "info", duration: 0, action: { label: "تراجع", onAction: () => {} } });
    const html = renderToStaticMarkup(createElement(Toaster));
    const cls = /data-toast="\d+" class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(cls).toMatch(/(^| )glass-deep( |$)/);
    const alpha = Number(/(?:^| )bg-deep\/(\d+)(?: |$)/.exec(cls)?.[1]) / 100;
    const css = readFileSync(join(__dirname, "..", "..", "..", "app", "globals.css"), "utf8");
    const deep = hex(/--color-deep: (#[0-9a-f]{6});/.exec(css)![1]);
    // The action's own colour, as its class names it, read from its token.
    const name = /data-toast-action="" [^>]*class="[^"]*(?:^| )text-([a-z-]+)(?: |")/.exec(html)?.[1];
    expect(name).toBe("tint");
    const tint = hex(new RegExp(`--color-${name}: (#[0-9a-f]{6});`).exec(css)![1]);
    const ground = over(deep, alpha);
    expect(contrast([255, 255, 255], ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tint, ground)).toBeGreaterThanOrEqual(4.5);
    // CONTROL: the deep glass's own 60% (--color-glass-deep) is the grey that white does not read on.
    expect(/--color-glass-deep: rgb\(16 40 27 \/ 0\.6\);/.test(css)).toBe(true);
    expect(contrast([255, 255, 255], over(deep, 0.6))).toBeLessThan(4.5);
  });
});
