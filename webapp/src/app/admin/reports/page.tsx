// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { reports, NotAModerator,
  NeedsElevation, QUEUE_LIMIT } from "@/lib/data/moderation";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { ReportQueue } from "@/components/admin/ReportQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "البلاغات", robots: { index: false, follow: false } };

export default async function ReportsPage() {
  const { phone, elevated } = await currentSession();
  if (!phone) redirect("/login?next=%2Fadmin%2Freports");
  if (!isModerator(phone)) return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (!elevated) return <NeedsElevationScreen />;

  // Fetch inside the try, render outside it: JSX built in a try block is not
  // actually rendered there, so a render-time throw would escape the catch.
  let rows;
  try {
    rows = await reports(phone);
  } catch (e) {
    if (e instanceof NeedsElevation) return <NeedsElevationScreen />;
    if (e instanceof NotAModerator) return <NotAllowed />;
    throw e;
  }

  return (
    <AdminShell title="البلاغات" truncatedAt={rows.length === QUEUE_LIMIT ? QUEUE_LIMIT : undefined}>
      <ReportQueue initial={rows} />
    </AdminShell>
  );
}
