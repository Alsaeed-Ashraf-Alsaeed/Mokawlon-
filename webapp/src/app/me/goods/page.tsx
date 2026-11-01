// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myListings } from "@/lib/data/listings";
import { myListings as myListingsOnTheNewBackend } from "../../../../../backend/core/src/listing-write.ts";
import { isLive, listingFromJson, sellerStatusOf, type Listing } from "@/lib/models/listing";
import type { MyListingRow } from "@/components/me/myListingEngine";
import { ListingCard } from "@/components/ListingCard";
import { cardFromListing } from "@/lib/models/listingCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyListingActions } from "@/components/me/MyListingActions";

export const dynamic = "force-dynamic";

/** One of the seller's listings, from whichever sign-in this build runs: the listing and where its card links. */
interface Mine {
  listing: Listing;
  href: string;
}

async function firebaseMine(): Promise<Mine[] | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  // Every status, not only the live ones: this is the page where a seller
  // finds out that something is still in review or was refused, and why.
  return (await myListings(phone)).map((l) => ({ listing: l, href: cardFromListing(l).href }));
}

/**
 * The same on the new backend (W-2g): the seller's listings in every status, newest first, read as the signed-in
 * visitor (core's myListings, the API's GET /me/listings), each read into the site's own model as the app's API build
 * reads it (categoryKey as the category; a price of none as 0, the cover the first photo). A card the board shows links
 * by the listing's slug, its public address; any other by its id, which the page answers to its seller alone with the
 * listing and why the board does not show it (listingPage.ts, PILL-SIBLINGS b) — the slug of a listing off the board
 * names nothing anyone may see. The board also asks `owner_visible`, which the site's model does not hold, so it is
 * asked here.
 */
async function apiMine(): Promise<Mine[] | null> {
  const found = await asVisitor((tx) => myListingsOnTheNewBackend(tx, 50));
  if (!found) return null;
  return found.value.map((m) => {
    const listing = listingFromJson({
      title: m.title, category: m.categoryKey, offerType: m.offerType, offerGroup: m.offerGroup, price: m.price ?? 0,
      priceText: m.priceText, status: m.status, dealStatus: m.dealStatus, reviewNote: m.reviewNote, isActive: m.isActive,
      images: m.coverImage ? [m.coverImage] : [], date: m.postedAt, expiresAt: m.expiresAt ?? "",
    }, m.id);
    const onTheBoard = m.ownerVisible && isLive(listing);
    return { listing, href: `/marketplace/${encodeURIComponent(onTheBoard ? m.slug : m.id)}` };
  });
}

/** What the seller's controls are handed of a listing. */
const rowOf = (l: Listing): MyListingRow => ({
  id: l.id, status: l.status, isActive: l.isActive, dealStatus: l.dealStatus, reviewNote: l.reviewNote,
  sellerStatus: sellerStatusOf(l),
});

export default async function MyListingsPage() {
  const mine = signInFrom(process.env) === "api" ? await apiMine() : await firebaseMine();
  if (!mine) redirect("/login?next=%2Fme%2Fgoods");
  const listings = mine.map((m) => m.listing);

  return (
    <MeShell
      title="عروضي في السوق"
      lede="ما تعرضه من مواد ومعدات، وحالة مراجعة كل عرض."
      action={
        <Link href="/me/goods/new" className="btn btn-primary px-5 py-2.5 text-sm">
          عرض جديد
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
          {mine.map(({ listing: l, href }, i) => (
            <li key={l.id} className="flex flex-col gap-3">
              {/* ListingCard renders its own <li>, so it gets its own list
                  rather than nesting inside this one. */}
              <ul>
                <ListingCard listing={{ ...cardFromListing(l), href }} index={i} />
              </ul>
              <MyListingActions listing={rowOf(l)} />
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
