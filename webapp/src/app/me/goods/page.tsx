// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myListings } from "@/lib/data/listings";
import { ListingCard } from "@/components/ListingCard";
import { cardFromListing } from "@/lib/models/listingCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyListingActions } from "@/components/me/MyListingActions";

export const dynamic = "force-dynamic";

export default async function MyListingsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fgoods");

  // Every status, not only the live ones: this is the page where a seller
  // finds out that something is still in review or was refused, and why.
  const listings = await myListings(phone);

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
          {listings.map((l, i) => (
            <li key={l.id} className="flex flex-col gap-3">
              {/* ListingCard renders its own <li>, so it gets its own list
                  rather than nesting inside this one. */}
              <ul>
                <ListingCard listing={cardFromListing(l)} index={i} />
              </ul>
              <MyListingActions listing={l} />
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
