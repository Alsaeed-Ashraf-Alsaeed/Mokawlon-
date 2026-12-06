// منصة مقاولون — the worker's push delivery against the database, as the worker role (18b).
//
// What the database decides — the block, the ceiling, a deleted recipient, a read
// notification, the device list — is decided inside `push_job` (0228). These are its arms.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { DEAD_REASON_MAX, deliverPushes } from '../src/worker.ts';
import type { PushMessage, PushResult, PushSender, PushTarget } from '../src/push-sender.ts';
import { fcmMessage } from '../src/fcm-sender.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let worker: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const READER = '+966552170060';
const ACTOR = '+966552170061';
let reader = '', actor = '', readerFamily = '';

/** As one account, in its own transaction: some rows are only theirs to write or remove. */
async function asAccount<T>(id: string, work: () => Promise<T>): Promise<T> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id]);
    const out = await work();
    await owner!.query('COMMIT');
    return out;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM outbox WHERE aggregate = ANY($1)', [['notification', 'message']]);
  // A block first, and as its owner: deleting an account cascades into `blocks`, and the
  // trigger there refuses a row that is not the caller's — which blocked this cleanup once.
  const { rows } = await owner!.query('SELECT id FROM accounts WHERE phone = ANY($1)', [[READER, ACTOR]]);
  for (const r of rows) {
    await asAccount(String(r.id), () => owner!.query('DELETE FROM blocks WHERE blocker_id = $1', [r.id]));
  }
  // A thread a failed case left behind (the chat case removes its own only after its first assertions): a message is a
  // record (trg_messages_immutable), so the loader removes it, or the accounts below cannot go and no later run starts.
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM conversations WHERE party_low = ANY($1) OR party_high = ANY($1)', [rows.map((r) => r.id)]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[READER, ACTOR]]);
}
before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    await worker.query('SELECT 1');
    await clean();
    reader = (await owner.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'قارئ', true) RETURNING id`, [READER])).rows[0].id;
    actor = (await owner.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'فاعل', true) RETURNING id`, [ACTOR])).rows[0].id;
    // Filed by a live sign-in (0294): the jobs push only where one lives.
    readerFamily = (await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '90 days') RETURNING family_id`, [reader])).rows[0].family_id;
    await owner.query(`INSERT INTO push_tokens (token, account_id, platform, family_id, legacy) VALUES ('reader-phone-000000000001', $1, 'android', $2, false)`, [reader, readerFamily]);
  } catch (err) {
    worker = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && worker) await clean(); } finally { await worker?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (worker) return false;
  t.skip(`no database: ${why}`); return true;
}

/** A notification, which the trigger enqueues as a push event. */
async function notify(over: { account?: string; actorId?: string | null; bySystem?: boolean; title?: string; type?: string } = {}): Promise<string> {
  const { rows: [n] } = await owner!.query(
    `INSERT INTO notifications (account_id, type, title, body, actor_id, by_system, target_type, target_id)
     VALUES ($1, $5::notification_type, $2, 'نص الإشعار', $3, $4, 'property', uuidv7()) RETURNING id`,
    [over.account ?? reader, over.title ?? 'عنوان الإشعار', over.actorId === undefined ? actor : over.actorId, over.bySystem ?? false, over.type ?? 'system']);
  return n.id as string;
}
const outboxLeft = async () => Number((await owner!.query(
  "SELECT count(*) FROM outbox WHERE aggregate = 'notification' AND status <> 'done'")).rows[0].count);
/** Each test starts from an empty queue: a failed event waits for its backoff and would
 *  otherwise be counted by the next test (measured — it was). */
const emptyQueue = async () => {
  await owner!.query("DELETE FROM outbox WHERE aggregate IN ('notification', 'message')");
  await owner!.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[reader, actor]]);
};
/** What the queue did with one notification's event. */
const eventOf = async (notification: string) => (await owner!.query(
  'SELECT status::text, attempts, run_after > now() AS waiting FROM outbox WHERE aggregate_id = $1', [notification])).rows[0];

/** A sender that records what it was asked to send, and answers as told. */
function sender(answer: (t: PushTarget) => PushResult = (t) => ({ token: t.token, ok: true })): PushSender & { sent: { targets: PushTarget[]; message: PushMessage }[] } {
  const sent: { targets: PushTarget[]; message: PushMessage }[] = [];
  return { name: 'capture', sent, async send(targets, message) { sent.push({ targets: [...targets], message }); return targets.map(answer); } };
}

describe('the worker delivering pushes, as the worker role', () => {
  test('a notification becomes one push, with its words and its target, and the event is done', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    const id = await notify({ title: 'رسالة جديدة' });
    const s = sender();
    const out = await deliverPushes(worker!, s, () => {});
    assert.deepEqual([out.sent, out.nothing, out.retried], [1, 0, 0]);
    // The notice's own id (14 Nov 2026): the app marks THAT notice read when the push is tapped.
    assert.equal(s.sent[0].message.notificationId, id);
    assert.equal(s.sent.length, 1);
    assert.deepEqual(s.sent[0].targets, [{ token: 'reader-phone-000000000001', platform: 'android' }]);
    assert.equal(s.sent[0].message.title, 'رسالة جديدة');
    assert.equal(s.sent[0].message.targetType, 'property');
    assert.equal(s.sent[0].message.type, 'system');
    // A notice about no offer (a project, a property) names none (0537): null in the message, and no key in FCM's data.
    assert.equal(s.sent[0].message.applicationId, null);
    assert.equal('applicationId' in (fcmMessage('reader-phone-000000000001', 'android', s.sent[0].message, 0) as { data: Record<string, string> }).data, false);
    assert.equal(await outboxLeft(), 0, 'the event was not finished');
  });

  test('the push carries its notice\'s own type, the word the app reads for its mute and its deal strip (0416)', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    // A deal proposal, the type the app's deal strip listens for (mobile-app/lib/data/api/deal_tasks.dart, pushChangesDealTasks),
    // and a work update, which the app's switch can mute: each push says which it is, and only its own. The system's, so the
    // actor's sixty-a-day stays what the later cases count (they read the actor's spent ceiling).
    await notify({ title: 'عرض صفقة', type: 'dealProposed', bySystem: true, actorId: null });
    await notify({ title: 'تحديث طلب', type: 'requestUpdate', bySystem: true, actorId: null });
    const s = sender();
    const out = await deliverPushes(worker!, s, () => {});
    assert.equal(out.sent, 2);
    assert.deepEqual(s.sent.map((x) => [x.message.title, x.message.type]).sort(),
      [['تحديث طلب', 'requestUpdate'], ['عرض صفقة', 'dealProposed']]);
  });

  test('a notice about no one row pushes its place as the target, with no id (TAP GAP, 0374)', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    const { rows: [n] } = await owner!.query(`INSERT INTO notifications (account_id, type, title, body, by_system, opens)
      VALUES ($1, 'system', 'بلاغ جديد', 'وردت بلاغات جديدة بانتظار المراجعة في قائمة البلاغات.', true, 'reportQueue') RETURNING id`, [reader]);
    const s = sender();
    const out = await deliverPushes(worker!, s, () => {});
    assert.equal(out.sent, 1);
    assert.deepEqual([s.sent[0].message.targetType, s.sent[0].message.targetId, s.sent[0].message.type, s.sent[0].message.notificationId],
      ['reportQueue', null, 'system', n.id]);
    const fcm = fcmMessage('reader-phone-000000000001', 'android', s.sent[0].message, 0) as { data: Record<string, string> };
    assert.deepEqual(fcm.data, { targetType: 'reportQueue', type: 'system', notificationId: n.id }, 'a place\'s push carries more, or less, than the app reads');
  });

  test('a notice of one rating (0458) pushes the ratings place AND the rating\'s id, which the app opens with the box to answer it', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    // The row as the rating doors write it since 0458 (their own writes are read in the inbox by the database suite, 0458's test).
    const rating = '01a1e09d-f496-7cb7-93c2-b057858deac9';
    const { rows: [n] } = await owner!.query(`INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
      VALUES ($1, 'newRating', 'تقييم جديد', 'قام بتقييمك بـ 4.5 من 5', true, 'ratings', $2) RETURNING id`, [reader, rating]);
    const s = sender();
    const out = await deliverPushes(worker!, s, () => {});
    assert.equal(out.sent, 1);
    assert.deepEqual([s.sent[0].message.targetType, s.sent[0].message.targetId, s.sent[0].message.type, s.sent[0].message.notificationId],
      ['ratings', rating, 'newRating', n.id]);
    const fcm = fcmMessage('reader-phone-000000000001', 'android', s.sent[0].message, 0) as { data: Record<string, string> };
    assert.deepEqual(fcm.data, { targetType: 'ratings', targetId: rating, type: 'newRating', notificationId: n.id },
      'a rating\'s push carries more, or less, than the app reads');
  });

  test('a reply to a rating (0460) pushes the place of a rating given AND the rating\'s id, which the app opens on the rated person\'s page', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    // The row as the three reply doors write it since 0460 (their own writes are read in the inbox by the database suite, 0460's test).
    const rating = '01a1e146-d5cd-78be-a859-7d749207fdff';
    const { rows: [n] } = await owner!.query(`INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
      VALUES ($1, 'newComment', 'رد على تقييمك', 'صاحب: شكرًا لك', true, 'ratingGiven', $2) RETURNING id`, [reader, rating]);
    const s = sender();
    const out = await deliverPushes(worker!, s, () => {});
    assert.equal(out.sent, 1);
    assert.deepEqual([s.sent[0].message.targetType, s.sent[0].message.targetId, s.sent[0].message.type, s.sent[0].message.notificationId],
      ['ratingGiven', rating, 'newComment', n.id]);
    const fcm = fcmMessage('reader-phone-000000000001', 'ios', s.sent[0].message, 0) as { data: Record<string, string> };
    assert.deepEqual(fcm.data, { targetType: 'ratingGiven', targetId: rating, type: 'newComment', notificationId: n.id },
      'a reply\'s push carries more, or less, than the app reads');
  });

  test('a notice naming a chat (0450: a deal\'s) pushes the chat, its id, the notice\'s type and the notice\'s own id, and FCM\'s data carries those four keys and no other', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    // The pair's chat, opened as the app opens one, and a notice naming it the way 0450's doors write one: target 'chat', the
    // conversation's id, no place. The system's, so the actor's sixty-a-day stays what the later cases count. The doors' own
    // writes are read in the inbox by the database suite (0450's test) and by deal.db.test.ts; this is what the worker makes of one.
    const chat = (await asAccount(reader, () => owner!.query('SELECT conversation_open($1, $2, NULL) AS id', [actor, '']))).rows[0].id as string;
    try {
      const { rows: [n] } = await owner!.query(`INSERT INTO notifications (account_id, type, title, body, by_system, target_type, target_id)
        VALUES ($1, 'dealProposed', 'هل أخذت هذا العقار؟', 'نص الإشعار', true, 'chat', $2) RETURNING id`, [reader, chat]);
      const s = sender();
      const out = await deliverPushes(worker!, s, () => {});
      assert.equal(out.sent, 1);
      assert.deepEqual([s.sent[0].message.targetType, s.sent[0].message.targetId, s.sent[0].message.type, s.sent[0].message.notificationId],
        ['chat', chat, 'dealProposed', n.id]);
      const fcm = fcmMessage('reader-phone-000000000001', 'android', s.sent[0].message, 0) as { data: Record<string, string>; notification: Record<string, string> };
      // The notice's own id travels as the string the inbox gives it (K1's `id`), the one the app marks read on a tap.
      assert.deepEqual(fcm.data, { targetType: 'chat', targetId: chat, type: 'dealProposed', notificationId: n.id }, 'the push carries more, or less, than the app reads');
      assert.deepEqual(Object.keys(fcm.notification).sort(), ['body', 'title']);
    } finally {
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role', 'etl', true)");
        await owner!.query('DELETE FROM conversations WHERE id = $1', [chat]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    }
  });

  test('the database decides: a block, a read notification, a deleted recipient and no device each send nothing', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    // Blocked: the recipient blocked the actor.
    // A block is written by the person who sets it: the trigger reads app.account_id.
    await asAccount(reader, () => owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [reader, actor]));
    // The block tells the one blocked (0467), naming nobody: the actor, who has no device, so its own round sends nothing.
    // Drained first, so the arm below is the blocked actor's notice alone.
    const toldOf = async (title: string) => Number((await owner!.query(
      'SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND title = $2 AND actor_id IS NULL', [actor, title])).rows[0].n);
    assert.equal(await toldOf('تم حظرك'), 1, 'CONTROL: the block told the one blocked');
    let out = await deliverPushes(worker!, sender(), () => {});
    assert.deepEqual([out.sent, out.nothing], [0, 1], 'the block\'s own notice, to an actor with no device');
    await notify();
    out = await deliverPushes(worker!, sender(), () => {});
    assert.deepEqual([out.sent, out.nothing], [0, 1], 'a blocked actor got through');
    await asAccount(reader, () => owner!.query('DELETE FROM blocks WHERE blocker_id = $1', [reader]));
    // And the lifting tells them too (0467), again to no device.
    assert.equal(await toldOf('أُلغي حظرك'), 1, 'CONTROL: the lifting told the one blocked');
    out = await deliverPushes(worker!, sender(), () => {});
    assert.deepEqual([out.sent, out.nothing], [0, 1], 'the lifting\'s own notice, to an actor with no device');
    // Read before the queue reached it.
    const read = await notify();
    await owner!.query('UPDATE notifications SET read = true WHERE id = $1', [read]);
    out = await deliverPushes(worker!, sender(), () => {});
    assert.deepEqual([out.sent, out.nothing], [0, 1], 'a read notification was pushed');
    // A recipient with no device at all.
    const silent = (await owner!.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552170062', 'بلا جهاز', true) RETURNING id`)).rows[0].id;
    try {
      await notify({ account: silent });
      out = await deliverPushes(worker!, sender(), () => {});
      assert.deepEqual([out.sent, out.nothing], [0, 1]);
      // And the ceiling was NOT spent on it: the actor's quota is untouched.
      assert.equal(Number((await owner!.query("SELECT coalesce(sum(sent), 0) FROM push_quota WHERE account_id = $1", [actor])).rows[0].coalesce), 1,
        'the ceiling was charged for an account with no device');
    } finally {
      await owner!.query('DELETE FROM accounts WHERE id = $1', [silent]);
    }
    // A deleted recipient.
    await notify();
    await owner!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [reader]);
    out = await deliverPushes(worker!, sender(), () => {});
    assert.deepEqual([out.sent, out.nothing], [0, 1], 'a deleted account was pushed');
    await owner!.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [reader]);
  });

  test('a dead token is retired for good, and the next round finds no device', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    const id = await notify();
    const out = await deliverPushes(worker!, sender((tk) => ({ token: tk.token, ok: false, dead: true, why: 'UNREGISTERED' })), () => {});
    assert.deepEqual([out.sent, out.retired, out.retried], [0, 1, 1]);
    const tok = (await owner!.query("SELECT dead_at IS NOT NULL AS dead, dead_reason FROM push_tokens WHERE token = 'reader-phone-000000000001'")).rows[0];
    assert.deepEqual(tok, { dead: true, dead_reason: 'UNREGISTERED' });
    // The event is not finished: it waits out its backoff before anyone claims it again.
    assert.deepEqual(await eventOf(id), { status: 'pending', attempts: 1, waiting: true });
    // Once it is due, the round finds the device gone and finishes it.
    await owner!.query('UPDATE outbox SET run_after = now() WHERE aggregate_id = $1', [id]);
    const again = await deliverPushes(worker!, sender(), () => {});
    assert.deepEqual([again.sent, again.nothing], [0, 1]);
    assert.equal((await eventOf(id)).status, 'done');
    await owner!.query("UPDATE push_tokens SET dead_at = NULL, dead_reason = NULL WHERE token = 'reader-phone-000000000001'");
  });

  test('a dead token\'s reason is cut where its column caps it, between characters, never inside one (W-7a)', async (t) => {
    if (needDb(t)) return;
    // The cap is the column's, read from its CHECK, and the worker's constant is held to it.
    const { rows: [c] } = await owner!.query(`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint
      WHERE conrelid = 'push_tokens'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%dead_reason%'`);
    assert.equal(Number(/<= (\d+)/.exec(String(c?.d))?.[1]), DEAD_REASON_MAX, String(c?.d));
    await emptyQueue();
    await notify();
    // A flag across the cap: cut at the column's 60 by code point, its first regional letter would be kept alone.
    const reason = 'x'.repeat(DEAD_REASON_MAX - 1) + '🇸🇦' + 'y';
    await deliverPushes(worker!, sender((tk) => ({ token: tk.token, ok: false, dead: true, why: reason })), () => {});
    const tok = (await owner!.query("SELECT dead_reason FROM push_tokens WHERE token = 'reader-phone-000000000001'")).rows[0];
    assert.equal(tok.dead_reason, 'x'.repeat(DEAD_REASON_MAX - 1));
    await owner!.query("UPDATE push_tokens SET dead_at = NULL, dead_reason = NULL WHERE token = 'reader-phone-000000000001'");
  });

  test('an event older than the cutoff is dropped unsent, and the notification stays in the inbox', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    const id = await notify({ title: 'قديم' });
    await owner!.query("UPDATE outbox SET created_at = now() - interval '30 hours' WHERE aggregate_id = $1", [id]);
    const s = sender();
    const out = await deliverPushes(worker!, s, () => {}, { maxAgeHours: 24 });
    assert.deepEqual([out.stale, out.sent], [1, 0]);
    assert.equal(s.sent.length, 0);
    assert.equal(await outboxLeft(), 0);
    assert.equal(Number((await owner!.query('SELECT count(*) FROM notifications WHERE id = $1', [id])).rows[0].count), 1);
  });

  test('one recipient gets at most the round\'s cap, however many notifications arrive', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    for (let i = 0; i < 5; i++) await notify({ bySystem: true, actorId: null, title: `إشعار ${i}` });
    const s = sender();
    const out = await deliverPushes(worker!, s, () => {}, { perRecipient: 3 });
    assert.deepEqual([out.sent, out.coalesced], [3, 2]);
    assert.equal(s.sent.length, 3);
    assert.equal(await outboxLeft(), 0, 'a coalesced event was left unfinished');
  });

  test('a dead device is not in the send list, though a live one on the same account is', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    await owner!.query(
      `INSERT INTO push_tokens (token, account_id, platform, dead_at, dead_reason, family_id, legacy)
       VALUES ('reader-old-phone-00000001', $1, 'ios', now(), 'UNREGISTERED', $2, false)`, [reader, readerFamily]);
    try {
      await notify();
      const s = sender();
      const out = await deliverPushes(worker!, s, () => {});
      assert.equal(out.sent, 1);
      // The live device only: a0's mutant removed this filter from the returning SELECT and
      // nothing went red, because the pre-check kept the count right (18b).
      assert.deepEqual(s.sent[0].targets.map((x) => x.token), ['reader-phone-000000000001']);
    } finally {
      await owner!.query("DELETE FROM push_tokens WHERE token = 'reader-old-phone-00000001'");
    }
  });

  test('THE CEILING IS SPENT ONLY ON A PUSH THAT GOES OUT: ten notices, a cap of three, three charged', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    const day = "(now() AT TIME ZONE 'Asia/Riyadh')::date";
    await owner!.query(`DELETE FROM push_quota WHERE account_id = $1`, [actor]);
    for (let i = 0; i < 10; i++) await notify({ title: `إشعار ${i}` });
    const out = await deliverPushes(worker!, sender(), () => {}, { perRecipient: 3 });
    assert.deepEqual([out.sent, out.coalesced], [3, 7]);
    const spent = Number((await owner!.query(
      `SELECT coalesce(sum(sent), 0) AS n FROM push_quota WHERE account_id = $1 AND day = ${day}`, [actor])).rows[0].n);
    assert.equal(spent, 3, `the ceiling was spent ${spent} times for 3 pushes`);
  });

  test('a refusing gateway charges the ceiling ONCE, however many rounds it takes', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    await owner!.query('DELETE FROM push_quota WHERE account_id = $1', [actor]);
    const id = await notify();
    const refusing = sender((tk) => ({ token: tk.token, ok: false, dead: false, why: 'UNAVAILABLE' }));
    for (let round = 0; round < 3; round++) {
      const out = await deliverPushes(worker!, refusing, () => {});
      assert.equal(out.retried, 1, `round ${round}`);
      await owner!.query('UPDATE outbox SET run_after = now() WHERE aggregate_id = $1', [id]);
    }
    const spent = Number((await owner!.query(
      'SELECT coalesce(sum(sent), 0) AS n FROM push_quota WHERE account_id = $1', [actor])).rows[0].n);
    assert.equal(spent, 1, `three rounds spent the ceiling ${spent} times`);
  });

  test('a chat message becomes one push from message.created — the sender\'s name, the words, the thread — and a blocked pair sends nothing (0273)', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'message'");
    // The reader and the actor talk: the actor sends, the reader's device is buzzed.
    const conv = await asAccount(actor, async () => (await owner!.query('SELECT conversation_open($1) AS id', [reader])).rows[0].id as string);
    const msg = await asAccount(actor, async () => (await owner!.query("SELECT id FROM message_send($1, 'وين وصلنا؟', NULL)", [conv])).rows[0].id as string);
    const s = sender();
    const out = await deliverPushes(worker!, s, () => {});
    assert.deepEqual([out.sent, out.nothing, out.retried], [1, 0, 0]);
    assert.equal(s.sent.length, 1);
    assert.deepEqual(s.sent[0].targets, [{ token: 'reader-phone-000000000001', platform: 'android' }]);
    assert.deepEqual([s.sent[0].message.title, s.sent[0].message.body, s.sent[0].message.targetType, s.sent[0].message.targetId, s.sent[0].message.type],
      ['فاعل', 'وين وصلنا؟', 'chat', conv, 'newMessage']);
    // A chat message writes no notice (push_message_job, 0273): its push names none, and FCM's data has no such key.
    assert.equal(s.sent[0].message.notificationId, null);
    // ...and no offer (0537): `push_message_job` has no such column.
    assert.equal(s.sent[0].message.applicationId, null);
    assert.deepEqual(fcmMessage('reader-phone-000000000001', 'android', s.sent[0].message, 0).data, { targetType: 'chat', targetId: conv, type: 'newMessage' });
    const done = (await owner!.query("SELECT status::text AS s FROM outbox WHERE aggregate = 'message' AND aggregate_id = $1", [msg])).rows[0];
    assert.equal(done.s, 'done', 'the message event was not finished');
    // The reader blocks the actor after a second message was queued: the job answers nothing.
    const later = await asAccount(actor, async () => (await owner!.query("SELECT id FROM message_send($1, 'رد؟', NULL)", [conv])).rows[0].id as string);
    await asAccount(reader, () => owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [reader, actor]));
    try {
      const s2 = sender();
      const out2 = await deliverPushes(worker!, s2, () => {});
      // Two events answer nothing: the queued message of the pair now blocked, and the block's own notice to the actor (0467),
      // who has no device.
      assert.deepEqual([out2.sent, out2.nothing, s2.sent.length], [0, 2, 0]);
      assert.equal((await owner!.query("SELECT status::text AS s FROM outbox WHERE aggregate = 'message' AND aggregate_id = $1", [later])).rows[0].s, 'done');
    } finally {
      await asAccount(reader, () => owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [reader, actor]));
      await owner!.query("DELETE FROM outbox WHERE aggregate = 'message'");
      // A message is a record (trg_messages_immutable): only the loader may remove the thread,
      // and the suite's cleanup deletes the accounts as an ordinary owner session.
      await owner!.query('BEGIN');
      try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('DELETE FROM conversations WHERE id = $1', [conv]); await owner!.query('COMMIT'); }
      catch (e) { await owner!.query('ROLLBACK'); throw e; }
    }
  });

  test('a price round, through its door, pushes the OFFER\'s id (0537), and FCM\'s data carries it beside the project\'s as a string', async (t) => {
    if (needDb(t)) return;
    await emptyQueue();
    // A customer (the reader, who has the device), an open project, and the contractor's (the actor's) pending offer. The door is the
    // one the app calls (application_round, as the account, signed in, NOT in ETL mode), so the notice is the one production writes.
    await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [actor]);
    const { rows: [req] } = await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
      VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`, [reader, `p537-delivery-${process.pid}`]);
    try {
      const { rows: [offer] } = await owner!.query(
        `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 200000) RETURNING id`, [req.id, actor]);
      await emptyQueue();
      const door = await asAccount(actor, () => owner!.query(
        "SELECT application_round($1, 'counter'::round_kind, 190000, 0, 'خصم', NULL, NULL, NULL) AS n", [offer.id]));
      assert.equal(door.rows[0].n, 'countered');
      const { rows: [notice] } = await owner!.query(
        'SELECT id, application_id, target_id FROM notifications WHERE account_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1', [reader]);
      assert.equal(notice.application_id, offer.id, 'the door wrote a notice that names no offer: this test would prove nothing');
      const s = sender();
      const out = await deliverPushes(worker!, s, () => {});
      assert.equal(out.sent, 1);
      assert.equal(s.sent[0].message.applicationId, notice.application_id);
      assert.equal(s.sent[0].message.applicationId, offer.id);
      assert.equal(s.sent[0].message.targetId, req.id, 'the target stays the project');
      const fcm = fcmMessage('reader-phone-000000000001', 'android', s.sent[0].message, 0) as { data: Record<string, string> };
      assert.deepEqual(fcm.data, { targetType: 'request', targetId: req.id, type: 'applicationUpdate', notificationId: notice.id, applicationId: offer.id },
        'the push carries more, or less, than the app reads');
    } finally {
      await emptyQueue();
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role', 'etl', true)");
        await owner!.query('DELETE FROM requests WHERE id = $1', [req.id]);
        await owner!.query('DELETE FROM push_quota WHERE account_id = $1', [actor]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    }
  });

  test('the app role can run neither the claim nor the job', async (t) => {
    if (needDb(t)) return;
    const app = new pg.Client({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await app.connect();
    try {
      for (const sql of ["SELECT * FROM outbox_claim_kinds(ARRAY['notification.created'])", `SELECT * FROM push_job('${reader}')`]) {
        await assert.rejects(() => app.query(sql), (e: { code?: string }) => e.code === '42501', sql);
      }
    } finally { await app.end(); }
  });
});
