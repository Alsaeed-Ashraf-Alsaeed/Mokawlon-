// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { publicReader } from "@/lib/postgres/reader";
import { mySaved } from "@/lib/data/me";
import { getContractor } from "@/lib/data/contractors";
import { getProperty } from "@/lib/data/properties";
import { getListing, getListingByLegacySlug } from "@/lib/data/listings";
import { getRequestFor } from "@/lib/data/requests";
import { places } from "@/lib/data/placeCatalogue";
import { trades } from "@/lib/data/tradeCatalogue";
import { savedCardsFromPostgres, type SavedCards } from "@/lib/data/mySavedPostgres";
import { ListingCard } from "@/components/ListingCard";
import { cardFromListing } from "@/lib/models/listingCard";
import { RequestCard } from "@/components/RequestCard";
import { cardFromRequest } from "@/lib/models/requestCard";
import { PropertyCard } from "@/components/PropertyCard";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { ContractorCard } from "@/components/ContractorCard";
import { cardFromUser } from "@/lib/models/contractorCard";
import { MeShell } from "@/components/me/MeShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { NO_SAVED_CONTRACTORS, NO_SAVED_CONTRACTORS_HINT, SAVED_TAB, SAVED_TITLE } from "@/lib/models/savedList";
import { GuestSavedHandover } from "@/components/me/GuestSavedHandover";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { blockedAccounts, savedIds } from "../../../../../backend/core/src/social.ts";
import { readMe } from "../../../../../backend/core/src/me.ts";

export const dynamic = "force-dynamic";

/**
 * A section's list (worker V12, 19 Nov 2026). Below sm a section of more than one card is one row that scrolls
 * sideways card by card (globals.css `.snap-row`, as the home's strips), so nine saved things are four rows rather than
 * nine cards stacked (390: 4,823 -> 3,241px); a lone card keeps the row's whole width. From sm the two-column
 * grid it always was. No `grid-cols-1`: as a utility it would win over the row. `wide` is a card that needs its name
 * column (a contractor, a project), as the home gives its contractors.
 */
function Row({ count, wide = false, children }: { count: number; wide?: boolean; children: React.ReactNode }) {
  return (
    <ul
      className={`${count > 1 ? "snap-row " : ""}mt-5 grid gap-6 max-sm:gap-4 sm:grid-cols-2`}
      style={wide ? ({ "--snap-item": "88%" } as React.CSSProperties) : undefined}
    >
      {children}
    </ul>
  );
}

/**
 * The saved cards, and whether the reader is a customer: true or false from their own account where the build can say,
 * null where it cannot (Firebase's document carries no account type a page reads), as the rail takes it (`MeShell`).
 */
interface Saved {
  cards: SavedCards;
  customer: boolean | null;
}

/** The four lists from Firebase, as cards; null for nobody signed in. */
async function firebaseSaved(): Promise<Saved | null> {
  const phone = await currentPhone();
  if (!phone) return null;

  const saved = await mySaved(phone);

  // `saved` is keyed by the contractor's phone, so the shortlist is a list of
  // ids and the profiles have to be fetched. Capped at 30: this is a shortlist,
  // and a page that fans out to hundreds of document reads is a page that
  // should have been paginated.
  const workers = (
    await Promise.all(saved.contractors.slice(0, 30).map((p) => getContractor(p)))
  ).filter((w): w is NonNullable<typeof w> => Boolean(w));

  // Property ids ARE addressable on their own (top-level collection), so the
  // shortlist fetches and renders full cards — capped like the contractors.
  const properties = (
    await Promise.all(saved.properties.slice(0, 12).map((id) => getProperty(id)))
  ).filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Two id shapes, because the marketplace moved collections underneath this
  // shortlist. A migrated entry is a bare `/listings` id; one saved before the
  // migration ran — or by an app build that has not been updated — is still
  // 'ownerPhone|date', and resolves through `legacySlug`, which stores the
  // same pair in the URL's own separator.
  //
  // Both are read one document at a time. `mySaved` bounds the id list before
  // this ever runs, and the cap here bounds it again.
  const goods = (
    await Promise.all(
      saved.goods.slice(0, 12).map((id) => {
        const cut = id.indexOf("|");
        if (cut <= 0) return getListing(id);
        return getListingByLegacySlug(
          `${id.slice(0, cut)}__${id.slice(cut + 1)}`,
        );
      }),
    )
  ).filter((g): g is NonNullable<typeof g> => Boolean(g));

  // Listings and projects are keyed by 'ownerPhone|date' — the owner's phone is
  // half the id precisely so it stays addressable, which is what lets these
  // render as real cards. They used to be counts linking at the whole board,
  // because the lookups did not exist.
  const requests = (
    await Promise.all(
      saved.requests.slice(0, 12).map((id) => {
        const cut = id.indexOf("|");
        if (cut <= 0) return null;
        return getRequestFor(id.slice(0, cut), id.slice(cut + 1));
      }),
    )
  ).filter((r): r is NonNullable<typeof r> => Boolean(r));

  return {
    cards: {
      contractors: workers.map(cardFromUser),
      properties: properties.map(cardFromProperty),
      listings: goods.map(cardFromListing),
      requests: requests.map(cardFromRequest),
    },
    customer: null,
  };
}

