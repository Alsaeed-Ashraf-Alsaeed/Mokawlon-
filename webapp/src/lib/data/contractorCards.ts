// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The contractor directory as CARDS, from whichever database public pages read (8a). The
 * board and its "load more" call this: a page holds `ContractorCardView`s and nothing
 * else. The Postgres half, and what it translates, is `contractorCardsPostgres.ts`.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { cardFromUser } from "@/lib/models/contractorCard";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";
import { anyRated, listContractorsCached, type ListOptions } from "./contractors";
import {
  anyRatedFromPostgres, contractorCardsFromPostgres, type ContractorCardsPage,
} from "./contractorCardsPostgres";

export type { ContractorCardsPage };

/** The directory as cards, from the database public pages read. */
export async function listContractorCards(opts: ListOptions = {}): Promise<ContractorCardsPage> {
  if (publicReadsFrom(process.env) === "postgres") {
    return contractorCardsFromPostgres(await publicReader(), places(), trades(), opts);
  }
  const page = await listContractorsCached(opts);
  // Firestore's reader drops a cursor it cannot parse and reads page one without saying so: `restartedAtPageOne`.
  return { cards: page.workers.map(cardFromUser), nextCursor: page.nextCursor, restarted: false };
}

/** Whether the directory offers its rating sort: anybody rated, on the database public pages read. */
export async function directoryHasRatings(): Promise<boolean> {
  if (publicReadsFrom(process.env) === "postgres") return anyRatedFromPostgres(await publicReader());
  return anyRated();
}
