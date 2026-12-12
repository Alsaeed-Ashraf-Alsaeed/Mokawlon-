// منصة مقاولون — 0294: a push goes only where a sign-in still lives.
//
// Both senders (`push_job`, `push_message_job`), every way a sign-in ends (sign-out, A6, reuse,
// suspension's revocation, the ninety days), a rotated sign-in that is still alive, the legacy
// window (absent, malformed, inside, past), the door that files a device, A6 retiring the legacy
// rows, and the set of functions that read devices at all.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { me: '+966552180153', friend: '+966552180154', other: '+966552180155' };
let db, app, worker; const ids = {};

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  // Who is connected is part of what is tested: a door checked as the owner proves nothing.
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await cleanup();
  for (const [k, phone] of Object.entries(PH))
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
});
async function cleanup() {
  await db.query("DELETE FROM app_config WHERE key = 'legacyPush'");
  await db.query('BEGIN');
  try {
    // As the loader: a message is a record, and only the loader may remove the thread it is in.
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM outbox WHERE (aggregate = 'notification' AND aggregate_id IN
                      (SELECT n.id::text FROM notifications n JOIN accounts a ON a.id = n.account_id WHERE a.phone = ANY($1)))
                     OR (aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1)))`,
                    [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); });

/** Each test starts from no devices, no sign-ins and no legacy window. */
async function reset() {
  await db.query('DELETE FROM push_tokens WHERE account_id = ANY($1)', [[ids.me, ids.other]]);
  await db.query('DELETE FROM sessions WHERE account_id = ANY($1)', [[ids.me, ids.other]]);
  await db.query("DELETE FROM app_config WHERE key = 'legacyPush'");
}
/** A sign-in, as the rows the sign-in doors write it. */
const signIn = async (who, family = null) => (await db.query(
  `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
   VALUES ($1, coalesce($2, gen_random_uuid()), sha256(gen_random_uuid()::text::bytea), now() + interval '90 days')
   RETURNING id, family_id`, [who, family])).rows[0];
const asApp = async (who, session, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
                    [who, session ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try { await worker.query("SELECT set_config('app.role','system',true)"); const r = await worker.query(sql, params); await worker.query('COMMIT'); return r; }
  catch (e) { await worker.query('ROLLBACK'); throw e; }
};
/** V1, as the app does it: through the door, in a session. */
const file = (who, session, token) => asApp(who, session, "SELECT push_token_register($1, 'android')", [token]);
/** A device the Firestore-era app filed, as the loader writes it. */
const legacyDevice = (who, token) => db.query("INSERT INTO push_tokens (token, account_id, platform, legacy) VALUES ($1, $2, 'android', true)", [token, who]);
const setWindow = (from) => db.query(
  `INSERT INTO app_config (key, value, note, is_public) VALUES ('legacyPush', $1::jsonb, 'test', false)
   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(from)]);

