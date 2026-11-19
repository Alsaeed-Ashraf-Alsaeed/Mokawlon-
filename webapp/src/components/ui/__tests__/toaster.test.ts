// منصة مقاولون — the toasts as the page draws them (19 Nov 2026): an action is a real button beside the message, ahead
// of the close, both with the site's focus ring. The server draws no toast (its snapshot is empty), so the client's
// snapshot is read here, the way the page reads it once it is live.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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
});
