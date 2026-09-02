import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { BlockedList } from "@/components/me/BlockedList";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function BlockedPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fblocked");

  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("blocked")
    .select()
    .get();

  return (
    <MeShell title="الحسابات المحظورة">
      <p className="mt-2 text-sm text-ink-muted">
        لا تظهر لك محتويات هذه الحسابات، ولا تصلك رسائلها.
      </p>
      <BlockedList phone={phone} initial={snap.docs.map((d) => d.id)} />
    </MeShell>
  );
}
