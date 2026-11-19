// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myListings } from "@/lib/data/listings";
import { BadCursorError, myListings as myListingsOnTheNewBackend } from "../../../../../backend/core/src/listing-write.ts";
import { isLive, listingFromJson, priceLabel, sellerStatusOf, type Listing } from "@/lib/models/listing";
import type { MyListingRow } from "@/components/me/myListingEngine";
import { ListingCard } from "@/components/ListingCard";
import { cardFromListing } from "@/lib/models/listingCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyListingActions } from "@/components/me/MyListingActions";
import { TakenDownCard } from "@/components/me/TakenDownCard";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

export const dynamic = "force-dynamic";

/** One of the seller's listings, from whichever sign-in this build runs: the listing and where its card links. */
interface Mine {
  listing: Listing;
  href: string;
  /** TAKEDOWN-RO (0384), the new backend's alone: a report's takedown hid it — drawn read-only, with no link and no action. */
  takenDown: boolean;
}

/** How many listings a page draws: H9's largest page. */
const SHOWN = 50;

/** A page of the seller's listings, and the cursor for the next; null after the last, and always on Firebase. */
type Listed = { mine: Mine[]; next: string | null };

async function firebaseMine(): Promise<Listed | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  // Every status, not only the live ones: this is the page where a seller
  // finds out that something is still in review or was refused, and why.
  return { mine: (await myListings(phone)).map((l) => ({ listing: l, href: cardFromListing(l).href, takenDown: false })), next: null };
}

/**
 * The same on the new backend (W-2g): the seller's listings in every status, newest first, read as the signed-in
 * visitor (core's myListings, the API's GET /me/listings), each read into the site's own model as the app's API build
 * reads it (categoryKey as the category; a price of none as 0, the cover the first photo, the view count H8's). A card the board shows links
 * by the listing's slug, its public address; any other by its id, which the page answers to its seller alone with the
 * listing and why the board does not show it (listingPage.ts, PILL-SIBLINGS b) — the slug of a listing off the board
 * names nothing anyone may see. The board also asks `owner_visible`, which the site's model does not hold, so it is
 * asked here. Fifty to a page, and the next page by H9's cursor (`?cursor=`, MINE-CURSOR). Null for nobody signed in.
 */
async function apiMine(cursor: string | null): Promise<Listed | "again" | null> {
  const found = await asVisitor(async (tx) => {
    try {
      return await myListingsOnTheNewBackend(tx, { cursor, limit: SHOWN });
    } catch (error) {
      if (error instanceof BadCursorError) return null;
      throw error;
    }
  });
  if (!found) return null;
  // A cursor that is not the list's, or one past rows since removed, starts again from the first page.
  if (!found.value || (cursor !== null && found.value.items.length === 0)) return "again";
  const mine = found.value.items.map((m) => {
    const listing = listingFromJson({
      title: m.title, category: m.categoryKey, offerType: m.offerType, offerGroup: m.offerGroup, price: m.price ?? 0,
      priceText: m.priceText, status: m.status, dealStatus: m.dealStatus, reviewNote: m.reviewNote, isActive: m.isActive,
      images: m.coverImage ? [m.coverImage] : [], date: m.postedAt, expiresAt: m.expiresAt ?? "", views: m.views,
    }, m.id);
    const onTheBoard = m.ownerVisible && isLive(listing);
    return { listing, href: `/marketplace/${encodeURIComponent(onTheBoard ? m.slug : m.id)}`, takenDown: m.takenDown };
  });
  return { mine, next: found.value.nextCursor };
}

/** What the seller's controls are handed of a listing. */
const rowOf = (l: Listing): MyListingRow => ({
  id: l.id, status: l.status, isActive: l.isActive, dealStatus: l.dealStatus, reviewNote: l.reviewNote,
  sellerStatus: sellerStatusOf(l),
});

export default async function MyListingsPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const raw = (await searchParams).cursor;
  const cursor = typeof raw === "string" && raw !== "" ? raw : null;
  const listed = signInFrom(process.env) === "api" ? await apiMine(cursor) : await firebaseMine();
  if (!listed) redirect("/login?next=%2Fme%2Fgoods");
  if (listed === "again") redirect("/me/goods");
  const { mine, next } = listed;
  const listings = mine.map((m) => m.listing);

  return (
    <MeShell
      title="عروضي في السوق"
      lede="ما تعرضه من مواد ومعدات، وحالة مراجعة كل عرض."
      action={
        // The app's words for the same button on the same list (my_listings_page.dart's «إضافة عرض»).
        <Link href="/me/goods/new" className="btn btn-primary px-5 py-2.5 text-sm">
          إضافة عرض
        </Link>
      }
    >
      {listings.length === 0 ? (
        <Empty
          text="لم تنشر أي عرض بعد"
          cta={
            <Link href="/me/goods/new" className="btn btn-primary">
              انشر أول عرض
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {mine.map(({ listing: l, href, takenDown }, i) => takenDown ? (
            <li key={l.id} className="flex flex-col gap-3">
              <ul>
                <TakenDownCard title={l.title} image={l.images[0] ?? null} line={priceLabel(l)} index={i} />
              </ul>
            </li>
          ) : (
            <li key={l.id} className="flex flex-col gap-3">
              {/* ListingCard renders its own <li>, so it gets its own list
                  rather than nesting inside this one. */}
              <ul>
                <ListingCard listing={{ ...cardFromListing(l), href }} index={i} />
              </ul>
              <MyListingActions listing={rowOf(l)} />
              {/* How many have seen it (H8's counter on the new backend, VIEW-COUNTS), drawn above none as the app's «عروضي» draws it. */}
              {l.views > 0 && (
                <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-card-edge bg-ground px-2.5 py-1 text-xs text-ink-faint tabular-nums">
                  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
                  {l.views} مشاهدة
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {next && (
        <div className="mt-6 text-center">
          <Link href={`/me/goods?cursor=${encodeURIComponent(next)}`} className="btn btn-quiet px-5 py-2 text-sm">
            عروض أقدم
          </Link>
        </div>
      )}
      {/* The list read again, quietly, when the page is shown again (the app's MyListingsPage is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
    </MeShell>
  );
}
