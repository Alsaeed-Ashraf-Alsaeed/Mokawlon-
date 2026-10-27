// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { adsByStatus } from "@/lib/data/ads";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { AdQueue } from "@/components/admin/AdQueue";
import { AdQueueApi } from "@/components/admin/AdQueueApi";
import { adQueuePostgres, AD_PAGE } from "@/lib/data/adQueuePostgres";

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
  // On the new backend (W-12c): core's I10 as the moderator; the decision is the API's I11, from the browser. Nothing
  // of Firebase's is read.
  if (gate.state === "api") {
    const rows = await adQueuePostgres();
    if (!rows) redirect("/login?next=%2Fadmin%2Fads");
    // Unpaged at fifty (I10, 0327): a full page says there may be more, as the shell says for a full Firebase queue.
    return (
      <AdminShell title="مراجعة الإعلانات" truncatedAt={rows.length >= AD_PAGE ? AD_PAGE : undefined} unit="إعلاناً">
        <AdQueueApi initial={rows} />
      </AdminShell>
    );
  }
  const { phone } = gate;

  const ads = await adsByStatus("pending");
  return (
    <AdminShell title="مراجعة الإعلانات">
      <AdQueue initial={ads} me={phone} />
    </AdminShell>
  );
}
