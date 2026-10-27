// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { ElevateByBuild } from "@/components/admin/ElevateByBuild";

/**
 * The "not a moderator" state — a real state, not an empty list.
 *
 * The rules answer a non-moderator's read with `permission-denied`, and
 * rendering that as "no reports" would tell someone the queue is clear when
 * they simply cannot see it. That is the difference between a quiet night and
 * a blind spot.
 */
export function NotAllowed() {
  return (
    <main className="grid min-h-[calc(100dvh-var(--header-h))] place-items-center px-5 py-20">
      <div className="panel max-w-md p-10 text-center shadow-lift">
        <span
          aria-hidden="true"
          className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent"
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="10" width="16" height="11" rx="2.5" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          </svg>
        </span>
        <h1 className="mt-6 text-h2 font-bold">هذه الصفحة للمشرفين</h1>
        <p className="mt-3 leading-relaxed text-ink-muted">
          تعذر تحميل البيانات — تأكد أنك مسجل الدخول بحساب مشرف.
        </p>
        <Link href="/" className="btn btn-primary mt-7">
          العودة للرئيسية
        </Link>
      </div>
    </main>
  );
}

/**
 * The "you are a moderator, but you have not stepped up" state.
 *
 * A distinct screen from {@link NotAllowed} on purpose. The two mean opposite
 * things to the person reading them — "this is not for you" versus "prove it is
 * you" — and showing a moderator the first when they need the second reads as
 * having lost access, which is exactly the sort of thing that gets worked
 * around rather than done.
 */
export function NeedsElevationScreen() {
  return (
    <main className="grid min-h-[calc(100dvh-var(--header-h))] place-items-center px-5 py-20">
      <div className="panel w-full max-w-md p-10 text-center shadow-lift">
        <span
          aria-hidden="true"
          className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent"
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="10" width="16" height="11" rx="2.5" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
            <path d="M12 14v3" />
          </svg>
        </span>
        <h1 className="mt-6 text-h2 font-bold">التحقق بخطوتين</h1>
        <p className="mt-3 leading-relaxed text-ink-muted">
          أدخل الرمز من تطبيق المصادقة للدخول إلى لوحة الإشراف. تنتهي صلاحية
          الدخول بعد ١٢ ساعة.
        </p>
        <ElevateByBuild />
      </div>
    </main>
  );
}

export function AdminShell({
  title,
  lede,
  truncatedAt,
  unit = "طلباً",
  children,
}: {
  title: string;
  /** The reviewing guidance for this queue: what to check before approving. */
  lede?: React.ReactNode;
  /** Set when the queue came back full: the page size, so the notice can name
   *  it. Passed in rather than imported, so this stays free of the server-only
   *  data module. */
  truncatedAt?: number;
  /** What the queue counts, for the truncation notice. The property queue
   *  reviews إعلانات, not طلبات, and a shared shell that says "طلباً" on every
   *  queue is a shell that made one of them read wrong. */
  unit?: string;
  children: React.ReactNode;
}) {
  return (
    <main>
      <Container width="site" className="pb-[var(--section-y)] pt-8">
        <Breadcrumbs markup={false}
          items={[
            { label: "لوحة الإشراف", href: "/admin" },
            { label: title },
          ]}
        />
        <div className="mt-4 border-b border-line/70 pb-6">
          <h1 className="text-h2 font-extrabold">{title}</h1>
          {lede && (
            <p className="mt-2.5 max-w-2xl leading-relaxed text-ink-muted">{lede}</p>
          )}
        </div>
      {/* A queue with a ceiling has to admit to it. The hub's counters come from
          a `count()` aggregation over the whole collection, so without this a
          moderator reads "128" on one screen, counts 100 on the next, and has no
          way to tell a backlog from a bug. */}
        {truncatedAt !== undefined && (
          <p className="mt-6 rounded-2xl border border-accent/20 bg-accent-soft px-4 py-3 text-sm font-medium text-accent">
            يعرض هذا الجدول {truncatedAt} {unit} فقط، وقد يكون هناك المزيد. راجع
            المعروض لتظهر البقية.
          </p>
        )}
        <div className="pt-7">{children}</div>
      </Container>
    </main>
  );
}

/**
 * A queue whose reads are not on the new backend yet (W-12a): on a build for it the page says so and reads nothing,
 * never Firebase's records under a sign-in Firebase does not hold. Each queue's own batch (W-12b..h) replaces this.
 */
export function NotWiredScreen({ title }: { title: string }) {
  return (
    <AdminShell title={title}>
      <p className="leading-relaxed text-ink-muted">هذه القائمة لم تنتقل إلى النظام الجديد بعد.</p>
    </AdminShell>
  );
}
