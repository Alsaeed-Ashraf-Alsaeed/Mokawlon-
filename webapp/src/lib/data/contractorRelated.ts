// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { ContractorDetailView } from "@/lib/models/contractorDetail";
import type { ContractorCardView } from "@/lib/models/contractorCard";
import type { ListOptions } from "./contractors";

/**
 * Who else does this work here: the related rail, as CARDS from the database public pages
 * read (8c). Until 8c it read Firestore in either mode, so a Postgres page's rail linked
 * every other contractor by phone.
 *
 * The first trade is the primary one. Excluding the page's own card can leave the list one
 * short of five; showing four is fine, padding is not. Fewer than two nearby widens to the
 * whole Kingdom. The page's own card is recognised by its link, which is the page's
 * canonical path on both databases.
 */
export async function relatedFrom(
  view: ContractorDetailView,
  list: (opts: ListOptions) => Promise<{ cards: ContractorCardView[] }>,
): Promise<ContractorCardView[]> {
  const trade = view.trades[0];
  if (!trade) return [];
  const others = (cards: ContractorCardView[]) => cards.filter((c) => c.href !== view.canonicalPath);
  let similar = others((await list({
    service: trade, location: view.city, byRating: false, cursor: null, limit: 5,
  })).cards);
  if (similar.length < 2) {
    similar = others((await list({
      service: trade, location: null, byRating: false, cursor: null, limit: 5,
    })).cards);
  }
  return similar.slice(0, 4);
}
