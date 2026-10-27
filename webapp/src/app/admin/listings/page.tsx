// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { listingsByStatus } from "@/lib/data/listings";
import { ListingQueue } from "@/components/admin/ListingQueue";
import { AdminShell, NotAllowed, NeedsElevationScreen, NotWiredScreen } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مراجعة السوق",
  robots: { index: false, follow: false },
};

const QUEUE_LIMIT = 100;

/**
 * The marketplace review queue.
 *
 * Two-layer gate like every /admin page: the redirect is UX, `isModerator` is
 * the server check the Admin SDK reads make necessary — rules do not apply to
 * them — and the client's own writes are still refused by the rules for
 * anyone else.
 */
export default async function AdminListingsPage() {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Flistings");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // This queue reads Firebase until its batch moves it (W-12b..h); on the new backend it says so, and reads nothing.
  if (gate.state === "api") return <NotWiredScreen title="مراجعة السوق" />;

  const pending = await listingsByStatus("pending", QUEUE_LIMIT);

  return (
    <AdminShell
      title="مراجعة السوق"
      lede="قبل الاعتماد: الصور تطابق الوصف، الكمية والوحدة متسقتان، السعر معقول، والمعروض مادة أو معدة بناء وليس إعلاناً عن خدمة. الرفض يصل صاحبه بسببه."
      truncatedAt={pending.length >= QUEUE_LIMIT ? QUEUE_LIMIT : undefined}
      unit="عرضاً"
    >
      <ListingQueue initial={pending} />
    </AdminShell>
  );
}
