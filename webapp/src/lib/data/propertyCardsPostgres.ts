// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The property board as CARDS, from whichever database public pages read (5d).
 *
 * The board, the city pages and the "load more" action call this, never the Firestore
 * listing nor core directly: a page holds `PropertyCardView`s and nothing else, so
 * what reaches the HTML is the card's pinned key list whichever database answered.
 *
 * ## Postgres mode
 *
 * Core's G1 as the API's route reads it (`propertyBoardPage`, the app's board since 0493), with the board's filters
 * translated. The page comes through `property_board_page`, a SECURITY DEFINER function holding `listProperties`' own
 * statement with the two row-security policies' arms as its gate, so the planner chooses the plan with the table's
 * statistics: under row security a price bound, a type's own question or a number range (0502) ran after the policy
 * and never as an index condition — villas for rent with a street of 10 m or more read 93,232 buffers that way, 417
 * through the function. The caller is still the gate: this reader is the app role with no account, so the function
 * answers what row security gives a guest (approved adverts of live accounts, no viewer's blocks), as before. Every
 * value is bound to its own named argument and an absent filter is NULL there, which is «no such filter»:
 *  - the place through `boardPlaceFilter`, which canonicalises spellings — a place
 *    that resolves to nothing is an EMPTY board and no query, never an unfiltered one;
 *  - a type key or a whole group through `typeKeys`: one key as `type` (equality, which
 *    the board's type index serves), a group as `types`; an unknown type filters
 *    nothing, as on Firestore;
 *  - `postedAfter` (a Riyadh calendar date) as that day's Riyadh midnight;
 *  - a cursor core did not mint — a Firestore cursor from before the switch, a
 *    hand-edited URL — restarts at the first page rather than failing the page. ONLY
 *    that: any other failure is thrown, so an outage during "load more" is an error,
 *    never page one appended again.
 *
 * WHAT A PAGE PUBLISHES besides the cards: the cursor, in the `after` link and in
 * "load more" — base64url of [sort, the last card's posted_at to the microsecond (or
 * its price), its id] (`mokawlon-47`). Not a new class: the Firestore cursor published
 * `date`, and a price is already on the card. The raw-body check (5e) allowlists it
 * by name.
 *
 * Two answers DIFFER from the Firestore board, on purpose: under a price order an
 * unpriced listing («على السوم») is shown last instead of hidden, and a posted-after
 * window still applies under a price order. Both were limits of Firestore's
 * one-range-per-query rule, not product decisions. And one trivially: core's
 * posted-after is `>` Riyadh midnight where Firestore's was `>=` the date string, so a
 * listing stamped at exactly 00:00:00.000 that day is left out.
 *
 * Postgres mode is not switched on until the detail page reads Postgres too (5e):
 * a card links to its slug, which only that page resolves.
 */
import { propertyBoardPage, type PropertyQuery, type SpecFilter } from "../../../../backend/core/src/properties.ts";
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import { BadSpecFilterError, parseSpecFilter } from "../../../../backend/core/src/property-spec-filter.ts";
import { loadSpecCatalogue } from "../../../../backend/core/src/property-detail.ts";

/** The catalogue a `spec` is checked against, named through the core function that loads it: spec-filter.ts stays a
 *  file the site reaches through core only (codeScan.test.ts holds it to the second hop). */
export type SpecCatalogue = Awaited<ReturnType<typeof loadSpecCatalogue>>;
import { NO_PLACE } from "../../../../backend/core/src/places.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { cardFromCore, type PropertyCardView } from "@/lib/models/propertyCard";
import { PAGE_SIZE, typeKeys } from "@/lib/models/propertyBoard";
import type { Places } from "./placeCatalogue";
import type { PropertiesOptions } from "./properties";

export interface PropertyCardsPage {
  cards: PropertyCardView[];
  nextCursor: string | null;
}

const orUndefined = (v: number | null | undefined): number | undefined => (v === null ? undefined : v);

/**
 * The catalogue a `spec` is read against, the one G1's route reads it against (`loadSpecCatalogue`, held by core for
 * the process, as the property page already holds it) — and only when a spec is asked, so a board without one reads
 * nothing more.
 */
export async function specCatalogueFor(db: Queryer, opts: PropertiesOptions): Promise<SpecCatalogue | null> {
  return opts.spec ? loadSpecCatalogue(db) : null;
}

/**
 * The board's options as core's G1 query, or `null` for a place the catalogue does not know or a `spec` core refuses
 * (an EMPTY board, and no query: a refused filter dropped in silence would WIDEN the board). The one translation of the
 * board's filters: the map's pins ask G3 the same query, its order and its page aside (`pinQueryFor` in
 * `propertySurfacesPostgres.ts`), so the list and the map cannot disagree on a filter. The ONE type's own filters ride
 * in the same read: `floors` as G1's own parameter, `spec` checked by core's `parseSpecFilter` against [cat], exactly
 * as G1's route checks it — only beside one type, as the route takes them.
 */
export async function boardQueryFor(
  pl: Places, opts: PropertiesOptions = {}, cat: SpecCatalogue | null = null,
): Promise<PropertyQuery | null> {
  const where = await pl.boardPlaceFilter(opts.place, opts.district);
  if (where === NO_PLACE) return null;
  const keys = typeKeys(opts.type);
  const one = keys.length === 1 ? keys[0] : null;
  let specFilters: SpecFilter[] | undefined;
  if (one !== null && opts.spec) {
    if (cat === null) throw new Error("a spec filter is read against the catalogue (specCatalogueFor)");
    try {
      specFilters = parseSpecFilter(cat, { type: one, offerGroup: opts.offerGroup ?? "sale", spec: opts.spec });
    } catch (err) {
      if (err instanceof BadSpecFilterError) return null;
      throw err;
    }
  }
  return {
    offerGroup: opts.offerGroup ?? "sale",
    ...where,
    // One key as `type`: equality reaches properties_board_type, and ANY does not
    // (`mokawlon-47`: 310 against 793 buffers for a villa board).
    ...(keys.length === 1 ? { type: keys[0] } : keys.length > 1 ? { types: keys } : {}),
    ...(opts.postedAfter ? { postedAfter: `${opts.postedAfter}T00:00:00+03:00` } : {}),
    sort: opts.sort ?? "newest",
    priceMin: orUndefined(opts.priceMin),
    priceMax: orUndefined(opts.priceMax),
    areaMin: orUndefined(opts.areaMin),
    areaMax: orUndefined(opts.areaMax),
    rooms: orUndefined(opts.rooms),
    baths: orUndefined(opts.baths),
    ...(one !== null && opts.floors ? { floors: opts.floors } : {}),
    ...(specFilters ? { specFilters } : {}),
    limit: opts.limit ?? PAGE_SIZE,
    ...(opts.cursor ? { cursor: opts.cursor } : {}),
  };
}

/** The Postgres board, from a reader and a place catalogue — both handed in, so a test needs neither. */
export async function cardsFromPostgres(
  db: Queryer, pl: Places, opts: PropertiesOptions = {},
): Promise<PropertyCardsPage> {
  const q = await boardQueryFor(pl, opts, await specCatalogueFor(db, opts));
  if (q === null) return { cards: [], nextCursor: null };
  let page;
  try {
    page = await propertyBoardPage(db, q);
  } catch (err) {
    if (!(err instanceof BadCursorError) || q.cursor === undefined) throw err;
    const { cursor: _dropped, ...first } = q;
    page = await propertyBoardPage(db, first);
  }
  const cards = await Promise.all(page.items.map(async (item) => cardFromCore(item, await pl.cardPlaceNames(item))));
  return { cards, nextCursor: page.nextCursor };
}

