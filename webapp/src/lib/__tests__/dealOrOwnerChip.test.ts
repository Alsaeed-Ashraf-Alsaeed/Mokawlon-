// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The headline's second chip on a listing the board shows (DealOrOwnerChip): the server's markup is the visitor's chip;
// in the browser the owner-only read (`askIfMine`, the one «إعلانك» and «مراسلة» ask) swaps it for the seller's pill on
// its 200, and on nothing else. The effect is run by hand, as adLiveOwnerLine.test.ts runs its own.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const hooks = vi.hoisted(() => ({
  mine: null as boolean | null,
  effects: [] as (() => unknown)[],
  asked: [] as unknown[],
  answer: null as unknown,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [hooks.mine ?? initial, (v: boolean) => { hooks.mine = v; }],
  useEffect: (effect: () => unknown) => { hooks.effects.push(effect); },
}));
vi.mock("@/lib/api/ownAdvert", () => ({
  askIfMine: (owned: unknown) => {
    hooks.asked.push(owned);
    return Promise.resolve(hooks.answer);
  },
}));

import { DealOrOwnerChip } from "@/components/marketplace/DealOrOwnerChip";

const LISTING = "0b9d2c3e-5f61-4a7b-8c9d-0e1f2a3b4c5d";
(globalThis as { document?: unknown }).document = {
  visibilityState: "visible", cookie: "", addEventListener: () => {}, removeEventListener: () => {},
};
const settle = () => new Promise((r) => setTimeout(r, 0));
const chip = () => createElement(DealOrOwnerChip, {
  owned: { listingId: LISTING },
  deal: createElement("b", null, "محجوز"),
  owner: createElement("i", null, "منشور"),
});
/** The markup before the read, then after it answers [answer]. */
async function drawn(answer: unknown): Promise<[string, string]> {
  Object.assign(hooks, { mine: null, effects: [], asked: [], answer });
  const before = renderToStaticMarkup(chip());
  for (const effect of hooks.effects.splice(0)) effect();
  await settle();
  return [before, renderToStaticMarkup(chip())];
}

describe("the deal's word to everyone, the seller's pill to the seller", () => {
  it("the seller's 200: the visitor's chip first, then their pill — asked once, by the listing", async () => {
    expect(await drawn({ ok: true, status: 200, data: { id: LISTING } })).toEqual(["<b>محجوز</b>", "<i>منشور</i>"]);
    expect(hooks.asked).toEqual([{ listingId: LISTING }]);
  });

  it("anybody else's 404, and a failed read: the deal's word stays", async () => {
    expect(await drawn({ ok: false, status: 404, error: { code: "not_found" } })).toEqual(["<b>محجوز</b>", "<b>محجوز</b>"]);
    expect(await drawn({ ok: false, status: 0, error: { code: "network" } })).toEqual(["<b>محجوز</b>", "<b>محجوز</b>"]);
  });

  it("nothing is asked at render: only the effect asks", () => {
    Object.assign(hooks, { mine: null, effects: [], asked: [], answer: null });
    renderToStaticMarkup(chip());
    expect([hooks.asked.length, hooks.effects.length]).toEqual([0, 1]);
  });
});
