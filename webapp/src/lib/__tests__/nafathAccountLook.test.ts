// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// /me/nafath on the new backend (NafathAccount), as it looks (worker C14's look pass, 20 Nov 2026): the account's card had no
// entrance of its own. Its sections now rise in one after another, carrying on from MeShell's header (its stroke, title and
// lede rise on 0–2), so the page reads in from the top. Never the card itself, which is the badge ⇄ card swap's motion
// element: a filled CSS animation there would hold its transform and opacity over motion's. Never the button either, which
// rises in a box of its own: `.btn` lifts on hover and sinks on a press by its transform.
import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const flag = vi.hoisted(() => ({ soon: false }));
vi.mock("@/lib/nafath", async (original) => {
  const real = await original<typeof import("@/lib/nafath")>();
  return { ...real, get NAFATH_COMING_SOON() { return flag.soon; } };
});
vi.mock("@/components/nav/AppLink", () => ({
  AppLink: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) =>
    createElement("a", { href, className }, children),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
vi.mock("@/components/me/nafath/NafathSheet", () => ({
  NafathSheet: ({ open }: { open: boolean }) => createElement("i", { "data-sheet-open": String(open) }),
}));

import { GATE_OFF, nafathCopy, type NafathGate } from "@/lib/nafath";
import { NAFATH_ACCOUNT_RISE_FROM, NAFATH_VERIFIED_WORDS, NafathAccount } from "@/components/me/nafath/NafathAccount";

const GATE_ON: NafathGate = { requiredForPublishers: true };

const draw = (verified: boolean, gate: NafathGate, soon = false) => {
  flag.soon = soon;
  try { return renderToStaticMarkup(createElement(NafathAccount, { verified, gate })); } finally { flag.soon = false; }
};

/** Each element that rises, in the page's order: its tag, its stagger index, and the text it holds. */
const risers = (html: string) =>
  [...html.matchAll(/<(\w+) class="rise-in[^"]*" style="--i:(\d+)">([\s\S]*?)<\/\1>/g)].map((m) => ({
    tag: m[1], i: Number(m[2]), text: m[3].replace(/<[^>]+>/g, ""),
  }));

describe("/me/nafath's account card, as it looks", () => {
  it("joins the page's entrance after MeShell's header (stroke 0, title 1, lede 2)", () => {
    expect(NAFATH_ACCOUNT_RISE_FROM).toBe(3);
  });

  for (const [name, gate] of [["the gate off", GATE_OFF], ["the gate on", GATE_ON]] as const) {
    it(`unverified, ${name}: its title, its words and its button rise in one after another`, () => {
      const html = draw(false, gate);
      const copy = nafathCopy(gate);
      const rise = risers(html);
      expect(rise.map((r) => r.i)).toEqual([3, 4, 5]);
      expect(rise[0]).toMatchObject({ tag: "p" });
      expect(rise[0].text).toContain(copy.title);
      expect(rise[1]).toMatchObject({ tag: "p", text: copy.body });
      // The button in a box of its own, the box rising: the button keeps `.btn`'s own hover lift and press.
      expect(rise[2].tag).toBe("div");
      expect(html).toMatch(/<div class="rise-in mt-5" style="--i:5"><button type="button" class="btn btn-primary">[^<]+<\/button><\/div>/);
      expect(rise[2].text).toBe(copy.cta);
    });
  }

  it("verified: the badge's title and its words rise in one after another", () => {
    const rise = risers(draw(true, GATE_OFF));
    expect(rise.map((r) => r.i)).toEqual([3, 4]);
    expect(rise[0].text).toContain(NAFATH_VERIFIED_WORDS.title);
    expect(rise[1].text).toBe(NAFATH_VERIFIED_WORDS.body);
  });

  it("while Nafath is soon: the title and the line rise, and no button is drawn to rise", () => {
    const rise = risers(draw(false, GATE_OFF, true));
    expect(rise.map((r) => r.i)).toEqual([3, 4]);
    expect(rise.map((r) => r.tag)).toEqual(["p", "p"]);
  });

  it("the card itself never rises: it is the motion element that swaps the badge and the card", () => {
    for (const html of [draw(false, GATE_OFF), draw(true, GATE_OFF), draw(false, GATE_ON)]) {
      const card = html.match(/<div[^>]*data-nafath="(?:verified|unverified)"[^>]*>/)?.[0] ?? "";
      expect(card).toMatch(/class="card /);
      expect(card).not.toMatch(/rise-in/);
    }
  });
});
