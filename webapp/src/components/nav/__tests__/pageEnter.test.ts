// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
const bare = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
const MODALS = ["src/components/ui/Sheet.tsx", "src/components/ui/Dialog.tsx"];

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

  it("leaves the Nafath introduction, which can open while it runs, outside the wrapper", () => {
    // The home asks for it on arrival (components/me/nafath/NafathPrompt), while the entrance runs. It opens in V's Sheet
    // below WIDE and V's Dialog at WIDE, both portalled to <body>, so it covers the window from its first frame.
    const sheet = bare("src/components/me/nafath/NafathSheet.tsx");
    expect(sheet).toContain('import { Dialog } from "@/components/ui/Dialog";');
    expect(sheet).toContain('import { Sheet } from "@/components/ui/Sheet";');
    for (const f of MODALS) {
      expect(bare(f), f).toMatch(/return createPortal\(/);
      expect(bare(f), f).toMatch(/document\.body,\s*\);/);
    }
  });

  it("moves focus into the introduction when it opens", () => {
    // In <body> it comes after every link of the footer: useModal, shared by both, moves focus to the panel's
    // [data-autofocus], else its first focusable, else the panel.
    for (const f of MODALS) expect(bare(f), f).toContain("useModal(open, onClose, panel);");
    expect(bare("src/components/ui/useModal.ts")).toContain('root.querySelector<HTMLElement>("[data-autofocus]") ?? focusableIn(root)[0] ?? root');
  });

  it("scrolls the dialog's own content, so a card taller than the window starts at its top", () => {
    expect(bare("src/components/ui/Dialog.tsx")).toContain('className="fixed inset-0 z-[80] grid place-items-end overflow-y-auto p-4 sm:place-items-center"');
  });
});

describe("the page's entrance never widens a phone, and the /me lists enter (worker V13, 19 Nov 2026)", () => {
  const read = (rel: string) => readFileSync(join(__dirname, "..", "..", "..", rel), "utf8");

  it("#main clips its own horizontal overflow, and never with a scroll container that would unstick its sticky bars", () => {
    const main = /id="main"[\s\S]*?className="([^"]*)"/.exec(read("app/layout.tsx"))?.[1].split(/\s+/) ?? [];
    expect(main).toContain("overflow-x-clip");
    for (const cls of main) expect(cls, cls).not.toMatch(/^overflow(-x|-y)?-(hidden|auto|scroll)$/);
  });

  it("the blocked accounts, the portfolio and the notification settings enter as a stagger", () => {
    expect(read("components/me/BlockedList.tsx")).toContain('<ul className="stagger-in flex flex-col gap-3">');
    expect(read("components/me/PortfolioEditor.tsx")).toContain('<ul className="stagger-in flex flex-col gap-3">');
    expect(read("components/me/SettingsPanel.tsx")).toContain('<ul className="stagger-in mt-3 flex flex-col gap-1">');
  });
});
