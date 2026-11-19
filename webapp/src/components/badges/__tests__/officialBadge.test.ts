// منصة مقاولون — the official badges (the owner, 19 Nov 2026, first-hand: «you see the verification icon with the true sign
// inside it, you have to make the same but instead of the true sign you put nafath official icon and beside it nafath»; then
// «the same for fal for brokers … and the same for ad licence you have to put REGA icon … beside the ad licence number»), as
// the app's OfficialBadge draws them (a6d676a3, ccd8e23e): the words held to the Dart, the logos to the app's own files byte
// for byte, and the markup as the server draws it.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  OFFICIAL_BADGE_CSS, OFFICIAL_BADGE_SIDE, OFFICIAL_LOGO_SHARE, OFFICIAL_MARKS, OfficialBadge, type OfficialMark,
} from "../OfficialBadge";

const ROOT = join(__dirname, "..", "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/badges/official_badge.dart"), "utf8");
const MARKS = Object.keys(OFFICIAL_MARKS) as OfficialMark[];
const draw = (mark: OfficialMark, props: { size?: number; labelled?: boolean; text?: string } = {}) =>
  renderToStaticMarkup(createElement(OfficialBadge, { mark, ...props }));

describe("the marks are the app's", () => {
  it("each mark's word, meaning and logo, in the Dart's order, and no other", () => {
    const declared = [...DART.matchAll(/^\s+(\w+)\('([^']+)', '([^']+)', '([^']+)', Icons\.\w+\)[,;]/gm)]
      .map((m) => [m[1], m[2], m[3], m[4]]);
    expect(declared.length).toBe(3);
    expect(MARKS.map((k) => [k, OFFICIAL_MARKS[k].label, OFFICIAL_MARKS[k].meaning, `assets/images${OFFICIAL_MARKS[k].asset}`]))
      .toEqual(declared);
  });

  it("the side, 20, and the logo's disc, 0.58 of it", () => {
    expect(DART).toContain("final double side = size ?? 20.r;");
    expect(DART).toContain(`width: side * ${OFFICIAL_LOGO_SHARE},`);
    expect(OFFICIAL_BADGE_SIDE).toBe(20);
  });

  it("each logo is the app's own file, byte for byte, and a PNG", () => {
    for (const mark of MARKS) {
      const site = readFileSync(join(ROOT, "webapp/public", OFFICIAL_MARKS[mark].asset));
      const app = readFileSync(join(ROOT, "mobile-app/assets/images", OFFICIAL_MARKS[mark].asset));
      expect(site.equals(app), mark).toBe(true);
      expect([...site.subarray(0, 8)], mark).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    }
  });
});

describe("the badge as the server draws it", () => {
  it("the seal with the logo where the tick was, the word beside it, read aloud as its meaning", () => {
    for (const mark of MARKS) {
      const html = draw(mark);
      expect(html, mark).toContain(`role="img" aria-label="${OFFICIAL_MARKS[mark].meaning}"`);
      expect(html, mark).toContain(`data-official-badge="${mark}"`);
      expect(html, mark).toContain(`data-official-logo="${mark}"`);
      expect(html, mark).toContain(encodeURIComponent(OFFICIAL_MARKS[mark].asset));
      expect(html, mark).toContain(`>${OFFICIAL_MARKS[mark].label}</span>`);
      // The logo is no picture of its own to a reader: the badge's label says it once.
      expect(html, mark).toContain('alt=""');
    }
  });

  it("a sentence in place of the word where the place calls for one, wrapping inside its line, still read aloud as the mark", () => {
    expect(DART).toContain("final String? text;");
    expect(DART).toContain("Flexible(child: Text(text ?? mark.label, style:");
    const sentence = "موثّق من الهيئة العامة للعقار";
    const html = draw("rega", { text: sentence });
    expect(html).toContain(`>${sentence}</span>`);
    expect(html).not.toContain(`>${OFFICIAL_MARKS.rega.label}</span>`);
    expect(html).toContain(`role="img" aria-label="${OFFICIAL_MARKS.rega.meaning}"`);
    // The badge may shrink and its words wrap; the one-word badge keeps its line and its width.
    const [outer] = html.match(/<span role="img"[^>]*>/) ?? [""];
    expect([outer.includes("min-w-0"), outer.includes("shrink-0")]).toEqual([true, false]);
    expect(html).toMatch(/class="mk-official-word[^"]*min-w-0 leading-snug"/);
    const word = draw("rega");
    expect([word.match(/<span role="img"[^>]*>/)?.[0].includes("shrink-0"), /class="mk-official-word[^"]*leading-none"/.test(word)]).toEqual([true, true]);
  });

  it("unlabelled, the seal alone (REGA's beside the licence number), still read aloud", () => {
    const html = draw("rega", { labelled: false, size: 18 });
    expect(html).not.toContain(`>${OFFICIAL_MARKS.rega.label}</span>`);
    expect(html).toContain(`aria-label="${OFFICIAL_MARKS.rega.meaning}"`);
  });

  it("every box sized up front, at the side asked for: nothing shifts while the logo loads", () => {
    const html = draw("nafath", { size: 16 });
    expect(html).toContain('style="width:16px;height:16px"');
    expect(html).toContain('width="16" height="16"');
    // 0.58 of 16 is 9.28, centred 3.36 in from each side; the file asked for at the next whole pixel.
    expect(html).toContain("width:9.28px;height:9.28px;top:3.36px;inset-inline-start:3.36px");
    expect(html).toContain('width="10" height="10"');
    expect(draw("fal")).toContain('style="width:20px;height:20px"');
  });

  it("the motion: a pop of scale and opacity once, a sheen only on a fine pointer, nothing under reduced motion", () => {
    expect(OFFICIAL_BADGE_CSS).toMatch(/@keyframes mk-official-pop \{ from \{ opacity: 0; transform: scale\([.\d]+\); \}/);
    expect(OFFICIAL_BADGE_CSS).toContain("@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    expect(OFFICIAL_BADGE_CSS).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.mk-official-seal, \.mk-official-word \{ animation: none; \}/);
    expect(OFFICIAL_BADGE_CSS).not.toMatch(/infinite/);
  });

  it("no number in any attribute or text: only the mark's name, its word and its meaning", () => {
    for (const mark of MARKS) expect(draw(mark).replace(/(?:width|height|top|inset-inline-start|w|q)[=:]"?[\d.]+/g, "")).not.toMatch(/\d{4,}/);
  });
});
