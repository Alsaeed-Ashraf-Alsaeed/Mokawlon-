// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { reports, NotAModerator,
  NeedsElevation, QUEUE_LIMIT } from "@/lib/data/moderation";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { ReportQueue } from "@/components/admin/ReportQueue";
import { ReportQueueApi } from "@/components/admin/ReportQueueApi";
import { reportQueuePostgres } from "@/lib/data/reportQueuePostgres";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "البلاغات", robots: { index: false, follow: false } };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Freports");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12b): core's O2, a page of fifty, newest first, as the moderator; the decision is the API's
  // O3, from the browser. Nothing of Firebase's is read.
  if (gate.state === "api") {
    const { cursor } = await searchParams;
    const after = typeof cursor === "string" && cursor !== "" ? cursor : null;
    const page = await reportQueuePostgres(after);
    if (!page) redirect("/login?next=%2Fadmin%2Freports");
    return (
      <AdminShell title="البلاغات">
        <ReportQueueApi initial={page.rows} next={page.next} paged={after !== null} />
      </AdminShell>
    );
  }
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
