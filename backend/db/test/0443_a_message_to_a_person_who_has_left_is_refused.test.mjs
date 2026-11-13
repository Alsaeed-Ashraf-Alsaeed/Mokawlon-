// منصة مقاولون — 0443: a message to a person who has deleted their account is refused (the owner, 13 Nov 2026, first-hand:
// «just in the chat write this account does not exist»). Both doors refuse it, through the trigger that enforces every message.
//
//   S1  by value, both doors: before the deletion a message lands; after it, words and a picture are `other_gone` from either side
//       of the pair (the leaver HIGH in one thread, LOW in another), and nothing is written: no row, no push queued, no counter
//       moved, the same last message, the picture not held.
//   S2  the order: not a party is `conversation_party` first; a blocked pair stays `blocked` (both doors, either direction of the
//       block), where J3's view has no row; a bad picture in a gone thread is `other_gone`, not `unknown_photo`; a suspended
//       account and a live one with no name are not gone (a message lands).
//   Q   the question (conversation_other_gone) answers a party about the OTHER party, the leaver about the one who stayed, and
//       a stranger nothing, with the leaver HIGH and LOW.
//   S3  the trigger is the enforcing layer: a row inserted past both doors is refused the same; the loader's history still loads.
//   G   the grants: the app may call the photo door, the worker and the read-only role may not; the writer and the question
//       (conversation_other_gone) stay the owner's alone.
//   M   the file: the question (a definer), the trigger as 0273's statement with the ONE insertion, the photo door as 0366's with
//       the ONE insertion, the door's grants restated, and nothing else; only 0448 restates the trigger and the door later
//       (its own test holds them to these), and nothing restates the question.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Found by name, not number: a migration renumbered to make room keeps its test.
const find = (re) => readdirSync(MIGRATIONS).find((f) => re.test(f));
const FILE = find(/^\d{4}_a_message_to_a_person_who_has_left_is_refused\.sql$/);
const TRIGGER_BEFORE = find(/^\d{4}_a_message_is_sent_through_a_door\.sql$/);
const PHOTO_BEFORE = find(/^\d{4}_a_blocked_pairs_photo_is_refused_first\.sql$/);

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
// The prefix is this file's alone: no other test's sweep (`LIKE '<prefix>%'`) reaches it.
const PREFIX = '+9665743';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

let db, app;
before(async () => {
  assert.ok(FILE && TRIGGER_BEFORE && PHOTO_BEFORE, 'a migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

async function cleanup() {
  const mine = '(SELECT id FROM accounts WHERE phone LIKE $1)';
  const like = [`${PREFIX}%`];
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN ${mine}`, like);
    await db.query(`DELETE FROM blocks WHERE blocker_id IN ${mine} OR blocked_id IN ${mine}`, like);
    await db.query(`DELETE FROM notifications WHERE account_id IN ${mine}`, like);
    await db.query(`DELETE FROM conversations WHERE party_low IN ${mine} OR party_high IN ${mine}`, like);
    await db.query(`DELETE FROM account_delete_codes WHERE account_id IN ${mine}`, like);
    await db.query('DELETE FROM accounts WHERE phone LIKE $1', like);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mk = async (name) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
/** The app's general thread between two people, opened through its door. */
const open = async (who, other) => (await asApp(who, "SELECT conversation_open($1, '', NULL, NULL, NULL) AS id", [other])).rows[0].id;
const CODE = "sha256('443'::bytea)";
/** The app's own door: a code in hand, the confirm (what DELETE /me runs). */
const deleteByConfirm = async (who) => {
  await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at) VALUES ($1, ${CODE}, now() + interval '5 minutes')`, [who]);
  await asApp(who, `SELECT * FROM account_delete_confirm(${CODE})`);
  assert.ok((await db.query('SELECT deleted_at FROM accounts WHERE id = $1', [who])).rows[0].deleted_at, 'the account was not deleted');
};
/** A `kind` upload of `who`'s, finished unless `done` is false (0364's fixture). */
const upload = async (who, kind = 'chat_image', done = true) => (await db.query(
  `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
   VALUES ($1::uuid, $2::upload_kind, 'chat/' || $1::text || '/' || gen_random_uuid() || '.webp', 'image/webp', 64, CASE WHEN $3::boolean THEN now() END) RETURNING id`,
  [who, kind, done])).rows[0].id;
const words = async (who, conv, text) => (await asApp(who, 'SELECT id FROM message_send($1, $2, NULL)', [conv, text])).rows[0].id;
const photo = async (who, conv, text, up) => (await asApp(who, 'SELECT id FROM message_send_photo($1, $2, $3)', [conv, text, up])).rows[0].id;
/** The name a refusal carries, or null when the call landed. */
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return e.constraint ?? `${e.code}: ${e.message}`; } };
/** Everything a send writes, about one thread: its rows, the pushes queued for them, both counters, the last message. */
const state = async (conv) => (await db.query(
  `SELECT (SELECT count(*)::int FROM messages WHERE conversation_id = $1) AS messages,
          (SELECT count(*)::int FROM outbox WHERE aggregate = 'message' AND payload->>'conversation' = $1::text) AS pushes,
          c.unread_low, c.unread_high, c.last_message_text, c.last_message_at, c.last_message_sender
     FROM conversations c WHERE c.id = $1`, [conv])).rows[0];
