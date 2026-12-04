// منصة مقاولون — the shared half of publishing a `specs` blob.
//
// `specs` is `jsonb` written verbatim from Firestore under a CHECK that asks
// only for an object of at most 40 keys, so anything a client posted is in
// there. Two endpoints have to publish one — G5 for a property, D2 for a
// request — and `fast-json-stringify` cannot help, because the permitted key
// set depends on the row: 139 keys across 45 property types, 93 across 15
// project types. Declaring either union would admit every key to every row,
// which is a filter in name only.
//
// So the catalogue is the filter, and this file is the part that does not vary:
// loading `spec_fields`, knowing which owners are REAL types, composing an
// allowed set from a list of owners, and validating one value against its
// declared kind. What varies — WHICH owners compose a given row — stays with
// the endpoint, because it mirrors a different function in the generated schema
// for each catalogue.
//
// ## THE OWNER COLUMN IS NOT A TYPE COLUMN, in both catalogues
//
// `gen-seeds.mjs` writes each source of the generated form under its own
// `owner_key`, and only some of those are types:
//
//     property    48 owners =  45 types + COMMON, BUILT, RENT
//     project     21 owners =  15 types + COMMON, SITE, TIMELINE,
//                              EXECUTION, SUPPLY_SCOPE, PROFESSIONAL
//     listing    150 owners = 144 types + COMMON, MACHINE, UNIT,
//                              SUPPLY, RENT, WANTED
//
// (Counts as measured when this was written. Types are added to the
// catalogues and nothing keeps these numbers in step: the shape is the point,
// not the counts.)
//
// Reading one owner's key set therefore misses every shared field, and the
// population that goes missing is not marginal: 8 of 139 property keys, 33 of
// 93 project keys and 33 of 221 listing keys are declared under no real type.
//
// ONE KEY IN ONE CATALOGUE SPANS THE BOUNDARY, and it is why `compose`'s
// first-declaration-wins rule is not merely unexercised. `listing.powerSource`
// is declared under MACHINE and under five real types, so the merge really does
// arbitrate it — and all six declarations are byte-identical, so the order
// decides nothing. Measured across all three catalogues: 4 keys carry
// disagreeing declarations (`listing.application`, `project.bathroomCount`,
// `property.unitTypes`, `property.unitsCount`) and every one of them is
// type-versus-type, which `byOwner` keeps apart. So the invariant that makes the
// merge safe is not "no key spans the boundary" — that is false for listings —
// but "every key that DOES span it agrees with itself". It fails
// CLOSED, which is why nothing catches it — a request would simply publish a
// third fewer specs than it holds, and no test that does not know the number
// would notice. (`mokawlon-fa` found it on the property side; the project
// figure is worse and is the reason this file exists rather than a second copy
// of the same logic.)
import { type Queryer } from './properties.ts';

export type SpecKind = 'integer' | 'decimal' | 'boolean' | 'choice' | 'multiChoice' | 'text';

export interface SpecField {
  kind: SpecKind;
  options: readonly string[];
  min: number | null;
  max: number | null;
}

export interface Catalogue {
  /** Keyed by `owner_key`, which includes the pseudo-groups. */
  byOwner: Map<string, Map<string, SpecField>>;
  /**
   * The REAL types, and their group.
   *
   * This is the test of whether an owner key is a type — `byOwner` is not,
   * because the pseudo-groups are in it. Without the distinction a row whose
   * type column said `COMMON` would find a key set and collect every shared
   * field, which is the union this composition exists to avoid handing out.
   */
  groupOf: Map<string, string>;
}

/**
 * Read one catalogue and the types it belongs to.
 *
 * `typesTable` and `groupColumn` are interpolated into the statement and are
 * therefore taken from a CLOSED SET in the caller, never from a request. They
 * are identifiers, which cannot be parameters.
 */
