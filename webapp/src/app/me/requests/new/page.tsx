// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { RequestForm } from "@/components/me/RequestForm";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/**
 * Publishing a project from the browser, with the catalogue's questions.
 *
 * `/request-quote` is the other door and stays four questions long — it catches
 * visitors who have invested nothing yet, and its own header records the
 * completion cliff that makes lengthening it the wrong move. This door is for
 * somebody already signed in, who has.
 */
export default async function NewRequestPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Frequests%2Fnew");

  const snap = await adminDb().collection("users").doc(phone).get();
  const me = (snap.data() ?? {}) as Record<string, unknown>;

  return (
    <MeShell
      title="مشروع جديد"
      lede="كل سؤال هنا سؤال يسأله المقاول قبل أن يسعّر. الإجابة عنها الآن تعني عروضاً بأرقام بدل «السعر بعد المعاينة»."
    >
      <RequestForm
        phone={phone}
        customerName={typeof me.name === "string" ? me.name : ""}
        customerImageUrl={typeof me.imageUrl === "string" ? me.imageUrl : ""}
      />
    </MeShell>
  );
}
