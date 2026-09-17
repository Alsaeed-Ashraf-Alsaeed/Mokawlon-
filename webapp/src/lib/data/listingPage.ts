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
 */
import { isModerator } from "@/lib/auth/moderators";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { isLive, type Listing } from "@/lib/models/listing";
import { detailFromListing } from "@/lib/models/listingDetail";
import { places } from "./placeCatalogue";
import { getListing, getListingByLegacySlug } from "./listings";
import { listingPageFromPostgres, postgresHoldsListingAddress, type ListingPageResult } from "./listingPagePostgres";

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
    return moved ? { kind: "redirect", to: `/marketplace/${encodeURIComponent(moved.id)}` } : { kind: "missing" };
  }
  const l = await getListing(segment);
  if (l && isLive(l)) return { kind: "page", view: detailFromListing(l) };
  return hiddenFromFirestore(l, viewer);
}
