import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { complaints, NotAModerator, QUEUE_LIMIT } from "@/lib/data/moderation";
import { AdminShell, NotAllowed } from "@/components/admin/AdminShell";
import { ComplaintQueue } from "@/components/admin/ComplaintQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "الشكاوى",
  robots: { index: false, follow: false },
};

export default async function ComplaintsAdminPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fadmin%2Fcomplaints");
  if (!isModerator(phone)) return <NotAllowed />;

  // Fetch inside the try, render outside it — see the note in the reports page:
  // JSX built in a try block is not rendered there, so a render-time throw
  // would escape the catch.
  let rows;
  try {
    rows = await complaints(phone);
  } catch (e) {
    if (e instanceof NotAModerator) return <NotAllowed />;
    throw e;
  }

  return (
    <AdminShell
      title="الشكاوى"
      unit="شكوى"
      truncatedAt={rows.length === QUEUE_LIMIT ? QUEUE_LIMIT : undefined}
      lede={
        <>
          سجل الشكاوى الرسمي للمنصة، مرتباً بالأقدم أولاً. الإجراءات المعلنة على
          صفحة الشكاوى تلزمنا بأول رد خلال يوم عمل واحد وبالإغلاق خلال ٥ أيام
          عمل من تاريخ القيد — والعداد بجانب كل شكوى هو عمرها الفعلي. ما تكتبه
          في «نتيجة المعالجة» يظهر لمقدم الشكوى نصاً كما هو، ويُسجَّل باسمك
          وتاريخه في سجل الشكوى ولا يمكن حذفه.
        </>
      }
    >
      <ComplaintQueue initial={rows} me={phone} />
    </AdminShell>
  );
}
