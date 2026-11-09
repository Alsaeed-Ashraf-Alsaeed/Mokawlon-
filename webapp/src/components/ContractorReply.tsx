// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * The contractor's one answer under a review: as the server draws an answered review (`ReviewItem`), and as the reply
 * widget draws the answer it has just posted (`ReviewReplyLive`), in place. The widget does not wait for the page to
 * be drawn again: a review «عرض المزيد» added is not redrawn by a refresh, and the profile is an hourly render.
 */
export function ContractorReply({ text }: { text: string }) {
  return (
    <div className="ms-6 mt-4 rounded-2xl border-s-2 border-accent/30 bg-accent-soft/60 p-4">
      <p className="text-xs font-bold text-accent">رد المقاول</p>
      <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
        {text}
      </p>
    </div>
  );
}
