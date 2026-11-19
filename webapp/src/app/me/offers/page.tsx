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
  MY_OFFERS_TITLE, MY_OFFERS_VIEW_COOKIE, matchesFilter, myOffersAsked, myOffersHref, offerCountsFrom,
  type OfferFilter, type OfferSort,
} from "@/lib/models/myOffers";
import { MeShell } from "@/components/me/MeShell";
import { OfferCard } from "@/components/me/myOffers/OfferCard";
import { OfferCardsList } from "@/components/me/myOffers/OfferCardsList";
import { EmptyOffers, OffersBoard } from "@/components/me/myOffers/OffersBoard";
import { RemembersBids } from "@/components/me/myOffers/RemembersBids";
import { SaysProjectGone } from "@/components/me/myOffers/SaysProjectGone";
import { OffersSkeleton } from "@/components/me/myOffers/OffersSkeleton";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { myOffers as myOwnOffers } from "../../../../../backend/core/src/application-read.ts";
import { BadCursorError } from "../../../../../backend/core/src/cursor.ts";

export const dynamic = "force-dynamic";

/** How many offers a page draws: D19's largest page, and the fifty Firebase's list reads. */
const SHOWN = 50;

const SIGN_IN = "/login?next=%2Fme%2Foffers";

type Params = { chip?: string | string[]; sort?: string | string[]; cursor?: string | string[]; gone?: string | string[] };

/**
 * «عروضي» (/me/offers), the signed-in contractor's own offers, as the app's my_offers_page.dart draws them: the chip and
 * the order the address asks for (`?chip=` `?sort=`), else the ones the contractor last asked for in this browser's
 * session (the app's UsersCubit keeps them while it runs: `MY_OFFERS_VIEW_COOKIE`), else «الكل» and «الأحدث»; a page at a
 * time (`?cursor=`). Sent back from «عرضي على هذا المشروع» on a project no longer shown (`?gone=1`), it says «لم يعد هذا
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
 * asked, from the cursor asked, fifty at most, each offer with its talk inline and, on the first page, every chip's
 * count — and the cards shaped as the app's API build reads its offers (offerCardFromMine), each city named from the
 * process's place catalogue. Read cost per page: the visitor (asVisitor's), the page of offers, their rounds in one query,
 * and the counts on a first page: four statements, one transaction; the catalogue once per server process.
 *
 * A cursor that is not this list's (another order's, another list's) or one past rows since removed starts the same
 * chip and order again from the first page. Nobody signed in goes to sign in.
 */
async function ApiOffers({ filter, sort, cursor }: { filter: OfferFilter; sort: OfferSort; cursor: string | null }) {
  const found = await asVisitor(async (tx) => {
    try {
      return await myOwnOffers(tx, { filter, sort, cursor, limit: SHOWN });
    } catch (error) {
      if (error instanceof BadCursorError) return null;
      throw error;
    }
  });
  if (!found) redirect(SIGN_IN);
  const page = found.value;
  if (!page || (cursor !== null && page.items.length === 0)) redirect(myOffersHref(filter, sort));
  const pl = places();
  const cards = await Promise.all(page.items.map(async (o) => {
    const cityId = o.request?.cityId ?? null;
    return offerCardFromMine(o, cityId === null ? null : (await pl.cardPlaceNames({ cityId, districtId: null })).city);
  }));
  // The server's chips agree with its filter; an offer under another is not drawn here (the app's `wanted.matches`).
  const shown = cards.filter((c) => matchesFilter(filter, c.standing));
  return (
    <>
      {/* «عروضك السابقة» in the quote sheet: what this page drew, priced and accepted, as the app weighs «عروضي»'s rows. */}
      <RemembersBids
        first={cursor === null}
        offers={shown.map((c) => ({ key: c.key, price: c.quote.price, approved: c.quote.status === "approved" }))}
      />
      <OffersBoard
        filter={filter}
        sort={sort}
        counts={offerCountsFrom(page.counts)}
        items={shown.map(cardItem)}
        more={page.nextCursor ? myOffersHref(filter, sort, page.nextCursor) : null}
      />
    </>
  );
}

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
