// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myOffers } from "@/lib/data/me";
import { places } from "@/lib/data/placeCatalogue";
import { offerCardFromFirebase, offerCardFromMine, type MyOfferCard } from "@/lib/data/myOffers";
import {
  MY_OFFERS_MORE_FAILED, MY_OFFERS_PAGE, MY_OFFERS_TITLE, MY_OFFERS_VIEW_COOKIE, matchesFilter, myOffersAsked, myOffersHref,
  offerCountsFrom, type OfferFilter, type OfferSort,
} from "@/lib/models/myOffers";
import type { MorePage } from "@/components/layout/appendWalk";
import { MeShell } from "@/components/me/MeShell";
import { OfferCard } from "@/components/me/myOffers/OfferCard";
import { OfferCardsList } from "@/components/me/myOffers/OfferCardsList";
import { OfferRow } from "@/components/me/myOffers/OfferRow";
import { EmptyOffers, OffersBoard } from "@/components/me/myOffers/OffersBoard";
import { RemembersBids } from "@/components/me/myOffers/RemembersBids";
import { SaysProjectGone } from "@/components/me/myOffers/SaysProjectGone";
import { OffersSkeleton } from "@/components/me/myOffers/OffersSkeleton";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { myOffers as myOwnOffers, type MyOffer } from "../../../../../backend/core/src/application-read.ts";
import { BadCursorError } from "../../../../../backend/core/src/cursor.ts";
import type { Queryer } from "../../../../../backend/core/src/properties.ts";

export const dynamic = "force-dynamic";

const SIGN_IN = "/login?next=%2Fme%2Foffers";

type Params = { chip?: string | string[]; sort?: string | string[]; cursor?: string | string[]; gone?: string | string[] };

/**
 * «عروضي» (/me/offers), the signed-in contractor's own offers, as the app's my_offers_page.dart draws them: the chip and
 * the order the address asks for (`?chip=` `?sort=`), else the ones the contractor last asked for in this browser's
 * session (the app's UsersCubit keeps them while it runs: `MY_OFFERS_VIEW_COOKIE`), else «الكل» and «الأحدث»; fifteen at
 * a time, the list growing by itself as it is scrolled (`?cursor=` for a reader with no script). Sent back from «عرضي على هذا المشروع» on a project no longer shown (`?gone=1`), it says «لم يعد هذا
 * المشروع متاحا» once, as the app does when an offer's project is gone and the contractor stays on «عروضي».
 *
 * The page answers at once with its frame and a skeleton shaped like the chips and the cards, and the offers stream in
 * behind it (the Suspense below); a press on a chip keeps the list on screen until the next one is there.
 */
export default async function MyOffersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { filter, sort } = myOffersAsked(params, (await cookies()).get(MY_OFFERS_VIEW_COOKIE)?.value);
  const cursor = typeof params.cursor === "string" && params.cursor !== "" ? params.cursor : null;
  return (
    <MeShell title={MY_OFFERS_TITLE}>
      {/* Names this answer, so a copy of it shown again (the back button's) is read again. */}
      <ReadsAgainWhenShown />
      {params.gone !== undefined ? <SaysProjectGone /> : null}
      <Suspense fallback={<OffersSkeleton />}>
        {signInFrom(process.env) === "api" ? <ApiOffers filter={filter} sort={sort} cursor={cursor} /> : <FirebaseOffers />}
      </Suspense>
    </MeShell>
  );
}

/**
 * The new backend (W-2q, D19): ONE transaction as the signed-in visitor — core's myOffers under the chip and the order
 * asked, from the cursor asked, fifteen at most (the app's page), each offer with its talk inline and, on the first page,
 * every chip's count — and the cards shaped as the app's API build reads its offers (offerCardFromMine), each city named
 * from the process's place catalogue. Read cost per page: the visitor (asVisitor's), the page of offers, their rounds in
 * one query, and the counts on a first page: four statements, one transaction; the catalogue once per server process.
 *
 * The list then grows by itself, as the app's does (`moreOffers`, below: AppendList's `auto`): each page it adds costs
 * one transaction of three statements (the visitor, fifteen offers, their rounds), only for the pages a reader goes down
 * to. A first page reached by its address (`?cursor=`, the link a reader with no script follows) draws that page.
 *
 * A cursor that is not this list's (another order's, another list's) or one past rows since removed starts the same
 * chip and order again from the first page. Nobody signed in goes to sign in.
 */
