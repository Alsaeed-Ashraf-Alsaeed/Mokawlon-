// منصة مقاولون — the keyset cursor, once.
//
// THIS EXISTS BECAUSE THE SAME DEFECT WAS EARNED TWICE. `contractors.ts` and
// `requests.ts` each grew their own encode, decode and mint, and each lost rows
// to the same cause: a cursor minted from the DISPLAY value of a timestamp
// rather than from the stored key. `pg` parses a `timestamptz` into a JS `Date`,
// which holds milliseconds, so `…35.432036+00` is `…35.432` by the time anything
// JavaScript sees it — and the next page then asks for rows strictly below a
// value beneath every tied row, returns none of them, and looks finished.
//
// `mokawlon-2f` found it in C1 and it was fixed there, WITH A COMMENT explaining
// it. `mokawlon-3a` found it in D1 a day later — in a route written by the same
// hand that had written and commented the fix one file earlier. That is the
// clearest evidence available about what a comment can carry: it explains a
// decision to a reader of THAT file, and a new route is a new file. The next
// paged surface would start from a copy and earn it a third time.
//
// So the rule lives in code. `cursorFor` is the only sanctioned way to mint one,
// and it reads the `::text` key a query must select as `sort_key`.
//
// WHAT DOES NOT GENERALISE, said here so nobody looks for it: each route still
// needs its own database test that pages its own SQL and asserts a partition.
// This module cannot know whether a route's ORDER BY matches its predicate, and
// that mismatch is the other half of the family.

/** The id half of every cursor is a row id, and every row id is a uuid. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `[sort, key, id]`, base64url. `sort` is `null` for a route with one ordering.
 *
 * Naming the sort matters where there is more than one: a cursor minted under
 * `rating` and replayed against `newest` compares a score to a timestamp, which
 * either errors or silently pages through nothing.
 */
export function encodeCursor(sort: string | null, key: string | null, id: string): string {
  return Buffer.from(JSON.stringify([sort, key, id]), 'utf8').toString('base64url');
}

/**
 * What a route's query casts its cursor's key to, which is what the key must be before the query is asked:
 * `instant` for a `::timestamptz` (`isInstantKey`), `number` for a `::numeric` (`isNumberKey`), and `unread` for a
 * key the route never casts — C1's newest order reads its key back by the row's id and drops the cursor's own.
 */
export type CursorKey = 'instant' | 'number' | 'unread';

/**
 * What a `null` key is under a route's order: `tail` where the order sorts a nullable column NULLS LAST, so a null key
 * addresses that tail, and `refused` everywhere else, which is the default. Three orders have a tail: the goods and
 * property boards' price orders and the directory's rating order.
 */
export type NullKey = 'tail' | 'refused';

/**
 * The reverse, refusing anything this module did not mint.
 *
 * THE UUID CHECK IS NOT COSMETIC AND IT WAS NOT IN BOTH COPIES. `contractors.ts`
 * did not have it, and its predicate casts the id — so a cursor carrying
 * `'; DROP--` reached `::uuid` and Postgres answered 22P02. Measured, not
 * supposed. That is a 500 for a caller's typo, and since the error handler
 * landed it is a 500 that says only `internal`. Refusing here makes it the 400
 * it always was.
 *
 * THE KEY IS READ HERE TOO, AS THE KIND THE CALLER NAMES, and the argument is required. This said the key's format
 * was the caller's business, "so each validates its own" — and of the eighteen orders that cast a key (seventeen decodes:
 * verification's pending and decided orders share one), five checked a time key's shape alone until W-14e (four
 * decodes), the requests board's two asked `Date.parse` (which takes 30 February, `+99` and year 0), and eleven
 * checked nothing, the boards' price orders and the directory's rating among them: each a
 * 500 for a caller's typo (F1, rev11, 30 Oct; W14-2, 31 Oct; the rest of the set, 1 Nov). The uuid check above is
 * here for the reason this file's header gives, and so is this one: a rule each route has to remember is one the
 * next route forgets. A kind this module does not know fails closed, since a caller run without its types can pass
 * anything.
 *
 * A NULL KEY IS REFUSED UNLESS THE CALLER SAYS ITS ORDER HAS A TAIL (`nulls`, `NullKey`), and saying nothing is
 * refusing. A null key is how a NULLS LAST tail is addressed, and this said "each route that has none refuses a null
 * key itself": six orders did not (rev11, F1's set, 1 Nov, measured) — the goods and property boards' newest, the
 * complaints and reports queues, and verification's pending and decided — and a null key there compared a row to
 * NULL, matched nothing, and answered 200 with an empty page, which the site drew as the board's empty state. A rule
 * each route has to remember, again. Under `unread` a null is taken like any key, since the route reads none.
 */
