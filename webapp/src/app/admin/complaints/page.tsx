// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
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
import { ComplaintQueueApi } from "@/components/admin/ComplaintQueueApi";
import { complaintQueuePostgres } from "@/lib/data/complaintQueuePostgres";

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

/** What the register is and what a moderator's words do, said above it on either build. */
const LEDE = (
  <>
    سجل الشكاوى الرسمي للمنصة. الإجراءات المعلنة على صفحة الشكاوى تلزمنا
    بأول رد خلال يوم عمل واحد وبالإغلاق خلال ٥ أيام عمل من تاريخ القيد —
    والعداد بجانب كل شكوى هو عمرها الفعلي. ما تكتبه في «ما يُسجَّل في
    السجل» يظهر لمقدم الشكوى نصاً كما هو ويصله في رسالة، ويُسجَّل باسمك
    وتاريخه ولا يمكن حذفه.
  </>
);

export default async function ComplaintsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; cursor?: string | string[] }>;
}) {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Fcomplaints");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  const { view, cursor } = await searchParams;
  const active = VIEWS.find((v) => v.key === view) ?? VIEWS[0];

  // On the new backend (W-12h): core's Q7, the view's half, a page of fifty, newest registered first, as the
  // moderator; a case's file is Q8 and the decision Q9, both from the browser. Nothing of Firebase's is read.
  if (gate.state === "api") {
    const after = typeof cursor === "string" && cursor !== "" ? cursor : null;
    const page = await complaintQueuePostgres(active.key, after);
    if (!page) redirect(`/login?next=${encodeURIComponent(active.key === "open" ? "/admin/complaints" : `/admin/complaints?view=${active.key}`)}`);
    return (
      <AdminShell title="الشكاوى" unit="شكوى" lede={LEDE}>
        <ViewNav active={active.key} count={page.rows.length} partial={after !== null || page.next !== null} />
        {/* Keyed by what was read: a view or a page is a new list, never the last one's rows kept by React's state. */}
        <ComplaintQueueApi key={`${active.key}:${after ?? ""}`} initial={page.rows} view={active.key} next={page.next} paged={after !== null} />
      </AdminShell>
    );
  }
  const { phone } = gate;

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
      lede={LEDE}
    >
      {/* The register has two halves and both must be reachable. */}
      <ViewNav active={active.key} count={rows.length} />

      <ComplaintQueue initial={rows} view={active.key} />
    </AdminShell>
  );
}

/**
 * The register's halves, on either build: the open work, the closed record, the whole. `partial`: the count is one page
 * of a view that has more (the new backend's pages of fifty), and says so — not the view's size (W-12 n2).
 */
function ViewNav({ active, count, partial = false }: { active: View; count: number; partial?: boolean }) {
  return (
    <nav
      aria-label="عرض السجل"
      className="mb-7 flex flex-wrap gap-2 border-b border-line/70 pb-5"
    >
      {/* A document load, never a client navigation: Back to a list left by one draws it as first read, decided
          cases among it with their buttons live, and the half, keyed to its address, starts again from that copy
          (rev11's PR-a, on the reports queue). */}
      {VIEWS.map((v) => (
        <a
          key={v.key}
          href={v.key === "open" ? "/admin/complaints" : `/admin/complaints?view=${v.key}`}
          className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-fast ${
            v.key === active
              ? "bg-accent text-white"
              : "border border-line text-ink-muted hover:border-accent/50 hover:text-accent"
          }`}
        >
          {v.label}
        </a>
      ))}
      <span className="ms-auto self-center text-sm tabular-nums text-ink-faint">
        {count} شكوى{partial && " في هذه الصفحة"}
      </span>
    </nav>
  );
}
