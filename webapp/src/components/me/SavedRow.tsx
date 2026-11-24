// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * A saved section's list (worker V12, 19 Nov 2026; shared by «المفضلة» and «الطلبات المحفوظة»). Below sm a section of more than one card is
 * one row that scrolls sideways card by card (globals.css `.snap-row`, as the home's strips), so nine saved things are four rows rather than
 * nine cards stacked (390: 4,823 -> 3,241px); a lone card keeps the row's whole width. From sm the two-column grid it always was. No
 * `grid-cols-1`: as a utility it would win over the row. `wide` is a card that needs its name column (a contractor, a project), as the home
 * gives its contractors.
 */
export function SavedRow({ count, wide = false, children }: { count: number; wide?: boolean; children: React.ReactNode }) {
  return (
    <ul
      className={`${count > 1 ? "snap-row " : ""}mt-5 grid gap-6 max-sm:gap-4 sm:grid-cols-2`}
      style={wide ? ({ "--snap-item": "88%" } as React.CSSProperties) : undefined}
    >
      {children}
    </ul>
  );
}
