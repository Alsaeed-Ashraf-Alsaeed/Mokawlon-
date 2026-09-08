// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { getContractor } from "@/lib/data/contractors";
import { getProperty } from "@/lib/data/properties";
import { adminDb } from "@/lib/firebase/admin";
import { MeShell } from "@/components/me/MeShell";
import { PropertyForm } from "@/components/properties/PropertyForm";

export const dynamic = "force-dynamic";

type Search = Promise<{ edit?: string }>;

/**
 * The composer, and — with `?edit=` — the resubmit/renew flow. The owner's
 * name and photo are snapshotted into the listing at publish time, exactly
 * as the ad composer does; an edit of somebody else's listing is refused
 * here before the rules refuse the write.
 */
export default async function NewPropertyPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fproperties%2Fnew");

  const { edit } = await searchParams;
  const existing = edit ? await getProperty(edit) : null;
  const digits = (s: string) => s.replace(/\D/g, "");
  const editable =
    existing && digits(existing.ownerPhone) === digits(phone) ? existing : null;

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
    <MeShell
      title={editable ? "تعديل الإعلان العقاري" : "إضافة عقار"}
      lede="يُراجع كل إعلان قبل نشره، ويشترط النظام رقم ترخيص إعلان من الهيئة العامة للعقار لكل إعلان (عدا إعلانات «مطلوب»)."
    >
      <div>
        <PropertyForm
          phone={phone}
          ownerName={name}
          ownerImageUrl={image}
          existing={editable ?? undefined}
        />
      </div>
    </MeShell>
  );
}
