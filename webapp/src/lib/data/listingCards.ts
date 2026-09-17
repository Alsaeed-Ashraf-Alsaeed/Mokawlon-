// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The marketplace board as CARDS, from whichever database public pages read (6a). The
 * board and its "load more" call this: a page holds `ListingCardView`s and nothing else.
 * The Postgres half, and what it translates, is `listingCardsPostgres.ts`.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { cardFromListing } from "@/lib/models/listingCard";
import { places } from "./placeCatalogue";
import { listListingsCached, type ListingsOptions } from "./listings";
import { listingCardsFromPostgres, type ListingCardsPage } from "./listingCardsPostgres";

export type { ListingCardsPage };

/** The marketplace board as cards, from the database public pages read. */
export async function listListingCards(opts: ListingsOptions = {}): Promise<ListingCardsPage> {
  if (publicReadsFrom(process.env) === "postgres") {
    return listingCardsFromPostgres(await publicReader(), places(), opts);
  }
  const page = await listListingsCached(opts);
  return { cards: page.listings.map(cardFromListing), nextCursor: page.nextCursor };
}
