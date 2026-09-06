import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { propertiesByStatus, QUEUE_LIMIT } from "@/lib/data/properties";
import { PropertyQueue } from "@/components/admin/PropertyQueue";
import { NotAllowed } from "@/components/admin/AdminShell";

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
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fadmin%2Fproperties");
  if (!isModerator(phone)) return <NotAllowed />;

  const pending = await propertiesByStatus(phone, "pending");

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold">مراجعة العقارات</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
        قبل الاعتماد: رقم الترخيص موجود وساري، الصور تطابق الوصف، ووسيلة
        التواصل تخص المعلن. الرفض يصل صاحبه بسببه.
      </p>
      {pending.length >= QUEUE_LIMIT && (
        <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-sm leading-relaxed text-amber-900">
          القائمة تعرض أول {QUEUE_LIMIT} إعلان فقط — راجع واعتمد ليظهر الباقي.
        </p>
      )}
      <PropertyQueue initial={pending} me={phone} />
    </main>
  );
}
