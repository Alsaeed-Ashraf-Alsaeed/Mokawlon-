// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What the two saved pages read: «المفضلة» (`/me/saved`: the contractors, the property adverts and the marketplace listings, the app's
 * three tabs) and «الطلبات المحفوظة» (`/me/saved-requests`: the projects a contractor bookmarked, the app's own page). The app keeps
 * them apart, so each page asks for its own lists alone (`SavedWant`): «المفضلة» reads no project id, and the projects' page reads
 * nothing else. Moved out of the page file, which may export nothing but its page, so both pages share one reader.
 */
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { publicReader } from "@/lib/postgres/reader";
import { mySaved } from "@/lib/data/me";
import { getContractor } from "@/lib/data/contractors";
import { getProperty } from "@/lib/data/properties";
import { getListing, getListingByLegacySlug } from "@/lib/data/listings";
import { getRequestFor } from "@/lib/data/requests";
import { places } from "@/lib/data/placeCatalogue";
import { trades } from "@/lib/data/tradeCatalogue";
import { savedCardsFromPostgres, type SavedCards } from "@/lib/data/mySavedPostgres";
import { cardFromListing } from "@/lib/models/listingCard";
import { cardFromRequest } from "@/lib/models/requestCard";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { cardFromUser } from "@/lib/models/contractorCard";
import { signInFrom } from "@/lib/auth/signInMode";
import { blockedAccounts, savedIds } from "../../../../backend/core/src/social.ts";
import { readMe } from "../../../../backend/core/src/me.ts";

/** Which of the app's saved pages is being drawn: «المفضلة»'s three lists, or «الطلبات المحفوظة»'s projects. */
export interface SavedWant {
  lists: boolean;
  requests: boolean;
}

/**
 * The saved cards, and whether the reader is a customer: true or false from their own account where the build can say,
 * null where it cannot (Firebase's document carries no account type a page reads), as the rail takes it (`MeShell`).
 */
export interface Saved {
  cards: SavedCards;
  customer: boolean | null;
}

/** The lists from Firebase, as cards; null for nobody signed in. */
async function firebaseSaved(want: SavedWant): Promise<Saved | null> {
  const phone = await currentPhone();
  if (!phone) return null;

  const saved = await mySaved(phone);

  // `saved` is keyed by the contractor's phone, so the shortlist is a list of
  // ids and the profiles have to be fetched. Capped at 30: this is a shortlist,
  // and a page that fans out to hundreds of document reads is a page that
  // should have been paginated.
  const workers = want.lists ? (
    await Promise.all(saved.contractors.slice(0, 30).map((p) => getContractor(p)))
  ).filter((w): w is NonNullable<typeof w> => Boolean(w)) : [];

  // Property ids ARE addressable on their own (top-level collection), so the
  // shortlist fetches and renders full cards — capped like the contractors.
  const properties = want.lists ? (
    await Promise.all(saved.properties.slice(0, 12).map((id) => getProperty(id)))
  ).filter((x): x is NonNullable<typeof x> => Boolean(x)) : [];

  // Two id shapes, because the marketplace moved collections underneath this
  // shortlist. A migrated entry is a bare `/listings` id; one saved before the
  // migration ran — or by an app build that has not been updated — is still
  // 'ownerPhone|date', and resolves through `legacySlug`, which stores the
  // same pair in the URL's own separator.
  //
  // Both are read one document at a time. `mySaved` bounds the id list before
  // this ever runs, and the cap here bounds it again.
  const goods = want.lists ? (
    await Promise.all(
      saved.goods.slice(0, 12).map((id) => {
        const cut = id.indexOf("|");
        if (cut <= 0) return getListing(id);
        return getListingByLegacySlug(
          `${id.slice(0, cut)}__${id.slice(cut + 1)}`,
        );
      }),
    )
  ).filter((g): g is NonNullable<typeof g> => Boolean(g)) : [];

  // Listings and projects are keyed by 'ownerPhone|date' — the owner's phone is
  // half the id precisely so it stays addressable, which is what lets these
  // render as real cards. They used to be counts linking at the whole board,
  // because the lookups did not exist.
  const requests = want.requests ? (
    await Promise.all(
      saved.requests.slice(0, 12).map((id) => {
        const cut = id.indexOf("|");
        if (cut <= 0) return null;
        return getRequestFor(id.slice(0, cut), id.slice(cut + 1));
      }),
    )
  ).filter((r): r is NonNullable<typeof r> => Boolean(r)) : [];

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
 * listing should not appear to the normal user»), so a customer has no such page to draw. Who they are is their own
 * account (core's readMe, B1), asked first in the same transaction, and handed to the rail, which then reads no account
 * of its own: the same statements in one transaction fewer.
 */
async function apiSaved(want: SavedWant): Promise<Saved | null> {
  const found = await asVisitor(async (tx) => {
    const customer = (await readMe(tx))?.role === "customer";
    return {
      customer,
      ids: {
        contractor: want.lists ? await savedIds(tx, "contractor") : [],
        request: want.requests && !customer ? await savedIds(tx, "request") : [],
        property: want.lists ? await savedIds(tx, "property") : [],
        listing: want.lists ? await savedIds(tx, "listing") : [],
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

/** The saved cards of the page asked for, from whichever sign-in this build runs; null for nobody signed in. */
export async function loadSaved(want: SavedWant): Promise<Saved | null> {
  return signInFrom(process.env) === "api" ? apiSaved(want) : firebaseSaved(want);
}
