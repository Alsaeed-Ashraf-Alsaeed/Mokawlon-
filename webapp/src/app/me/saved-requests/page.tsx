// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { loadSaved } from "@/lib/data/mySavedPage";
import { signInFrom } from "@/lib/auth/signInMode";
import { RequestCard } from "@/components/RequestCard";
import { DropRequestWhenUnsaved } from "@/components/requests/DropRequestWhenUnsaved";
import { MeShell } from "@/components/me/MeShell";
import { SavedRow } from "@/components/me/SavedRow";
import { EmptyState } from "@/components/layout/EmptyState";
import { NO_SAVED_REQUESTS, NO_SAVED_REQUESTS_HINT, SAVED_REQUESTS_TITLE } from "@/lib/models/savedList";
import { GuestSavedHandover } from "@/components/me/GuestSavedHandover";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

export const dynamic = "force-dynamic";

/**
 * «الطلبات المحفوظة»: the projects a contractor bookmarked, the app's own page (saved_requests_page.dart, `SavedRequestsPage`), apart from
 * «المفضلة». Its row on «حسابي» is a contractor's alone, and so is the page: a customer is never shown the projects board, so the
 * projects saved from it are not theirs to open (`seesProjectsBoard`; the owner, 12 Nov 2026: «projects listing should not appear to the
 * normal user»). A customer who asks for it by address is sent to «المفضلة», and their saved projects are not read.
 *
 * Reads, for a contractor: the visitor's own saved project ids and whom they blocked, in the one transaction that also says who they are
 * (core's savedIds, the API's L1, and blockedAccounts, M1), then the project cards with the public reader in ONE statement from the view
 * the project's public page reads (`mySavedPostgres.ts`): a project shown on its page is drawn here, and one that is not (withdrawn,
 * taken down, its customer suspended) is left out and stays bookmarked, as the app leaves it («Nothing back is NOT taken for gone»); a
 * project whose customer the visitor blocked is left out too. No read per card; the app reads each one by its address, five at a time.
 */
export default async function SavedRequestsPage() {
  const found = await loadSaved({ lists: false, requests: true });
  if (!found) redirect("/login?next=%2Fme%2Fsaved-requests");
  if (found.customer === true) redirect("/me/saved");
  const requests = found.cards.requests;

  return (
    <MeShell title={SAVED_REQUESTS_TITLE} wasCustomer={found.customer}>
      {/* What this browser bookmarked as a guest joins the account first, once (the app's store at sign-in). */}
      {signInFrom(process.env) === "api" && <GuestSavedHandover />}
      {requests.length === 0 ? (
        <EmptyState
          icon={
            <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z" />
            </svg>
          }
          title={NO_SAVED_REQUESTS}
          hint={NO_SAVED_REQUESTS_HINT}
          action={
            <Link href="/requests" className="btn btn-primary">
              تصفح المشاريع
            </Link>
          }
        />
      ) : (
        <SavedRow count={requests.length} wide>
          {requests.map((card, i) => {
            const row = <RequestCard key={card.href} request={card} index={i} />;
            // A bookmark taken off here drops the row at once, as the app's page drops it (`_onSavedChanged`).
            return card.saveId ? (
              <DropRequestWhenUnsaved key={card.href} id={card.saveId}>{row}</DropRequestWhenUnsaved>
            ) : (
              row
            );
          })}
        </SavedRow>
      )}
      {/* Read again, quietly, when the page is shown again (the app's SavedRequestsPage is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
    </MeShell>
  );
}