/**
 * The same on the new backend (W-2w): the visitor's saved ids and whom they blocked, read in one transaction as the
 * visitor (core's savedIds, the API's L1, and blockedAccounts, M1); the cards with the public reader
 * (`mySavedPostgres.ts`). Null for nobody signed in.
 *
 * A customer's saved projects are not read at all: the app's customer has no «الطلبات المحفوظة» row (profile_page.dart:
 * it is behind `seesProjectsBoard`, a guest's and a contractor's, never a customer's; the owner, 12 Nov 2026: «projects
 * listing should not appear to the normal user»), so «المشاريع» is no section of theirs. Who they are is their own
 * account (core's readMe, B1), asked first in the same transaction, and handed to the rail, which then reads no account
 * of its own: the same statements in one transaction fewer.
 */
async function apiSaved(): Promise<Saved | null> {
  const found = await asVisitor(async (tx) => {
    const customer = (await readMe(tx))?.role === "customer";
    return {
      customer,
      ids: {
        contractor: await savedIds(tx, "contractor"),
        request: customer ? [] : await savedIds(tx, "request"),
        property: await savedIds(tx, "property"),
        listing: await savedIds(tx, "listing"),
        blocked: (await blockedAccounts(tx)).map((b) => b.id),
      },
    };
  });
  if (!found) return null;
  return {
    cards: await savedCardsFromPostgres(await publicReader(), places(), trades(), found.value.ids),
    customer: found.value.customer,
  };
}

export default async function SavedPage() {
  const found = signInFrom(process.env) === "api" ? await apiSaved() : await firebaseSaved();
  if (!found) redirect("/login?next=%2Fme%2Fsaved");
  const saved = found.cards;

  const nothing =
    saved.contractors.length === 0 &&
    saved.properties.length === 0 &&
    saved.listings.length === 0 &&
    saved.requests.length === 0;

  return (
    <MeShell title={SAVED_TITLE} wasCustomer={found.customer}>
      {/* What this browser saved as a guest joins the account first, once (the app's store at sign-in). */}
      {signInFrom(process.env) === "api" && <GuestSavedHandover />}
      {nothing ? (
        // Nothing saved in any list: the app's first tab is the contractors', so its empty state is what an empty list says.
        <EmptyState
          icon={
            <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20.3 4.6 13a4.7 4.7 0 0 1 6.6-6.6l.8.8.8-.8A4.7 4.7 0 0 1 19.4 13z" />
            </svg>
          }
          title={NO_SAVED_CONTRACTORS}
          hint={NO_SAVED_CONTRACTORS_HINT}
          action={
            <Link href="/contractors" className="btn btn-primary">
              تصفح المقاولين
            </Link>
          }
        />
      ) : (
        <>
          {saved.contractors.length > 0 && (
            <section>
              <h2 className="text-h3 font-bold">{SAVED_TAB.contractors}</h2>
              <Row count={saved.contractors.length} wide>
                {saved.contractors.map((card, i) => (
                  <ContractorCard key={card.href} worker={card} index={i} dropWhenUnsaved />
                ))}
              </Row>
            </section>
          )}

          {saved.properties.length > 0 && (
            <section className="mt-12">
              <h2 className="text-h3 font-bold">{SAVED_TAB.properties}</h2>
              <Row count={saved.properties.length}>
                {saved.properties.map((card, i) => (
                  <PropertyCard key={card.href} property={card} index={i} />
                ))}
              </Row>
            </section>
          )}

          {saved.listings.length > 0 && (
            <section className="mt-12">
              <h2 className="text-h3 font-bold">{SAVED_TAB.listings}</h2>
              <Row count={saved.listings.length}>
                {saved.listings.map((card, i) => (
                  <ListingCard key={card.href} listing={card} index={i} />
                ))}
              </Row>
            </section>
          )}

          {saved.requests.length > 0 && (
            <section className="mt-12">
              <h2 className="text-h3 font-bold">المشاريع</h2>
              <Row count={saved.requests.length} wide>
                {saved.requests.map((card, i) => (
                  <RequestCard key={card.href} request={card} index={i} />
                ))}
              </Row>
            </section>
          )}
        </>
      )}
      {/* Every list read again, quietly, when the page is shown again (the app's SavedPage and its tabs,
          SavedRequestsPage and SavedContractorsPage, are each ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
    </MeShell>
  );
}
