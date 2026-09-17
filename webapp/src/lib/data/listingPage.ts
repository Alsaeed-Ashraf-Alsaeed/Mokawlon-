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
 * moderator, and only when Firestore too says it is not live. A listing live on Firestore
 * but absent from Postgres is missing, never a Firestore page served to the public in
 * postgres mode. The viewer is resolved from the session, never from the URL, and only
 * when it is needed.
 */
import { isModerator } from "@/lib/auth/moderators";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { isLive, type Listing } from "@/lib/models/listing";
import { detailFromListing } from "@/lib/models/listingDetail";
import { places } from "./placeCatalogue";
import { getListing, getListingByLegacySlug } from "./listings";
import { listingPageFromPostgres, type ListingPageResult } from "./listingPagePostgres";

export type { ListingPageResult };

type Viewer = () => Promise<string | null>;

/** The seller's or a moderator's view of a listing the public cannot see; missing for anyone else. */
async function hiddenFromFirestore(l: Listing | null, viewer: Viewer): Promise<ListingPageResult> {
  if (!l || isLive(l)) return { kind: "missing" };
  const phone = await viewer();
  const maySee = !!phone && (phone === l.ownerPhone || isModerator(phone));
  return maySee ? { kind: "page", view: detailFromListing(l) } : { kind: "missing" };
}

export async function loadListingPage(segment: string, viewer: Viewer): Promise<ListingPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    const found = await listingPageFromPostgres(await publicReader(), places(), segment);
    if (found.kind !== "missing") return found;
    return segment.includes("__") ? found : hiddenFromFirestore(await getListing(segment), viewer);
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
