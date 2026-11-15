// منصة مقاولون — 0273: a message is sent through a door, the other side's push is queued and
// answered by the worker's job, every refusal is named, and the app's direct INSERT is gone.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { a: '+966552180090', b: '+966552180091', stranger: '+966552180092' };
const NAMES = { a: 'أحمد', b: 'بدر', stranger: 'غريب' };
let db, app, worker, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH))
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, NAMES[k]])).rows[0].id;
});
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [Object.values(PH)]); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try { await worker.query("SELECT set_config('app.role','system',true)"); const r = await worker.query(sql, params); await worker.query('COMMIT'); return r; }
  catch (e) { await worker.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const open = async (who, other) => (await asApp(who, 'SELECT conversation_open($1) AS id', [other])).rows[0].id;
const send = async (who, conv, text, image = null) => (await asApp(who, 'SELECT id, sent_at FROM message_send($1, $2, $3)', [conv, text, image])).rows[0];
const thread = async (id) => (await db.query('SELECT unread_low, unread_high, last_message_text, last_message_sender, party_low FROM conversations WHERE id = $1', [id])).rows[0];
const queued = async (msg) => (await db.query("SELECT event_type, dedupe_key, payload, status::text AS status FROM outbox WHERE aggregate = 'message' AND aggregate_id = $1", [msg])).rows;
const job = async (msg) => (await asWorker('SELECT * FROM push_message_job($1)', [msg])).rows;
// A device filed by a live sign-in (0294): push_message_job pushes only where one lives.
const device = async (who, token) => {
  const fam = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '90 days') RETURNING family_id`, [who])).rows[0].family_id;
  return db.query("INSERT INTO push_tokens (token, account_id, platform, family_id, legacy) VALUES ($1, $2, 'android', $3, false) ON CONFLICT (token) DO NOTHING", [token, who, fam]);
};
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';

describe('0273 names, oracle, grants', () => {
  test('every refusal in the doors and the two triggers is named; none is a real constraint', async () => {
    const { rows } = await db.query(`SELECT proname, count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises, count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
      FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
      WHERE proname IN ('conversation_open', 'conversation_mark_read', 'message_post', 'message_send', 'message_send_photo', 'trg_messages_insert', 'trg_messages_immutable') GROUP BY 1 ORDER BY 1`);
    // Since 0364 `message_send` is a wrapper that checks its caller and writes through `message_post`.
    assert.equal(rows.length, 7);
    for (const r of rows) { assert.ok(Number(r.raises) >= 1, r.proname); assert.equal(Number(r.named), Number(r.raises), `${r.proname} has an unnamed raise`); }
    for (const name of ['signed_in', 'conversation_pair', 'conversation_other', 'blocked', 'conversation_party', 'message_record', 'message_sender', 'message_withdrawn', 'message_required', 'unknown_photo', 'already_used'])
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0, `${name} collides with a real constraint`);
  });
  test('a stranger sending into a thread, or into no thread, gets ONE answer; the same for marking read', async () => {
    const conv = await open(ids.a, ids.b);
    for (const door of [(c) => send(ids.stranger, c, 'مرحبا'), (c) => asApp(ids.stranger, 'SELECT conversation_mark_read($1)', [c])]) {
      const there = await refusalOf(() => door(conv)), gone = await refusalOf(() => door(NOWHERE));
      assert.deepEqual(there, { code: '42501', constraint: 'conversation_party' }); assert.deepEqual(there, gone);
    }
    assert.equal(Number((await db.query('SELECT count(*) FROM messages WHERE conversation_id = $1', [conv])).rows[0].count), 0);
  });
  test('the door is the app\'s; the job is the worker\'s; the app\'s direct INSERT on messages is gone', async () => {
    const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', 'message_send(uuid,text,text)', 'EXECUTE') AS app_send,
      has_function_privilege('mokawlon_worker', 'message_send(uuid,text,text)', 'EXECUTE') AS worker_send,
      has_function_privilege('mokawlon_worker', 'push_message_job(uuid)', 'EXECUTE') AS worker_job,
      has_function_privilege('mokawlon_app', 'push_message_job(uuid)', 'EXECUTE') AS app_job,
      has_any_column_privilege('mokawlon_app', 'messages', 'INSERT') AS app_ins`)).rows[0];
    assert.deepEqual(g, { app_send: true, worker_send: false, worker_job: true, app_job: false, app_ins: false });
    const conv = await open(ids.a, ids.b);
    assert.equal((await refusalOf(() => asApp(ids.a, "INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1, $2, 'x')", [conv, ids.a]))).code, '42501');
    assert.equal((await db.query("SELECT ins FROM app_write_surface WHERE table_name = 'messages'")).rows[0].ins, false);
  });
});

