// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The property board as CARDS, from whichever database public pages read (5d). The
 * board, the city pages and "load more" call this: a page holds `PropertyCardView`s
 * and nothing else. The Postgres half, and what it translates, is
 * `propertyCardsPostgres.ts` — kept apart so it can be tested without Firestore.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { places } from "./placeCatalogue";
import { listPropertiesCached, type PropertiesOptions } from "./properties";
import { cardsFromPostgres, type PropertyCardsPage } from "./propertyCardsPostgres";

export type { PropertyCardsPage };

/** The board as cards, from the database public pages read. */
export async function listPropertyCards(opts: PropertiesOptions = {}): Promise<PropertyCardsPage> {
  if (publicReadsFrom(process.env) === "postgres") {
    return cardsFromPostgres(await publicReader(), places(), opts);
  }
  const page = await listPropertiesCached(opts);
  return { cards: page.properties.map(cardFromProperty), nextCursor: page.nextCursor };
}
