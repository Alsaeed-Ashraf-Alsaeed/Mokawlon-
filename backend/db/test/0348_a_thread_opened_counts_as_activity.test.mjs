// منصة مقاولون — 0348: J1 places a thread nobody has written in by when it was opened, and its two indexes are on that key.
//
// J1 orders `coalesce(last_message_at, created_at) DESC, id DESC`, as Firebase orders the inbox by a
// `lastMessageAt` both clients write when they open a thread. The loader writes a migrated thread's
// `created_at` from that field, and the stand-in, 1 January 2000, where it did not parse: so every undated
// thread nobody wrote in is ONE run of equal keys at the end of the list, which only the id can page. This
// holds the two indexes as the catalogue states them — no behaviour can: the plan reads them by their
// leading column (0348's header has the measurement) — and walks such a run through CORE'S OWN function,
// as the role that reads it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myThreads } from '../../core/src/chat.ts';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// No phone numbers: every account here carries `legacy_phone` alone, under this prefix.
const PREFIX = 'j1-0348-';
const RUN = 7;   // undated, never-written threads at the stand-in
let db, app, me;
const id = {};

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const cleanup = () => etl(() => db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${PREFIX}%`]));

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  await etl(async () => {
    const account = async (n) => (await db.query(
      'INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${PREFIX}${n}`, `طرف ${n}`])).rows[0].id;
    me = await account('me');
    const thread = async (n, created, last) => {
      const other = await account(n);
      return (await db.query(`INSERT INTO conversations (party_low, party_high, created_at, last_message_at)
          VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3, $4) RETURNING id`,
        [me, other, created, last])).rows[0].id;
    };
    id.written = await thread('written', '2026-03-01 09:00+03', '2026-05-01 09:00+03');
    id.opened = await thread('opened', '2026-06-01 09:00+03', null);   // newer than the written one's last message
    id.run = [];
    for (let i = 0; i < RUN; i++) id.run.push(await thread(`undated-${i}`, UNDATED_PHOTO_AT, null));
  });
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

test('the two indexes are J1\'s key in J1\'s direction, each leading with a side a caller can be', async () => {
  const { rows } = await db.query(`SELECT c.relname AS n, pg_get_indexdef(c.oid) AS def
      FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace AND ns.nspname = 'public'
     WHERE c.relname IN ('conversations_of_low', 'conversations_of_high') ORDER BY 1`);
  assert.deepEqual(rows.map((r) => [r.n, r.def]), [
    ['conversations_of_high', 'CREATE INDEX conversations_of_high ON public.conversations USING btree (party_high, COALESCE(last_message_at, created_at) DESC, id DESC)'],
    ['conversations_of_low', 'CREATE INDEX conversations_of_low ON public.conversations USING btree (party_low, COALESCE(last_message_at, created_at) DESC, id DESC)'],
  ]);
});

test('a thread opened after a written one\'s last message is above it, and the undated run ends the list, paged once in id order', async () => {
  const seen = []; let cursor = null, pages = 0;
  while (pages < 20) {
    pages++;
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [me]);
      const page = await myThreads(app, { cursor, limit: 3 });
      seen.push(...page.items.map((t) => t.id));
      cursor = page.nextCursor;
    } finally { await app.query('ROLLBACK'); }
    if (!cursor) break;
  }
  assert.deepEqual(seen, [id.opened, id.written, ...[...id.run].reverse()],
    'J1 did not read the opened thread first, the written one next and the run once, newest id first');
  assert.equal(pages, 3, 'nine threads in pages of three are three pages');
});
