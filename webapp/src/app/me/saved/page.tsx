import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { mySaved } from "@/lib/data/me";
import { getContractor } from "@/lib/data/contractors";
import { getProperty } from "@/lib/data/properties";
import { PropertyCard } from "@/components/PropertyCard";
import { ContractorCard } from "@/components/ContractorCard";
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

  const nothing =
    workers.length === 0 &&
    properties.length === 0 &&
    saved.goods.length === 0 &&
    saved.requests.length === 0;

  return (
    <MeShell title="المحفوظات">
      {nothing ? (
        <Empty
          text="لم تحفظ أي شيء بعد"
          cta={
            <Link href="/contractors" className="text-accent">
              تصفح المقاولين
            </Link>
          }
        />
      ) : (
        <>
          {workers.length > 0 && (
            <section className="mt-6">
              <h2 className="text-lg font-bold">المقاولون</h2>
              <ul className="mt-3 flex flex-col gap-3">
                {workers.map((w, i) => (
                  <ContractorCard key={w.phone} worker={w} index={i} />
                ))}
              </ul>
            </section>
          )}

          {properties.length > 0 && (
            <section className="mt-6">
              <h2 className="text-lg font-bold">العقارات</h2>
              <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {properties.map((p, i) => (
                  <PropertyCard key={p.id} property={p} index={i} />
                ))}
              </ul>
            </section>
          )}

          {/* Listings and projects are keyed by 'ownerPhone|date', so their ids
              are not addressable on their own the way a contractor's phone is.
              Counts until those lookups are built, rather than dead links. */}
          {(saved.goods.length > 0 || saved.requests.length > 0) && (
            <section className="mt-8 flex flex-wrap gap-3">
              {saved.goods.length > 0 && (
                <Link href="/marketplace" className="card px-4 py-3 text-sm">
                  <span className="font-semibold tabular-nums text-accent">
                    {saved.goods.length}
                  </span>{" "}
                  إعلان محفوظ
                </Link>
              )}
              {saved.requests.length > 0 && (
                <Link href="/requests" className="card px-4 py-3 text-sm">
                  <span className="font-semibold tabular-nums text-accent">
                    {saved.requests.length}
                  </span>{" "}
                  مشروع محفوظ
                </Link>
              )}
            </section>
          )}
        </>
      )}
    </MeShell>
  );
}
