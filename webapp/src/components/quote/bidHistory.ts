// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «عروضك السابقة» — the contractor's own price range, over the «السعر الإجمالي» they are about to type (the app's
 * quote_form.dart `_historyHint`, fed `BidHistory.of(_usersCubit.myOffers)`: «whatever "عروضي" has already paged in.
 * Absent until they have opened that screen, which is the honest cost: zero»).
 *
 * The site's «عروضي» is a server page, so it hands each page's offers to `rememberOffers` (RemembersBids), and the
 * quote sheet reads them here (`useSyncExternalStore`). A first page starts the list again, as the app's `wantsFirstPage`
 * empties `myOffers`; a later page adds to it. Nothing is read for it — what is known is what this tab has shown.
 */
import { riyals } from "@/lib/models/offerBreakdown";
import { formatRiyals } from "@/lib/models/priceTalk";

/** One offer as the history weighs it: its price (0 for «السعر بعد المعاينة») and whether it was accepted. */
export interface PricedOffer {
  key: string;
  price: number;
  approved: boolean;
}

/** The app's `BidHistory`: the priced offers' range and median, and the accepted ones' range. */
export interface BidHistory {
  pricedCount: number;
  lowest: number;
  highest: number;
  /** The lower of the two middles on an even count, so every figure is a price this contractor quoted. */
  median: number;
  wonCount: number;
  wonLowest: number;
  wonHighest: number;
}

export const NO_HISTORY: BidHistory = Object.freeze({
  pricedCount: 0, lowest: 0, highest: 0, median: 0, wonCount: 0, wonLowest: 0, wonHighest: 0,
});

/** `BidHistory.of`: an offer counts only with a price (`hasPrice`, above 0); accepted is `isApproved`. */
export function bidHistoryOf(offers: readonly PricedOffer[]): BidHistory {
  const priced: number[] = [];
  const won: number[] = [];
  for (const o of offers) {
    if (!(o.price > 0)) continue;
    priced.push(o.price);
    if (o.approved) won.push(o.price);
  }
  if (priced.length === 0) return NO_HISTORY;
  priced.sort((a, b) => a - b);
  won.sort((a, b) => a - b);
  return {
    pricedCount: priced.length,
    lowest: priced[0],
    highest: priced[priced.length - 1],
    median: priced[Math.floor((priced.length - 1) / 2)],
    wonCount: won.length,
    wonLowest: won[0] ?? 0,
    wonHighest: won[won.length - 1] ?? 0,
  };
}

/** Two priced offers is the minimum that says anything about a range (`isUseful`). */
export const isUseful = (h: BidHistory): boolean => h.pricedCount >= 2;

/** The hint's two lines, the app's words (`formatAmount`, `formatRiyals`): the range, and the accepted ones' — one
 *  amount, or a range — when any was accepted (`hasWon`). */
export function historyLines(h: BidHistory): { range: string; won: string | null } {
  return {
    range: `عروضك السابقة: من ${riyals(h.lowest)} إلى ${formatRiyals(h.highest)}`,
    won:
      h.wonCount === 0
        ? null
        : h.wonLowest === h.wonHighest
          ? `المقبولة منها: ${formatRiyals(h.wonLowest)}`
          : `المقبولة منها: من ${riyals(h.wonLowest)} إلى ${formatRiyals(h.wonHighest)}`,
  };
}

// ------------------------------------------------------------------------------------------------- the tab's store

const known = new Map<string, PricedOffer>();
const ears = new Set<() => void>();
let now: BidHistory = NO_HISTORY;

/** A page of «عروضي» as it was drawn: the first page replaces what was known, a later one adds to it. */
export function rememberOffers(page: readonly PricedOffer[], first: boolean): void {
  if (first) known.clear();
  for (const o of page) known.set(o.key, o);
  const next = bidHistoryOf([...known.values()]);
  if (sameHistory(next, now)) return;
  now = next;
  for (const ear of [...ears]) ear();
}

const sameHistory = (a: BidHistory, b: BidHistory): boolean =>
  (Object.keys(a) as (keyof BidHistory)[]).every((k) => a[k] === b[k]);

/** What this tab knows, the same object until it changes. */
export const bidHistoryNow = (): BidHistory => now;
/** The server's answer: nothing is known before the browser has drawn «عروضي». */
export const bidHistoryNone = (): BidHistory => NO_HISTORY;

export function hearBidHistory(ear: () => void): () => void {
  ears.add(ear);
  return () => {
    ears.delete(ear);
  };
}
