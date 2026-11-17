// منصة مقاولون — a cursor's key is read as what its query casts it to before any query: an instant for a
// `::timestamptz`, a number for a `::numeric` (F1, rev11, 30 Oct; W14-2, 31 Oct; the rest of F1's set, 1 Nov).
//
// Every paged route casts the key its cursor carries, and each checked it as it pleased: four checked a time key's
// SHAPE, so a key shaped like a stamp that names no instant — 30 February, month 13, hour 25, minute 61, `+99`, year
// 0000 — reached the cast and Postgres answered 22008/22009; eight more checked nothing, or `Date.parse`, which takes
// 30 February, `+99` and year 0; and the boards' price orders and the directory's rating order handed any string to
// `::numeric`, which answers 22P02 or 22003. Each was a 500 `internal` over HTTP, and the site's error page where it
// catches BadCursorError alone. Each is now refused as the cursor it is not, BEFORE the database is asked: the fake
// below fails any query. The sets are Postgres's own, measured in cursor-instant.db.test.ts; this file runs with no
// database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BadCursorError, decodeCursor, encodeCursor, isInstantKey, isNumberKey } from '../../core/src/cursor.ts';
import { myThreads } from '../../core/src/chat.ts';
import { complaintQueue } from '../../core/src/complaints-admin.ts';
import { reportQueue } from '../../core/src/reports-admin.ts';
import { verificationQueue } from '../../core/src/verification-admin.ts';
import { myOffers } from '../../core/src/application-read.ts';
import { contractorReviews, contractorPhotos } from '../../core/src/contractor-reviews.ts';
import { listIdeas } from '../../core/src/ideas.ts';
import { listRequests } from '../../core/src/requests.ts';
import { listProperties } from '../../core/src/properties.ts';
import { listListings } from '../../core/src/listings.ts';
import { listContractors } from '../../core/src/contractors.ts';
import { INSTANTS, NOT_INSTANTS, LENIENT, NUMBERS, NOT_NUMBERS, LENIENT_NUMBERS } from './cursor-instant-sets.ts';

const UUID = '01890a5d-ac96-774b-bcce-b30209a00999';
const noDb = { query: async (): Promise<never> => { throw new Error('the database was asked'); } };

