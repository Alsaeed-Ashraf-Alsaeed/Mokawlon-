// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The inbox's per-type glyphs, held to notification_tile.dart's `notificationTypeIcon` pair by pair, each drawn and each its
// own, and their pop: transform and opacity only, in its row's stagger, and nothing under reduced motion.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NOTICE_ICON, noticeIcon, type NoticeGlyph } from "@/lib/models/notification";
import { NOTICE_MOTION_CSS, NoticeGlyphSvg, NoticeIcon } from "@/components/me/notifications/NoticeIcon";
import { NOTIFICATION_TYPES } from "../../../../backend/core/src/notifications.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const TILE = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/notifications/notification_tile.dart"), "utf8");
const glyph = (name: string) => renderToStaticMarkup(createElement(NoticeGlyphSvg, { glyph: name as NoticeGlyph }));

describe("each notice type's glyph (notification_tile.dart `notificationTypeIcon`)", () => {
  it("is the app's, pair by pair, for every type the backend writes; an unknown type wears the generic notice's", () => {
    const body = TILE.slice(TILE.indexOf("IconData notificationTypeIcon("), TILE.indexOf("Color notificationTypeColor("));
    const app: Record<string, string> = {};
    for (const m of body.matchAll(/case NotificationType\.(\w+):\n(?:\s*\/\/[^\n]*\n)*\s*return Icons\.(\w+);/g)) app[m[1]] = m[2];
    expect(Object.keys(app).sort()).toEqual([...NOTIFICATION_TYPES].sort());
    expect({ ...NOTICE_ICON }).toEqual(app);
    expect(noticeIcon("somethingNew")).toBe("info_outline");
    expect(noticeIcon("toString")).toBe("info_outline");
  });

  it("is drawn, each its own: no two glyphs alike, and none but the generic notice's falls back to its circle", () => {
    const names = [...new Set(Object.values(NOTICE_ICON))];
    const drawn = names.map(glyph);
    expect(new Set(drawn).size).toBe(names.length);
    for (const svg of drawn) expect(svg).toMatch(/<(path|circle|rect)\b/);
    const fallback = glyph("noSuchGlyph");
    expect(names.filter((n) => glyph(n) === fallback)).toEqual(["info_outline"]);
    // A rated property's outline beside a rating's filled star, as the app's two.
    expect(glyph("star_rounded")).toContain('fill="currentColor"');
    expect(glyph("star_outline_rounded")).not.toContain('fill="currentColor"');
  });

  it("sits on its type's tile, stronger while unread (the app's .16 and full colour; .08 and .6 once read)", () => {
    const unread = renderToStaticMarkup(createElement(NoticeIcon, { type: "newRating", read: false }));
    const read = renderToStaticMarkup(createElement(NoticeIcon, { type: "newRating", read: true }));
    expect(unread).toContain('data-glyph="star_rounded"');
    expect(unread).toContain('aria-hidden="true"');
    expect(unread).toMatch(/bg-\[var\(--tone\)\][^"]*opacity-\[\.16\]/);
    expect(unread).toMatch(/text-\[var\(--tone\)\][^"]*opacity-100/);
    expect(read).toMatch(/bg-\[var\(--tone\)\][^"]*opacity-\[\.08\]/);
    expect(read).toMatch(/text-\[var\(--tone\)\][^"]*opacity-60/);
    expect(renderToStaticMarkup(createElement(NoticeIcon, { type: "somethingNew", read: false }))).toContain('data-glyph="info_outline"');
  });
});

describe("the glyph's pop", () => {
  const css = NOTICE_MOTION_CSS;
  it("animates transform and opacity only", () => {
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{(.*)\}\s*$/gm)].map((m) => m[1]);
    expect(frames.length).toBeGreaterThan(0);
    const props = new Set(frames.flatMap((f) => [...f.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1])));
    expect([...props].sort()).toEqual(["opacity", "transform"]);
  });

  it("runs only where motion is welcome, so under reduced motion the glyph is drawn where it rests", () => {
    const welcome = css.indexOf("@media (prefers-reduced-motion: no-preference) {");
    expect(welcome).toBeGreaterThan(-1);
    const block = css.slice(welcome);
    const uses = [...css.matchAll(/\.mk-notice-icon\s*\{/g)].map((m) => m.index ?? -1);
    expect(uses).toHaveLength(1);
    expect(uses[0]).toBeGreaterThan(welcome);
    expect(block.slice(0, block.lastIndexOf("}"))).toContain("animation: mk-notice-pop");
    expect(css.slice(0, welcome)).not.toMatch(/animation\s*:/);
  });

  it("keeps its row's place in the stagger: the row's own `--i` and the site's step, a beat after the row rises", () => {
    expect(css).toMatch(/animation-delay: calc\(min\(var\(--i, 0\), var\(--stagger-max\)\) \* var\(--stagger-step\) \+ \d+ms\)/);
    expect(renderToStaticMarkup(createElement(NoticeIcon, { type: "system", read: false }))).toMatch(/^<span[^>]*class="mk-notice-icon\b/);
  });
});
