// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myVerification } from "../../../../../backend/core/src/verification.ts";
import { COPY, statusFrom } from "@/lib/models/verification";
import { ApiVerificationForm } from "@/components/me/ApiVerificationForm";
import { adminDb } from "@/lib/firebase/admin";
import { verificationStatusFrom } from "@/lib/models/user";
import { VerificationForm } from "@/components/me/VerificationForm";
import { MeShell } from "@/components/me/MeShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { asString } from "@/lib/models/parse";

export const dynamic = "force-dynamic";

/**
 * On the new backend (VERIFY-API): B1's role and status and P2's note, in one read as the signed-in visitor, and the
 * app's form for a contractor (`ApiVerificationForm`). A customer is told what the app's cubit tells one, with no form:
 * the app draws no card for a customer, and P1 refuses one (403 `not_a_contractor`). The note is read only for a
 * refused request, as the app reads P2 only then.
 */
async function ApiVerificationPage() {
  const found = await currentMe((tx) => myVerification(tx));
  if (!found) redirect("/login?next=%2Fme%2Fverification");
  const status = statusFrom(found.me.verificationStatus);
  return (
    <MeShell title={COPY.title} lede={COPY.intro}>
      {found.me.role === "contractor" ? (
        <ApiVerificationForm status={status} note={status === "rejected" ? found.also?.note ?? "" : ""} />
      ) : (
        <EmptyState
          title={<>التوثيق متاح للمقاولين فقط</>}
          icon={
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6l7-3z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          }
        />
      )}
    </MeShell>
  );
}

export default async function VerificationPage() {
  if (signInFrom(process.env) === "api") return ApiVerificationPage();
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
