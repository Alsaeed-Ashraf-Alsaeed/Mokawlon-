// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { QueueHistory, QueueTabs } from "@/components/admin/QueueHistory";
import { queueHistoryPostgres } from "@/lib/data/queueHistoryPostgres";
import { queueHref, queueTab } from "@/lib/models/queueHistory";
import { adminGate } from "@/lib/auth/adminGate";
import { propertiesByStatus, QUEUE_LIMIT } from "@/lib/data/properties";
import { PropertyQueue } from "@/components/admin/PropertyQueue";
import { PropertyQueueApi } from "@/components/admin/PropertyQueueApi";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { propertyQueuePostgres } from "@/lib/data/propertyQueuePostgres";
import { queueFilterOfParams } from "@/lib/models/propertyQueueFilter";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مراجعة العقارات",
  robots: { index: false, follow: false },
};

/** What an approval vouches for, said above the queue on either build. */
const LEDE = "قبل الاعتماد: رقم الترخيص موجود وساري، الصور تطابق الوصف، ووسيلة التواصل تخص المعلن. الرفض يصل صاحبه بسببه.";

/**
 * The property review queue. Two-layer gate like every /admin page: the
 * redirect is UX, `isModerator` is the server check the Admin SDK reads
 * make necessary (rules do not apply to them), and the client's own writes
 * are still refused by the rules for anyone else.
 */
export default async function AdminPropertiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fproperties");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12e): core's G13 as the moderator; the decision is the API's G14, from the browser. Nothing
  // of Firebase's is read. Unpaged at fifty (0327): a full page says there may be more.
  if (gate.state === "api") {
    // G5: «الكل» «المنشورة» «المرفوضة» are the history, newest changed first and paged (core's history, in-process);
    // «قيد المراجعة» is the queue below, as it was. G4: a published row carries G3's hide.
    const { tab: asked, cursor, ...narrowing } = await searchParams;
    const tab = queueTab(asked);
    if (tab !== "pending") {
      const after = typeof cursor === "string" && cursor !== "" ? cursor : null;
      const page = await queueHistoryPostgres("property", tab, after);
      if (!page) redirect(`/login?next=${encodeURIComponent(queueHref("property", tab))}`);
      return (
        <AdminShell title="مراجعة العقارات" lede={LEDE}>
          <QueueTabs kind="property" active={tab} />
          {/* Keyed by what was read: a tab or a page is a new list. */}
          <QueueHistory key={`${tab}:${after ?? ""}`} kind="property" tab={tab} rows={page.rows} next={page.next} paged={after !== null && !page.stale} />
        </AdminShell>
      );
    }
    // «قيد المراجعة» is searched, filtered and sorted by its address (the owner, 10 Nov 2026): the question is read out of the
    // query under G13's own names, and asked once — core's `propertyQueuePage`, rows and count — unless G13 would refuse it,
    // which is said and never asked. The history tabs take none: G13 refuses them there, and so does this page.
    const { filter, refused } = queueFilterOfParams(narrowing);
    const read = refused ? undefined : await propertyQueuePostgres(filter);
    if (read === null) redirect("/login?next=%2Fadmin%2Fproperties");
    return (
      <AdminShell title="مراجعة العقارات" lede={LEDE}>
        <QueueTabs kind="property" active="pending" />
        <PropertyQueueApi initial={read?.rows ?? []} filter={filter} total={read ? read.total : null} totalCapped={read?.totalCapped ?? false} refused={refused} />
      </AdminShell>
    );
  }
  const { phone } = gate;

  const pending = await propertiesByStatus(phone, "pending");

  return (
    <AdminShell
      title="مراجعة العقارات"
      lede={LEDE}
      truncatedAt={pending.length >= QUEUE_LIMIT ? QUEUE_LIMIT : undefined}
      unit="إعلاناً"
    >
      <PropertyQueue initial={pending} me={phone} />
    </AdminShell>
  );
}