describe('0273 the send, the counters, the queue, and the worker\'s job', () => {
  test('a message lands with the server\'s clock, the other side\'s counter moves, and one push event is queued with the recipient', async () => {
    const conv = await open(ids.a, ids.b);
    const m = await send(ids.a, conv, '  السلام عليكم  ');
    assert.ok(m.id && m.sent_at);
    const row = (await db.query('SELECT text, sender_id, sent_at FROM messages WHERE id = $1', [m.id])).rows[0];
    assert.equal(row.text, 'السلام عليكم'); assert.equal(row.sender_id, ids.a);
    const t = await thread(conv);
    const bIsLow = t.party_low === ids.b;
    assert.equal(Number(bIsLow ? t.unread_low : t.unread_high), 1, 'the recipient\'s counter did not move');
    assert.equal(Number(bIsLow ? t.unread_high : t.unread_low), 0, 'the sender\'s counter moved');
    assert.equal(t.last_message_text, 'السلام عليكم'); assert.equal(t.last_message_sender, ids.a);
    const q = await queued(m.id);
    assert.deepEqual(q.map((e) => [e.event_type, e.dedupe_key, e.payload.to, e.payload.sender, e.status]), [['message.created', `push:message:${m.id}`, ids.b, ids.a, 'pending']]);
    // The worker's job: the recipient's live device, the sender's name, the words, the thread.
    await device(ids.b, 'tok-b-0273-device-000000001');
    const j = await job(m.id);
    assert.deepEqual(j.map((x) => [x.recipient, x.actor, x.token, x.title, x.body, x.target_type, x.target_id]), [[ids.b, ids.a, 'tok-b-0273-device-000000001', NAMES.a, 'السلام عليكم', 'chat', conv]]);
    // Once read, the same job answers nothing: a buzz about something already seen.
    await asApp(ids.b, 'SELECT conversation_mark_read($1)', [conv]);
    assert.deepEqual(await job(m.id), []);
    assert.equal(Number((await thread(conv))[bIsLow ? 'unread_low' : 'unread_high']), 0);
  });
  test('a long message is previewed at 120 in the push; a picture with no words is the glyph', async () => {
    const conv = await open(ids.a, ids.b);
    await device(ids.b, 'tok-b-0273-device-000000002');
    const long = await send(ids.a, conv, 'ك'.repeat(300));
    // Since 0455 the preview is notice_cut(text, 120): one long word is the hard cut, then «…» (its words are 0455's test).
    assert.equal((await job(long.id))[0].body, 'ك'.repeat(120) + '…');
    // The loader's picture path (the API sends NULL until J-3).
    const pic = (await asApp(ids.a, 'SELECT id FROM message_send($1, $2, $3)', [conv, '', 'https://firebasestorage.googleapis.com/x.webp'])).rows[0];
    assert.equal((await job(pic.id))[0].body, '📷 صورة');
    assert.equal((await thread(conv)).last_message_text, '📷 صورة');
  });
  test('a blocked pair: the send is refused by name, and a queued push for an earlier message answers nothing', async () => {
    const conv = await open(ids.a, ids.b);
    await device(ids.b, 'tok-b-0273-device-000000003');
    const before = await send(ids.a, conv, 'قبل الحجب');
    await asApp(ids.b, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.b, ids.a]);
    assert.deepEqual(await refusalOf(() => send(ids.a, conv, 'بعد')), { code: '42501', constraint: 'blocked' });
    assert.deepEqual(await refusalOf(() => send(ids.b, conv, 'بعد')), { code: '42501', constraint: 'blocked' }, 'the blocker is refused too (decision P)');
    assert.deepEqual(await job(before.id), [], 'a push crossed a block');
    await asApp(ids.b, 'DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [ids.b, ids.a]);
  });
  test('neither words nor a picture is not a message; a missing other party and self are named on opening', async () => {
    const conv = await open(ids.a, ids.b);
    assert.deepEqual(await refusalOf(() => send(ids.a, conv, '   ')), { code: '22023', constraint: 'message_required' });
    assert.deepEqual(await refusalOf(() => asApp(ids.a, 'SELECT conversation_open($1)', [ids.a])), { code: '23514', constraint: 'conversation_pair' });
    assert.deepEqual(await refusalOf(() => asApp(ids.a, 'SELECT conversation_open($1)', [NOWHERE])), { code: '23503', constraint: 'conversation_other' });
    assert.equal(await open(ids.b, ids.a), conv, 'the same pair the other way round opened a second thread');
  });
  test('the loader sends and queues nothing', async () => {
    const conv = await open(ids.a, ids.b);
    await db.query('BEGIN');
    try { await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [ids.a]); await db.query("SELECT message_send($1, 'محمّل', NULL)", [conv]); await db.query('COMMIT'); }
    catch (e) { await db.query('ROLLBACK'); throw e; }
    const last = (await db.query('SELECT id FROM messages WHERE conversation_id = $1 ORDER BY id DESC LIMIT 1', [conv])).rows[0].id;
    assert.deepEqual(await queued(last), []);
  });
});