export async function readCatalogue(
  db: Queryer, catalogue: 'property' | 'project' | 'listing',
  typesTable: 'property_types' | 'project_types' | 'listing_types',
  groupColumn: string,
): Promise<Catalogue> {
  const { rows } = await db.query(
    `SELECT owner_key, key, kind, options, min_value, max_value
       FROM spec_fields WHERE catalogue = $1`, [catalogue]);
  const groups = await db.query(`SELECT key, ${groupColumn} FROM ${typesTable}`);

  const cat: Catalogue = { byOwner: new Map(), groupOf: new Map() };
  // BY THE COLUMN'S OWN NAME, NOT THROUGH AN ALIAS. The first version selected
  // `${groupColumn} AS grp` and read `row.grp`, which is correct against a real
  // database and wrong against every test fake — a fake hands back the rows the
  // REAL query returns, keyed `group_key`, so `String(row.grp)` was the string
  // 'undefined' and every type's group became that. Two of G5's tests caught it,
  // which is the value of extracting under an existing suite.
  for (const g of groups.rows) cat.groupOf.set(String(g.key), String(g[groupColumn]));
  for (const r of rows) {
    const owner = String(r.owner_key);
    if (!cat.byOwner.has(owner)) cat.byOwner.set(owner, new Map());
    cat.byOwner.get(owner)!.set(String(r.key), {
      kind: String(r.kind) as SpecKind,
      options: Array.isArray(r.options) ? r.options.map((o) => String(o)) : [],
      // `numeric` arrives from `pg` as a string, so this is Number(), not a cast.
      min: r.min_value === null || r.min_value === undefined ? null : Number(r.min_value),
      max: r.max_value === null || r.max_value === undefined ? null : Number(r.max_value),
    });
  }
  return cat;
}

/**
 * The allowed key set for one row: its own type's fields plus each named
 * pseudo-group, in order.
 *
 * FIRST DECLARATION WINS, and that rule is currently never exercised in either
 * catalogue — measured, no key is declared under both a real type and a
 * pseudo-group, nor under two pseudo-groups. So the order below decides nothing
 * today. It is pinned in the db suites, because the day a seed introduces an
 * overlap this becomes a live decision about whose min/max applies and it should
 * be made deliberately rather than inherited from the order of a few lines.
 */
export function compose(
  cat: Catalogue, type: string, extraOwners: readonly string[],
): Map<string, SpecField> | null {
  // AN OWNER THAT IS NOT A TYPE PUBLISHES NOTHING. `groupOf` holds only real
  // types, so a row claiming to be a `COMMON` gets no key set at all rather than
  // every shared field. Both tables carry a FK that already refuses such a row;
  // this is the second lock, and it is here because a function that treated a
  // pseudo-group as a type would contradict its own reason for merging them.
  if (!cat.groupOf.has(type)) return null;
  const own = cat.byOwner.get(type);
  const allowed = new Map(own ?? []);
  for (const owner of extraOwners) {
    for (const [k, f] of cat.byOwner.get(owner) ?? []) if (!allowed.has(k)) allowed.set(k, f);
  }
  return allowed;
}

/**
 * «أخرى», THE ANSWER A FORM ADDS TO EVERY CHOICE (owner, 10 Nov 2026: "add other with every select").
 *
 * It is not one of a field's declared options and never will be — the options are stored verbatim and
 * append-only — so it is a reserved SHAPE: the prefix «أخرى: » and what the customer wrote, 1 to 100 characters
 * after trimming, in the same flat `specs` entry (no new key, so the 40/50-key cap is untouched). The
 * mobile app's `otherAnswer` in `spec_field.dart` writes exactly this.
 *
 * NARROW ON PURPOSE, because it is the one place a `choice` holds text the catalogue does not bound:
 *   * the prefix is exact, and what follows is trimmed BEFORE it is measured (an all-space answer is empty);
 *   * a control character (a newline, a tab, NUL) or a bidi / invisible format character (LRM, RLM, the
 *     embeddings and overrides U+202A–202E, the isolates U+2066–2069, U+061C, the zero-width and word-joiner
 *     marks) is refused whole, so an answer cannot reorder or hide the text around it on a page;
 *   * the stored value is the CANONICAL form, trimmed, so two spellings of one answer are one.
 * It is free text, so it has the same measured phone gap the `text` arm documents (see the note in
 * `property-detail.ts`): a phone typed into it reaches the page exactly as one typed into `description` does.
 * That is the same class of exposure, not a new one.
 */
