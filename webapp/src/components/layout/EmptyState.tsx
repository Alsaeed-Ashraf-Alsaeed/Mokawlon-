// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 * and the action that does it. On glass over a faint dot field, the icon
 * floating on a soft ring of the brand's light.
 */
export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  hint?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="in-view-scale relative isolate mx-auto flex max-w-md flex-col items-center overflow-hidden rounded-panel border border-dashed border-accent/25 bg-surface/70 px-6 py-14 text-center">
      <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10 opacity-60" />
      <span
        aria-hidden="true"
        className="animate-float-y grid size-16 place-items-center rounded-[1.4rem] bg-accent-soft text-accent shadow-[0_0_0_8px_color-mix(in_srgb,var(--color-accent-soft)_55%,transparent),var(--shadow-glow)]"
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
