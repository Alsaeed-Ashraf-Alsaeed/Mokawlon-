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
import { adsByStatus } from "@/lib/data/ads";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { AdQueue } from "@/components/admin/AdQueue";
import { AdQueueApi } from "@/components/admin/AdQueueApi";
import { adQueuePostgres, AD_PAGE } from "@/lib/data/adQueuePostgres";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "مراجعة الإعلانات",
  robots: { index: false, follow: false },
};

export default async function AdsAdminPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; cursor?: string | string[]; view?: string | string[] }> }) {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fads");
  // `sponsoredAds` is world-readable, so unlike reports and verification there
  // is nothing to leak by reading it — the guard here is about not offering a
  // decision control to someone whose decision the rules will refuse.
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12c): core's I10 as the moderator; the decision is the API's I11, from the browser. Nothing
  // of Firebase's is read.
  if (gate.state === "api") {
    // G5: «الكل» «المنشورة» «المرفوضة» are the history, newest changed first and paged (core's history, in-process);
    // «قيد المراجعة» is the queue below, as it was. G4: a published row carries G3's hide.
    const { tab: asked, cursor, view } = await searchParams;
    const tab = queueTab(asked, "ad");
    if (tab !== "pending") {
      const after = typeof cursor === "string" && cursor !== "" ? cursor : null;
      // `?view=` opens an advert from the page's own row (round 18, batch T): the same one bounded read, and the row drawn whole.
      const viewing = typeof view === "string" && view !== "" ? view : null;
      const page = await queueHistoryPostgres("ad", tab, after, viewing);
      if (!page) redirect(`/login?next=${encodeURIComponent(queueHref("ad", tab))}`);
      const here = after !== null && !page.stale ? after : null;
      if (page.sheet) {
        return (
          <AdminShell title="مراجعة الإعلانات">
            <QueueAdvertView kind="ad" sheet={page.sheet} back={queueHref("ad", tab, here)} />
          </AdminShell>
        );
      }
      return (
        <AdminShell title="مراجعة الإعلانات">
          <QueueTabs kind="ad" active={tab} />
          {/* Keyed by what was read: a tab or a page is a new list. */}
          <QueueHistory key={`${tab}:${after ?? ""}`} kind="ad" tab={tab} rows={page.rows} next={page.next} paged={after !== null && !page.stale} current={here} viewGone={viewing !== null} />
        </AdminShell>
      );
    }
    const rows = await adQueuePostgres();
    if (!rows) redirect("/login?next=%2Fadmin%2Fads");
    // Unpaged at fifty (I10, 0327): a full page says there may be more, as the shell says for a full Firebase queue.
    return (
      <AdminShell title="مراجعة الإعلانات" truncatedAt={rows.length >= AD_PAGE ? AD_PAGE : undefined} unit="إعلاناً">
        <QueueTabs kind="ad" active="pending" />
        <AdQueueApi initial={rows} />
      </AdminShell>
    );
  }
  const { phone } = gate;

  const ads = await adsByStatus("pending");
  return (
    <AdminShell title="مراجعة الإعلانات">
      <AdQueue initial={ads} me={phone} />
    </AdminShell>
  );
}
