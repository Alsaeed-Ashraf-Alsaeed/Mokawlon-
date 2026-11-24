// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { QueueAdvertView } from "@/components/admin/QueueAdvertView";
import { QueueHistory, QueueTabs } from "@/components/admin/QueueHistory";
import { queueHistoryPostgres } from "@/lib/data/queueHistoryPostgres";
import { queueHref, queueTab } from "@/lib/models/queueHistory";
import { adminGate } from "@/lib/auth/adminGate";
import { listingsByStatus } from "@/lib/data/listings";
import { ListingQueue } from "@/components/admin/ListingQueue";
import { ListingQueueApi } from "@/components/admin/ListingQueueApi";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { listingQueuePostgres, LISTING_PAGE } from "@/lib/data/listingQueuePostgres";
import { offersCountLabel } from "@/lib/models/projectOffers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مراجعة السوق",
  robots: { index: false, follow: false },
};

const QUEUE_LIMIT = 100;

/**
 * The word a full page is counted with: the app's listingQueueTruncated says «يعرض هذا الجدول ${offersCountLabel(shown)}
 * فقط، …» (listing_queue_api_page.dart), «50 عرضًا», and «100 عرض» at the Firebase half's hundred, through arabicCount.
 * AdminShell writes the number before the word, so this is that phrase less its number — for the page sizes only: one
 * and two are said without a number.
 */
const shownUnit = (shown: number): string => offersCountLabel(shown).slice(`${shown} `.length);

/** What an approval vouches for, said above the queue on either build. */
const LEDE = "قبل الاعتماد: الصور تطابق الوصف، الكمية والوحدة متسقتان، السعر معقول، والمعروض مادة أو معدة بناء وليس إعلاناً عن خدمة. الرفض يصل صاحبه بسببه.";

/**
 * The marketplace review queue.
 *
 * Two-layer gate like every /admin page: the redirect is UX, `isModerator` is
 * the server check the Admin SDK reads make necessary — rules do not apply to
 * them — and the client's own writes are still refused by the rules for
 * anyone else.
 */
export default async function AdminListingsPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; cursor?: string | string[]; view?: string | string[] }> }) {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Flistings");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12d): core's H10 as the moderator; the decision is the API's H11, from the browser. Nothing
  // of Firebase's is read.
  if (gate.state === "api") {
    // G5: «الكل» «المنشورة» «المكتملة» «المرفوضة» are the history (the fifth tab, «المكتملة», is this queue's: its adverts have a deal),
    // newest changed first and paged (core's history, in-process);
    // «قيد المراجعة» is the queue below, as it was. G4: a published row carries G3's hide.
    const { tab: asked, cursor, view } = await searchParams;
    const tab = queueTab(asked, "listing");
    if (tab !== "pending") {
      const after = typeof cursor === "string" && cursor !== "" ? cursor : null;
      // `?view=` opens an advert from the page's own row (round 18, batch T): the same one bounded read, and the row drawn whole.
      const viewing = typeof view === "string" && view !== "" ? view : null;
      const page = await queueHistoryPostgres("listing", tab, after, viewing);
      if (!page) redirect(`/login?next=${encodeURIComponent(queueHref("listing", tab))}`);
      const here = after !== null && !page.stale ? after : null;
      if (page.sheet) {
        return (
          <AdminShell title="مراجعة السوق">
            <QueueAdvertView kind="listing" sheet={page.sheet} back={queueHref("listing", tab, here)} />
          </AdminShell>
        );
      }
      return (
        <AdminShell title="مراجعة السوق" lede={LEDE}>
          <QueueTabs kind="listing" active={tab} />
          {/* Keyed by what was read: a tab or a page is a new list. */}
          <QueueHistory key={`${tab}:${after ?? ""}`} kind="listing" tab={tab} rows={page.rows} next={page.next} paged={after !== null && !page.stale} current={here} viewGone={viewing !== null} />
        </AdminShell>
      );
    }
    const rows = await listingQueuePostgres();
    if (!rows) redirect("/login?next=%2Fadmin%2Flistings");
    // Unpaged at fifty (H10, 0327): a full page says there may be more, as the Firebase half's does at its hundred.
    return (
      <AdminShell title="مراجعة السوق" lede={LEDE} truncatedAt={rows.length >= LISTING_PAGE ? LISTING_PAGE : undefined} unit={shownUnit(LISTING_PAGE)}>
        <QueueTabs kind="listing" active="pending" />
        <ListingQueueApi initial={rows} />
      </AdminShell>
    );
  }

  const pending = await listingsByStatus("pending", QUEUE_LIMIT);

  return (
    <AdminShell
      title="مراجعة السوق"
      lede={LEDE}
      truncatedAt={pending.length >= QUEUE_LIMIT ? QUEUE_LIMIT : undefined}
      unit={shownUnit(QUEUE_LIMIT)}
    >
      <ListingQueue initial={pending} />
    </AdminShell>
  );
}