/** [route, the sort its cursors name, the call]. Written out, one per ordering that casts a key. */
type Caller = [string, string | null, (cursor: string) => Promise<unknown>];
const TIME_CALLERS: Caller[] = [
  ['myThreads (J1, /me/chats)', null, (cursor) => myThreads(noDb, { cursor })],
  // The chats page's tabs (13 Nov 2026): the same order under a tab's own name, a state alone, a kind alone, and both.
  ['myThreads (J1), «مغلقة»', 'j1:closed:all', (cursor) => myThreads(noDb, { cursor, state: 'closed' })],
  ['myThreads (J1), «الأشخاص»', 'j1:all:people', (cursor) => myThreads(noDb, { cursor, kind: 'people' })],
  ['myThreads (J1), «مفتوحة» «العقارات»', 'j1:open:property', (cursor) => myThreads(noDb, { cursor, state: 'open', kind: 'property' })],
  // The three top tabs (14 Nov 2026): «مكتملة» and «مغلقة» under their own names.
  ['myThreads (J1), «مكتملة»', 'j1:agreed:all', (cursor) => myThreads(noDb, { cursor, state: 'agreed' })],
  ['myThreads (J1), «مغلقة» «السلع»', 'j1:readOnly:listing', (cursor) => myThreads(noDb, { cursor, state: 'readOnly', kind: 'listing' })],
  ['complaintQueue', null, (cursor) => complaintQueue(noDb, { cursor })],
  ['reportQueue', null, (cursor) => reportQueue(noDb, { cursor })],
  ['verificationQueue, pending', null, (cursor) => verificationQueue(noDb, { cursor })],
  // The eighteenth order (rev11's H1): decided, newest first, through the pending order's own decode.
  ['verificationQueue, decided', null, (cursor) => verificationQueue(noDb, { cursor, status: 'verified' })],
  ['myOffers (H1)', 'filed', (cursor) => myOffers(noDb, { cursor })],
  ['contractorReviews (C3)', 'newest', (cursor) => contractorReviews(noDb, UUID, { cursor })],
  ['contractorPhotos (C4)', 'newest', (cursor) => contractorPhotos(noDb, UUID, { cursor })],
  ['listIdeas', 'newest', (cursor) => listIdeas(noDb, { cursor })],
  ['listRequests, open', null, (cursor) => listRequests(noDb, { cursor })],
  ['listRequests, closed', 'closed', (cursor) => listRequests(noDb, { cursor, status: 'closed' })],
  ['listProperties (G1), newest', 'newest', (cursor) => listProperties(noDb, { cursor, sort: 'newest' })],
  ['listProperties (G1), oldest', 'oldest', (cursor) => listProperties(noDb, { cursor, sort: 'oldest' })],
  ['listListings, newest', 'newest', (cursor) => listListings(noDb, { cursor, sort: 'newest' })],
  ['listListings, oldest', 'oldest', (cursor) => listListings(noDb, { cursor, sort: 'oldest' })],
];
const NUMBER_CALLERS: Caller[] = [
  ['listProperties (G1), priceAsc', 'priceAsc', (cursor) => listProperties(noDb, { cursor, sort: 'priceAsc' })],
  ['listProperties (G1), priceDesc', 'priceDesc', (cursor) => listProperties(noDb, { cursor, sort: 'priceDesc' })],
  ['listListings, priceAsc', 'priceAsc', (cursor) => listListings(noDb, { cursor, sort: 'priceAsc' })],
  ['listListings, priceDesc', 'priceDesc', (cursor) => listListings(noDb, { cursor, sort: 'priceDesc' })],
];

describe('isInstantKey', () => {
  test('takes every shape a query mints, and Postgres\'s edges', () => {
    for (const k of INSTANTS) assert.equal(isInstantKey(k), true, k);
  });
  test('refuses a stamp that names no instant', () => {
    for (const k of [...NOT_INSTANTS, ...LENIENT, '', 'x', '2026-10-31', '2026-10-31 12:34:56', '2026-10-31 12:00:00.0000001+03']) {
      assert.equal(isInstantKey(k), false, k);
    }
  });
});

describe('isNumberKey', () => {
  test('takes every shape `numeric::text` mints', () => {
    for (const k of NUMBERS) assert.equal(isNumberKey(k), true, k);
  });
  test('refuses what Postgres refuses, and what it takes that no query mints', () => {
    for (const k of [...NOT_NUMBERS, ...LENIENT_NUMBERS]) assert.equal(isNumberKey(k), false, k.slice(0, 40));
  });
});

// And a NULL key, which none of these orders has a tail for (rev11's F-a): six of them — the boards' newest, the
// complaints and reports queues, verification's two — took it, compared a row to NULL, and answered an empty page.
describe('each route that pages by a time key refuses one that names no instant, or none, before asking the database', () => {
  for (const [name, sort, call] of TIME_CALLERS) {
    test(name, async () => {
      for (const k of [...NOT_INSTANTS, ...LENIENT, ...NUMBERS, null]) {
        await assert.rejects(() => call(encodeCursor(sort, k, UUID)), (e: unknown) => e instanceof BadCursorError, `${name}: ${k}`);
      }
      // The control: a real instant passes the check and reaches the database.
      await assert.rejects(() => call(encodeCursor(sort, INSTANTS[0], UUID)), /the database was asked/, `${name}: a real instant was refused`);
    });
  }
});

