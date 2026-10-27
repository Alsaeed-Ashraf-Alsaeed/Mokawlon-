// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { projectsForReview, REVIEW_QUEUE_LIMIT } from "@/lib/data/requests";
import { ProjectQueue } from "@/components/admin/ProjectQueue";
import { AdminShell, NotAllowed, NeedsElevationScreen, NotWiredScreen } from "@/components/admin/AdminShell";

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
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fprojects");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // This queue reads Firebase until its batch moves it (W-12b..h); on the new backend it says so, and reads nothing.
  if (gate.state === "api") return <NotWiredScreen title="مراجعة المشاريع" />;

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
