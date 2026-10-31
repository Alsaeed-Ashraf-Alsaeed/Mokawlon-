// منصة مقاولون — a cursor's time key is read as an instant before any query (F1, rev11, 30 Oct; W14-2, 31 Oct).
//
// Four routes page by a `timestamptz` key and checked only its SHAPE, so a key shaped like a stamp that names no
// instant — 30 February, month 13, hour 25, minute 61, `+99`, year 0000 — reached the cast and Postgres answered
// 22008/22009: a 500 `internal` over HTTP, and the site's error page on /me/chats, which catches BadCursorError
// alone. Each is now refused as the cursor it is not, BEFORE the database is asked: the fake below fails any query.
// The sets are Postgres's own, measured in cursor-instant.db.test.ts; this file runs with no database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BadCursorError, encodeCursor, isInstantKey } from '../../core/src/cursor.ts';
import { myThreads } from '../../core/src/chat.ts';
import { complaintQueue } from '../../core/src/complaints-admin.ts';
import { reportQueue } from '../../core/src/reports-admin.ts';
import { verificationQueue } from '../../core/src/verification-admin.ts';
import { INSTANTS, NOT_INSTANTS, LENIENT } from './cursor-instant-sets.ts';

const UUID = '01890a5d-ac96-774b-bcce-b30209a00999';
const noDb = { query: async (): Promise<never> => { throw new Error('the database was asked'); } };
const CALLERS: [string, (cursor: string) => Promise<unknown>][] = [
  ['myThreads (J1, /me/chats)', (cursor) => myThreads(noDb, { cursor })],
  ['complaintQueue', (cursor) => complaintQueue(noDb, { cursor })],
  ['reportQueue', (cursor) => reportQueue(noDb, { cursor })],
  ['verificationQueue', (cursor) => verificationQueue(noDb, { cursor })],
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

describe('each route that pages by a time key refuses it before asking the database', () => {
  for (const [name, call] of CALLERS) {
    test(name, async () => {
      for (const k of [...NOT_INSTANTS, ...LENIENT]) {
        await assert.rejects(() => call(encodeCursor(null, k, UUID)), (e: unknown) => e instanceof BadCursorError, `${name}: ${k}`);
      }
      // The control: a real instant passes the check and reaches the database.
      await assert.rejects(() => call(encodeCursor(null, INSTANTS[0], UUID)), /the database was asked/, `${name}: a real instant was refused`);
    });
  }
});
