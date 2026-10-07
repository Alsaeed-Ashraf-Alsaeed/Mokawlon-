// منصة مقاولون — 0320: a notification the loader carries over is not pushed a second time.
//
// The loader inserts the Firestore inbox as rows, the unread ones included, beside each device as a
// legacy token; the inbox trigger queued a push and a realtime event for every row, so the worker's
// first claim after the load would have buzzed every unread notification again. Both effects, both
// arms: the pipeline's row queues and announces nothing, and the same row written by anyone else
// queues one push and announces one event. Then a REQUEST that claims to be the pipeline: the app
// login reaching the trigger through a definer door, with app.role set to 'etl', still pushes (rev,
// NP). Then the trigger as the catalogue holds it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { fileReport } from '../../core/src/reports.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { me: '+966552160311', moderator: '+966552160313', reported: '+966552160314' };
let db, app, listener, me, moderator, reported;
const heard = [];

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  listener = new pg.Client({ connectionString: OWNER_URL });
  await db.connect(); await app.connect(); await listener.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  const account = async (phone, name) => (await db.query(
    'INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
  me = await account(PH.me, 'مستلم الإشعار');
  moderator = await account(PH.moderator, 'مشرف الاختبار');
  reported = await account(PH.reported, 'حساب مبلغ عنه');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
  listener.on('notification', (n) => { if (n.channel === 'realtime') heard.push(JSON.parse(n.payload)); });
  await listener.query('LISTEN realtime');
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    // As the loader, as 0294's test does: the outbox rows go with the account they name.
    await db.query("SELECT set_config('app.role','etl',true)");
    const ours = '(SELECT id FROM accounts WHERE phone = ANY($1))';
    // The report's notice reaches every live moderator, so its outbox rows and notices go by OUR
    // report — the notice is written in the report's own transaction, so its now() is the report's.
    const fromOurReport = `n.title = 'بلاغ جديد' AND EXISTS (SELECT 1 FROM reports r
                             WHERE r.reporter_id IN ${ours} AND r.filed_at = n.created_at)`;
    await db.query(`DELETE FROM outbox WHERE aggregate = 'notification' AND aggregate_id IN
                      (SELECT n.id::text FROM notifications n WHERE n.account_id IN ${ours} OR (${fromOurReport}))`,
                   [Object.values(PH)]);
    await db.query(`DELETE FROM notifications n WHERE ${fromOurReport}`, [Object.values(PH)]);
    await db.query(`DELETE FROM reports WHERE reporter_id IN ${ours} OR reported_id IN ${ours}`, [Object.values(PH)]);
    await db.query(`DELETE FROM moderators WHERE account_id IN ${ours}`, [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await listener?.end(); await app?.end(); await db?.end(); });

/** One unread notification for `me`, committed: as the pipeline when `asLoader`, else as any other writer. */
async function write(asLoader, title) {
  await db.query('BEGIN');
  try {
    if (asLoader) await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      "INSERT INTO notifications (account_id, type, title, body, read) VALUES ($1, 'system', $2, 'نص', false) RETURNING id",
      [me, title])).rows[0].id;
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** The pushes queued for one notification — `push:<id>` is its dedupe key (0160). */
const queued = async (id) => Number((await db.query(
  "SELECT count(*) FROM outbox WHERE event_type = 'notification.created' AND dedupe_key = $1", ['push:' + id])).rows[0].count);
/** Until the listener has heard `id`, or two seconds have passed. */
async function until(id) {
  for (let i = 0; i < 100 && !heard.some((h) => h.id === id); i++) await new Promise((r) => setTimeout(r, 20));
}

describe('0320 a loaded notification is not pushed again', () => {
  test('THE PIPELINE\'S ROW, unread, queues no push and announces nothing; the same row written outside it queues one and announces one', async () => {
    const loaded = await write(true, 'إشعار قديم من فايربيس');
    const fresh = await write(false, 'إشعار جديد');
    // A listener hears notifications in commit order, so once the later row is heard the earlier one
    // would have been: no sleep decides the silence below.
    await until(fresh);
    assert.ok(heard.some((h) => h.id === fresh),
      'CONTROL: the row written outside the pipeline was not announced, so the silence below proves nothing');
    assert.equal(await queued(fresh), 1, 'CONTROL: the row written outside the pipeline queued no push');
    assert.equal(heard.filter((h) => h.id === loaded).length, 0, 'the loaded row was announced on the realtime channel');
    assert.equal(await queued(loaded), 0, 'the loaded row queued a push: the worker would buzz it a second time');
  });

  test('A REQUEST THAT CLAIMS TO BE THE PIPELINE still queues its push: a report filed through core by the app login with app.role set to etl fires the moderators\' notice in a definer door, and the guard asks who logged in', async () => {
    // `app_is_etl()` asks session_user, which no request can change: inside the door that writes the
    // notice it is still mokawlon_app, whatever app.role says. A guard reading app.role alone (N4)
    // would let any request that sets it silence a push (rev, NP).
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [me]);
      const out = await fileReport(app, { reportedUserId: reported, kind: 'profile', reason: 'spam' }, null);
      assert.equal(out.outcome, 'filed', 'CONTROL: the report was not filed, so the trigger never ran');
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    const told = (await db.query("SELECT id FROM notifications WHERE account_id = $1 AND title = 'بلاغ جديد'", [moderator])).rows;
    assert.equal(told.length, 1, 'CONTROL: the moderators\' notice was not written, so the count below proves nothing');
    assert.equal(await queued(told[0].id), 1, 'a request that set app.role to etl suppressed the push: the guard believed a setting, not the login');
  });

  test('THE CATALOGUE: still a definer on public, the guard before both effects, and the trigger still fires it after every insert', async () => {
    const { rows: [f] } = await db.query(
      "SELECT prosecdef, proconfig, prosrc FROM pg_proc WHERE proname = 'trg_notifications_emit'");
    assert.equal(f.prosecdef, true);
    assert.deepEqual(f.proconfig, ['search_path=public']);
    const at = (s) => f.prosrc.indexOf(s);
    const guard = at('IF app_is_etl() THEN RETURN NULL; END IF;');
    assert.ok(guard > 0, 'the guard is gone');
    assert.ok(guard < at('outbox_emit('), 'the push is queued before the guard');
    assert.ok(guard < at('pg_notify('), 'the event is announced before the guard');
    const { rows: [t] } = await db.query(
      "SELECT tgenabled, pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgname = 'notifications_emit'");
    assert.equal(t.tgenabled, 'O');
    assert.match(t.def, /AFTER INSERT ON public\.notifications FOR EACH ROW EXECUTE FUNCTION trg_notifications_emit\(\)/);
  });
});
