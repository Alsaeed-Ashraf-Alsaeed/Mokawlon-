// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { propertiesByStatus, QUEUE_LIMIT } from "@/lib/data/properties";
import { PropertyQueue } from "@/components/admin/PropertyQueue";
import { AdminShell, NotAllowed, NeedsElevationScreen, NotWiredScreen } from "@/components/admin/AdminShell";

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
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fproperties");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // This queue reads Firebase until its batch moves it (W-12b..h); on the new backend it says so, and reads nothing.
  if (gate.state === "api") return <NotWiredScreen title="مراجعة العقارات" />;
  const { phone } = gate;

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
