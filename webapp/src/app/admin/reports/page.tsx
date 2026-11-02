// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { reports, NotAModerator,
  NeedsElevation, QUEUE_LIMIT } from "@/lib/data/moderation";
import { AdminShell, NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { ReportQueue } from "@/components/admin/ReportQueue";
import { ReportQueueApi } from "@/components/admin/ReportQueueApi";
import { reportQueuePostgres } from "@/lib/data/reportQueuePostgres";
import { REPORT_TABS, reportTab, reportsHref, type ReportTab } from "@/lib/models/reportQueueApi";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "البلاغات", robots: { index: false, follow: false } };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[]; cursor?: string | string[] }> }) {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin%2Freports");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;
  // On the new backend (W-12b): core's O2, the tab's status, a page of fifty, newest filed first, as the moderator; the
  // decision is the API's O3, from the browser. Nothing of Firebase's is read. The app's three tabs (PARITY-REPORTS).
  if (gate.state === "api") {
    const { status, cursor } = await searchParams;
    const tab = reportTab(status);
    const after = typeof cursor === "string" && cursor !== "" ? cursor : null;
    const page = await reportQueuePostgres(tab, after);
    if (!page) redirect(`/login?next=${encodeURIComponent(reportsHref(tab))}`);
    return (
      <AdminShell title="البلاغات">
        <TabNav active={tab} />
        {/* Keyed by what was read: a tab or a page is a new list, never the last one's rows kept by React's state. */}
        <ReportQueueApi key={`${tab}:${after ?? ""}`} initial={page.rows} tab={tab} next={page.next} paged={after !== null} />
      </AdminShell>
    );
  }
  const { phone } = gate;

  // Fetch inside the try, render outside it: JSX built in a try block is not
  // actually rendered there, so a render-time throw would escape the catch.
  let rows;
  try {
    rows = await reports(phone);
  } catch (e) {
    if (e instanceof NeedsElevation) return <NeedsElevationScreen />;
    if (e instanceof NotAModerator) return <NotAllowed />;
    throw e;
  }

  return (
    <AdminShell title="البلاغات" truncatedAt={rows.length === QUEUE_LIMIT ? QUEUE_LIMIT : undefined}>
      <ReportQueue initial={rows} />
    </AdminShell>
  );
}

/** The app's three tabs, one of O2's statuses each, in its words. */
function TabNav({ active }: { active: ReportTab }) {
  return (
    <nav aria-label="حالة البلاغ" className="mb-7 flex flex-wrap gap-2 border-b border-line/70 pb-5">
      {/* A document load, never a client navigation: Back to a list left by one draws it as first read, decided
          reports among it with their verdicts live, and this half, keyed to its address, starts again from that copy
          (rev11, PR-a). */}
      {REPORT_TABS.map((t) => (
        <a
          key={t.key}
          href={reportsHref(t.key)}
          aria-current={t.key === active ? "page" : undefined}
          className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-fast ${
            t.key === active
              ? "bg-accent text-white"
              : "border border-line text-ink-muted hover:border-accent/50 hover:text-accent"
          }`}
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}
