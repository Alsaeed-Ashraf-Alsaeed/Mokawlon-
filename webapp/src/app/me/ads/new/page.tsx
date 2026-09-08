// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { getContractor } from "@/lib/data/contractors";
import { adminDb } from "@/lib/firebase/admin";
import { AdForm } from "@/components/me/AdForm";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function NewAdPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fads%2Fnew");

  // The publisher's name and photo are snapshotted into the ad at publish time
  // rather than joined at read time, exactly as the app does — an ad keeps the
  // identity it was approved with, so editing a profile cannot silently change
  // what a moderator already reviewed.
  const me = await getContractor(phone);
  let name = me?.name ?? "";
  let image = me?.imageUrl ?? "";
  if (!me) {
    const snap = await adminDb().collection("users").doc(phone).get();
    const v = (snap.data() ?? {}) as Record<string, unknown>;
    name = typeof v.name === "string" ? v.name : "";
    image = typeof v.imageUrl === "string" ? v.imageUrl : "";
  }

  return (
    <MeShell title="إعلان ممول جديد">
      <AdForm phone={phone} publisherName={name} publisherImageUrl={image} />
    </MeShell>
  );
}
