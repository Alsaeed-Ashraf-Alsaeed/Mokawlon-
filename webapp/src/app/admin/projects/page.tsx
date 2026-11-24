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
import { projectsForReview, REVIEW_QUEUE_LIMIT } from "@/lib/data/requests";
import { ProjectQueue } from "@/components/admin/ProjectQueue";
import { ProjectQueueApi } from "@/components/admin/ProjectQueueApi";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { projectQueuePostgres, PROJECT_PAGE } from "@/lib/data/projectQueuePostgres";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مراجعة المشاريع",
  robots: { index: false, follow: false },
};

/** What an approval vouches for, said above the queue on either build. */
const LEDE = "قبل الاعتماد: الوصف يشرح العمل فعلاً، الصور تخص المشروع، ولا أرقام تواصل داخل النص. الرفض يصل صاحبه بسببه، ويعيده للتعديل.";

/**
 * The project review queue. Two-layer gate like every /admin page: the
 * redirect is UX, `isModerator` is the server check the Admin SDK reads make
 * necessary (rules do not apply to them), and the client's own decision write
 * is still refused by the rules for anyone else.
 */
export default async function AdminProjectsPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; cursor?: string | string[]; view?: string | string[] }> }) {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fprojects");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12f): core's D20 as the moderator; the decision is the API's D21, from the browser. Nothing
  // of Firebase's is read. Unpaged at fifty (0327): a full page says there may be more.
  if (gate.state === "api") {
    // G5: «الكل» «المنشورة» «المرفوضة» are the history, newest changed first and paged (core's history, in-process);
    // «قيد المراجعة» is the queue below, as it was. G4: a published row carries G3's hide.
    const { tab: asked, cursor, view } = await searchParams;
    const tab = queueTab(asked, "request");
    if (tab !== "pending") {
      const after = typeof cursor === "string" && cursor !== "" ? cursor : null;
      // `?view=` opens an advert from the page's own row (round 18, batch T): the same one bounded read, and the row drawn whole.
      const viewing = typeof view === "string" && view !== "" ? view : null;
      const page = await queueHistoryPostgres("request", tab, after, viewing);
      if (!page) redirect(`/login?next=${encodeURIComponent(queueHref("request", tab))}`);
      const here = after !== null && !page.stale ? after : null;
      if (page.sheet) {
        return (
          <AdminShell title="مراجعة المشاريع">
            <QueueAdvertView kind="request" sheet={page.sheet} back={queueHref("request", tab, here)} />
          </AdminShell>
        );
      }
      return (
        <AdminShell title="مراجعة المشاريع" lede={LEDE}>
          <QueueTabs kind="request" active={tab} />
          {/* Keyed by what was read: a tab or a page is a new list. */}
          <QueueHistory key={`${tab}:${after ?? ""}`} kind="request" tab={tab} rows={page.rows} next={page.next} paged={after !== null && !page.stale} current={here} viewGone={viewing !== null} />
        </AdminShell>
      );
    }
    const rows = await projectQueuePostgres();
    if (!rows) redirect("/login?next=%2Fadmin%2Fprojects");
    return (
      <AdminShell title="مراجعة المشاريع" lede={LEDE} truncatedAt={rows.length >= PROJECT_PAGE ? PROJECT_PAGE : undefined} unit="مشروعاً">
        <QueueTabs kind="request" active="pending" />
        <ProjectQueueApi initial={rows} />
      </AdminShell>
    );
  }

  const pending = await projectsForReview("pending");

  return (
    <AdminShell
      title="مراجعة المشاريع"
      lede={LEDE}
      truncatedAt={pending.length >= REVIEW_QUEUE_LIMIT ? REVIEW_QUEUE_LIMIT : undefined}
      unit="مشروعاً"
    >
      <ProjectQueue initial={pending} />
    </AdminShell>
  );
}
