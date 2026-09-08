// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What a listing shows when it has nothing to list.
 *
 * The pages this replaces printed one grey sentence — `<p class="mt-10
 * text-center text-ink-faint">لا توجد نتائج</p>` — into an otherwise blank
 * page. On a phone that is fine, because the filter that produced it is still
 * on screen a thumb's width away. On a desktop the filters are at the top of a
 * 900px-tall empty rectangle, and a lone grey line in the middle of it reads as
 * a broken page rather than as an answer.
 *
 * So: a plate, a heading that says what happened, a line that says what to do,
 * and the action that does it.
 */
export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="in-view mx-auto flex max-w-md flex-col items-center rounded-panel border border-dashed border-line px-6 py-14 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent"
      >
        {icon ?? (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
        )}
      </span>
      <p className="mt-5 text-h3 font-bold">{title}</p>
      {hint && (
        <p className="mt-2 leading-relaxed text-ink-muted">{hint}</p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
