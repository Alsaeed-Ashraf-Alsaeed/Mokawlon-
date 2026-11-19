// منصة مقاولون — «عروضك السابقة» (quote_form.dart `_historyHint`, my_offer.dart `BidHistory`): the contractor's own price
// range over «السعر الإجمالي», and the accepted ones', from whatever «عروضي» has already drawn in this tab — no read.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The sheet listens to the store: read it as the browser would, not the server's empty snapshot.
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: () => {} }) }));

import {
  NO_HISTORY, bidHistoryNone, bidHistoryNow, bidHistoryOf, hearBidHistory, historyLines, isUseful, rememberOffers,
  type PricedOffer,
} from "@/components/quote/bidHistory";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const offer = (key: string, price: number, approved = false): PricedOffer => ({ key, price, approved });

beforeEach(() => rememberOffers([], true));

describe("the app's words and rules", () => {
  it("the hint's lines, the two-offer minimum, the price and the acceptance it weighs, and its feed", () => {
    const form = dart("ui/widgets/quotes/quote_form.dart");
    expect(form).toContain("'عروضك السابقة: من ${formatAmount(h.lowest)} '\n                  'إلى ${formatRiyals(h.highest)}',");
    expect(form).toContain("? 'المقبولة منها: ${formatRiyals(h.wonLowest)}'");
    expect(form).toContain(": 'المقبولة منها: من ${formatAmount(h.wonLowest)} '\n                            'إلى ${formatRiyals(h.wonHighest)}',");
    expect(form).toContain("if (h.hasWon) ...<Widget>[");
    // Under «السعر الإجمالي», before the staged total or the price box.
    const at = ["_label('السعر الإجمالي'),", "if (history != null && history!.isUseful) ...<Widget>[", "_stagedTotal()"]
      .map((w) => form.indexOf(w));
    expect(at.every((i) => i > 0) && at[0] < at[1] && at[1] < at[2]).toBe(true);
    const model = dart("data/models/my_offer.dart");
    expect(model).toContain("bool get isUseful => pricedCount >= 2;");
    expect(model).toContain("if (!application.hasPrice) continue;");
    expect(model).toContain("if (application.isApproved) won.add(application.price);");
    expect(model).toContain("final num median = priced[(priced.length - 1) ~/ 2];");
    expect(dart("ui/widgets/applications_section.dart")).toContain("history: BidHistory.of(_usersCubit.myOffers),");
  });
});

describe("bidHistoryOf, the app's BidHistory.of", () => {
  it("weighs priced offers only; the range, the lower middle, and the accepted ones' range", () => {
    const h1 = bidHistoryOf([offer("a", 30000), offer("b", 0), offer("c", 12000, true), offer("d", 18000), offer("e", 25000, true)]);
    expect(h1).toEqual({ pricedCount: 4, lowest: 12000, highest: 30000, median: 18000, wonCount: 2, wonLowest: 12000, wonHighest: 25000 });
    // An odd count's middle; an accepted «السعر بعد المعاينة» is not a price.
    expect(bidHistoryOf([offer("a", 5), offer("b", 9), offer("c", 7), offer("d", 0, true)]))
      .toEqual({ pricedCount: 3, lowest: 5, highest: 9, median: 7, wonCount: 0, wonLowest: 0, wonHighest: 0 });
    expect(bidHistoryOf([])).toBe(NO_HISTORY);
    expect(bidHistoryOf([offer("a", 0), offer("b", -3)])).toBe(NO_HISTORY);
  });

  it("is useful from two priced offers", () => {
    expect(isUseful(bidHistoryOf([offer("a", 900)]))).toBe(false);
    expect(isUseful(bidHistoryOf([offer("a", 900), offer("b", 0)]))).toBe(false);
    expect(isUseful(bidHistoryOf([offer("a", 900), offer("b", 1200)]))).toBe(true);
  });

  it("its lines: the range; the accepted one's amount, or their range; nothing when none was accepted", () => {
    expect(historyLines(bidHistoryOf([offer("a", 12000), offer("b", 30500)])))
      .toEqual({ range: "عروضك السابقة: من 12,000 إلى 30,500 ريال", won: null });
    expect(historyLines(bidHistoryOf([offer("a", 12000, true), offer("b", 30500)])).won).toBe("المقبولة منها: 12,000 ريال");
    expect(historyLines(bidHistoryOf([offer("a", 12000, true), offer("b", 30500, true), offer("c", 1000000)])))
      .toEqual({ range: "عروضك السابقة: من 12,000 إلى 1,000,000 ريال", won: "المقبولة منها: من 12,000 إلى 30,500 ريال" });
  });
});

