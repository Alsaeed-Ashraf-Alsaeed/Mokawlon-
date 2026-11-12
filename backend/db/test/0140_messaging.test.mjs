// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0140_messaging.sql`.
//
// This is the collection whose reads were never open, and the reason is worth
// re-reading before the tests: the thread id was two phone numbers, sorted and
// joined, and the website publishes 2,513 of those numbers in its own sitemap.
// So the tests below are mostly about the three things that followed from an id
// anyone could construct — reading a stranger's thread, writing yourself into
// it, and injecting a message into it — and about the two the id itself caused:
// one conversation becoming two, and the sender's clock deciding the order.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const DART = 'mobile-app/lib/data/models/chat_thread_model.dart';
const SQL = 'backend/db/migrations/0140_messaging.sql';

let db, app, a, b, c;
before(async () => {
  const OWNER = databaseUrl();
  db = new pg.Client({ connectionString: OWNER });
  // The application role, because a grant is only tested by the role it was
  // taken from: as the owner, RLS and column grants are both bypassed.
  app = new pg.Client({ connectionString: OWNER.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect();
  await app.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const acc = async (p, n) => (await db.query(
    `INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id`, [p, n])).rows[0].id;
  a = await acc('+966553300001', 'أحمد');
  b = await acc('+966553300002', 'بدر');
  c = await acc('+966553300003', 'غريب');
});
after(async () => { await app?.end(); await db?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
/** Runs `body` with a request context, and commits. */
async function as(who, body) {
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                 [who]);
  try { const out = await body(); await db.query('COMMIT'); return out; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
const send = (who, conv, text, image = null) => as(who, () => db.query(
  `INSERT INTO messages (conversation_id, sender_id, text, image_url) VALUES ($1,$2,$3,$4)`,
  [conv, who, text, image]));
const thread = async (id) => (await db.query(
  'SELECT * FROM conversations WHERE id=$1', [id])).rows[0];

// ---------------------------------------------------------------------------

// Since 0436 a pair has one conversation per advert as well; what this block pins is the one about nothing, the
// pair's general conversation, which a plain INSERT makes.
describe('one conversation per pair, whichever way round it was opened', () => {
  test('the id it replaces was two phone numbers', () => {
    // `ChatThreadModel.idFor` — and the reason the rules had to gate on the
    // participants list rather than on the id.
    assert.match(read(DART), /Deterministic id from the two numbers, sorted/);
    assert.match(read('firestore.rules'), /so it is \*derivable\* from two phone/);
  });

  test('A opening B and B opening A reach the same row', async () => {
    const first = await as(a, () => one('SELECT conversation_open($1,$2) AS v',
      [b, 'تشطيب فيلا بالملقا']));
    const second = await as(b, () => one('SELECT conversation_open($1) AS v', [a]));
    assert.equal(first, second);
    assert.equal(await one('SELECT count(*)::int AS v FROM conversations'), 1);
  });

  test('and the pair cannot be stored the other way round', async () => {
    // The sort is the constraint, so the bug that made `+966…2` sort before
    // `966…1` — "two conversations, each invisible from the other side" —
    // cannot be expressed here at all.
    await assert.rejects(() => db.query(
      'INSERT INTO conversations (party_low, party_high) VALUES ($1,$2)',
      [greater(a, b), lesser(a, b)]), (e) => e.code === '23514');
    assert.match(read(DART), /two different thread ids depending on whether one number/);
  });

  test('nor twice for the same two people', async () => {
    await assert.rejects(() => db.query(
      'INSERT INTO conversations (party_low, party_high) VALUES ($1,$2)',
      [lesser(a, b), greater(a, b)]), (e) => e.code === '23505');
  });

  test('and nobody opens a conversation with themselves', async () => {
    await assert.rejects(() => as(a, () => db.query('SELECT conversation_open($1)', [a])),
      (e) => e.code === '23514');
  });

  test('the label is written once, because it is how the thread began', async () => {
    const id = await as(a, () => one('SELECT conversation_open($1,$2) AS v', [b, 'شيء آخر']));
    assert.equal((await thread(id)).project_summary, 'تشطيب فيلا بالملقا');
    assert.match(read(DART), /re-labelling the thread would rewrite history/);
  });
});

describe('a message is sent by its sender, into a thread they are in', () => {
  let conv;
  before(async () => {
    conv = await one('SELECT id AS v FROM conversations LIMIT 1');
  });

  test('both, and both were load-bearing in the rules', async () => {
    assert.match(read('firestore.rules'),
      /let any signed-in account inject a message into any\n\s*\/\/ thread in the product/);
    // Under someone else's name.
    await assert.rejects(() => as(a, () => db.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'ليس أنا')`,
      [conv, b])), (e) => e.code === '42501');
    // Into a thread they are not in.
    await assert.rejects(() => send(c, conv, 'دخيل'), (e) => e.code === '42501');
  });

  test('and a real one lands', async () => {
    await send(a, conv, 'السلام عليكم، متى يمكن البدء؟');
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM messages WHERE conversation_id=$1', [conv]), 1);
  });

  test('the clock is the server’s, not the device’s', async () => {
    // "written as a server timestamp so ordering cannot be skewed by a device
    // with a wrong clock" — asked for by the client and ignored by the schema.
    await as(a, () => db.query(
      `INSERT INTO messages (conversation_id, sender_id, text, sent_at)
       VALUES ($1,$2,'من المستقبل', now() + interval '10 years')`, [conv, a]));
    assert.ok(await one(
      `SELECT max(sent_at) < now() + interval '1 minute' AS v FROM messages`));
  });

  test('and once sent it is not edited or unsent, by anyone', async () => {
    const m = await one('SELECT id AS v FROM messages LIMIT 1');
    for (const sql of ["UPDATE messages SET text = 'مُحرَّر' WHERE id = $1",
                       'DELETE FROM messages WHERE id = $1']) {
      await assert.rejects(() => db.query(sql, [m]), (e) => e.code === '42501');
    }
    // The one column that may move is `deleted_at`, and the app role cannot
    // name it — which is what leaves `report_resolve` as the only way.
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','messages','deleted_at','UPDATE') AS v"), false);
    assert.match(read('firestore.rules'), /Messages are immutable once sent/);
  });

  test('a message with neither words nor a photo is not a message', async () => {
    await assert.rejects(() => send(a, conv, ''), (e) => e.code === '23514');
  });
});

describe('the list is one query, and the client no longer writes it', () => {
  let conv;
  before(async () => { conv = await one('SELECT id AS v FROM conversations LIMIT 1'); });

  test('the preview and the counters are the trigger’s', async () => {
    // In Firestore the sending client wrote them, and a second `set` "wiped
    // whatever lastMessage* and unread a message sent in between had already
    // written, blanking the list".
    for (const col of ['last_message_text', 'last_message_at', 'last_message_sender',
                       'unread_low', 'unread_high', 'project_summary']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','conversations',$1,'UPDATE') AS v`, [col]),
        false, `${col} is writable by the app role`);
    }
  });

  test('the unread counter belongs to whoever did not send it', async () => {
    const before = await thread(conv);
    await send(b, conv, 'وعليكم السلام، الأسبوع القادم');
    const after = await thread(conv);
    const senderIsLow = before.party_low === b;
    assert.equal(senderIsLow ? after.unread_high : after.unread_low,
                 (senderIsLow ? before.unread_high : before.unread_low) + 1);
    assert.equal(senderIsLow ? after.unread_low : after.unread_high,
                 senderIsLow ? before.unread_low : before.unread_high);
    assert.equal(after.last_message_sender, b);
    assert.equal(after.last_message_text, 'وعليكم السلام، الأسبوع القادم');
  });

  test('a photo with no caption previews as the glyph, with one as the words', async () => {
    assert.equal(await one(`SELECT message_preview('', 'https://x/a.webp') AS v`), '📷 صورة');
    assert.equal(await one(`SELECT message_preview('انظر الصورة', 'https://x/a.webp') AS v`),
                 'انظر الصورة');
    // The Dart asks for these two to be kept in sync; here there is one of them. The app's
    // copy moved to its API store when the Firestore one went (API-ONLY, 2 Nov 2026).
    assert.match(read('mobile-app/lib/data/api/chat_store.dart'),
                 /imagePreviewText = '📷 صورة'/);
  });

  test('marking read clears mine and leaves theirs', async () => {
    const t = await thread(conv);
    const reader = t.unread_low > 0 ? t.party_low : t.party_high;
    await as(reader, () => db.query('SELECT conversation_mark_read($1)', [conv]));
    const after = await thread(conv);
    assert.equal(after.party_low === reader ? after.unread_low : after.unread_high, 0);
  });

  test('and a stranger cannot mark anything read', async () => {
    await assert.rejects(() => as(c, () => db.query('SELECT conversation_mark_read($1)', [conv])),
      (e) => e.code === '42501');
  });

  test('the names come from a join, not from a copy on the thread', async () => {
    const row = (await db.query('SELECT name_low, name_high FROM chat_threads LIMIT 1')).rows[0];
    assert.ok(row.name_low && row.name_high);
    assert.equal(await one(`SELECT count(*)::int AS v FROM information_schema.columns
       WHERE table_name='conversations' AND column_name LIKE '%name%'`), 0);
    assert.match(read(DART), /so the list never has to read the users collection/);
  });
});

describe('nobody deletes a thread, and it is a grant that says so', () => {
  // `firestore.rules:2289` — `allow delete: if false`, one of the ten absolute
  // prohibitions in that file. Here the default grant gave DELETE and
  // `conversations_party` is a FOR ALL policy, so a party could delete their
  // own thread. (`mokawlon-90`, sweeping every `if false` against what the app
  // role can actually do, rather than reading the grant table.)

  test('the application role holds no DELETE on conversations at all', async () => {
    assert.equal(await one(
      `SELECT has_table_privilege('mokawlon_app','conversations','DELETE') AS v`), false);
  });

  // One general thread per pair, so each test needs its own counterparty.
  const threadWith = async (phone) => {
    const o = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ($1,'طرف') RETURNING id`, [phone])).rows[0].id;
    return (await db.query(
      `INSERT INTO conversations (party_low, party_high) VALUES ($1,$2) RETURNING id`,
      [lesser(a, o), greater(a, o)])).rows[0].id;
  };

  test('so a party cannot delete their own empty thread', async () => {
    const conv = await threadWith('+966553300021');
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.role','user',true)");
    await app.query("SELECT set_config('app.account_id',$1,true)", [a]);
    await assert.rejects(() => app.query('DELETE FROM conversations WHERE id=$1', [conv]),
      (e) => e.code === '42501',
      'a party deleted their own thread, which firestore.rules refuses absolutely');
    await app.query('ROLLBACK');
    assert.equal(await one('SELECT count(*)::int AS v FROM conversations WHERE id=$1', [conv]), 1);
  });

  test('and a thread with history was already safe, by accident', async () => {
    // Worth asserting because it is the reason the exposure was empty threads
    // only, and because it is the property `messages_immutable` provides
    // without saying so — the cascade reaches the append-only trigger and the
    // whole statement fails. It holds for the owner too, which is how it was
    // protecting anything at all while the grant was wrong.
    const conv = await threadWith('+966553300022');
    await send(a, conv, 'رسالة لها تاريخ');
    await assert.rejects(() => db.query('DELETE FROM conversations WHERE id=$1', [conv]),
      (e) => e.code === '42501' && e.constraint === 'message_record',  // named in 0273
      'a thread with messages was destroyed through the cascade');
  });
});

describe('a reported message finally has somewhere to go', () => {
  test('0120 left the row pointing at nothing, and this fills it', async () => {
    const row = (await db.query(
      `SELECT target_table, owner_column, hide_at_column FROM report_targets
        WHERE kind = 'chatMessage'`)).rows[0];
    assert.deepEqual(row, { target_table: 'messages', owner_column: 'sender_id',
                            hide_at_column: 'deleted_at' });
  });

  test('and a takedown removes it without the thread losing its history', async () => {
    const conv = await one('SELECT id AS v FROM conversations LIMIT 1');
    await send(a, conv, 'رسالة سيُبلَّغ عنها');
    const m = await one(
      `SELECT id AS v FROM messages WHERE conversation_id=$1 ORDER BY id DESC LIMIT 1`, [conv]);
    const before = await one(
      'SELECT count(*)::int AS v FROM messages WHERE conversation_id=$1', [conv]);

    const mod = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966553300009','مشرف') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const s = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day')
       RETURNING id`, [mod])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1,$2, now()+interval '1 hour')`, [mod, s]);
    const report = (await db.query(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id, content_summary)
       VALUES ($1,$2,'chatMessage','offensive',$3,'نص') RETURNING id`, [b, a, m])).rows[0].id;

    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                   [mod, s]);
    await db.query(`SELECT report_resolve($1,'resolved','مخالف',true)`, [report]);
    await db.query('COMMIT');

    assert.ok(await one('SELECT deleted_at IS NOT NULL AS v FROM messages WHERE id=$1', [m]));
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM messages WHERE conversation_id=$1', [conv]), before,
      'the row was removed rather than hidden');
    assert.equal(await one('SELECT took_down AS v FROM reports WHERE id=$1', [report]), true);
  });
});

/** The two account ids, ordered the way the schema orders them. */
function lesser(x, y) { return x < y ? x : y; }
function greater(x, y) { return x < y ? y : x; }
