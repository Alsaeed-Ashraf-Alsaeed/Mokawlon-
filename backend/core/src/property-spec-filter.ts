// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The board's filter on the questions of the ONE type picked (pfields batch 4; the owner, 19 Nov 2026, first-hand:
// «this will affect the filters in all the properties so that now the user will pick a room in the filters so the
// filters should show the filters that are linked to that type only»). G1 and the map (G3) take it as `spec`, one
// small JSON object:
//
//     {"furnished":["مفروشة"],"elevator":true,"streetWidth":{"min":15},"floorNumber":{"max":3}}
//
// THE CATALOGUE IS THE GATE, the one G5 publishes through (`declaredSpecs`, property-detail.ts): a key the type does
// not declare under this offer group is refused, so a stored answer the page does not show — a key the type dropped
// (kept by `keptSpecs` on an edit), or one from another type — cannot be found by filtering for it. And only what a
// page can show as a fact is filterable:
//
//   choice / multiChoice   a list of its declared options (any of them)
//   boolean                true («must have»)
//   integer / decimal      {"min"} and/or {"max"}, inside the declared range; the clause binds the range as well,
//                          so a value the page drops for being out of range (a phone typed into a count) is never
//                          matched, and a bound cannot be used to bisect it
//   text                   never: licence numbers and free text are not filters (the owner, 13 Nov 2026: no
//                          licence number to a viewer)
//
// The four counts are refused here too: rooms, bedrooms, bathrooms and floors have their own columns (0204, 0209)
// and their own filters (`rooms`, `baths`, `floors`), and a second way to ask would be a second meaning.
//
// Refused means 400 `bad_spec_filter`, never ignored: a filter dropped in silence WIDENS the board, and the phone
// would draw the wider answer as the narrow one.
import { COUNT_KEYS, ROOMS_KEY_BY_TYPE, type SpecFilter } from './properties.ts';
import { declaredSpecs } from './property-detail.ts';
import { type Catalogue } from './spec-filter.ts';

/**
 * At most this many questions in one filter, and the map function's bound too (0490). The app's drawer can apply up
 * to ten at once (a villa, a duplex or a palace for rent: `kTypeFilters` in
 * mobile-app/lib/data/properties/type_filters.dart, whose test holds every type to this number), so a person who
 * taps every one of them is answered, never refused.
 */
export const SPEC_FILTER_MAX = 12;

export class BadSpecFilterError extends Error {
  // Assigned explicitly, never a parameter property: strip-only mode will not synthesise it (cursor.ts).
  readonly code: string;
  readonly reason: string;
  constructor(reason: string) {
    super(`spec filter refused: ${reason}`);
    this.code = 'bad_spec_filter';
    this.reason = reason;
  }
}

/** What the filter is read against: the board's own type, group and offer, and the raw `spec`. */
export interface SpecFilterAsk {
  type?: string;
  types?: readonly string[];
  offerGroup?: string;
  spec: string;
}

/** The counts' keys, which have filters of their own. */
const COUNTS: ReadonlySet<string> = new Set<string>([...COUNT_KEYS, ...Object.values(ROOMS_KEY_BY_TYPE)]);

/**
 * `spec` checked against what the type declares, as filters `boardFilterWhere` can write. Throws
 * `BadSpecFilterError` for anything it would have to guess at.
 */
export function parseSpecFilter(cat: Catalogue, q: SpecFilterAsk): SpecFilter[] {
  // ONE TYPE. A group's types do not share their questions (a flat's floor is not a building's), so a filter over
  // several would mean something different on each.
  if (q.type === undefined || q.types !== undefined) {
    throw new BadSpecFilterError('a spec filter takes exactly one type');
  }
  let raw: unknown;
  try { raw = JSON.parse(q.spec); } catch { throw new BadSpecFilterError('spec is not JSON'); }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadSpecFilterError('spec is not an object');
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length < 1 || entries.length > SPEC_FILTER_MAX) {
    throw new BadSpecFilterError(`spec takes 1 to ${SPEC_FILTER_MAX} questions, not ${entries.length}`);
  }
  const declared = declaredSpecs(cat, q.type, q.offerGroup ?? null);
  if (declared === null) throw new BadSpecFilterError(`${q.type} is not a property type`);

  const out: SpecFilter[] = [];
  for (const [key, value] of entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (COUNTS.has(key)) throw new BadSpecFilterError(`${key} is a count with a filter of its own`);
    const field = declared.get(key);
    if (field === undefined) throw new BadSpecFilterError(`${key} is not a question of ${q.type} here`);
    switch (field.kind) {
      case 'choice':
      case 'multiChoice': {
        if (!Array.isArray(value) || value.length < 1) {
          throw new BadSpecFilterError(`${key} takes a list of its options`);
        }
        const picked = new Set<string>();
        for (const v of value) {
          if (typeof v !== 'string' || !field.options.includes(v) || picked.has(v)) {
            throw new BadSpecFilterError(`${key}: each value is one of its options, once`);
          }
          picked.add(v);
        }
        out.push(field.kind === 'choice'
          ? { key, op: 'choice', values: [...picked] }
          : { key, op: 'choices', values: [...picked], options: [...field.options] });
        break;
      }
      case 'boolean':
        if (value !== true) throw new BadSpecFilterError(`${key} takes true`);
        out.push({ key, op: 'yes' });
        break;
      case 'integer':
      case 'decimal': {
        // AN OPEN RANGE IS NOT FILTERED: the declared range is what keeps a dropped value out of reach, so a number
        // question without one has nothing to bind. Measured 19 Nov 2026: every property number declares both ends.
        if (field.min === null || field.max === null) {
          throw new BadSpecFilterError(`${key} declares no range`);
        }
        if (value === null || typeof value !== 'object' || Array.isArray(value)) {
          throw new BadSpecFilterError(`${key} takes {"min"} and/or {"max"}`);
        }
        const bounds = value as Record<string, unknown>;
        const names = Object.keys(bounds);
        if (names.length < 1 || names.some((n) => n !== 'min' && n !== 'max')) {
          throw new BadSpecFilterError(`${key} takes {"min"} and/or {"max"}`);
        }
        const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
        const lo = Object.hasOwn(bounds, 'min') ? finite(bounds.min) : field.min;
        const hi = Object.hasOwn(bounds, 'max') ? finite(bounds.max) : field.max;
        if (lo === null || hi === null || lo < field.min || hi > field.max || lo > hi) {
          throw new BadSpecFilterError(`${key}: from ${field.min} to ${field.max}`);
        }
        out.push({ key, op: 'between', lo, hi });
        break;
      }
      default:
        // `text`, and any kind a later catalogue adds before this learns it.
        throw new BadSpecFilterError(`${key} is written text and is not a filter`);
    }
  }
  return out;
}
