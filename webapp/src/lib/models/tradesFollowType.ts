// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A project's trades follow its type, as the app's form has them (mobile-app/lib/data/projects/trades_follow_type.dart,
 * phone's c56ef692 and af95422d, 9 Nov). The form seeded the trades only while the list was empty, so a type changed in
 * the same form, or a restored draft, kept the earlier type's: a steel hangar went out to plumbers, and a steel
 * contractor filtering by trade never saw it.
 */
import { PROJECT_TYPES, type ProjectTypeSpec } from "@/lib/generated/projectSchema";

/**
 * The trades when the type goes from `from` (undefined: none picked yet) to `to`: the old type's trades go and the new
 * type's come; a trade the customer added by hand (one `from` does not seed) stays, first, so the cut at `max` never
 * takes their own choice before a suggestion. The same type picked again changes nothing, unless the list is empty.
 */
export function tradesOnTypeChange({ current, from, to, max }: {
  current: readonly string[];
  from: ProjectTypeSpec | undefined;
  to: ProjectTypeSpec;
  max: number;
}): string[] {
  if (from?.key === to.key && current.length > 0) return [...current];
  const seededByOld = new Set(from ? from.trades : []);
  const next: string[] = [];
  for (const t of [...current.filter((t) => !seededByOld.has(t)), ...to.trades]) {
    if (next.length === max) break;
    if (!next.includes(t)) next.push(t);
  }
  return next;
}

/**
 * The trades a restored draft, or a project opened for editing, brings back for `type`: as saved, unless none was
 * saved, or they are exactly ANOTHER type's seed (what the old form left when the type changed under trades seeded for
 * the first one), and then the type's, as a first pick seeds them. A list the customer chose is kept, even one with
 * none of the type's own trades.
 */
export function tradesFromSaved({ saved, type, max }: {
  saved: readonly string[];
  type: ProjectTypeSpec | undefined;
  max: number;
}): string[] {
  if (!type) return saved.slice(0, max);
  const held = new Set(saved);
  const anotherTypesSeed = Object.values(PROJECT_TYPES).some((other) => {
    const seed = other.trades.slice(0, max);
    return other.key !== type.key && held.size === seed.length && seed.every((t) => held.has(t));
  });
  if (saved.length === 0 || anotherTypesSeed) return type.trades.slice(0, max);
  return saved.slice(0, max);
}