const heldBy = async (up) => Number((await db.query('SELECT held_by FROM uploads WHERE id = $1', [up])).rows[0].held_by);

describe('0443 a message to a person who has deleted their account is refused', () => {
  test('S1 by value, both doors: a message lands before the deletion; after it, words and a picture are other_gone from either side of the pair, and nothing is written', async () => {
    const x = await mk('سامر'), g = await mk('مغادر'), y = await mk('يوسف');
    const high = await open(x, g), low = await open(y, g);
    // Account ids are uuidv7: x < g < y, so g is the HIGH party of (x, g) and the LOW party of (g, y).
    const sides = (await db.query('SELECT id, party_low, party_high FROM conversations WHERE id = ANY($1)', [[high, low]])).rows;
    assert.deepEqual(sides.find((r) => r.id === high), { id: high, party_low: x, party_high: g }, 'g is the HIGH party of (x, g)');
    assert.deepEqual(sides.find((r) => r.id === low), { id: low, party_low: g, party_high: y }, 'g is the LOW party of (g, y)');

    // The control: before the deletion both doors land, from both threads.
    assert.ok(await words(x, high, 'قبل المغادرة'));
    assert.ok(await photo(x, high, null, await upload(x)));
    assert.ok(await words(y, low, 'قبل المغادرة'));
    assert.ok(await photo(y, low, 'صورة', await upload(y)));

    await deleteByConfirm(g);
    for (const [who, conv, side] of [[x, high, 'HIGH'], [y, low, 'LOW']]) {
      const was = await state(conv);
      const up = await upload(who);
      assert.equal(await refusalOf(() => words(who, conv, 'هل أنت هنا؟')), 'other_gone', `words, the leaver ${side}`);
      assert.equal(await refusalOf(() => photo(who, conv, null, up)), 'other_gone', `a picture, the leaver ${side}`);
      assert.equal(await refusalOf(() => photo(who, conv, 'وهذه', up)), 'other_gone', `a picture with words, the leaver ${side}`);
      assert.deepEqual(await state(conv), was, `nothing written, the leaver ${side}: no row, no push, no counter, the same last message`);
      assert.equal(await heldBy(up), 0, 'the refused picture is held by nothing: it can still be sent elsewhere');
    }
  });

  test('S2 the order: not a party first; a blocked pair stays blocked (both doors, either direction); a bad picture in a gone thread is other_gone; a suspended or nameless account is not gone', async () => {
    const x = await mk('سامر'), g = await mk('مغادر'), stranger = await mk('غريب');
    const t = await open(x, g);
    await deleteByConfirm(g);
    // Not a party: one answer whatever the thread's other side did (a thread id cannot be walked).
    const strangers = await upload(stranger);
    assert.equal(await refusalOf(() => words(stranger, t, 'مرحبا')), 'conversation_party');
    assert.equal(await refusalOf(() => photo(stranger, t, null, strangers)), 'conversation_party');
    // A picture that would not pass, in a gone thread: the thread answers first, as a blocked one does (0366).
    const unfinished = await upload(x, 'chat_image', false);
    assert.equal(await refusalOf(() => photo(x, t, null, unfinished)), 'other_gone', 'an unfinished picture');
    assert.equal(await refusalOf(() => photo(x, t, null, strangers)), 'other_gone', "another person's picture");

    // A blocked pair whose other party has left: `blocked`, as before, and J3's view has no row for it, so nobody in a blocked pair
    // is told the other account was deleted. Both directions of the block.
    for (const direction of ['x blocked them', 'they blocked x']) {
      const b = await mk('محظور');
      const tb = await open(x, b);
      if (direction === 'x blocked them') await asApp(x, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [x, b]);
      else await asApp(b, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [b, x]);
      await deleteByConfirm(b);
      const was = await state(tb), good = await upload(x);
      assert.equal(await refusalOf(() => words(x, tb, 'مرحبا')), 'blocked', `words, ${direction}`);
      assert.equal(await refusalOf(() => photo(x, tb, null, good)), 'blocked', `a picture, ${direction}`);
      assert.equal(await refusalOf(() => photo(x, tb, null, unfinished)), 'blocked', `a bad picture, ${direction}`);
      assert.deepEqual(await state(tb), was, `nothing written, ${direction}`);
      assert.equal((await asApp(x, 'SELECT count(*)::int AS n FROM chat_threads_open WHERE id = $1', [tb])).rows[0].n, 0,
        `J3 reads no row for the blocked thread (${direction}), so it never says otherGone there`);
      assert.equal((await asApp(x, 'SELECT gone_low OR gone_high AS gone FROM chat_threads WHERE id = $1', [tb])).rows[0].gone, true,
        `CONTROL: the other party HAS left (${direction}), so it is the order that answers blocked`);
    }

    // Not gone: a suspended account (it can come back) and a live one with no name ('' is not gone). A message lands.
    const s = await mk('موقوف'), n = await mk('');
    const ts = await open(x, s), tn = await open(x, n);
    await db.query("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [s]);
    try {
      assert.ok(await words(x, ts, 'مرحبا'), 'words to a suspended account land');
      assert.ok(await photo(x, ts, null, await upload(x)), 'a picture to a suspended account lands');
    } finally { await db.query('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [s]); }
    assert.ok(await words(x, tn, 'مرحبا'), 'words to a live account with no name land');
  });

  test('Q the question answers a party about the OTHER party, the leaver about the one who stayed, and a stranger nothing, whichever side the leaver is on', async () => {
    const stranger = await mk('غريب');
    /** conversation_other_gone, asked as its owner under `who`'s name. */
    const asks = async (who, conv) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
        return (await db.query('SELECT conversation_other_gone($1) AS gone', [conv])).rows[0].gone;
      } finally { await db.query('ROLLBACK'); }
    };
    // Account ids are uuidv7, so the one made first is the LOW party: once the leaver is HIGH, once LOW.
    for (const leaverFirst of [false, true]) {
      const [a, b] = [await mk('أول'), await mk('ثان')];
      const [leaver, stays] = leaverFirst ? [a, b] : [b, a];
      const conv = await open(stays, leaver);
      const low = (await db.query('SELECT party_low FROM conversations WHERE id = $1', [conv])).rows[0].party_low;
      assert.equal(low === leaver, leaverFirst, 'the fixture puts the leaver on the side it says');
      assert.deepEqual([await asks(stays, conv), await asks(leaver, conv), await asks(stranger, conv)], [false, false, false], 'before the deletion');
      await deleteByConfirm(leaver);
      const side = leaverFirst ? 'LOW' : 'HIGH';
      assert.deepEqual([await asks(stays, conv), await asks(leaver, conv), await asks(stranger, conv)], [true, false, false],
        `the leaver ${side}: the one who stayed is told, the leaver is not (the other side stayed), a stranger is not`);
    }
  });

  test('S3 the trigger is the enforcing layer: a row inserted past both doors is refused the same, and the loader\'s history still loads', async () => {
    const x = await mk('سامر'), g = await mk('مغادر');
    const t = await open(x, g);
    await deleteByConfirm(g);
    // As the doors' owner, under the caller's name, straight into the table: only the trigger stands there.
    const direct = async (role, text) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role',$1,true), set_config('app.account_id',$2,true)", [role, x]);
        await db.query('INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1, $2, $3)', [t, x, text]);
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    assert.equal(await refusalOf(() => direct('user', 'مباشرة')), 'other_gone', 'the trigger refuses a row no door checked');
    assert.equal(await refusalOf(() => direct('etl', 'من السجل')), null, 'the loader writes history, not a send');
    const kept = (await db.query('SELECT text FROM messages WHERE conversation_id = $1 ORDER BY id', [t])).rows.map((r) => r.text);
    assert.deepEqual(kept, ['من السجل']);
  });

  test('G the grants: the app may call the photo door, the worker and the read-only role may not, and the writer stays nobody\'s', async () => {
    const can = async (role, fn) => (await db.query('SELECT has_function_privilege($1, $2, \'EXECUTE\') AS ok', [role, fn])).rows[0].ok;
    const PHOTO = 'message_send_photo(uuid, text, uuid)', POST = 'message_post(uuid, text, text, uuid)';
    assert.deepEqual(
      [await can('mokawlon_app', PHOTO), await can('mokawlon_worker', PHOTO), await can('mokawlon_ro', PHOTO)],
      [true, false, false], 'the photo door');
    assert.deepEqual(
      [await can('mokawlon_app', POST), await can('mokawlon_worker', POST), await can('mokawlon_ro', POST)],
      [false, false, false], 'the one writer');
    const GONE = 'conversation_other_gone(uuid)';
    assert.deepEqual(
      [await can('mokawlon_app', GONE), await can('mokawlon_worker', GONE), await can('mokawlon_ro', GONE), await can('public', GONE)],
      [false, false, false, false], 'the question is the owner\'s alone: an insert by any other role fails closed');
  });

  test('M the file: each function is its last statement with the ONE insertion, the door\'s grants restated, nothing else; only 0448 restates the two later', () => {
    const read = (f) => readFileSync(join(MIGRATIONS, f), 'utf8');
    const statement = (src, head) => {
      const i = src.indexOf(head);
      assert.ok(i >= 0 && src.indexOf(head, i + 1) < 0, `${head} is in the file once`);
      return src.slice(i, src.indexOf('END $$;', i) + 'END $$;'.length);
    };
    const mine = read(FILE);
    const TRIGGER = 'CREATE OR REPLACE FUNCTION trg_messages_insert()';
    const PHOTO = 'CREATE OR REPLACE FUNCTION message_send_photo(';
    const TRIGGER_AT = "  IF conversation_blocked(NEW.conversation_id) THEN\n    RAISE EXCEPTION 'blocked' USING ERRCODE = '42501', CONSTRAINT = 'blocked';\n  END IF;\n";
    const PHOTO_AT = "  IF conversation_blocked(p_conversation) THEN\n    RAISE EXCEPTION 'blocked' USING ERRCODE = '42501', CONSTRAINT = 'blocked';\n  END IF;\n";
    const TRIGGER_INSERTION =
      "  -- 0443: the other party has deleted their account, so the message would reach nobody. Asked after the block: a\n"
      + "  -- blocked pair is told what it was told before.\n"
      + "  IF conversation_other_gone(NEW.conversation_id) THEN\n"
      + "    RAISE EXCEPTION 'other_gone' USING ERRCODE = '42501', CONSTRAINT = 'other_gone';\n"
      + "  END IF;\n";
    const PHOTO_INSERTION =
      "  -- 0443: a thread whose other party has deleted their account is refused before the picture is looked at, as a\n"
      + "  -- blocked one is, so a bad picture there is `other_gone`, not `unknown_photo` (the trigger's check enforces it).\n"
      + "  IF conversation_other_gone(p_conversation) THEN\n"
      + "    RAISE EXCEPTION 'other_gone' USING ERRCODE = '42501', CONSTRAINT = 'other_gone';\n"
      + "  END IF;\n";
    const lastTrigger = statement(read(TRIGGER_BEFORE), TRIGGER), lastPhoto = statement(read(PHOTO_BEFORE), PHOTO);
    assert.equal(lastTrigger.split(TRIGGER_AT).length, 2, "the trigger's block check is in 0273's statement once");
    assert.equal(lastPhoto.split(PHOTO_AT).length, 2, "the photo door's block check is in 0366's statement once");
    assert.equal(statement(mine, TRIGGER), lastTrigger.replace(TRIGGER_AT, TRIGGER_AT + TRIGGER_INSERTION), "the trigger is 0273's with the one insertion");
    assert.equal(statement(mine, PHOTO), lastPhoto.replace(PHOTO_AT, PHOTO_AT + PHOTO_INSERTION), "the photo door is 0366's with the one insertion");
    const GRANTS = 'REVOKE ALL ON FUNCTION message_send_photo(uuid, text, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;\n'
      + 'GRANT EXECUTE ON FUNCTION message_send_photo(uuid, text, uuid) TO mokawlon_app;';
    assert.ok(read(PHOTO_BEFORE).includes(GRANTS) && mine.includes(GRANTS), "the door's grants are 0366's, restated");
    const HELPER = "CREATE FUNCTION conversation_other_gone(p_conversation uuid) RETURNS boolean\n"
      + "LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$\n"
      + "  SELECT EXISTS (SELECT 1 FROM conversations c JOIN accounts a\n"
      + "                    ON a.id = CASE WHEN c.party_low = app_account_id() THEN c.party_high ELSE c.party_low END\n"
      + "                  WHERE c.id = p_conversation\n"
      + "                    AND app_account_id() IN (c.party_low, c.party_high)\n"
      + "                    AND a.deleted_at IS NOT NULL)\n"
      + "$$;\n"
      + "REVOKE ALL ON FUNCTION conversation_other_gone(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;";
    assert.equal(mine.split(HELPER).length, 2, 'the question is a definer nobody but the owner may call, in the file once');
    const rest = mine.replace(statement(mine, TRIGGER), '').replace(statement(mine, PHOTO), '').replace(GRANTS, '').replace(HELPER, '');
    const stray = rest.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('--'));
    assert.deepEqual(stray, [], 'nothing else in the file');
    // 0448 (a closed chat takes no message) restates the trigger and the photo door, and its own test holds each to this file's
    // statement with its ONE insertion. Found by name, not number. The question is restated by nobody; any other restatement
    // means this test pins the wrong text.
    const later = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.*\.sql$/.test(f) && f > FILE);
    const restating = (name) => later.filter((f) => new RegExp(`FUNCTION\\s+${name}\\s*\\(`).test(read(f))).map((f) => f.slice(5));
    assert.deepEqual(restating('trg_messages_insert'), ['a_closed_chat_takes_no_message.sql'], 'a later migration restates the trigger');
    assert.deepEqual(restating('message_send_photo'), ['a_closed_chat_takes_no_message.sql'], 'a later migration restates the photo door');
    assert.deepEqual(restating('conversation_other_gone'), [], 'a later migration restates the question');
  });
});