async function ApiOffers({ filter, sort, cursor }: { filter: OfferFilter; sort: OfferSort; cursor: string | null }) {
  const found = await asVisitor((tx) => offersFrom(tx, filter, sort, cursor));
  if (!found) redirect(SIGN_IN);
  const page = found.value;
  if (!page || (cursor !== null && page.items.length === 0)) redirect(myOffersHref(filter, sort));
  const shown = await cardsOf(page.items, filter);

  /**
   * The next fifteen under the same chip and order, from `after`, drawn here and added under the rest (AppendList): as
   * the list's end comes near, or on «عرض المزيد». The chip and the order are this page's own, closed over, so the list
   * cannot drift from the one above it; the cursor is the browser's, and core holds it to this list (BadCursorError).
   * Each page hands the quote sheet what it drew, as the app's «عروضي» pages into `myOffers`. Signed out since, or a
   * cursor not this list's: nothing added, said in the app's words, and the list waits for «عرض المزيد».
   */
  async function moreOffers(after: string): Promise<MorePage> {
    "use server";
    const read = await asVisitor((tx) => offersFrom(tx, filter, sort, after));
    const more = read?.value;
    if (!more) return { rows: null, next: null, href: null, failed: MY_OFFERS_MORE_FAILED };
    const cards = await cardsOf(more.items, filter);
    return {
      rows: [
        <RemembersBids key="bids" first={false} offers={bidsOf(cards)} />,
        ...cards.map((c, i) => (
          <OfferRow key={c.key} index={i}>
            <OfferCard card={c} />
          </OfferRow>
        )),
      ],
      next: more.nextCursor,
      href: more.nextCursor ? myOffersHref(filter, sort, more.nextCursor) : null,
    };
  }

  return (
    <>
      {/* «عروضك السابقة» in the quote sheet: what this page drew, priced and accepted, as the app weighs «عروضي»'s rows. */}
      <RemembersBids first={cursor === null} offers={bidsOf(shown)} />
      <OffersBoard
        filter={filter}
        sort={sort}
        counts={offerCountsFrom(page.counts)}
        items={shown.map(cardItem)}
        cursor={page.nextCursor}
        more={page.nextCursor ? myOffersHref(filter, sort, page.nextCursor) : null}
        load={moreOffers}
      />
    </>
  );
}

/** One page of the visitor's offers under a chip and an order, after a cursor; null for a cursor that is not this list's. */
async function offersFrom(tx: Queryer, filter: OfferFilter, sort: OfferSort, cursor: string | null) {
  try {
    return await myOwnOffers(tx, { filter, sort, cursor, limit: MY_OFFERS_PAGE });
  } catch (error) {
    if (error instanceof BadCursorError) return null;
    throw error;
  }
}

/** A page's cards, each city named from the process's catalogue; an offer the server put under another chip than the one
 *  asked is not drawn under it (the app's `wanted.matches`). */
async function cardsOf(items: MyOffer[], filter: OfferFilter): Promise<MyOfferCard[]> {
  const pl = places();
  const cards = await Promise.all(items.map(async (o) => {
    const cityId = o.request?.cityId ?? null;
    return offerCardFromMine(o, cityId === null ? null : (await pl.cardPlaceNames({ cityId, districtId: null })).city);
  }));
  return cards.filter((c) => matchesFilter(filter, c.standing));
}

/** What «عروضك السابقة» weighs of a page of cards: each offer's price, and whether it was accepted. */
const bidsOf = (cards: MyOfferCard[]) =>
  cards.map((c) => ({ key: c.key, price: c.quote.price, approved: c.quote.status === "approved" }));

/**
 * A Firebase build: the fifty newest documents filed under the visitor's number, each the same card by its own status,
 * opening its project's public page. No chips, no order and no pages: Firebase's list carries no project state and pages
 * none, and new work is the new backend's.
 */
async function FirebaseOffers() {
  const phone = await currentPhone();
  if (!phone) redirect(SIGN_IN);
  const cards = (await myOffers(phone)).map(offerCardFromFirebase);
  return cards.length === 0 ? <EmptyOffers filter="all" /> : <OfferCardsList items={cards.map(cardItem)} />;
}

const cardItem = (card: MyOfferCard) => ({ key: card.key, card: <OfferCard card={card} /> });
