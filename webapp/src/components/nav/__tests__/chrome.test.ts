// منصة مقاولون — the site's chrome in its 2026 look (19 Nov 2026): the route change hands the page left behind to a
// view transition only where React has one, the header is a glass island that changes no box as it appears, and the
// progress bar runs to its end as it fades.
import { describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const where = vi.hoisted(() => ({ path: "/properties" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  usePathname: () => where.path,
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));

type El = ReactElement<Record<string, unknown>>;

describe("the route change", () => {
  it("without React's ViewTransition (this React, and any browser path without it): the plain keyed wrapper, as before", async () => {
    const { PageTransition } = await import("@/components/nav/PageTransition");
    const el = PageTransition({ children: "x" }) as El;
    expect(el.type).toBe("div");
    expect(el.key).toBe("/properties");
    expect(el.props.className).toBe("page-enter");
    expect(renderToStaticMarkup(el)).toBe('<div class="page-enter">x</div>');
  });

  it("with it: the page is named only while it leaves, the arrival stays the CSS entrance, and nothing else animates", async () => {
    vi.resetModules();
    const Stub = (p: { children: unknown }) => p.children;
    vi.doMock("react", async (original) => ({ ...(await original<object>()), ViewTransition: Stub }));
    const { PageTransition } = await import("@/components/nav/PageTransition");
    const el = PageTransition({ children: "x" }) as El;
    vi.doUnmock("react");
    expect(el.type).toBe(Stub);
    expect(el.key).toBe("/properties");
    expect({ ...el.props, children: undefined }).toEqual({
      exit: "page-exit", enter: "none", update: "none", share: "none", default: "none", children: undefined,
    });
    const page = el.props.children as El;
    expect(isValidElement(page) && page.type).toBe("div");
    expect(page.props.className).toBe("page-enter");
  });
});

describe("the header and the progress bar, as the server draws them", () => {
  it("the header is the island's frame: no surface of its own, its height fixed, the glass a layer that is not shown at rest", async () => {
    vi.resetModules();
    const { SiteHeader } = await import("@/components/SiteHeader");
    // From the header on: next/image puts the logo's preload ahead of it.
    const all = renderToStaticMarkup(createElement(SiteHeader));
    const html = all.slice(all.indexOf("<header"));
    expect(html).toMatch(/^<header class="site-header group\/header sticky top-0 z-50 h-\[var\(--header-h\)\]">/);
    // Nothing on the header itself that would make it a backdrop root (the island's blur would see nothing).
    const own = html.slice(0, html.indexOf(">") + 1);
    expect(own).not.toMatch(/backdrop|opacity|filter|view-transition|bg-/);
    expect(html).toMatch(/<div aria-hidden="true" class="glass pointer-events-none absolute [^"]*opacity-0[^"]*group-data-scrolled\/header:opacity-100/);
    expect(html).not.toContain('data-scrolled=""');
    // The menu is a sheet, portalled once the page is live: nothing of it in the server's header.
    expect(html).toContain('aria-controls="mobile-nav"');
    expect(html).not.toContain('id="mobile-nav"');
  });

  it("the progress bar: hidden and at full width at rest, so the end of a navigation runs it out rather than cutting it", async () => {
    const { RouteProgress } = await import("@/components/nav/RouteProgress");
    const html = renderToStaticMarkup(createElement(RouteProgress));
    expect(html).toMatch(/class="pointer-events-none fixed inset-x-0 top-0 z-\[60\] h-\[3px\] transition-opacity duration-medium opacity-0 delay-150"/);
    expect(html).toContain("scale-x-100 transition-transform");
    expect(html).not.toContain("animate-route-progress");
  });
});
