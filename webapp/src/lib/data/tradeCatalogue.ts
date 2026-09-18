// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The trade catalogue for pages that read Postgres: ids to labels and back
 * (`backend/core/src/places.ts`, `tradeCatalogue`), and THE ONLY WAY the website calls it.
 *
 * The requests board names trades — a URL carries «سباك» and a card's heading is the
 * chosen trades joined — and Postgres stores `trade_id`s the seed assigns. Reading those
 * ids off the generated `TRADES` array's ORDER would be a second copy that drifts on the
 * next reseed, so the ids come from the database.
 *
 * The reload rule is `placeCatalogue`'s and for its reason: 80 rows that change only by a
 * migration, so a lookup that MISSES — a trade label no row carries, an id the catalogue
 * does not name — reloads once, at most once a minute, and a failed load is not kept.
 *
 * ## An unknown label is NO TRADE, never no filter
 *
 * A board asked for a trade nobody has is an empty board; dropping the filter would answer
 * a different question — the whole board — which is the shape `NO_PLACE` exists to refuse
 * on the place side.
 */
import { tradeCatalogue } from "../../../../backend/core/src/places.ts";
import { publicReader } from "@/lib/postgres/reader";

export const RELOAD_AFTER_MS = 60_000;

/** A filter matching no request: a trade that is not in the catalogue. */
export const NO_TRADE = Object.freeze({ none: true as const });
export type TradeFilter = { trade?: number } | typeof NO_TRADE;

export interface Trades {
  /** The filter for a trade label, `{}` for none asked, `NO_TRADE` for one nobody has. */
  tradeFilter(label?: string | null): Promise<TradeFilter>;
  /** The labels of these trade ids, in the order given; an id the catalogue does not name is dropped. */
  tradeNames(ids: readonly number[]): Promise<string[]>;
}

type Catalogue = { id: number; label: string }[];

/** Built from a loader and a clock, so the reload rule can be tested without a database. */
export function makeTrades(load: () => Promise<Catalogue>, now: () => number = Date.now): Trades {
  let loaded: Promise<Catalogue> | undefined;
  let loadedAt = 0;
  const get = (): Promise<Catalogue> => {
    if (!loaded) {
      loadedAt = now();
      loaded = load().catch((err: unknown) => { loaded = undefined; throw err; });
    }
    return loaded;
  };
  const withReload = async <T>(ask: (cat: Catalogue) => T, missed: (answer: T) => boolean): Promise<T> => {
    const first = ask(await get());
    if (!missed(first) || now() - loadedAt < RELOAD_AFTER_MS) return first;
    loaded = undefined;
    return ask(await get());
  };
  return {
    tradeFilter: (label) => {
      const wanted = (label ?? "").trim();
      if (wanted === "") return Promise.resolve({});
      return withReload(
        (cat): TradeFilter => {
          const hit = cat.find((t) => t.label === wanted);
          return hit ? { trade: hit.id } : NO_TRADE;
        },
        (f) => f === NO_TRADE,
      );
    },
    tradeNames: (ids) => withReload(
      (cat) => ids.map((id) => cat.find((t) => t.id === id)?.label).filter((l): l is string => l !== undefined),
      (names) => names.length < ids.length,
    ),
  };
}

let shared: Trades | undefined;

/** The process's trade catalogue, read through the public reader. */
export function trades(): Trades {
  shared ??= makeTrades(() => publicReader().then((db) => tradeCatalogue(db)));
  return shared;
}
