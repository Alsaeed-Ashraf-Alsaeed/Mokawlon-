// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { verificationQueue, NotAModerator,
  NeedsElevation, QUEUE_LIMIT } from "@/lib/data/moderation";
import { AdminShell, NotAllowed, NeedsElevationScreen, NotWiredScreen } from "@/components/admin/AdminShell";
import { VerificationQueue } from "@/components/admin/VerificationQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "طلبات التوثيق",
  robots: { index: false, follow: false },
};

export default async function VerificationAdminPage() {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fverification");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // This queue reads Firebase until its batch moves it (W-12b..h); on the new backend it says so, and reads nothing.
  if (gate.state === "api") return <NotWiredScreen title="طلبات التوثيق" />;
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
