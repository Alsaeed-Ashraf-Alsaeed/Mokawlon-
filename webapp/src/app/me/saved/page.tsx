// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { loadSaved } from "@/lib/data/mySavedPage";
import { signInFrom } from "@/lib/auth/signInMode";
import { ListingCard } from "@/components/ListingCard";
import { PropertyCard } from "@/components/PropertyCard";
import { ContractorCard } from "@/components/ContractorCard";
import { MeShell } from "@/components/me/MeShell";
import { SavedRow } from "@/components/me/SavedRow";
import { EmptyState } from "@/components/layout/EmptyState";
import { NO_SAVED_CONTRACTORS, NO_SAVED_CONTRACTORS_HINT, SAVED_TAB, SAVED_TITLE } from "@/lib/models/savedList";
import { GuestSavedHandover } from "@/components/me/GuestSavedHandover";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

export const dynamic = "force-dynamic";

/**
 * «المفضلة»: the contractors, the property adverts and the marketplace listings the visitor saved, the app's three tabs
 * (saved_page.dart). The projects a contractor bookmarked are «الطلبات المحفوظة», the app's own page and its own row on «حسابي»
 * (`/me/saved-requests`), as the app keeps them apart.
 */
export default async function SavedPage() {
  // The app's three tabs: the projects are «الطلبات المحفوظة», a page of their own (`/me/saved-requests`), read there and not here.
  const found = await loadSaved({ lists: true, requests: false });
  if (!found) redirect("/login?next=%2Fme%2Fsaved");
  const saved = found.cards;

  const nothing = saved.contractors.length === 0 && saved.properties.length === 0 && saved.listings.length === 0;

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
              <SavedRow count={saved.contractors.length} wide>
                {saved.contractors.map((card, i) => (
                  <ContractorCard key={card.href} worker={card} index={i} dropWhenUnsaved />
                ))}
              </SavedRow>
            </section>
          )}

          {saved.properties.length > 0 && (
            <section className="mt-12">
              <h2 className="text-h3 font-bold">{SAVED_TAB.properties}</h2>
              <SavedRow count={saved.properties.length}>
                {saved.properties.map((card, i) => (
                  <PropertyCard key={card.href} property={card} index={i} />
                ))}
              </SavedRow>
            </section>
          )}

          {saved.listings.length > 0 && (
            <section className="mt-12">
              <h2 className="text-h3 font-bold">{SAVED_TAB.listings}</h2>
              <SavedRow count={saved.listings.length}>
                {saved.listings.map((card, i) => (
                  <ListingCard key={card.href} listing={card} index={i} />
                ))}
              </SavedRow>
            </section>
          )}
        </>
      )}
      {/* Every list read again, quietly, when the page is shown again (the app's SavedPage and its tabs, SavedContractorsPage and SavedAdvertsTab, are each ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
    </MeShell>
  );
}
