// منصة مقاولون — the signup form's words as the new backend's ids: a city's name to its id (GET /places),
// a trade's label to its id (GET /trades), matched as the app matches them (MeApi.cityIdFor and tradeIdsFor,
// mobile-app/lib/data/api/me_api.dart, over PlaceNames.cityId and TradeNames.idOf): the exact name, the first
// that has it, and a word the catalogue does not know is no id. A write cannot "match nothing" the way a read
// can, so an unknown word is left out rather than sent.
//
// Each catalogue is fetched once per page and shared by every caller meanwhile; a failed fetch is not kept, so
// the next call asks again (the app's PlacesApi and TradesApi keep theirs the same way). The browser's HTTP cache
// holds the answers for the hour the API's cache-control gives them.
import { apiGet } from "./client";

type Catalogue = Map<string, number>;

const loaded = new Map<string, Promise<Catalogue | null>>();

/** One catalogue as name → id, first name wins; null when it could not be read or is not the API's shape. */
function catalogue(path: string, rows: (data: unknown) => unknown, nameOf: "name" | "label", fetcher?: typeof fetch): Promise<Catalogue | null> {
  let pending = loaded.get(path);
  if (!pending) {
    pending = apiGet<unknown>(path, fetcher).then((r) => {
      const list = r.ok ? rows(r.data) : null;
      if (!Array.isArray(list)) return null;
      const names: Catalogue = new Map();
      for (const row of list as Array<Record<string, unknown>>) {
        const id = row?.id;
        const name = row?.[nameOf];
        if (typeof id === "number" && Number.isInteger(id) && typeof name === "string" && !names.has(name)) names.set(name, id);
      }
      return names;
    });
    // Not kept when it failed: a later call asks again.
    void pending.then((c) => { if (!c) loaded.delete(path); });
    loaded.set(path, pending);
  }
  return pending;
}

const places = (fetcher?: typeof fetch) => catalogue("/places", (d) => (d as { cities?: unknown } | null)?.cities, "name", fetcher);
const trades = (fetcher?: typeof fetch) => catalogue("/trades", (d) => (d as { items?: unknown } | null)?.items, "label", fetcher);

/** Starts both fetches, for a caller that knows it will need them (the signup, while its code is sent). */
export function prefetchCatalogues(fetcher?: typeof fetch): void {
  void places(fetcher);
  void trades(fetcher);
}

/** The id of the city named `name` (trimmed), or null: no name, a name the catalogue does not know, or no catalogue. */
export async function cityIdFor(name: string, fetcher?: typeof fetch): Promise<number | null> {
  const wanted = name.trim();
  if (!wanted) return null;
  return (await places(fetcher))?.get(wanted) ?? null;
}

/**
 * The ids of the labels the catalogue knows, in order, each once, and how many it did not; null with no catalogue. The
 * project composer (W-2k) reads it whole: a label the catalogue does not know is refused there, by name, where an
 * unreadable catalogue is not the customer's to fix.
 */
export async function lookUpTrades(labels: readonly string[], fetcher?: typeof fetch): Promise<{ ids: number[]; unknown: number } | null> {
  const names = await trades(fetcher);
  if (!names) return null;
  const ids: number[] = [];
  let unknown = 0;
  for (const label of labels) {
    const id = names.get(label.trim());
    if (id === undefined) unknown++;
    else if (!ids.includes(id)) ids.push(id);
  }
  return { ids, unknown };
}

/**
 * The ids of the trades labelled `labels` (each trimmed), in order, each once; unknown labels are left out, and no
 * catalogue is none: the sign-up's best effort (W-1), which promises no trade.
 */
export async function tradeIdsFor(labels: readonly string[], fetcher?: typeof fetch): Promise<number[]> {
  return (await lookUpTrades(labels, fetcher))?.ids ?? [];
}

/**
 * Every label's id, each once, in order — or null when the catalogue cannot be read, or does not know a label: for a
 * write that REPLACES the list (the profile's B3, W-2b), where tradeIdsFor's [] would read as "no trades chosen", and
 * a label left out as a trade removed, each under «تم الحفظ» (the W-2b review's F2).
 */
export async function knownTradeIds(labels: readonly string[], fetcher?: typeof fetch): Promise<number[] | null> {
  const found = await lookUpTrades(labels, fetcher);
  return found && found.unknown === 0 ? found.ids : null;
}

/** For the tests: forget what was fetched. */
export function forgetCatalogues(): void {
  loaded.clear();
}
