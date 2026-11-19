// منصة مقاولون — a tap on the photo at the top of a project's page opens it at full size, as the app's
// full_asked_service_page.dart does (`SitePhotoViewer.open(context, urls: photos, initialIndex: i)`): on the photo tapped,
// the whole of it over black, «2 / 5» at its foot; a swipe moves through the photos and opens nothing. ProjectGallery
// runs as a function, React's state and refs held by stand-ins, so a press is the handler the browser calls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, refs: [] as { current: unknown }[], r: 0, stub: false }));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return {
    ...real,
    useState: (initial: unknown) => {
      if (!hooks.stub) return real.useState(initial);
      const k = hooks.i++;
      if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
      return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
    },
    useRef: (initial: unknown) => {
      if (!hooks.stub) return real.useRef(initial);
      const k = hooks.r++;
      if (!(k in hooks.refs)) hooks.refs[k] = { current: initial };
      return hooks.refs[k];
    },
  };
});
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));

import { ProjectGallery, isTap } from "@/components/project/ProjectGallery";
import { PhotoViewer, ViewerFrame, swipeStep, viewerCount } from "@/components/project/PhotoViewer";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const PHOTOS = ["/a.webp", "/b.webp", "/c.webp"];
const draw = () => {
  hooks.i = 0; hooks.r = 0;
  return ProjectGallery({ photos: PHOTOS, alt: "ترميم حمامين", children: null }) as unknown as El;
};
const viewer = () => all(draw(), (el) => el.type === PhotoViewer)[0];
const root = () => draw();
const tapPhoto = () => {
  const open = all(draw(), (el) => el.props["data-photo-open"] === true);
  expect(open).toHaveLength(1);
  (open[0].props.onClick as () => void)();
};
const pointer = (x0: number, x1: number) => {
  (root().props.onPointerDown as (e: unknown) => void)({ clientX: x0 });
  (root().props.onPointerUp as (e: unknown) => void)({ clientX: x1 });
};

beforeEach(() => { Object.assign(hooks, { states: [], i: 0, refs: [], r: 0, stub: true }); });

describe("the app's viewer, and how it is opened", () => {
  it("opened from the top's photo on the photo tapped; the whole photo, contained; «2 / 5», position first", () => {
    expect(repo("mobile-app/lib/ui/pages/full_asked_service_page.dart"))
      .toContain("onTap: () => SitePhotoViewer.open(context, urls: photos, initialIndex: i),");
    const viewerDart = repo("mobile-app/lib/ui/widgets/request/site_photos.dart");
    expect(viewerDart).toContain("'${_index + 1} / ${widget.urls.length}',");
    expect(viewerDart).toContain("fit: BoxFit.contain,");
    expect(viewerCount(1, 5)).toBe("2 / 5");
    // Right to left: a finger moving right brings the next photo; a short move is no swipe, a shorter one a tap.
    expect([swipeStep(41), swipeStep(-41), swipeStep(40), swipeStep(-12)]).toEqual([1, -1, 0, 0]);
    expect([isTap(8), isTap(-8), isTap(9)]).toEqual([true, true, false]);
  });

  it("a tap opens the photo on show at full size, and «إغلاق» closes it", () => {
    expect(viewer().props).toMatchObject({ photos: PHOTOS, alt: "ترميم حمامين", start: null });
    pointer(200, 300); // a swipe to the next photo, which opens nothing
    tapPhoto();
    expect(viewer().props.start).toBe(null);
    pointer(150, 153); // a tap on it
    tapPhoto();
    expect(viewer().props.start).toBe(1);
    (viewer().props.onClose as () => void)();
    expect(viewer().props.start).toBe(null);
  });

  it("the viewer: the photo on show contained at the screen's width, moved through by swipe and keys, «إغلاق» at hand", () => {
    const closed = vi.fn();
    const frame = () => {
      hooks.i = 0; hooks.r = 0;
      return ViewerFrame({ panel: { current: null }, photos: PHOTOS, alt: "ترميم", start: 1, onClose: closed }) as unknown as El;
    };
    const count = () => all(frame(), (el) => el.props["data-viewer-count"] === true).map((p) => all(p, () => true).map((e) => e.props.children).flat().filter((c) => typeof c === "string").join(""));
    const photo = () => all(frame(), (el) => typeof el.props.src === "string")[0].props;
    expect([count(), photo().src, photo().className, photo().sizes]).toEqual([["2 / 3"], "/b.webp", "object-contain bg-transparent", "100vw"]);
    // Over black: every image carries the site's mint placeholder while it loads, which a contained photo keeps in the bands
    // around it; the viewer's photo clears it (a utility over the base layer's rule).
    expect(repo("webapp/src/app/globals.css")).toMatch(/@layer base \{\n  img \{\n    background-color: color-mix\(in srgb, var\(--color-tint\) 35%, white\);/);
    (frame().props.onKeyDown as (e: unknown) => void)({ key: "ArrowLeft" });
    expect(count()).toEqual(["3 / 3"]);
    (frame().props.onKeyDown as (e: unknown) => void)({ key: "ArrowRight" });
    expect(count()).toEqual(["2 / 3"]);
    (frame().props.onPointerDown as (e: unknown) => void)({ clientX: 100 });
    (frame().props.onPointerUp as (e: unknown) => void)({ clientX: 200 });
    expect(count()).toEqual(["3 / 3"]);
    // Looking closer, a swipe moves nothing: the photo is being examined.
    const zoom = all(frame(), (el) => typeof el.props.onDoubleClick === "function")[0];
    (zoom.props.onDoubleClick as (e: unknown) => void)({ clientX: 50, clientY: 50, currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) } });
    expect(all(frame(), (el) => typeof el.props.onDoubleClick === "function")[0].props.animate).toEqual({ scale: 2 });
    (frame().props.onPointerDown as (e: unknown) => void)({ clientX: 100 });
    (frame().props.onPointerUp as (e: unknown) => void)({ clientX: 200 });
    expect(count()).toEqual(["3 / 3"]);
    const close = all(frame(), (el) => el.type === "button" && el.props["aria-label"] === "إغلاق");
    expect(close).toHaveLength(1);
    (close[0].props.onClick as () => void)();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("the viewer draws nothing on the server, and the page's photo is a button to it", () => {
    hooks.stub = false;
    const html = renderToStaticMarkup(createElement(ProjectGallery, { photos: PHOTOS, alt: "ترميم", children: null }));
    expect(html).toContain('aria-label="عرض الصورة"');
    expect(html).not.toContain("data-viewer-count");
    expect(renderToStaticMarkup(createElement(PhotoViewer, { photos: PHOTOS, alt: "ترميم", start: 0, onClose: () => {} }))).toBe("");
  });
});
