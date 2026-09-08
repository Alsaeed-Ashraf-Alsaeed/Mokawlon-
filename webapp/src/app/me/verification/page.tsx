// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { verificationStatusFrom } from "@/lib/models/user";
import { VerificationForm } from "@/components/me/VerificationForm";
import { MeShell } from "@/components/me/MeShell";
import { asString } from "@/lib/models/parse";

export const dynamic = "force-dynamic";

export default async function VerificationPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fverification");

  const snap = await adminDb().collection("users").doc(phone).get();
  const v = (snap.data() ?? {}) as Record<string, unknown>;

  return (
    <MeShell
      title="توثيق الحساب"
      lede="وثّق حسابك بالسجل التجاري أو وثيقة العمل الحر لتظهر علامة التوثيق على ملفك."
    >
      <VerificationForm
        phone={phone}
        name={asString(v.name)}
        status={verificationStatusFrom(v.verificationStatus)}
        note={asString(v.verificationNote)}
      />
    </MeShell>
  );
}
