// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { afterEach, describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SBC_SEAL_CLEARANCE,
  SBC_SEAL_ORIGIN,
  listenForSealSize,
  sealFrameUrl,
  sealShownOn,
  sealSizeFrom,
  whenPageLoaded,
} from "../sbcSeal";

const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
// The footer, rendered: its links and images need a running Next, and what is under test is its last row.
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});
vi.mock("@/components/AppStoreBadges", () => ({ AppStoreBadges: () => null }));

import { SbcSeal } from "@/components/SbcSeal";
import { SiteFooter } from "@/components/SiteFooter";

/**
 * The Saudi Business Center's seal (owner, 13 October 2026). The expectations are written out, not
 * read from the module, so a change to the token, the host, the address, the sandbox or the routes
 * fails here.
 */
describe("the Saudi Business Center's seal", () => {
  afterEach(() => {
    nav.path = "/";
    vi.useRealTimers();
  });

  it("frames the centre's page with the owner's token, the page's language and the bottom corner, as seal.js does", () => {
    expect(sealFrameUrl("ar")).toBe(
      "https://eauthenticate.saudibusiness.gov.sa/EAuthSealApi/seal?token=aTNQNFVxTTJTOG1VVW56bXBoa3d0Zz09&lang=ar&pos=bottom",
    );
    expect(sealFrameUrl("ar-SA")).toContain("&lang=ar&");
  });

  const frameWindow = { name: "the seal's frame" };
  const from = (over: Partial<{ origin: string; source: unknown; data: unknown }> = {}) => ({
    origin: "https://eauthenticate.saudibusiness.gov.sa",
    source: frameWindow,
    data: { sbcSeal: true, width: 312, height: 210 },
    ...over,
  });

  it("takes the size the seal's own frame posts", () => {
    expect(sealSizeFrom(from(), frameWindow)).toEqual({ width: 312, height: 210 });
    expect(sealSizeFrom(from({ data: { sbcSeal: true, width: 122.4 } }), frameWindow)).toEqual({ width: 122, height: undefined });
  });

  it("and nobody else's: another origin, another window, no frame yet, or a message that is not the seal's", () => {
    expect(sealSizeFrom(from({ origin: "https://example.com" }), frameWindow)).toBeNull();
    expect(sealSizeFrom(from({ source: { name: "another frame" } }), frameWindow)).toBeNull();
    expect(sealSizeFrom(from(), null)).toBeNull();
    expect(sealSizeFrom(from({ data: { width: 300, height: 300 } }), frameWindow)).toBeNull();
    expect(sealSizeFrom(from({ data: "sbcSeal" }), frameWindow)).toBeNull();
    expect(sealSizeFrom(from({ data: null }), frameWindow)).toBeNull();
  });

  it("refuses a size that is not a number of pixels — zero included, which would hide the badge — takes the open card whole, and holds one past 720 to 720", () => {
    expect(sealSizeFrom(from({ data: { sbcSeal: true, width: "300", height: -5 } }), frameWindow)).toBeNull();
    expect(sealSizeFrom(from({ data: { sbcSeal: true, width: Number.NaN, height: Infinity } }), frameWindow)).toBeNull();
    expect(sealSizeFrom(from({ data: { sbcSeal: true, width: 0, height: 0 } }), frameWindow)).toBeNull();
    // The open card, as it posted in Chromium and WebKit on 14 October 2026: a bound of 600 cut it.
    expect(sealSizeFrom(from({ data: { sbcSeal: true, width: 322, height: 625 } }), frameWindow)).toEqual({ width: 322, height: 625 });
    expect(sealSizeFrom(from({ data: { sbcSeal: true, width: 5000, height: 4000 } }), frameWindow)).toEqual({ width: 720, height: 720 });
  });

  // An Event carrying a message's fields: Node's MessageEvent takes only a MessagePort as `source`.
  const message = (fields: { origin: string; source: unknown; data: unknown }) => Object.assign(new Event("message"), fields);

  it("is wired to the page: a message from the frame mounted at that moment resizes it, and nothing does once unhooked", () => {
    const page = new EventTarget();
    let mountedFrame: unknown = null;
    const sizes: unknown[] = [];
    const unhook = listenForSealSize(page, () => mountedFrame, (s) => sizes.push(s));
    page.dispatchEvent(message(from()));
    expect(sizes, "before the frame mounts, no window can be the seal's").toEqual([]);
    mountedFrame = frameWindow;
    page.dispatchEvent(message(from({ data: { sbcSeal: true, width: 288, height: 511 } })));
    page.dispatchEvent(message(from({ source: { name: "another frame" } })));
    expect(sizes).toEqual([{ width: 288, height: 511 }]);
    unhook();
    page.dispatchEvent(message(from()));
    expect(sizes).toHaveLength(1);
  });

  it("mounts after the page's own load: at once if it is over, on the load event, or after four seconds if the load never ends", () => {
    vi.useFakeTimers();
    let n = 0;
    whenPageLoaded({ readyState: "complete" }, new EventTarget(), () => n++);
    expect(n, "a page already loaded").toBe(1);

    n = 0;
    const page = new EventTarget();
    whenPageLoaded({ readyState: "interactive" }, page, () => n++);
    expect(n, "not before the load").toBe(0);
    page.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(10_000);
    expect(n, "once, on the load").toBe(1);

    n = 0;
    const stuck = new EventTarget();
    whenPageLoaded({ readyState: "loading" }, stuck, () => n++);
    vi.advanceTimersByTime(3_999);
    expect(n).toBe(0);
    vi.advanceTimersByTime(1);
    expect(n, "at four seconds, with no load yet").toBe(1);
    stuck.dispatchEvent(new Event("load"));
    expect(n, "and a load that comes after it mounts nothing more").toBe(1);

    n = 0;
    const left = new EventTarget();
    const cancel = whenPageLoaded({ readyState: "loading" }, left, () => n++);
    cancel();
    left.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(10_000);
    expect(n, "a page left before its load mounts nothing").toBe(0);
  });

  it("renders the centre's frame sandboxed, under every menu, in its corner, inside <noscript> until the page has loaded", () => {
    const html = renderToStaticMarkup(createElement(SbcSeal));
    expect(html).toContain('class="sbc-verify-seal" data-token="aTNQNFVxTTJTOG1VVW56bXBoa3d0Zz09" data-position="bottom-left" data-sbc-mounted="1"');
    const frames = [...html.matchAll(/<iframe [^>]*>/g)].map((m) => m[0]);
    expect(frames, "one frame, the <noscript> one; the live one mounts after the load").toHaveLength(1);
    expect(html).toMatch(/<noscript><iframe [^>]*><\/iframe><\/noscript><\/div>$/);
    const frame = frames[0];
    expect(frame).toContain(`src="${sealFrameUrl("ar").replaceAll("&", "&amp;")}"`);
    // What a screen reader announces for it, written out.
    expect(frame).toContain('title="ختم التوثيق من المركز السعودي للتنافسية والأعمال"');
    // Measured by the reviewer: without allow-same-origin every resize arrives from origin null.
    expect(frame).toContain('sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"');
    expect(frame).toContain('referrerPolicy="strict-origin-when-cross-origin"');
    expect(frame).toMatch(/class="z-40 [^"]*"/);
    expect(frame).toContain('style="position:fixed;bottom:18px;left:18px;width:120px;height:44px"');
  });

  it("shows on every page but the moderators' console and the full-screen map, and everything under them", () => {
    for (const path of ["/admin", "/admin/queue", "/properties/map"]) {
      nav.path = path;
      expect(renderToStaticMarkup(createElement(SbcSeal)), path).toBe("");
      expect(sealShownOn(path), path).toBe(false);
    }
    for (const path of ["/", "/me", "/me/settings", "/properties", "/properties/abc", "/administrator", "/complaints"]) {
      nav.path = path;
      expect(renderToStaticMarkup(createElement(SbcSeal)), path).toContain("sbc-verify-seal");
      expect(sealShownOn(path), path).toBe(true);
    }
  });

  const src = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

  it("hooks the page through those two helpers, with the frame's own window", () => {
    // What the effects do is tested above; this holds the component to calling them, as the effect.
    const component = src("components/SbcSeal.tsx");
    expect(component).toContain("useEffect(() => whenPageLoaded(document, window, () => setMounted(true)), []);");
    expect(component).toMatch(/listenForSealSize\(window, \(\) => frame\.current\?\.contentWindow \?\? null,/);
    expect(component).toContain("{mounted && <iframe ref={frame} {...attributes} />}");
  });

  it("leaves the end of every page clear of it: the footer's last row, «تقديم شكوى» in it, ends 80 px up", () => {
    // 18 of inset and 44 of badge, measured at the end of every page covering the link whole, and a gap.
    expect(SBC_SEAL_CLEARANCE).toBe(80);
    const html = renderToStaticMarkup(createElement(SiteFooter));
    const last = html.match(/<div data-seal-clearance="" class="border-t border-white\/10" style="padding-bottom:(\d+)px">([\s\S]*)<\/footer>$/);
    expect(last, "the footer's last row has lost its clearance").toBeTruthy();
    expect(Number(last![1])).toBe(80);
    expect(last![2]).toContain("تقديم شكوى");
    expect(last![2]).not.toMatch(/\bpb-|\bpy-/);
  });

  it("is a frame the policy allows, of the seal's path only, and no script of the centre's is allowed or loaded", () => {
    const proxy = src("proxy.ts");
    const frameSrc = proxy.match(/"frame-src ([^"]*)"/);
    expect(frameSrc, "frame-src not found in proxy.ts").toBeTruthy();
    const sources = frameSrc![1].split(" ");
    expect(sources).toContain("https://eauthenticate.saudibusiness.gov.sa/EAuthSealApi/");
    expect(sources.filter((s) => s.includes("saudibusiness"))).toHaveLength(1);
    expect(sealFrameUrl().startsWith("https://eauthenticate.saudibusiness.gov.sa/EAuthSealApi/")).toBe(true);
    expect(new URL(sealFrameUrl()).origin).toBe(SBC_SEAL_ORIGIN);
    const scriptHosts = proxy.match(/const SCRIPT_HOSTS =\s*"([^"]*)"/);
    expect(scriptHosts, "SCRIPT_HOSTS not found in proxy.ts").toBeTruthy();
    expect(scriptHosts![1]).not.toContain("saudibusiness");
    // What would load the centre's script: a script element, next/script, or the script's address.
    expect(src("components/SbcSeal.tsx")).not.toMatch(/<script|next\/script|EAuthSealApi\/seal\.js/);
  });

  it("is in the root layout, after the footer", () => {
    const layout = src("app/layout.tsx");
    expect(layout).toMatch(/import \{ SbcSeal \} from "@\/components\/SbcSeal";/);
    expect(layout).toMatch(/<SbcSeal \/>\s*<\/body>/);
  });
});
