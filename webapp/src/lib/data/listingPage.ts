// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A marketplace listing's page, from whichever database public pages read (6b). The page
 * holds a `ListingDetailView` and nothing else. The Postgres half is
 * `listingPagePostgres.ts`.
 *
 * ## A listing the public cannot see, shown to its seller or a moderator
 *
 * The page has always shown a pending, refused, paused, sold or expired listing to the two
 * people who need it — its seller, following «عروضي», and a moderator, following the review
 * queue — with a banner saying why. Such a listing is not in `listings_live`, and until the
 * write flip its CURRENT state is Firestore's: the seller edits it there and the review
 * decision is written there. So in postgres mode, when Postgres has no live listing at the
 * address, the page still asks Firestore — and shows what it finds ONLY to that seller or a
 * moderator, and only when Firestore too says it is not live. The viewer is resolved from
 * the session, never from the URL, and only when it is needed.
 *
 * ## Live on Firestore, not live on Postgres: two cases (`mokawlon-47`, 6b audit)
 *
 * Until the write flip, sellers publish and moderators approve on Firestore, so postgres
 * mode lags by whatever the last load missed. For the public that is missing, always —
 * never a Firestore page served to the public in postgres mode. For the seller and a
 * moderator it depends on WHY Postgres does not show it:
 *
 *  - Postgres holds NO ROW at the address (`postgresHoldsListingAddress`: no legacy address,
 *    so no load ever brought it) — approved on Firestore since. The seller following
 *    «عروضي» and the moderator following the queue see the Firestore page, marked
 *    `notMoved`: not yet on the board the public reads.
 *  - Postgres HOLDS A ROW and hides it — for its own reasons (a suspended or deleted seller,
 *    `owner_visible`), which Firestore does not know. Missing for everyone, the seller too.
 *    A row loaded while pending and approved on Firestore since lands here as well; that is
 *    the load's staleness, and the next load fixes it.
 *
 * ## On the new backend's sign-in, the write flip (PILL-SIBLINGS b)
 *
 * There the seller writes on Postgres, and Firestore knows neither the listing nor the
 * visitor: asked for one it holds hidden, the Firebase sign-in refuses the call
 * (`currentPhone`, "this page is not wired to it yet"). So when the board declines the
 * address, the page asks only the new backend, as the signed-in visitor: their own listing by
 * its id (core's myListing, the API's GET /me/listings/:id), whatever its state — a suspended
 * seller's included, which they already read in «عروضي». «عروضي» links such a listing by its
 * id for that reason. Anybody else's, an address that is not an id, or nobody signed in, is
 * missing: the same 404 as an address no listing ever had. Firestore is not asked. A
 * moderator's view of a hidden listing waits for the review screens' move to the API (core's
 * listingQueue, 0327).
 */
import { isModerator } from "@/lib/auth/moderators";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { isLive, type Listing } from "@/lib/models/listing";
import { detailFromListing } from "@/lib/models/listingDetail";
import { places } from "./placeCatalogue";
import { getListing, getListingByLegacySlug } from "./listings";
import { listingPageFromPostgres, postgresHoldsListingAddress, type ListingPageResult } from "./listingPagePostgres";
import { ownListingDetail } from "./myListingDetail";
import { myListing } from "../../../../backend/core/src/listing-write.ts";
import { placeCatalogue, placeNamesOf } from "../../../../backend/core/src/places.ts";
import { UUID_PATTERN } from "../../../../backend/core/src/ids.ts";

/** A listing's id as the API takes one: anything else names no listing, and bound unchecked Postgres would refuse it. */
const AN_ID = new RegExp(UUID_PATTERN);

/** The signed-in visitor's own listing at this id, as its page; missing for anything else. */
async function ownListingPage(segment: string): Promise<ListingPageResult> {
  if (!AN_ID.test(segment)) return { kind: "missing" };
  const found = await asVisitor(async (tx) => {
    const mine = await myListing(tx, segment);
    return mine && ownListingDetail(mine, placeNamesOf(await placeCatalogue(tx), mine));
  });
  return found?.value ? { kind: "page", view: found.value } : { kind: "missing" };
}

export type { ListingPageResult };

type Viewer = () => Promise<string | null>;

const maySee = async (l: Listing, viewer: Viewer): Promise<boolean> => {
  const phone = await viewer();
  return !!phone && (phone === l.ownerPhone || isModerator(phone));
};

/** The seller's or a moderator's view of a listing the public cannot see; missing for anyone else. */
async function hiddenFromFirestore(l: Listing | null, viewer: Viewer): Promise<ListingPageResult> {
  if (!l || isLive(l)) return { kind: "missing" };
  return (await maySee(l, viewer)) ? { kind: "page", view: detailFromListing(l) } : { kind: "missing" };
}

export async function loadListingPage(segment: string, viewer: Viewer): Promise<ListingPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    const found = await listingPageFromPostgres(await publicReader(), places(), segment);
    if (found.kind !== "missing" || segment.includes("__")) return found;
    if (signInFrom(process.env) === "api") return ownListingPage(segment);
    const l = await getListing(segment);
    if (!l || !isLive(l)) return hiddenFromFirestore(l, viewer);
    // Live on Firestore, not on Postgres: see the header.
    if (!(await maySee(l, viewer))) return found;
    if (await postgresHoldsListingAddress(await publicReader(), segment)) return found;
    return { kind: "page", view: { ...detailFromListing(l), hidden: { status: "notMoved", reviewNote: "" } } };
  }
  // The old marketplace put the seller's phone and the posting date in the URL. The proxy
  // answers most of them with a 308 first; this is the page's own fallback.
  if (segment.includes("__")) {
    const moved = await getListingByLegacySlug(segment);
    return moved ? { kind: "redirect", to: `/marketplace/${encodeURIComponent(moved.id)}`, permanent: true } : { kind: "missing" };
  }
  const l = await getListing(segment);
  if (l && isLive(l)) return { kind: "page", view: detailFromListing(l) };
  return hiddenFromFirestore(l, viewer);
}