export function decodeCursor(
  raw: string, sort: string | null, kind: CursorKey, nulls: NullKey = 'refused',
): { key: string | null; id: string } | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 3) return null;
    const [s, key, id] = parsed as [unknown, unknown, unknown];
    if (s !== sort) return null;
    if (typeof id !== 'string' || !UUID.test(id)) return null;
    if (key === null) return kind === 'unread' || nulls === 'tail' ? { key, id } : null;
    if (typeof key !== 'string' || !keyIs(kind, key)) return null;
    return { key, id };
  } catch {
    // A cursor is caller-supplied text. Anything unreadable is refused, never a
    // 500 and never an unfiltered query.
    return null;
  }
}

/**
 * A paged order as the route that pages it declares it: what its key is cast to and what a null key is under it, or
 * for an order that reads no key from its cursor (`unread`) nothing more, since a null there is taken like any key.
 * The pair is written only where it means something. C1's newest said `['unread', 'refused']`, which `decodeCursor`
 * does not do — F-a's shape, in the line the next route copies (rev11's NIT on F1's set b) — and now cannot.
 */
export type OrderKey = readonly ['instant' | 'number', NullKey] | readonly ['unread'];

/**
 * `decodeCursor` under the order a route declares for `sort`, from its own table: own keys only, so an unknown sort
 * reads no prototype's member and is refused. One copy, where the three boards each carried their own.
 */
export function decodeOrder<S extends string>(
  raw: string, sort: S, orders: Readonly<Record<S, OrderKey>>,
): { key: string | null; id: string } | null {
  const order = Object.hasOwn(orders, sort) ? orders[sort] : undefined;
  if (!order) return null;
  return order[0] === 'unread' ? decodeCursor(raw, sort, 'unread') : decodeCursor(raw, sort, order[0], order[1]);
}

/** The owner's own lists, each the name its cursor carries in the sort slot (MINE-CURSOR-b). */
export type OwnList = 'G12' | 'H9' | 'I8' | 'D9';

/**
 * Where a newest-first list resumes, `(posted_at, id)` below the cursor's, or `null` for its first page: the one order
 * of the owner's own lists (G12, H9, I8, D9: `posted_at DESC, id DESC`, `posted_at` NOT NULL, so a null key is
 * refused). Each list mints its cursor with its own name in the sort slot (`cursorFor(last, 'G12')`), and takes only
 * that: the shape alone, `[null, an instant, a uuid]`, is what /chats, the complaints, reports and verification queues
 * (the last with the account id in its id slot) and the requests board's open tab mint too, so a sibling's cursor read
 * as the list's own and resumed mid-list (rev11's MC-a). A cursor not minted by this list
 * throws BadCursorError, which the route answers 400. One copy for the four, where each reader of a cursor here has
 * carried its own three lines.
 */
export function afterNewest(cursor: string | null | undefined, list: OwnList): { key: string; id: string } | null {
  if (!cursor) return null;
  const c = decodeCursor(cursor, list, 'instant');
  if (!c || c.key === null) throw new BadCursorError();
  return { key: c.key, id: c.id };
}

/** `<col>::text` of a `timestamptz`, as a query mints it: day, time, up to six decimals, an offset or `Z`. */
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:[+-](\d{2})(?::?(\d{2}))?|Z)$/;

/**
 * Whether a cursor's key names an instant `::timestamptz` will take: the shape a query mints, and each field in its
 * range — a day the month has, an hour under 24, a minute and a second under 60, an offset within ±15:59, a year from
 * 1.
 *
 * F1 (rev11, 30 Oct; W14-2 on 31 Oct, where /me/chats reached it): routes checked the SHAPE alone, or nothing, so
 * `2026-02-30`, month 13, hour 25, minute 61, `+99` and year 0000 reached the cast, and Postgres answered 22008 or
 * 22009 — a 500 `internal`, and the site's error page, for what is a caller's typo. Measured against Postgres on
 * 31 Oct: those six refused, `24:00:00`, a leap second and `±15:59` taken. This is stricter than Postgres where
 * Postgres is lenient (`24:00:00`, `:60`): no query mints either, so no cursor a route issued is refused by it.
 * `decodeCursor` asks it of every `instant` key.
 */
