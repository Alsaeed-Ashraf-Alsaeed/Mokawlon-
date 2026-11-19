// منصة مقاولون — every /me page's header (MeShell's): the page's own words and links, nothing added, on a lit panel
// in the site's vocabulary, rising in one part after another; under reduced motion nothing moves.
import { describe, it, expect, vi } from "vitest";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("server-only", () => ({}));
vi.mock("@/components/nav/AppLink", () => ({
  AppLink: function AppLink(p: { href: string; children?: ReactNode; className?: string }) {
    return createElement("a", { href: p.href, className: p.className }, p.children);
  },
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), usePathname: () => "/me/saved" }));

import { MeShell } from "@/components/me/MeShell";

const SRC = join(__dirname, "..", "..");

/** The header as a browser gets it, alone (the rail and the page's body cut away). */
async function header(props: { title: string; lede?: ReactNode; action?: ReactNode }): Promise<string> {
  const html = renderToStaticMarkup((await MeShell({ ...props, wasCustomer: true, children: createElement("p", null, "BODY") })) as ReactElement);
  const at = html.indexOf("<header");
  return html.slice(at, html.indexOf("</header>", at) + "</header>".length);
}
const text = (html: string) => html.replace(/<[^>]+>/g, "").trim();

describe("MeShell's header", () => {
  it("says the page's title, lede and action — and no other word", async () => {
    const h = await header({
      title: "المحفوظات",
      lede: "ما حفظته من المقاولين والعقارات",
      action: createElement("a", { href: "/me/goods/new" }, "إضافة عرض"),
    });
    expect(text(h)).toBe("المحفوظاتما حفظته من المقاولين والعقاراتإضافة عرض");
    expect(h).toMatch(/<h1 [^>]*>المحفوظات<\/h1>/);
    expect(h).toContain('href="/me/goods/new"');
    const bare = await header({ title: "الإعدادات" });
    expect(text(bare)).toBe("الإعدادات");
    expect(bare).not.toContain("<p");
  });

  it("rises in part after part — the stroke, the title, the lede, the action — and the lit field is drawn only", async () => {
    const h = await header({ title: "حسابي", lede: "سطر", action: createElement("a", { href: "/x" }, "زر") });
    const order = [...h.matchAll(/class="rise-in[^"]*" style="--i:(\d)"/g)].map((m) => Number(m[1]));
    expect(order).toEqual([0, 1, 2, 3]);
    // Every decorative layer is hidden from assistive technology, and sits behind the words.
    expect(h).toMatch(/<div aria-hidden="true" class="absolute inset-0 -z-10 [^"]*"><div class="aurora [^"]*"><\/div>/);
    expect(h).toMatch(/<span aria-hidden="true" class="rise-in mb-3 block h-1 w-10 /);
  });

  it("moves only by V's rise-in, which the site's reduced-motion rule turns off, as it stills the field", () => {
    const css = readFileSync(join(SRC, "app/globals.css"), "utf8");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.rise-in \{\s*animation: none;\s*opacity: 1;\s*transform: none;/);
    expect(css).toMatch(/@keyframes rise-in \{\s*from \{\s*opacity: 0;\s*transform: translateY\(8px\);/);
    const shell = readFileSync(join(SRC, "components/me/MeShell.tsx"), "utf8");
    // No motion of its own: no motion/react, no keyframes or transitions written here.
    expect(shell).not.toMatch(/motion\/react|@keyframes|transition-|animate-/);
  });
});
