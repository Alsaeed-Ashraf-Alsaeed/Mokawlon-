// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentSession } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import {
  complaints,
  NotAModerator,
  NeedsElevation,
  QUEUE_LIMIT,
  OPEN_COMPLAINT_STATUSES,
  CLOSED_COMPLAINT_STATUSES,
} from "@/lib/data/moderation";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { ComplaintQueue } from "@/components/admin/ComplaintQueue";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "الشكاوى",
  robots: { index: false, follow: false },
};

/**
 * Which half of the register is being read.
 *
 * Two views rather than one list, because they answer different questions.
 * `open` is a work queue measured against a published five-business-day
 * commitment. `closed` is the record — and it has to exist, because a register
 * whose closed half cannot be read is not a register at all: المادة الثامنة
 * obliges the platform to carry "الإجراءات التي تمت بشأنها ومدة معالجتها",
 * and both of those are only final once a case is closed. The Authority will
 * ask to see them.
 */
type View = "open" | "closed" | "all";

const VIEWS: { key: View; label: string; statuses: string[]; desc: boolean }[] = [
  { key: "open", label: "المفتوحة", statuses: OPEN_COMPLAINT_STATUSES, desc: false },
  { key: "closed", label: "المغلقة", statuses: CLOSED_COMPLAINT_STATUSES, desc: true },
  {
    key: "all",
    label: "السجل كامل",
    statuses: [...OPEN_COMPLAINT_STATUSES, ...CLOSED_COMPLAINT_STATUSES],
    desc: true,
  },
];

export default async function ComplaintsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { phone, elevated } = await currentSession();
  if (!phone) redirect("/login?next=%2Fadmin%2Fcomplaints");
  if (!isModerator(phone)) return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (!elevated) return <NeedsElevationScreen />;

  const { view } = await searchParams;
  const active = VIEWS.find((v) => v.key === view) ?? VIEWS[0];

  // Fetch inside the try, render outside it — see the note in the reports
  // page: JSX built in a try block is not rendered there, so a render-time
  // throw would escape the catch.
  let rows;
  try {
    rows = await complaints(
      phone,
      active.statuses,
      active.desc ? "desc" : "asc",
    );
  } catch (e) {
    if (e instanceof NeedsElevation) return <NeedsElevationScreen />;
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
          سجل الشكاوى الرسمي للمنصة. الإجراءات المعلنة على صفحة الشكاوى تلزمنا
          بأول رد خلال يوم عمل واحد وبالإغلاق خلال ٥ أيام عمل من تاريخ القيد —
          والعداد بجانب كل شكوى هو عمرها الفعلي. ما تكتبه في «ما يُسجَّل في
          السجل» يظهر لمقدم الشكوى نصاً كما هو ويصله في رسالة، ويُسجَّل باسمك
          وتاريخه ولا يمكن حذفه.
        </>
      }
    >
      {/* The register has two halves and both must be reachable. */}
      <nav
        aria-label="عرض السجل"
        className="mb-7 flex flex-wrap gap-2 border-b border-line/70 pb-5"
      >
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={v.key === "open" ? "/admin/complaints" : `/admin/complaints?view=${v.key}`}
            spinner={false}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-fast ${
              v.key === active.key
                ? "bg-accent text-white"
                : "border border-line text-ink-muted hover:border-accent/50 hover:text-accent"
            }`}
          >
            {v.label}
          </Link>
        ))}
        <span className="ms-auto self-center text-sm tabular-nums text-ink-faint">
          {rows.length} شكوى
        </span>
      </nav>

      <ComplaintQueue initial={rows} view={active.key} />
    </AdminShell>
  );
}
