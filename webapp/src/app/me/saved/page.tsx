// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { mySaved } from "@/lib/data/me";
import { getContractor } from "@/lib/data/contractors";
import { getProperty } from "@/lib/data/properties";
import { getListing, getListingByLegacySlug } from "@/lib/data/listings";
import { getRequestFor } from "@/lib/data/requests";
import { ListingCard } from "@/components/ListingCard";
import { cardFromListing } from "@/lib/models/listingCard";
import { RequestCard } from "@/components/RequestCard";
import { cardFromRequest } from "@/lib/models/requestCard";
import { PropertyCard } from "@/components/PropertyCard";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { ContractorCard } from "@/components/ContractorCard";
import { cardFromUser } from "@/lib/models/contractorCard";
import { MeShell, Empty } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function SavedPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fsaved");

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

  const requests = (
    await Promise.all(
      saved.requests.slice(0, 12).map((id) => {
        const cut = id.indexOf("|");
        if (cut <= 0) return null;
        return getRequestFor(id.slice(0, cut), id.slice(cut + 1));
      }),
    )
  ).filter((r): r is NonNullable<typeof r> => Boolean(r));

  const nothing =
    workers.length === 0 &&
    properties.length === 0 &&
    goods.length === 0 &&
    requests.length === 0;

  return (
    <MeShell title="المحفوظات">
      {nothing ? (
        <Empty
          text="لم تحفظ أي شيء بعد"
          cta={
            <Link href="/contractors" className="btn btn-primary">
              تصفح المقاولين
            </Link>
          }
        />
      ) : (
        <>
          {workers.length > 0 && (
            <section>
              <h2 className="text-h3 font-bold">المقاولون</h2>
              <ul className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
                {workers.map((w, i) => (
                  <ContractorCard key={w.phone} worker={cardFromUser(w)} index={i} />
                ))}
              </ul>
            </section>
          )}

          {properties.length > 0 && (
            <section className="mt-12">
              <h2 className="text-h3 font-bold">العقارات</h2>
              <ul className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
                {properties.map(cardFromProperty).map((card, i) => (
                  <PropertyCard key={card.href} property={card} index={i} />
                ))}
              </ul>
            </section>
          )}

          {/* Listings and projects are keyed by 'ownerPhone|date' — the owner's
              phone is half the id precisely so it stays addressable, which is
              what lets these render as real cards. They used to be counts
              linking at the whole board, because the lookups did not exist. */}
          {goods.length > 0 && (
            <section className="mt-12">
              <h2 className="text-h3 font-bold">إعلانات السوق</h2>
              <ul className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
                {goods.map((g, i) => (
                  <ListingCard key={g.id} listing={cardFromListing(g)} index={i} />
                ))}
              </ul>
            </section>
          )}

          {requests.length > 0 && (
            <section className="mt-12">
              <h2 className="text-h3 font-bold">المشاريع</h2>
              <ul className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
                {requests.map((r, i) => (
                  <RequestCard key={`${r.customerPhone}:${r.date}`} request={cardFromRequest(r)} index={i} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </MeShell>
  );
}