describe('each route that pages by a number refuses a key that is not one before asking the database', () => {
  for (const [name, sort, call] of NUMBER_CALLERS) {
    test(name, async () => {
      for (const k of [...NOT_NUMBERS, ...LENIENT_NUMBERS, INSTANTS[0]]) {
        await assert.rejects(() => call(encodeCursor(sort, k, UUID)), (e: unknown) => e instanceof BadCursorError, `${name}: ${k.slice(0, 40)}`);
      }
      // The controls: a number this order mints, and the NULLS LAST tail's null, reach the database.
      for (const k of [NUMBERS[0], null]) {
        await assert.rejects(() => call(encodeCursor(sort, k, UUID)), /the database was asked/, `${name}: ${k} was refused`);
      }
    });
  }
});

// C1 refuses a cursor it cannot read, as the routes above do (NIT-2b), where it answered the first page by its own
// decision, which the app appended under the rows it already showed. So, as above: BadCursorError, and no query.
test('listContractors (C1), rating: a key that is not a number never reaches `::numeric`, and is refused', async () => {
  const asked: { sql: string; params: unknown[] }[] = [];
  const db = { query: async (sql: string, params: unknown[] = []) => { asked.push({ sql, params }); return { rows: [] }; } };
  for (const k of [...NOT_NUMBERS, ...LENIENT_NUMBERS, INSTANTS[0]]) {
    asked.length = 0;
    await assert.rejects(listContractors(db as never, { cursor: encodeCursor('rating', k, UUID), sort: 'rating' }),
      BadCursorError, k.slice(0, 40));
    assert.equal(asked.length, 0, `C1 rating asked the database for ${k.slice(0, 40)}`);
  }
  // The controls: a number it mints is carried into the keyset, with its id; and so is the unrated tail's null, the
  // one order of C1's with a NULLS LAST tail (rev11's F-a).
  for (const k of [NUMBERS[4], null]) {
    asked.length = 0;
    await listContractors(db as never, { cursor: encodeCursor('rating', k, UUID), sort: 'rating' });
    assert.deepEqual([asked[0].params.includes(k), asked[0].params.includes(UUID)], [true, true], String(k));
  }
});

describe('decodeCursor reads the key as the kind it is told, and refuses a kind it does not know', () => {
  test('each kind', () => {
    const at = encodeCursor('s', INSTANTS[0], UUID), n = encodeCursor('s', NUMBERS[0], UUID), none = encodeCursor('s', null, UUID);
    assert.deepEqual([decodeCursor(at, 's', 'instant'), decodeCursor(n, 's', 'instant')], [{ key: INSTANTS[0], id: UUID }, null]);
    assert.deepEqual([decodeCursor(n, 's', 'number'), decodeCursor(at, 's', 'number')], [{ key: NUMBERS[0], id: UUID }, null]);
    // `unread`: the route reads the key back itself (C1's newest), so the cursor's own is never cast.
    assert.deepEqual(decodeCursor(encodeCursor('s', 'anything', UUID), 's', 'unread'), { key: 'anything', id: UUID });
    // Null is the NULLS LAST tail's key, taken where the caller says its order has one and refused where it says
    // nothing (rev11's F-a: six orders without a tail took it and answered an empty page). `unread` takes it, as any key.
    for (const kind of ['instant', 'number'] as const) {
      assert.deepEqual([decodeCursor(none, 's', kind), decodeCursor(none, 's', kind, 'refused'), decodeCursor(none, 's', kind, 'tail')],
        [null, null, { key: null, id: UUID }], kind);
    }
    assert.deepEqual(decodeCursor(none, 's', 'unread'), { key: null, id: UUID });
  });
  test('a null key under a tail nobody named fails closed', () => {
    const none = encodeCursor('s', null, UUID);
    for (const nulls of ['', 'Tail', 'toString', '__proto__', 'nullsLast']) {
      assert.equal(decodeCursor(none, 's', 'number', nulls as never), null, nulls);
    }
  });
  test('a kind nobody named fails closed, as a caller running without its types would pass one', () => {
    for (const kind of [undefined, '', 'toString', '__proto__', 'constructor', 'Instant']) {
      assert.equal(decodeCursor(encodeCursor('s', INSTANTS[0], UUID), 's', kind as never), null, String(kind));
    }
  });
});
