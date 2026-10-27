// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { listingsByStatus } from "@/lib/data/listings";
import { ListingQueue } from "@/components/admin/ListingQueue";
import { ListingQueueApi } from "@/components/admin/ListingQueueApi";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { listingQueuePostgres, LISTING_PAGE } from "@/lib/data/listingQueuePostgres";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مراجعة السوق",
  robots: { index: false, follow: false },
};

const QUEUE_LIMIT = 100;

/** What an approval vouches for, said above the queue on either build. */
const LEDE = "قبل الاعتماد: الصور تطابق الوصف، الكمية والوحدة متسقتان، السعر معقول، والمعروض مادة أو معدة بناء وليس إعلاناً عن خدمة. الرفض يصل صاحبه بسببه.";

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
  // On the new backend (W-12d): core's H10 as the moderator; the decision is the API's H11, from the browser. Nothing
  // of Firebase's is read.
  if (gate.state === "api") {
    const rows = await listingQueuePostgres();
    if (!rows) redirect("/login?next=%2Fadmin%2Flistings");
    // Unpaged at fifty (H10, 0327): a full page says there may be more, as the Firebase half's does at its hundred.
    return (
      <AdminShell title="مراجعة السوق" lede={LEDE} truncatedAt={rows.length >= LISTING_PAGE ? LISTING_PAGE : undefined} unit="عرضاً">
        <ListingQueueApi initial={rows} />
      </AdminShell>
    );
  }

  const pending = await listingsByStatus("pending", QUEUE_LIMIT);

  return (
    <AdminShell
      title="مراجعة السوق"
      lede={LEDE}
      truncatedAt={pending.length >= QUEUE_LIMIT ? QUEUE_LIMIT : undefined}
      unit="عرضاً"
    >
      <ListingQueue initial={pending} />
    </AdminShell>
  );
}
