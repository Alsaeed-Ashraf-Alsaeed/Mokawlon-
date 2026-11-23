// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «مراحل المشروع»'s motion, as a browser gets the page (react-dom/server): every entrance written with `starting:` names the
// property it starts from in its transition (Tailwind's `translate-*` and `scale-*` write `translate` and `scale`, not
// `transform`, so a list of `opacity,transform` jumped the rise, the dots' pop and the line's draw to their end); a done
// milestone's tick draws itself in; the line between two done milestones is green; the empty page's flag settles in.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MilestonesBoard } from "@/components/milestones/MilestonesBoard";
import { milestonesPage, milestonesPageView, type MilestonesPage } from "@/lib/models/projectMilestones";
import type { Milestone as CoreMilestone, ProjectMilestones as CorePage } from "../../../../backend/core/src/milestones.ts";

const M = (n: number, o: Partial<CoreMilestone> = {}): CoreMilestone => ({
  id: `01a0c1d2-0000-7000-8000-00000000b00${n}`, title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000,
  state: "active", mine: false, fromOffer: false, createdAt: "2026-12-14T09:00:00.000Z", ask: null, offeredEndsOn: null, ...o,
});
const page = (milestones: CoreMilestone[]): MilestonesPage => milestonesPage({
  requestId: "01a0c1d2-0000-7000-8000-00000000a481", role: "customer", hire: "hired", otherGone: false, closing: null, canReview: false, milestones,
  hiredOn: "2026-11-20",
} satisfies CorePage)!;
const board = (p: MilestonesPage) => renderToStaticMarkup(createElement(MilestonesBoard, {
  view: milestonesPageView(p, { otherName: "مؤسسة فوز", projectTitle: "", agreedPrice: 50000, today: "2026-12-15", now: new Date("2026-12-15T09:00:00.000Z") }),
  busy: null, landed: null, onAdd: () => {}, onAction: () => {}, onClosing: () => {},
}));
const classes = (html: string) => [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1]);
/** The properties a class list transitions: Tailwind's `transition-[a,b]`. */
const transitioned = (cls: string) => (cls.match(/(?:^|\s)transition-\[([^\]]+)\]/)?.[1] ?? "").split(",");

const FOUR = page([M(4, { state: "proposed", mine: true }), M(3), M(2, { state: "done" }), M(1, { state: "done" })]);

describe("«مراحل المشروع»: every entrance plays the property it starts from", () => {
  it("a class that starts from a translate or a scale transitions that property (the timeline, the board, the empty page)", () => {
    const all = [...classes(board(FOUR)), ...classes(board(page([])))];
    const starting = all.filter((c) => /starting:(-?translate|scale)/.test(c));
    // The cards, the dots, the line, the board's pieces and the empty page's flag: none of them left out.
    expect(starting.length).toBeGreaterThanOrEqual(10);
    for (const c of starting) {
      if (/starting:-?translate/.test(c)) expect(transitioned(c), c).toContain("translate");
      if (/starting:scale/.test(c)) expect(transitioned(c), c).toContain("scale");
    }
  });

  it("a done milestone's tick draws itself in; the line between two done ones is green, every other line the brand's", () => {
    const html = board(FOUR);
    const done = [...html.matchAll(/data-dot="done"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => m[1]);
    expect(done).toHaveLength(2);
    // globals.css draws `.check-draw path`: the class on the svg, the tick a path inside it (on the path itself it matched nothing).
    for (const d of done) expect(d).toMatch(/^<svg [^>]*class="check-draw [^"]*"[^>]*><path d="/);
    expect(readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8")).toMatch(/\.check-draw path \{\s*stroke-dasharray: 24;/);
    // Four milestones, three lines, earliest first (same day, made together: by the id): done → done, done → active, active → proposed.
    expect([...html.matchAll(/data-rail="([a-z]+)"/g)].map((m) => m[1])).toEqual(["done", "on", "on"]);
    const rail = (kind: string) => html.match(new RegExp(`data-rail="${kind}" class="([^"]*)"`))![1];
    expect(rail("done")).toContain("from-[#2e7d32]/60 to-[#2e7d32]/30");
    expect(rail("on")).toContain("from-accent/35 to-line");
    // Done, one still under way, done: neither line is finished.
    const mixed = board(page([M(5, { state: "done" }), M(4), M(3, { state: "done" })]));
    expect([...mixed.matchAll(/data-rail="([a-z]+)"/g)].map((m) => m[1])).toEqual(["on", "on"]);
  });

  it("the empty page's flag settles in after its block, and starts at once under reduced motion", () => {
    const mark = board(page([])).match(/data-empty-mark="" class="([^"]*)"/)![1];
    expect(mark).toContain("starting:scale-50 starting:opacity-0");
    expect(mark).toContain("ease-[var(--ease-pop)]");
    expect(mark).toContain("motion-reduce:delay-0");
  });
});

describe("a date the hire moved (0503)", () => {
  it("says why under its days, before the line under them, in the amber that waits; nothing where nothing moved", () => {
    const html = board(page([M(2, { fromOffer: true, offeredEndsOn: "2026-12-05", mine: true }), M(1, { fromOffer: true })]));
    const hint = "نُقل إلى هذا التاريخ لأن العرض قُبل في 20 نوفمبر";
    expect(html.split(hint)).toHaveLength(2);
    const moved = /<div data-moved="([^"]+)" class="([^"]*)">/.exec(html)!;
    expect(moved[1]).toBe(M(2).id);
    expect(moved[2]).toContain("text-[#9a5b00]");
    const card = html.slice(html.indexOf(`milestone-${M(2).id}-title`));
    expect(card.indexOf("10 – 20 ديسمبر · 12,000 ريال")).toBeLessThan(card.indexOf(hint));
    expect(card.indexOf(hint)).toBeLessThan(card.indexOf("تنتهي 20 ديسمبر · من العرض"));
    expect(board(page([M(1, { fromOffer: true })]))).not.toContain("data-moved");
  });
});