export const OTHER_PREFIX = 'أخرى: ';
export const OTHER_TEXT_MAX = 100;
const OTHER_FORBIDDEN = /[\p{Cc}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/u;

/** The canonical stored form of a written «أخرى», or null when `v` is not one. */
export function otherAnswer(v: unknown): string | null {
  if (typeof v !== 'string' || !v.startsWith(OTHER_PREFIX)) return null;
  const text = v.slice(OTHER_PREFIX.length).trim();
  if (text.length < 1 || text.length > OTHER_TEXT_MAX) return null;
  if (OTHER_FORBIDDEN.test(text)) return null;
  return OTHER_PREFIX + text;
}

export interface FilterOptions {
  /**
   * Whether a `choice` may be «أخرى: …» and a `multiChoice` may hold one such entry among its options.
   * FALSE BY DEFAULT: a caller that is not named strict stays exactly as strict as before. True for the property,
   * project and goods catalogues, on the paths that show the owner's own answers (a good since 25 Nov 2026, on the
   * owner's GO, goods plan §7.4: its page is public, like a property's), and never on a page the public reads once a
   * project is off the open board (`publicOffBoardSpecs`), where free text is the parties' (owner, 4 Oct 2026).
   */
  allowOther?: boolean;
  /**
   * Keys that never take a written «أخرى», whatever `allowOther` says: the catalogue's questions the board folds onto
   * stored columns, where an answer with no fold would hide the row from its own filter (goods: `LISTING_FOLDED_KEYS`,
   * listing-detail.ts). Absent for every other caller.
   */
  otherNotFor?: ReadonlySet<string>;
  /**
   * Whether an `integer` question that is handed a number with a fraction (`4500.5`, `'4500.5'`, `2018.7`) is REFUSED —
   * [filterValues] throws [SpecNotWhole] naming the key — instead of storing the fraction as it does today. FALSE BY
   * DEFAULT, and passed `true` only by the doors that WRITE `specs` (a good's create and edit, a project's `check()`),
   * never by a reader: a fraction already stored must still be shown as stored, and a reader that refused it would answer
   * a page that only shows with `400 spec_not_whole`, the write door's sentence on a read. RANGE FIRST: the refusal is for a value that would otherwise have been KEPT, so an out-of-range
   * fraction stays the silent drop it has always been. A `decimal` question is never touched, and a value that is whole
   * once parsed (`4500.0`, `'4500.0'`, `-0`) is kept: a server cannot see how a number was typed.
   */
  wholeIntegers?: boolean;
}

/** The code of the refusal [SpecNotWhole] carries and the API's one error handler answers with: spelled HERE, once. */
export const SPEC_NOT_WHOLE = 'spec_not_whole' as const;

/**
 * An `integer` question was handed a number with a fraction and the caller asked for that to be refused
 * ([FilterOptions.wholeIntegers]). The API answers it from every route as `400 {error: {code: 'spec_not_whole', field}}`
 * ([isSpecNotWhole]), so no route has to remember to catch it, and a refused write has already rolled back: no row, no notice.
 *
 * `field` is a catalogue key the question DECLARES, never caller text, and the message carries the key and never the value
 * (the handler's own rule: an error body is not a reflection surface). Declared fields, no parameter property: Node runs
 * this file in strip-only mode (see `BadCursorError`, cursor.ts).
 */
export class SpecNotWhole extends Error {
  readonly code: string;
  readonly field: string;
  constructor(field: string) {
    super(`spec refused: ${field} is not a whole number`);
    this.name = 'SpecNotWhole';
    this.code = SPEC_NOT_WHOLE;
    this.field = field;
  }
}

/**
 * The key a [SpecNotWhole] names, or null when `err` is not one. By its CODE and the TYPE of its field, never `instanceof`
 * (a second copy of the class would answer 500: see `BadCursorError`), and total: it cannot throw, whatever it is given
 * (the shape of `isNafathRequired`, nafath.ts).
 */
export function isSpecNotWhole(err: unknown): string | null {
  try {
    const e = err as { code?: unknown; field?: unknown } | null;
    return e?.code === SPEC_NOT_WHOLE && typeof e.field === 'string' ? e.field : null;
  } catch {
    return null;
  }
}

/**
 * Keep only what the allowed set declares, and only where the value matches the
 * declared kind.
 *
 * THE KIND CHECK IS THE HALF THAT HARDENS, and it is not the whole of it. A
 * phone typed into `bathrooms` does not survive, but the KIND is not what stops
 * it — a ten-digit mobile is a valid integer. The RANGE does. `choice` and
 * `multiChoice` are checked against their declared options. What is left is
 * `text`, where a phone reaches the page exactly as one typed into `description`
 * does — see the note in `property-detail.ts` for why that is a measured
 * coverage gap rather than an exemption anybody granted.
 */
export function filterValues(
  allowed: Map<string, SpecField>, specs: unknown, opts: FilterOptions = {},
): Record<string, unknown> {
  const allowOther = opts.allowOther === true;
  const wholeIntegers = opts.wholeIntegers === true;
  if (specs === null || typeof specs !== 'object' || Array.isArray(specs)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(specs as Record<string, unknown>)) {
    const field = allowed.get(k);
    if (field === undefined) continue;
    if (v === null || v === undefined) continue;
    switch (field.kind) {
      case 'integer':
      case 'decimal': {
        // A JSON number, or a loader-shaped numeric string — `specs` is written
        // verbatim from Firestore, so a numeric field may hold the STRING "3".
        //
        // AND IT MUST BE IN RANGE, WHICH IS THE HALF THAT STOPS A PHONE. Being a
        // number is not enough: a Saudi mobile is ten digits and nothing else,
        // so `"0500000789"` matches the numeric test and would publish as
        // `500000789` with the leading zero stripped — the only thing that had
        // distinguished it from the number it now claims to be.
        //
        // THE BOUND IS ON MAGNITUDE, NEVER ON MEANING. A value that fits and
        // happens to be an identifier is admitted; what the declared range buys
        // is that most fields are far too narrow to hold one.
        const n = typeof v === 'number' && Number.isFinite(v) ? v
          : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim())
          : null;
        if (n === null) break;
        if (field.min !== null && n < field.min) break;
        if (field.max !== null && n > field.max) break;
        // A FRACTION IN A WHOLE-NUMBER QUESTION, for a caller that asked for it refused (range came first, above: an
        // out-of-range value is still a silent drop). `decimal` shares this arm and is never touched. `-0` is whole.
        if (wholeIntegers && field.kind === 'integer' && !Number.isInteger(n)) throw new SpecNotWhole(k);
        out[k] = n;
        break;
      }
      case 'boolean':
        if (typeof v === 'boolean') out[k] = v;
        else if (v === 'true' || v === 'false') out[k] = v === 'true';
        break;
      case 'choice':
        // AGAINST THE DECLARED OPTIONS, not merely "is a string". This arm was
        // once byte-for-byte identical to `text` and therefore no check at all.
        if (typeof v === 'string' && field.options.includes(v)) out[k] = v;
        else if (allowOther && !opts.otherNotFor?.has(k)) {
          const other = otherAnswer(v);
          if (other !== null) out[k] = other;
        }
        break;
      case 'multiChoice': {
        // The same rule per element: an array of arbitrary strings is the same
        // hole one container deeper. With «أخرى» allowed, ONE element may be a written one; a second, or
        // a malformed one, drops the whole answer as any other bad element does.
        if (!Array.isArray(v) || v.length === 0) break;
        const kept: string[] = [];
        let others = 0;
        let ok = true;
        for (const x of v) {
          if (typeof x === 'string' && field.options.includes(x)) { kept.push(x); continue; }
          const other = allowOther && !opts.otherNotFor?.has(k) ? otherAnswer(x) : null;
          if (other === null || ++others > 1) { ok = false; break; }
          kept.push(other);
        }
        if (ok) out[k] = kept;
        break;
      }
      case 'text':
        if (typeof v === 'string') out[k] = v;
        break;
    }
  }
  return out;
}
