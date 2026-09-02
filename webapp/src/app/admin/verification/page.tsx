import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { verificationQueue, NotAModerator } from "@/lib/data/moderation";
import { AdminShell, NotAllowed } from "@/components/admin/AdminShell";
import { VerificationQueue } from "@/components/admin/VerificationQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "طلبات التوثيق",
  robots: { index: false, follow: false },
};

export default async function VerificationAdminPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fadmin%2Fverification");
  if (!isModerator(phone)) return <NotAllowed />;

  let rows;
  try {
    rows = await verificationQueue(phone);
  } catch (e) {
    if (e instanceof NotAModerator) return <NotAllowed />;
    throw e;
  }

  return (
    <AdminShell title="طلبات التوثيق">
      <VerificationQueue initial={rows} me={phone} />
    </AdminShell>
  );
}
