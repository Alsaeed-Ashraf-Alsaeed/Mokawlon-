// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { adsByStatus } from "@/lib/data/ads";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { AdQueue } from "@/components/admin/AdQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "مراجعة الإعلانات",
  robots: { index: false, follow: false },
};

export default async function AdsAdminPage() {
  const { phone, elevated } = await currentSession();
  if (!phone) redirect("/login?next=%2Fadmin%2Fads");
  // `sponsoredAds` is world-readable, so unlike reports and verification there
  // is nothing to leak by reading it — the guard here is about not offering a
  // decision control to someone whose decision the rules will refuse.
  if (!isModerator(phone)) return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (!elevated) return <NeedsElevationScreen />;

  const ads = await adsByStatus("pending");
  return (
    <AdminShell title="مراجعة الإعلانات">
      <AdQueue initial={ads} me={phone} />
    </AdminShell>
  );
}
