// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { propertiesByStatus, QUEUE_LIMIT } from "@/lib/data/properties";
import { PropertyQueue } from "@/components/admin/PropertyQueue";
import { PropertyQueueApi } from "@/components/admin/PropertyQueueApi";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { propertyQueuePostgres, PROPERTY_PAGE } from "@/lib/data/propertyQueuePostgres";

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
export default async function AdminPropertiesPage() {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fproperties");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12e): core's G13 as the moderator; the decision is the API's G14, from the browser. Nothing
  // of Firebase's is read. Unpaged at fifty (0327): a full page says there may be more.
  if (gate.state === "api") {
    const rows = await propertyQueuePostgres();
    if (!rows) redirect("/login?next=%2Fadmin%2Fproperties");
    return (
      <AdminShell title="مراجعة العقارات" lede={LEDE} truncatedAt={rows.length >= PROPERTY_PAGE ? PROPERTY_PAGE : undefined} unit="إعلاناً">
        <PropertyQueueApi initial={rows} />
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