export function isInstantKey(key: string): boolean {
  const m = INSTANT.exec(key);
  if (!m) return false;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  const offH = Number(m[7] ?? 0), offM = Number(m[8] ?? 0);
  return y >= 1 && days !== undefined && d >= 1 && d <= days && h <= 23 && mi <= 59 && s <= 59 && offH <= 15 && offM <= 59;
}

/** `numeric::text` as a query mints it: an optional minus, digits, and a fraction after a point. */
const NUMBER = /^-?\d{1,30}(?:\.\d{1,30})?$/;

/**
 * Whether a cursor's key names a number `::numeric` will take, in the shape `numeric::text` mints (F1's set, 1 Nov:
 * the boards' price orders and C1's rating order handed any string to the cast, and `''`, `abc`, `1,5` or `1e999999`
 * came back 22P02 or 22003 — a 500). Stricter than Postgres where Postgres is lenient — an exponent, a sign, a
 * space, `_`, `NaN`, `Infinity`, hexadecimal — since no query mints any of them: a price is `numeric(15,2)` with a
 * CHECK that a NaN fails, and a rating score `numeric(6,4)`, which holds no infinity. Thirty digits a side is wider
 * than either column and far inside what the cast takes, so length cannot reach 22003 either.
 */
export function isNumberKey(key: string): boolean {
  return NUMBER.test(key);
}

/** One reader per kind, by `switch` and never by an object's index, where `toString` or `__proto__` is a function. */
function keyIs(kind: CursorKey, key: string): boolean {
  switch (kind) {
    case 'instant': return isInstantKey(key);
    case 'number': return isNumberKey(key);
    case 'unread': return true;
    default: return false;
  }
}

/**
 * Mint a cursor from a RAW row — the only sanctioned way.
 *
 * The row must carry `sort_key`, which a query produces with `::text` so the
 * value round-trips verbatim. Reading it here rather than in each route is the
 * whole point: "never mint from the display value" stops being a sentence a
 * reader has to find and becomes the only path available.
 *
 * ABSENT AND NULL ARE DIFFERENT and the distinction is load-bearing. `null` is a
 * legitimate key — the NULLS LAST tail — and is minted. `undefined` means the
 * query did not select `sort_key` at all, or a test's fake row does not model
 * the columns the code reads, and that is a defect rather than a value. It
 * throws, loudly, at one place: when D1 started reading `sort_key` its fake row
 * did not carry it, and the symptom was an unrelated assertion receiving
 * `undefined` several layers away.
 */
export function cursorFor(row: Record<string, unknown>, sort: string | null): string {
  if (!('sort_key' in row)) {
    throw new Error(
      'cursorFor: the row has no `sort_key`. A paged query must select the sort '
      + 'column a second time as `<col>::text AS sort_key`, and a fake row must '
      + 'carry it — minting from the display value silently drops rows that '
      + 'share a key.');
  }
  const key = row.sort_key;
  if (key !== null && key !== undefined && typeof key !== 'string') {
    throw new Error(`cursorFor: sort_key is ${typeof key}, expected the ::text rendering`);
  }
  return encodeCursor(sort, key === undefined ? null : key, String(row.id));
}

/**
 * A cursor the route did not mint. Every paged route throws this and the server
 * turns it into a 400.
 *
 * ONE CLASS, IN THE MODULE THAT OWNS THE MECHANISM, and the reason is this
 * file's own header. It exists because two routes each grew their own encode,
 * decode and mint, and each earned the same row-dropping defect. A second
 * `BadCursorError` is the same shape one layer up: `instanceof` is nominal, so a
 * handler checking the requests copy against a properties instance falls through
 * to the generic branch and answers 500 to what is a caller's typo — and it does
 * that silently, on a path only a malformed cursor reaches.
 */
export class BadCursorError extends Error {
  // Assigned explicitly, never a parameter property: Node runs this file in
  // strip-only mode and will not synthesise the assignment. See jwks.ts.
  readonly code: string;
  constructor() {
    super('cursor is not one this route issued');
    this.code = 'bad_cursor';
  }
}