describe("the tab's store", () => {
  it("a first page replaces what was known; a later page adds to it, an offer drawn twice counted once", () => {
    rememberOffers([offer("a", 100), offer("b", 200)], true);
    expect(bidHistoryNow().pricedCount).toBe(2);
    rememberOffers([offer("c", 300), offer("a", 100)], false);
    expect(bidHistoryNow()).toMatchObject({ pricedCount: 3, lowest: 100, highest: 300 });
    rememberOffers([offer("z", 900)], true);
    expect(bidHistoryNow()).toMatchObject({ pricedCount: 1, lowest: 900, highest: 900 });
    // An offer accepted since it was drawn: the newer drawing wins.
    rememberOffers([offer("z", 900), offer("y", 400)], true);
    rememberOffers([offer("z", 900, true)], false);
    expect(bidHistoryNow()).toMatchObject({ wonCount: 1, wonLowest: 900 });
  });

  it("tells its listeners of a change only, and the snapshot is the same object until one", () => {
    let told = 0;
    const stop = hearBidHistory(() => { told += 1; });
    rememberOffers([offer("a", 100), offer("b", 200)], true);
    const first = bidHistoryNow();
    rememberOffers([offer("a", 100), offer("b", 200)], true);
    expect(told).toBe(1);
    expect(bidHistoryNow()).toBe(first);
    rememberOffers([offer("c", 50)], false);
    expect(told).toBe(2);
    stop();
    rememberOffers([], true);
    expect(told).toBe(2);
    // The server knows nothing.
    expect(bidHistoryNone()).toBe(NO_HISTORY);
  });
});

describe("the quote sheet", () => {
  async function sheet(stages = false): Promise<string> {
    const { QuoteSheetBody } = await import("@/components/quote/QuoteSheet");
    const { fieldsFor, setStages } = await import("@/components/quote/quoteSheetModel");
    const base = fieldsFor(null, { message: "", materials: "unspecified" });
    const initial = stages ? setStages(base, [{ id: "p1", title: "الهدم", amount: 30000, durationDays: 14, note: "" }]) : base;
    return renderToStaticMarkup(h(QuoteSheetBody, {
      editing: false, mine: null, initial, send: async () => ({ ok: true as const }), onSent: () => {}, onClose: () => {},
    }));
  }

  it("draws the hint under «السعر الإجمالي», before the price box, with two priced offers or more", async () => {
    rememberOffers([offer("a", 12000, true), offer("b", 30500)], true);
    const html = await sheet();
    const at = ["السعر الإجمالي", "data-bid-history", "عروضك السابقة: من 12,000 إلى 30,500 ريال", "المقبولة منها: 12,000 ريال", 'id="offer-price"']
      .map((w) => html.indexOf(w));
    expect(at.every((i) => i > 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // Over the staged total too, as the app draws it before either.
    const staged = await sheet(true);
    expect(staged.indexOf("عروضك السابقة")).toBeGreaterThan(staged.indexOf("السعر الإجمالي"));
    expect(staged.indexOf("عروضك السابقة")).toBeLessThan(staged.indexOf("يُحسب تلقائيًا من مجموع أسعار المراحل"));
  });

  it("draws none with fewer than two, nor an accepted line with none accepted", async () => {
    rememberOffers([offer("a", 12000), offer("b", 0)], true);
    expect(await sheet()).not.toContain("data-bid-history");
    rememberOffers([offer("a", 12000), offer("b", 13000)], true);
    const html = await sheet();
    expect(html).toContain("عروضك السابقة: من 12,000 إلى 13,000 ريال");
    expect(html).not.toContain("المقبولة منها");
  });
});
