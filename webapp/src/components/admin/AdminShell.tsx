import { AppLink as Link } from "@/components/nav/AppLink";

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
    <main className="mx-auto max-w-md px-4 pb-16 pt-16 text-center">
      <h1 className="text-xl font-bold">هذه الصفحة للمشرفين</h1>
      <p className="mt-2 leading-relaxed text-ink-muted">
        تعذر تحميل البيانات — تأكد أنك مسجل الدخول بحساب مشرف.
      </p>
      <Link href="/" className="mt-6 inline-block text-accent">
        العودة للرئيسية
      </Link>
    </main>
  );
}

export function AdminShell({
  title,
  truncatedAt,
  children,
}: {
  title: string;
  /** Set when the queue came back full: the page size, so the notice can name
   *  it. Passed in rather than imported, so this stays free of the server-only
   *  data module. */
  truncatedAt?: number;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <nav aria-label="مسار" className="text-sm text-ink-faint">
        <Link href="/admin" className="hover:text-accent">
          لوحة الإشراف
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-muted">{title}</span>
      </nav>
      <h1 className="mt-2 text-2xl font-bold">{title}</h1>
      {/* A queue with a ceiling has to admit to it. The hub's counters come from
          a `count()` aggregation over the whole collection, so without this a
          moderator reads "128" on one screen, counts 100 on the next, and has no
          way to tell a backlog from a bug. */}
      {truncatedAt !== undefined && (
        <p className="mt-3 rounded-card bg-tint px-3.5 py-2.5 text-sm text-accent">
          يعرض هذا الجدول {truncatedAt} طلباً فقط، وقد يكون هناك المزيد. راجع
          المعروض لتظهر البقية.
        </p>
      )}
      {children}
    </main>
  );
}
