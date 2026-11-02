// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { verificationQueue, NotAModerator,
  NeedsElevation, QUEUE_LIMIT } from "@/lib/data/moderation";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { VerificationQueue } from "@/components/admin/VerificationQueue";
import { VerificationQueueApi } from "@/components/admin/VerificationQueueApi";
import { verificationQueuePostgres } from "@/lib/data/verificationQueuePostgres";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "طلبات التوثيق",
  robots: { index: false, follow: false },
};

export default async function VerificationAdminPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fverification");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12g): core's P4, a page of fifty, oldest first, as the moderator; the document through the
  // API's P6 and the verdict through its P5, from the browser. Nothing of Firebase's is read.
  if (gate.state === "api") {
    const { cursor } = await searchParams;
    const after = typeof cursor === "string" && cursor !== "" ? cursor : null;
    const page = await verificationQueuePostgres(after);
    if (!page) redirect("/login?next=%2Fadmin%2Fverification");
    return (
      <AdminShell title="طلبات التوثيق">
        {/* Keyed by what was read: a page is a new list, never the last one's rows kept by React's state. */}
        <VerificationQueueApi key={after ?? ""} initial={page.rows} next={page.next} paged={after !== null} />
      </AdminShell>
    );
  }
  const { phone } = gate;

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
