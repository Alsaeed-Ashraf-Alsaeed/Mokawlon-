// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A staged quote's milestone ids — the app's `nextStageId` (quote_form.dart), said the same way.
 *
 * A new milestone takes the id after the largest `p<n>` in use, never one counted from the list's
 * length: after «p2» is removed from p1, p2, p3 the length says «p3», which is still there. Two
 * milestones with one id are one key twice, and the API refuses the whole save for it (0303
 * `duplicate_stage`) with a sentence nobody can act on — the ids are never shown. An id of another
 * shape never matches `p<n>`, so it cannot collide with the next one.
 */
export function nextStageId(stages: readonly { id: string }[]): string {
  let top = 0;
  for (const s of stages) {
    const m = /^p(\d+)$/.exec(s.id);
    if (m) top = Math.max(top, Number(m[1]));
  }
  return `p${top + 1}`;
}

/**
 * Every milestone with an id and none twice, in order — a milestone that arrived without one (an
 * older document) takes the next free id rather than one counted from its position, which could
 * be another milestone's.
 */
export function withStageIds<T extends { id: string }>(stages: readonly T[]): T[] {
  const out: T[] = [];
  for (const s of stages) {
    const taken = out.some((o) => o.id === s.id);
    out.push(s.id && !taken ? s : { ...s, id: nextStageId([...stages, ...out]) });
  }
  return out;
}
