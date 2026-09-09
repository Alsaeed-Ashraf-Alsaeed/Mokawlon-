// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { getContractor } from "@/lib/data/contractors";
import { myAd } from "@/lib/data/ads";
import { adminDb } from "@/lib/firebase/admin";
import { AdForm } from "@/components/me/AdForm";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function NewAdPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fads%2Fnew");

  // `?edit=` turns the composer into the edit form — the same arrangement
  // `/me/properties/new?edit=` and `/me/goods/new?edit=` already use. Loaded
  // scoped to this phone, so the id in the URL cannot reach anybody else's ad.
  const { edit } = await searchParams;
  const existing = edit ? await myAd(phone, edit) : null;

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
    <MeShell title={existing ? "تعديل الإعلان الممول" : "إعلان ممول جديد"}>
      <AdForm
        phone={phone}
        publisherName={name}
        publisherImageUrl={image}
        existing={existing ?? undefined}
      />
    </MeShell>
  );
}
