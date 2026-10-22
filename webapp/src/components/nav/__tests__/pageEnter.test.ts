// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The page wrapper's entrance animation lets go of its last frame. Held, it
 * left an identity transform on `.page-enter`, which made the wrapper the
 * containing block of every `position: fixed` element on the page: the
 * picker's full-screen view and the Nafath prompt were sized to the page and
 * not the window, in Chromium and WebKit on production builds. Letting go is
 * invisible only while the last frame is the wrapper's own resting style, so
 * that is held here as well, and so is the one fixed element that can open
 * while the entrance runs being outside the wrapper, and, because that puts it
 * after the footer in <body>, focus moving into it when it opens and the
 * overlay scrolling a card taller than the window. The harness that measured
 * it is outside the repository (.git/mokawlon-2a/map3), because this suite has
 * no browser.
 */

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const nafath = read("src/components/me/NafathNotice.tsx").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");

describe("the page wrapper's entrance", () => {
  it("is the one rule that names the wrapper, and it does not hold its last frame", () => {
    // Every rule whose selector names the wrapper, so a later rule cannot hold the frame again.
    const rules = [...css.matchAll(/([^{}]*\.page-enter\b[^{}]*)\{([^{}]*)\}/g)];
    expect(rules.map(([, selector, body]) => `${squash(selector)} { ${squash(body)} }`)).toEqual([
      ".page-enter { --page-travel: -40px; animation: page-enter var(--duration-slow) var(--ease-emphasized) backwards; }",
    ]);
  });

  it("ends on the wrapper's own resting style, so letting go of the last frame shows nothing", () => {
    const keyframes = css.match(/@keyframes page-enter\s*\{([\s\S]*?\})\s*\}/);
    expect(keyframes).not.toBeNull();
    const frames = [...keyframes![1].matchAll(/(from|to)\s*\{([^{}]*)\}/g)].map(([, at, body]) => `${at} { ${squash(body)} }`);
    expect(frames).toEqual([
      "from { opacity: 0; transform: translate3d(var(--page-travel), 0, 0); }",
      "to { opacity: 1; transform: none; }",
    ]);
  });

  it("is played by the route's wrapper, which carries the class and nothing that could hold the frame", () => {
    expect(read("src/components/nav/PageTransition.tsx")).toContain('<div key={pathname} className="page-enter">');
  });

  it("leaves the Nafath prompt, which can open while it runs, outside the wrapper", () => {
    // While the entrance runs the wrapper is transformed; the prompt is portalled to <body> so that it covers the
    // window from its first frame. The picker's full-screen view opens on a press, after the entrance.
    expect(nafath).toMatch(/return createPortal\(\s*<div\s+ref=\{focusOnOpen\}\s+role="dialog"\s/);
    expect(nafath).toMatch(/<\/div>,\s*document\.body,\s*\);/);
  });

  it("moves focus into the portalled prompt when it opens, and not again when it re-renders", () => {
    // In <body> the prompt comes after every link of the footer, so Tab no longer reaches it early. Focus moves to
    // the dialog as it mounts, through a callback that never changes: a new one on each render would be detached
    // and attached again, and the checkbox's re-render would take focus back from it.
    expect(nafath).toMatch(/const focusOnOpen = useCallback\(\(dialog: HTMLDivElement \| null\) => \{\s*dialog\?\.focus\(\);\s*\}, \[\]\);/);
    const dialog = nafath.match(/return createPortal\(\s*(<div\s[^>]*>)/);
    expect(dialog).not.toBeNull();
    expect(squash(dialog![1])).toBe(
      '<div ref={focusOnOpen} role="dialog" aria-modal="true" aria-labelledby="nafath-prompt-title" tabIndex={-1} ' +
        'className="fixed inset-0 z-50 overflow-y-auto bg-ink/40 outline-none" >',
    );
  });

  it("scrolls the prompt's own content, so a card taller than the window starts at its top", () => {
    // Inside the page, the page scrolled the card; fixed to the window, the overlay has to. The overlay scrolls (the
    // dialog's tag, above), and a box at least as tall as the window holds the card at the bottom, centred from sm up,
    // while it fits; one taller than the window (a phone held sideways, the text enlarged) starts at the top instead.
    expect(nafath).toMatch(
      /tabIndex=\{-1\}\s+className="fixed inset-0 z-50 overflow-y-auto bg-ink\/40 outline-none"\s*>\s*<div className="flex min-h-full items-end justify-center p-4 sm:items-center">\s*<div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">\s*<p id="nafath-prompt-title"/,
    );
  });
});
