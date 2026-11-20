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

  it("the server draws the whole nav, the projects board in it: whether the visitor is a customer is asked after hydration", async () => {
    const { SiteHeader } = await import("@/components/SiteHeader");
    const html = renderToStaticMarkup(createElement(SiteHeader));
    expect(html.match(/<a [^>]*href="\/requests"[^>]*>طلبات المشاريع/g)).toHaveLength(1);
  });

  it("the progress bar: hidden and at full width at rest, so the end of a navigation runs it out rather than cutting it", async () => {
    const { RouteProgress } = await import("@/components/nav/RouteProgress");
    const html = renderToStaticMarkup(createElement(RouteProgress));
    expect(html).toMatch(/class="pointer-events-none fixed inset-x-0 top-0 z-\[60\] h-\[3px\] transition-opacity duration-medium opacity-0 delay-150"/);
    expect(html).toContain("scale-x-100 transition-transform");
    expect(html).not.toContain("animate-route-progress");
  });
});

describe("the footer's link groups fold on a phone (worker V12, 19 Nov 2026)", () => {
  const classOf = (tag: string) => (/class="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/);
  const text = (html: string) => html.replace(/<[^>]+>/g, "").trim();
  /** A display utility at any breakpoint: on the summary or the heading it would outrank globals.css `.footer-fold`. */
  const DISPLAY = /^(?:[a-z-]+:)*(?:flex|inline-flex|block|inline-block|inline|grid|inline-grid|hidden|contents|table)$/;

  it("six <details>, none open, each a summary first that names its group as its heading does, and its links inside", async () => {
    vi.resetModules();
    const { SiteFooter } = await import("@/components/SiteFooter");
    const { PLACES } = await import("@/lib/cities");
    const { TOP_TRADES } = await import("@/lib/generated/services");
    const html = renderToStaticMarkup(createElement(SiteFooter));
    const folds = [...html.matchAll(/<details class="(footer-fold [^"]*)"[^>]*>([\s\S]*?)<\/details>/g)];
    expect(folds.map((f) => f[0].slice(0, f[0].indexOf(">") + 1))).toHaveLength(6);
    const names: string[] = [];
    for (const [whole, , body] of folds) {
      expect(whole.slice(0, whole.indexOf(">") + 1), "a fold is closed as the server draws it").not.toMatch(/\sopen[\s=>]/);
      const summary = /^<summary [^>]*>([\s\S]*?)<\/summary>/.exec(body);
      expect(summary, "the summary is the fold's first child").toBeTruthy();
      const heading = /<h2 [^>]*>([\s\S]*?)<\/h2>/.exec(body);
      expect(heading, "the heading the columns show from sm").toBeTruthy();
      expect(text(summary![1])).toBe(text(heading![1]));
      names.push(text(heading![1]));
      expect(classOf(summary![0])).toContain("footer-fold-summary");
      expect(classOf(heading![0])).toContain("footer-fold-title");
      expect(classOf(summary![0]).filter((c) => DISPLAY.test(c)), "summary").toEqual([]);
      expect(classOf(heading![0]).filter((c) => DISPLAY.test(c)), "heading").toEqual([]);
      expect(body.match(/<a /g)?.length ?? 0, names.at(-1)).toBeGreaterThan(0);
    }
    expect(names).toEqual(["العقارات", "المقاولون", "أدوات وخدمات", "المنصة", "مقاولون حسب المدينة", "أشهر التخصصات"]);
    // The strips keep every link they had, in their folds.
    const hrefs = (body: string) => [...body.matchAll(/href="([^"]*)"/g)].map((m) => decodeURIComponent(m[1]));
    expect(hrefs(folds[4][2])).toEqual(PLACES.slice(0, 12).map((c) => `/contractors/${c}`));
    expect(hrefs(folds[5][2])).toEqual(TOP_TRADES.map((t) => `/trades/${t}`));
    // Every page of the site the footer links, outside the legal row, is in a fold: none is left drawn on a phone.
    const rest = html.replace(/<details[\s\S]*?<\/details>/g, "").replace(/<nav aria-label="روابط قانونية"[\s\S]*?<\/nav>/, "");
    expect(rest.match(/href="\/[^"]*"/g)).toBeNull();
    // CONTROL: the legal row still links its four, drawn at every width.
    expect(html.match(/<nav aria-label="روابط قانونية"[\s\S]*?<\/nav>/)?.[0].match(/<a /g)).toHaveLength(4);
  });
});

describe("the footer's brand block on a phone (worker V13, 19 Nov 2026)", () => {
  /** How deep `at` sits inside the element that opens at `from`: 0 = outside it. */
  const depthAt = (html: string, from: number, at: number) => {
    let depth = 0;
    for (const m of html.slice(from, at).matchAll(/<(\/?)div\b/g)) depth += m[1] ? -1 : 1;
    return depth;
  };

  it("the store badge and the support line share one row that wraps: side by side wherever the column holds both", async () => {
    vi.resetModules();
    const { SiteFooter } = await import("@/components/SiteFooter");
    const html = renderToStaticMarkup(createElement(SiteFooter));
    const row = html.indexOf("<div data-footer-reach");
    expect(row).toBeGreaterThan(-1);
    const rowClass = (/class="([^"]*)"/.exec(html.slice(row))?.[1] ?? "").split(/\s+/);
    expect(rowClass).toEqual(expect.arrayContaining(["mt-7", "flex", "flex-wrap", "items-center", "gap-3"]));
    const badge = html.indexOf("Google Play", row);
    const whatsapp = html.indexOf('href="https://wa.me/', row);
    // Both inside the row: the badge's own wrapper and the support link are its children, in that order.
    expect(badge).toBeGreaterThan(row);
    expect(whatsapp).toBeGreaterThan(badge);
    expect(depthAt(html, row, badge)).toBeGreaterThanOrEqual(2);
    expect(depthAt(html, row, whatsapp)).toBe(1);
    // Neither keeps a margin of its own: the row's gap is the only space between them, on one line or two.
    const badgeWrap = html.lastIndexOf("<div", badge);
    const tagOf = (i: number) => html.slice(i, html.indexOf(">", i));
    expect(tagOf(html.indexOf("<div", row + 1))).not.toMatch(/\bm[tsbe]?-\d/);
    expect(badgeWrap).toBeGreaterThan(row);
    expect(tagOf(html.lastIndexOf("<a ", whatsapp))).not.toMatch(/\bm[tsbe]?-\d/);
  });
});
