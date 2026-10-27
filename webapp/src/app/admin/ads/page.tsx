// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { adsByStatus } from "@/lib/data/ads";
import { AdminShell, NotAllowed, NeedsElevationScreen, NotWiredScreen } from "@/components/admin/AdminShell";
import { AdQueue } from "@/components/admin/AdQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "مراجعة الإعلانات",
  robots: { index: false, follow: false },
};

export default async function AdsAdminPage() {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fads");
  // `sponsoredAds` is world-readable, so unlike reports and verification there
  // is nothing to leak by reading it — the guard here is about not offering a
  // decision control to someone whose decision the rules will refuse.
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // This queue reads Firebase until its batch moves it (W-12b..h); on the new backend it says so, and reads nothing.
  if (gate.state === "api") return <NotWiredScreen title="مراجعة الإعلانات" />;
  const { phone } = gate;

  const ads = await adsByStatus("pending");
  return (
    <AdminShell title="مراجعة الإعلانات">
      <AdQueue initial={ads} me={phone} />
    </AdminShell>
  );
}
