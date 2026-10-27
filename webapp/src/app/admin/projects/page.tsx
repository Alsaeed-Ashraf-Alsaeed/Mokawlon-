// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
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
export default async function AdminProjectsPage() {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fprojects");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12f): core's D20 as the moderator; the decision is the API's D21, from the browser. Nothing
  // of Firebase's is read. Unpaged at fifty (0327): a full page says there may be more.
  if (gate.state === "api") {
    const rows = await projectQueuePostgres();
    if (!rows) redirect("/login?next=%2Fadmin%2Fprojects");
    return (
      <AdminShell title="مراجعة المشاريع" lede={LEDE} truncatedAt={rows.length >= PROJECT_PAGE ? PROJECT_PAGE : undefined} unit="مشروعاً">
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
