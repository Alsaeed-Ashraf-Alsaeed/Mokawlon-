// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { verificationQueue, NotAModerator,
  NeedsElevation, QUEUE_LIMIT } from "@/lib/data/moderation";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { VerificationQueue } from "@/components/admin/VerificationQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "طلبات التوثيق",
  robots: { index: false, follow: false },
};

export default async function VerificationAdminPage() {
  const { phone, elevated } = await currentSession();
  if (!phone) redirect("/login?next=%2Fadmin%2Fverification");
  if (!isModerator(phone)) return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (!elevated) return <NeedsElevationScreen />;

  let rows;
  try {
    rows = await verificationQueue(phone);
  } catch (e) {
    if (e instanceof NeedsElevation) return <NeedsElevationScreen />;
    if (e instanceof NotAModerator) return <NotAllowed />;
    throw e;
  }

  return (
    <AdminShell title="طلبات التوثيق" truncatedAt={rows.length === QUEUE_LIMIT ? QUEUE_LIMIT : undefined}>
      <VerificationQueue initial={rows} me={phone} />
    </AdminShell>
  );
}
