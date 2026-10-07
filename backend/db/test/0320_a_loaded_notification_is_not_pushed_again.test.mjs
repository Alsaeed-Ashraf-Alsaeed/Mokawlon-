// منصة مقاولون — 0320: a notification the loader carries over is not pushed a second time.
//
// The loader inserts the Firestore inbox as rows, the unread ones included, beside each device as a
// legacy token; the inbox trigger queued a push and a realtime event for every row, so the worker's
// first claim after the load would have buzzed every unread notification again. Both effects, both
// arms: the pipeline's row queues and announces nothing, and the same row written by anyone else
// queues one push and announces one event. Then the trigger as the catalogue holds it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { me: '+966552160311' };
let db, listener, me;
const heard = [];

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  listener = new pg.Client({ connectionString: OWNER_URL });
  await db.connect(); await listener.connect();
  await cleanup();
  me = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مستلم الإشعار', true) RETURNING id",
    [PH.me])).rows[0].id;
  listener.on('notification', (n) => { if (n.channel === 'realtime') heard.push(JSON.parse(n.payload)); });
  await listener.query('LISTEN realtime');
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    // As the loader, as 0294's test does: the outbox rows go with the account they name.
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM outbox WHERE aggregate = 'notification' AND aggregate_id IN
                      (SELECT n.id::text FROM notifications n JOIN accounts a ON a.id = n.account_id WHERE a.phone = ANY($1))`,
                   [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await listener?.end(); await db?.end(); });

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
