// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { askedServiceFromJson } from "@/lib/models/askedService";
import { RequestForm } from "@/components/me/RequestForm";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/**
 * Editing one of my own requests — the first write path `/me/requests/*` has
 * ever had.
 *
 * `?enrich=1` is the follow-on from the public funnel: the same form, one line
 * of explanation above it, and no second component. A separate "enrich" form
 * would be a second write path for one document, and two write paths are how
 * the phone and the browser come to disagree about what they store.
 *
 * Scoped by the session, never by the URL: the document is read at
 * `users/{sessionPhone}/askedServices/{date}`, so the path can only ever reach
 * a request the caller already owns. One read.
 */
type Params = {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ enrich?: string }>;
};

export default async function EditRequestPage({ params, searchParams }: Params) {
  const { date } = await params;
  const id = decodeURIComponent(date);

  const phone = await currentPhone();
  if (!phone) {
    redirect(`/login?next=${encodeURIComponent(`/me/requests/${date}/edit`)}`);
  }

  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("askedServices")
    .doc(id)
    .get();
  if (!snap.exists) notFound();

  const existing = askedServiceFromJson(snap.data() as Record<string, unknown>, {
    id: snap.id,
    customerPhone: phone,
  });

  const enrich = (await searchParams).enrich === "1";

  return (
    <MeShell
      title={enrich ? "أكمل تفاصيل مشروعك" : "تعديل الطلب"}
      lede={
        enrich
          ? "نُشر طلبك بالفعل والمقاولون يرونه. هذه الأسئلة هي ما يحتاجونه ليعطوك سعراً بدل تقدير."
          : "تعديل أي جزء من الطلب. المقاولون الذين قدّموا عروضاً سيُبلَّغون بالتغيير."
      }
    >
      <RequestForm
        phone={phone}
        customerName={existing.customerName}
        customerImageUrl={existing.customerImageUrl}
        existing={existing}
        enrich={enrich}
      />
    </MeShell>
  );
}
