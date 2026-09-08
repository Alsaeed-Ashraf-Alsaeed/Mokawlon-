// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Renders a published legal text as paragraphs.
 *
 * `whitespace-pre-line` rather than `dangerouslySetInnerHTML`: these strings
 * come from the repo, not from a user, but rendering them as markup would set
 * the precedent — and the only thing the source has is line breaks anyway.
 */
export function LegalText({ text }: { text: string }) {
  return (
    // `text-lede` and a 1.9 line height: a legal document is the one thing on
    // this site somebody actually reads end to end, and the 14px body size the
    // rest of the product uses is a size for scanning cards, not for prose.
    <div className="whitespace-pre-line text-lede leading-[1.9] text-ink-muted">
      {text}
    </div>
  );
}
