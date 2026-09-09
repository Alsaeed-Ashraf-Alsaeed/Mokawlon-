// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { propertiesByStatus, QUEUE_LIMIT } from "@/lib/data/properties";
import { PropertyQueue } from "@/components/admin/PropertyQueue";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مراجعة العقارات",
  robots: { index: false, follow: false },
};

/**
 * The property review queue. Two-layer gate like every /admin page: the
 * redirect is UX, `isModerator` is the server check the Admin SDK reads
 * make necessary (rules do not apply to them), and the client's own writes
 * are still refused by the rules for anyone else.
 */
export default async function AdminPropertiesPage() {
  const { phone, elevated } = await currentSession();
  if (!phone) redirect("/login?next=%2Fadmin%2Fproperties");
  if (!isModerator(phone)) return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (!elevated) return <NeedsElevationScreen />;

  const pending = await propertiesByStatus(phone, "pending");

  return (
    <AdminShell
      title="مراجعة العقارات"
      lede="قبل الاعتماد: رقم الترخيص موجود وساري، الصور تطابق الوصف، ووسيلة التواصل تخص المعلن. الرفض يصل صاحبه بسببه."
      truncatedAt={pending.length >= QUEUE_LIMIT ? QUEUE_LIMIT : undefined}
      unit="إعلاناً"
    >
      <PropertyQueue initial={pending} me={phone} />
    </AdminShell>
  );
}
