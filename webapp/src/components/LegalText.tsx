/**
 * Renders a published legal text as paragraphs.
 *
 * `whitespace-pre-line` rather than `dangerouslySetInnerHTML`: these strings
 * come from the repo, not from a user, but rendering them as markup would set
 * the precedent — and the only thing the source has is line breaks anyway.
 */
export function LegalText({ text }: { text: string }) {
  return (
    <div className="mt-6 max-w-[68ch] whitespace-pre-line leading-[1.9] text-ink-muted">
      {text}
    </div>
  );
}
