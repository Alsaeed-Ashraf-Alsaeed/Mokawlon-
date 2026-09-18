// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The requests board as CARDS, from whichever database public pages read (7a). The board
 * and its "load more" call this: a page holds `RequestCardView`s and nothing else. The
 * Postgres half, and what it translates, is `requestCardsPostgres.ts`.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { cardFromRequest } from "@/lib/models/requestCard";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";
import { listRequestsCached, type RequestsOptions } from "./requests";
import { requestCardsFromPostgres, type RequestCardsPage } from "./requestCardsPostgres";

export type { RequestCardsPage };

/** The requests board as cards, from the database public pages read. */
export async function listRequestCards(opts: RequestsOptions = {}): Promise<RequestCardsPage> {
  if (publicReadsFrom(process.env) === "postgres") {
    return requestCardsFromPostgres(await publicReader(), places(), trades(), opts);
  }
  const page = await listRequestsCached(opts);
  return { cards: page.requests.map(cardFromRequest), nextCursor: page.nextCursor };
}
