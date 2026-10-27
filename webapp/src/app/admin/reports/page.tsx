// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { reports, NotAModerator,
  NeedsElevation, QUEUE_LIMIT } from "@/lib/data/moderation";
import { AdminShell, NotAllowed, NeedsElevationScreen, NotWiredScreen } from "@/components/admin/AdminShell";
import { ReportQueue } from "@/components/admin/ReportQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "البلاغات", robots: { index: false, follow: false } };

export default async function ReportsPage() {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Freports");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // This queue reads Firebase until its batch moves it (W-12b..h); on the new backend it says so, and reads nothing.
  if (gate.state === "api") return <NotWiredScreen title="البلاغات" />;
  const { phone } = gate;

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
