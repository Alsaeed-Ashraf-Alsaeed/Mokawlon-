// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { projectsForReview, REVIEW_QUEUE_LIMIT } from "@/lib/data/requests";
import { ProjectQueue } from "@/components/admin/ProjectQueue";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مراجعة المشاريع",
  robots: { index: false, follow: false },
};

/**
 * The project review queue. Two-layer gate like every /admin page: the
 * redirect is UX, `isModerator` is the server check the Admin SDK reads make
 * necessary (rules do not apply to them), and the client's own decision write
 * is still refused by the rules for anyone else.
 */
export default async function AdminProjectsPage() {
  const { phone, elevated } = await currentSession();
  if (!phone) redirect("/login?next=%2Fadmin%2Fprojects");
  if (!isModerator(phone)) return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (!elevated) return <NeedsElevationScreen />;

  const pending = await projectsForReview("pending");

  return (
    <AdminShell
      title="مراجعة المشاريع"
      lede="قبل الاعتماد: الوصف يشرح العمل فعلاً، الصور تخص المشروع، ولا أرقام تواصل داخل النص. الرفض يصل صاحبه بسببه، ويعيده للتعديل."
      truncatedAt={pending.length >= REVIEW_QUEUE_LIMIT ? REVIEW_QUEUE_LIMIT : undefined}
      unit="مشروعاً"
    >
      <ProjectQueue initial={pending} />
    </AdminShell>
  );
}