/** What each sender would push to `who`, as tokens. */
const SENDERS = {
  push_job: async (who) => {
    const n = (await db.query(
      "INSERT INTO notifications (account_id, type, title, body, by_system) VALUES ($1, 'system', 'عنوان', 'نص', true) RETURNING id", [who])).rows[0].id;
    return (await asWorker('SELECT token FROM push_job($1)', [n])).rows.map((r) => r.token).sort();
  },
  push_message_job: async (who) => {
    const friendSession = (await signIn(ids.friend)).id;
    const conv = (await asApp(ids.friend, friendSession, 'SELECT conversation_open($1) AS id', [who])).rows[0].id;
    const msg = (await asApp(ids.friend, friendSession, "SELECT id FROM message_send($1, 'مرحبا', NULL)", [conv])).rows[0].id;
    return (await asWorker('SELECT token FROM push_message_job($1)', [msg])).rows.map((r) => r.token).sort();
  },
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const T = (s) => `tok-0294-${s}`.padEnd(40, 'x');

for (const [sender, pushedTo] of Object.entries(SENDERS)) {
  describe(`${sender}: only where a sign-in still lives`, () => {
    test('a device a live sign-in filed is pushed to', async () => {
      await reset();
      const s = await signIn(ids.me); await file(ids.me, s.id, T('live'));
      assert.deepEqual(await pushedTo(ids.me), [T('live')]);
    });

    test('a signed-out sign-in pushes nothing, even when the device was never forgotten (an offline A5)', async () => {
      await reset();
      const s = await signIn(ids.me); await file(ids.me, s.id, T('out'));
      await asApp(ids.me, s.id, 'SELECT session_logout()');
      assert.equal(Number((await db.query('SELECT count(*) FROM push_tokens WHERE token = $1', [T('out')])).rows[0].count), 1, 'the row must still be there for this arm to mean anything');
      assert.deepEqual(await pushedTo(ids.me), []);
    });

    test('A6 ends every sign-in\'s pushes, and retires this account\'s legacy devices at once', async () => {
      await reset();
      await setWindow({ from: new Date(Date.now() - 86400e3).toISOString() });
      const phone = await signIn(ids.me), tablet = await signIn(ids.me);
      await file(ids.me, phone.id, T('phone')); await file(ids.me, tablet.id, T('tablet'));
      await legacyDevice(ids.me, T('old-app')); await legacyDevice(ids.other, T('not-mine'));
      assert.deepEqual(await pushedTo(ids.me), [T('old-app'), T('phone'), T('tablet')].sort(), 'the control: all three were pushed to before A6');
      await asApp(ids.me, phone.id, 'SELECT session_logout_all()');
      assert.deepEqual(await pushedTo(ids.me), []);
      assert.deepEqual((await db.query('SELECT token FROM push_tokens WHERE legacy ORDER BY token')).rows.map((r) => r.token).filter((t) => t.startsWith('tok-0294')), [T('not-mine')],
        'A6 retires my legacy rows and nobody else\'s');
    });

    test('a sign-in ended for reuse (a detected theft) or by a suspension pushes nothing', async () => {
      for (const reason of ['reuse', 'suspended']) {
        await reset();
        const s = await signIn(ids.me); await file(ids.me, s.id, T(reason));
        assert.deepEqual(await pushedTo(ids.me), [T(reason)], `the control for ${reason}`);
        await db.query('UPDATE sessions SET revoked_at = now(), revoked_reason = $2 WHERE family_id = $1', [s.family_id, reason]);
        assert.deepEqual(await pushedTo(ids.me), [], reason);
      }
    });

    test('a sign-in past its ninety days pushes nothing, before the sweep marks it (owner, 23 Sep 2026)', async () => {
      await reset();
      const s = await signIn(ids.me); await file(ids.me, s.id, T('expired'));
      await db.query("UPDATE sessions SET created_at = now() - interval '91 days', expires_at = now() - interval '1 day' WHERE id = $1", [s.id]);
      assert.equal((await db.query('SELECT revoked_at FROM sessions WHERE id = $1', [s.id])).rows[0].revoked_at, null, 'unswept: the answer must not wait for the sweep');
      assert.deepEqual(await pushedTo(ids.me), []);
    });

    test('a rotated sign-in is still alive: its head pushes, its history and a superseded sibling do not end it', async () => {
      await reset();
      const first = await signIn(ids.me); await file(ids.me, first.id, T('rotated'));
      const second = await signIn(ids.me, first.family_id), sibling = await signIn(ids.me, first.family_id);
      await db.query('UPDATE sessions SET replaced_by = $2 WHERE id = $1', [first.id, second.id]);
      await db.query("UPDATE sessions SET revoked_at = now(), revoked_reason = 'superseded' WHERE id = $1", [sibling.id]);
      assert.deepEqual(await pushedTo(ids.me), [T('rotated')]);
      // And when the head goes the family is over, though its rotated history was never revoked.
      await db.query("UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1", [second.id]);
      assert.deepEqual(await pushedTo(ids.me), []);
    });

    test('signing in again re-files the device, and the pushes resume', async () => {
      await reset();
      const s = await signIn(ids.me); await file(ids.me, s.id, T('again'));
      await asApp(ids.me, s.id, 'SELECT session_logout()');
      assert.deepEqual(await pushedTo(ids.me), []);
      const next = await signIn(ids.me); await file(ids.me, next.id, T('again'));
      assert.deepEqual(await pushedTo(ids.me), [T('again')]);
    });

    test('the legacy window: absent, inside, past and malformed — and a malformed one stops no signed-in device', async () => {
      await reset();
      const s = await signIn(ids.me); await file(ids.me, s.id, T('signed-in'));
      await legacyDevice(ids.me, T('legacy'));
      assert.deepEqual(await pushedTo(ids.me), [T('signed-in')], 'absent: no legacy push');
      await setWindow({ from: new Date(Date.now() - 86400e3).toISOString() });
      assert.deepEqual(await pushedTo(ids.me), [T('legacy'), T('signed-in')].sort(), 'a day in: pushed');
      await setWindow({ from: new Date(Date.now() - 31 * 86400e3).toISOString() });
      assert.deepEqual(await pushedTo(ids.me), [T('signed-in')], 'thirty-one days in: over');
      for (const bad of [{ from: 'not a time' }, { from: 12 }, { from: '2026-13-45' }, { since: '2026-09-01' }]) {
        await setWindow(bad);
        assert.deepEqual(await pushedTo(ids.me), [T('signed-in')], `malformed ${JSON.stringify(bad)}: no legacy push, and the job still ran`);
      }
    });
  });
}

describe('the door files a device under the caller\'s own sign-in', () => {
  test('no session, or another account\'s, is refused by name; its own records its family', async () => {
    await reset();
    const mine = await signIn(ids.me), theirs = await signIn(ids.other);
    for (const session of [null, theirs.id]) {
      assert.deepEqual(await refusalOf(() => file(ids.me, session, T('refused'))), { code: '42501', constraint: 'push_token_sign_in' });
    }
    assert.equal(Number((await db.query('SELECT count(*) FROM push_tokens WHERE token = $1', [T('refused')])).rows[0].count), 0);
    await file(ids.me, mine.id, T('mine'));
    assert.deepEqual((await db.query('SELECT account_id, family_id, legacy FROM push_tokens WHERE token = $1', [T('mine')])).rows[0],
      { account_id: ids.me, family_id: mine.family_id, legacy: false });
  });

  test('a device that changes hands takes the new sign-in, and a legacy device re-filed becomes a sign-in\'s row', async () => {
    await reset();
    const mine = await signIn(ids.me), theirs = await signIn(ids.other);
    await file(ids.me, mine.id, T('handed'));
    await file(ids.other, theirs.id, T('handed'));
    assert.deepEqual((await db.query('SELECT account_id, family_id, legacy FROM push_tokens WHERE token = $1', [T('handed')])).rows[0],
      { account_id: ids.other, family_id: theirs.family_id, legacy: false });
    await legacyDevice(ids.me, T('upgraded'));
    await file(ids.me, mine.id, T('upgraded'));
    assert.deepEqual((await db.query('SELECT family_id, legacy FROM push_tokens WHERE token = $1', [T('upgraded')])).rows[0],
      { family_id: mine.family_id, legacy: false });
  });

  test('a row says exactly one thing: a sign-in, or legacy — never both, never neither, never unsaid', async () => {
    await reset();
    const s = await signIn(ids.me);
    const put = (legacy, family) => db.query(
      'INSERT INTO push_tokens (token, account_id, platform, legacy, family_id) VALUES ($1, $2, \'android\', $3, $4)', [T('shape'), ids.me, legacy, family]);
    assert.deepEqual(await refusalOf(() => put(false, null)), { code: '23514', constraint: 'push_tokens_filed_by' });
    assert.deepEqual(await refusalOf(() => put(true, s.family_id)), { code: '23514', constraint: 'push_tokens_filed_by' });
    assert.equal((await refusalOf(() => db.query("INSERT INTO push_tokens (token, account_id, platform, family_id) VALUES ($1, $2, 'android', $3)", [T('unsaid'), ids.me, s.family_id]))).code, '23502',
      'a writer that does not say which kind it files is refused, not decided for');
  });
});

describe('0294 grants and the set of device readers', () => {
  test('the rule and the window are nobody\'s to call; the doors keep their callers', async () => {
    const g = (await db.query(`SELECT
      has_function_privilege('mokawlon_app', 'push_token_deliverable(boolean,uuid,timestamptz)', 'EXECUTE') AS app_rule,
      has_function_privilege('mokawlon_worker', 'push_token_deliverable(boolean,uuid,timestamptz)', 'EXECUTE') AS worker_rule,
      has_function_privilege('mokawlon_app', 'push_legacy_until()', 'EXECUTE') AS app_window,
      has_function_privilege('mokawlon_worker', 'push_legacy_until()', 'EXECUTE') AS worker_window,
      has_function_privilege('mokawlon_app', 'push_token_register(text,device_platform)', 'EXECUTE') AS app_register,
      has_function_privilege('mokawlon_worker', 'push_token_register(text,device_platform)', 'EXECUTE') AS worker_register,
      has_function_privilege('mokawlon_worker', 'push_job(uuid)', 'EXECUTE') AS worker_job,
      has_function_privilege('mokawlon_app', 'push_job(uuid)', 'EXECUTE') AS app_job,
      has_function_privilege('mokawlon_worker', 'push_message_job(uuid)', 'EXECUTE') AS worker_chat,
      has_function_privilege('mokawlon_app', 'push_message_job(uuid)', 'EXECUTE') AS app_chat,
      has_function_privilege('mokawlon_app', 'session_logout_all()', 'EXECUTE') AS app_a6,
      has_column_privilege('mokawlon_ro', 'push_tokens', 'legacy', 'SELECT') AS ro_legacy,
      has_column_privilege('mokawlon_ro', 'push_tokens', 'family_id', 'SELECT') AS ro_family,
      has_column_privilege('mokawlon_ro', 'push_tokens', 'token', 'SELECT') AS ro_token,
      -- Analytics reads no column of the table since 0332 (GR-1). The app's read of the same
      -- column is what shows the three falses above are about the role, not the question.
      has_column_privilege('mokawlon_app', 'push_tokens', 'legacy', 'SELECT') AS app_legacy`)).rows[0];
    assert.deepEqual(g, {
      app_rule: false, worker_rule: false, app_window: false, worker_window: false,
      app_register: true, worker_register: false, worker_job: true, app_job: false,
      worker_chat: true, app_chat: false, app_a6: true,
      ro_legacy: false, ro_family: false, ro_token: false, app_legacy: true,
    });
  });

  test('every function that reads devices is declared — a new one is a sender to classify, not a silent path', async () => {
    // Comments stripped first: a function that only MENTIONS the table is not a reader.
    const { rows } = await db.query(`
      SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND regexp_replace(p.prosrc, '--[^' || chr(10) || ']*', '', 'g') ~ '\\mpush_tokens\\M'
       ORDER BY 1`);
    assert.ok(rows.length > 0, 'the query matched nothing, and a query that matches nothing passes');
    // The two SENDERS are the only ones that choose devices to push to, and both are exercised
    // above arm by arm. The rest write or remove rows.
    assert.deepEqual(rows.map((r) => r.proname), [
      'account_data_copy',       // 0577 (legal 28-a): the person's own copy names their devices' platform and dates, never a token
      'account_delete',          // removes the account's devices
      'push_job',                // SENDER — a notification
      'push_message_job',        // SENDER — a chat message
      'push_token_bury',         // the worker marks a device FCM refused
      'push_token_forget',       // V2 / A5
      'push_token_register',     // V1
      'session_logout_all',      // A6 retires the legacy devices
    ]);
  });
});

describe('0294 the head probe keeps its plan', () => {
  test('the rule\'s own head probe uses sessions_family_head and removes at most one row, where heads are rare', async () => {
    // `replaced_by IS NULL` changes no answer any door produces — a sign-out, A6 and reuse end
    // the whole family, and a family expires together — so no behavioural test holds it
    // honestly (c8, 56b). It is there for the PLAN: it makes the probe imply the partial index's
    // predicate. Without it the probe walks the whole rotated history, once per device per
    // push, on exactly the state the owner's expiry decision introduced: expired, not yet swept.
    //
    // The probe is read from the function itself, so this cannot stay green while the function
    // changes. The fixture is c8's realistic shape — 300 families of 100 rows, one head each,
    // heads 1% of the table — because the head index is selective only while heads are rare: on
    // a degenerate fixture the planner leaves it, and a pin run there flaps or passes for the
    // wrong reason. Built and measured in a transaction that rolls back.
    const src = (await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'push_token_deliverable'")).rows[0].prosrc;
    const probe = /EXISTS \((SELECT 1 FROM public\.sessions s[\s\S]*?now\(\))\)/.exec(src);
    assert.ok(probe, 'the head probe was not found in push_token_deliverable: update this pin with it');
    await db.query('BEGIN');
    try {
      await db.query(`
        WITH fam AS (SELECT gen_random_uuid() AS f FROM generate_series(1, 300)),
             r AS (SELECT f, k, gen_random_uuid() AS id FROM fam CROSS JOIN generate_series(1, 100) k)
        INSERT INTO sessions (id, account_id, family_id, refresh_hash, created_at, last_used_at, expires_at, replaced_by)
        SELECT id, $1, f, sha256(id::text::bytea), now() - interval '10 days' + k * interval '1 minute',
               now() - interval '10 days' + k * interval '1 minute', now() + interval '80 days',
               lead(id) OVER (PARTITION BY f ORDER BY k)
          FROM r`, [ids.other]);
      // One family expired and not yet swept: the state the clause earns its keep on.
      const family = (await db.query('SELECT family_id FROM sessions WHERE account_id = $1 LIMIT 1', [ids.other])).rows[0].family_id;
      await db.query("UPDATE sessions SET expires_at = now() - interval '1 minute', created_at = now() - interval '91 days' WHERE family_id = $1", [family]);
      await db.query('ANALYZE sessions');
      const { pct } = (await db.query(`SELECT round(100.0 * count(*) FILTER (WHERE revoked_at IS NULL AND replaced_by IS NULL)
                                                / count(*), 2) AS pct FROM sessions`)).rows[0];
      const plan = (await db.query(`EXPLAIN (ANALYZE, FORMAT JSON) SELECT EXISTS (${probe[1].replace(/p_family/g, `'${family}'::uuid`)})`)).rows[0]['QUERY PLAN'][0].Plan;
      const scans = [];
      (function walk(n) { if (n['Relation Name'] === 'sessions') scans.push(n); (n.Plans ?? []).forEach(walk); })(plan);
      assert.equal(scans.length, 1, `one scan of sessions, heads ${pct}% of the table: ${JSON.stringify(scans)}`);
      assert.equal(scans[0]['Index Name'], 'sessions_family_head', `heads are ${pct}% of the table`);
      assert.ok((scans[0]['Rows Removed by Filter'] ?? 0) <= 1, `rows removed ${scans[0]['Rows Removed by Filter']}, heads ${pct}%`);
    } finally {
      await db.query('ROLLBACK');
    }
  });
});
