// منصة مقاولون — 0444 (the race sweep after item 12): what an account writes while it is leaving waits for the leaving.
//
//   W1  the deletion first, on all five tables that take their visibility from their owner (a contractor's directory row through the
//       app's door; a good, a property, a project and a sponsored ad through the loader's, which the one trigger serves alike): the
//       write waits at the owner's account row (PROVEN: queued on `accounts`, pg_locks), and once the deletion commits the row is
//       written hidden.
//   W2  the write first, on the same five: the deletion waits at the account row (PROVEN), and once the write commits the deletion
//       hides it with the rest (and closes the project, 0398).
//   W3  a suspension still open is waited for, and the row is written hidden; the end of one is waited for, and the row is written
//       shown. A quote by a contractor suspended in that moment waits, and is filed: a suspension withdraws no quote.
//   W4  the leaver's own quote, the deletion first: it waits at the contractor's account row (PROVEN), then is refused 42501
//       `session_invalid` (the prefix core's isSessionEnded reads, which the API answers 401 `session_revoked`), constraint
//       quote_contractor_here; nothing is stored and the customer is told nothing. CONTROL: another contractor's quote on the same
//       project, in the same moment, is filed at once.
//   W5  the leaver's own quote, the quote first: the deletion waits at the account row (PROVEN), then withdraws the quote and tells
//       its customer once, in 0428's words.
//   W6  a deletion that rolls back: the write waited, then is shown; the quote waited, then is filed.
//   W7  what the lock does not delay: while a write holds the owner's row, a notice to that account (a foreign key's KEY SHARE) is
//       written at once, and so is another write of the same owner (SHARE beside SHARE); the CONTROL, an edit of the account, waits.
//   W8  the gate's order, and the loader: the quote waits at the contractor's row and not at the project's while both are held
//       (accounts first); the loader files a quote of an account that has left (history), and writes such an account's row hidden.
//   W9  the re-file door (application_requote), all four orders. Since 0510 it moves nothing (a refused or withdrawn quote stays
//       closed) and reads no project, so what is left of the four: the leaver's own re-file, the deletion first, still waits at
//       the contractor's row and is refused as an ended sign-in once they have left; first, it is refused `quote_refused` at once
//       and holds nothing, so the deletion after it does not wait. On a leaving customer's project it no longer waits at the
//       project: refused `quote_refused`, its own answer, while the deletion is open, and first, the deletion does not wait for it.
//       A stranger asking about a leaver's quote is answered «no such quote», never the leaver's state.
//   M   the three functions are their last migration's text with the counted changes (0301's method, file against file); the
//       installed texts are the last migration's; the triggers that call two of them are the set; the file says nothing else; the
//       grants are as installed.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_what_an_account_writes_while_it_leaves_waits_for_the_leaving.sql'));
const NUM = FILE?.slice(0, 4);

// No phone at all: the accounts are found by a tag in `legacy_phone`, so no number is written down or built here.
const TAG = `q444-${process.pid}-`;
let db, n = 0;
const modSession = new Map();

// 0428's words to the customer of a project where a leaver's quote was withdrawn, written down independently of the migrations.
const WITHDRAWN = (project) => ({
  type: 'applicationUpdate', title: 'تم سحب أحد العروض', body: 'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة',
  opens: null, target_type: 'request', target_id: project, actor_id: null, by_system: true,
});

const connect = async (url = OWNER_URL) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const modConfig = "SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)";

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await inEtl(`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE $1)`, [`${TAG}%`]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM applications WHERE contractor_id IN (${mine}) OR request_id IN (SELECT id FROM requests WHERE customer_id IN (${mine}))`);
  await inEtl(`DELETE FROM requests WHERE customer_id IN (${mine})`);
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`);
  await inEtl(`DELETE FROM contractor_profiles WHERE account_id IN (${mine})`);
  // A suspension's record names the moderator who made it, and that reference RESTRICTs (an account that decided is never erased).
  await inEtl(`DELETE FROM account_moderation WHERE account_id IN (${mine}) OR by_id IN (${mine})`);
  await inEtl(`DELETE FROM moderator_elevations WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM sessions WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM moderators WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE $1`, [`${TAG}%`]);
}

/** A fresh account. Every test that deletes or suspends somebody makes its own. */
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
/** A contractor: an account with its directory row, written by the loader before anything races. */
const contractor = async (name) => { const id = await mk(name); await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]); return id; };
/** An open project of `customer`, shown, written the way the loader writes it. */
const project = async (customer) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, 'ترميم واجهة', 'open', now(), now()) RETURNING id`,
  [customer, `q444-${process.pid}-${++n}`])).rows[0].id;
/** A listed moderator on a live sign-in who has stepped up for an hour (0400's way). */
const moderator = async (name) => {
  const id = await mk(name);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id, s.id, s.family_id]);
  modSession.set(id, s.id);
  return id;
};

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect();
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); } });

// ======================================================================================================================================
// The five rows that take their visibility from their owner. A contractor's directory row is written through the app's own door (the
// app's role, the person's own settings); the other four through the loader's, whose writes the trigger serves the same way and which
// stands the publish guards aside. Each returns nothing; `shown` reads the one such row of the owner.
const WRITES = {
  profile: {
    door: 'app', table: 'contractor_profiles', col: 'account_id',
    write: (c, who) => c.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who]),
  },
  listing: {
    door: 'loader', table: 'listings', col: 'owner_id',
    write: async (c, who) => {
      const tag = `${process.pid}-${++n}`;
      const id = (await c.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
         VALUES ($1, $2, 'إسمنت', 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
        [who, `q444-${tag}`])).rows[0].id;
      await c.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q444-' || $2 || '.webp')`, [id, tag]);
    },
  },
  property: {
    door: 'loader', table: 'properties', col: 'owner_id',
    write: async (c, who) => {
      const city = (await c.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
      const id = (await c.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry, status, reviewed_at, expires_at)
         VALUES ($1, $2, 'شقة للبيع في حي الياسمين', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400),
                 'approved', now(), now() + interval '30 days') RETURNING id`, [who, `q444-${process.pid}-${++n}`, city])).rows[0].id;
      await c.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    },
  },
  project: {
    door: 'loader', table: 'requests', col: 'customer_id',
    write: (c, who) => c.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, 'ترميم واجهة', 'open', now(), now())`,
      [who, `q444-${process.pid}-${++n}`]),
  },
  sponsored: {
    door: 'loader', table: 'sponsored_ads', col: 'publisher_id',
    write: (c, who) => c.query('INSERT INTO sponsored_ads (publisher_id, slug, title) VALUES ($1, $2, $3)', [who, `q444-${process.pid}-${++n}`, 'إعلان ممول']),
  },
};
const shown = async (kind, who) => {
  const { table, col } = WRITES[kind];
  const { rows } = await db.query(`SELECT owner_visible FROM ${table} WHERE ${col} = $1`, [who]);
  assert.equal(rows.length, 1, `${kind}: not exactly one row of the account`);
  return rows[0].owner_visible;
};

// Each overlap is MADE and PROVEN: the second party is seen queued on a row lock (pg_locks, not granted) before the first finishes, so
// a pass is the order of the locks and not the timing. The timer does not hold the process open.
const settle = (promise, ms = 10000) => Promise.race([
  promise.then((r) => ({ ok: true, row: r?.rows?.[0] ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null, message: e.message })),
  sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
const waitBlocked = async (pid) => {
  for (let i = 0; i < 200; i++) {
    if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
    await sleep(50);
  }
  return false;
};
/** Which table's row `pid` is queued for: a waiter takes the row's tuple lock, then waits on the holder's transaction. */
const queuedOn = async (pid) => (await db.query(
  `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);
/** A transaction started and not finished, through `door`: the app's (the person's own settings) or the loader's. Returns the pid. */
const begin = async (client, door, who) => {
  await client.query('BEGIN');
  if (door === 'app') await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  else await client.query("SELECT set_config('app.role','etl',true)");
  return (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;
};
const clientFor = (door) => connect(door === 'app' ? APP_URL : OWNER_URL);
const closeAll = async (...clients) => {
  for (const c of clients) { await c.query('ROLLBACK').catch(() => {}); await c.end().catch(() => {}); }
};
const isDeleted = async (who) => (await db.query('SELECT deleted_at IS NOT NULL AS d FROM accounts WHERE id = $1', [who])).rows[0].d;
const quoteOf = async (req, who) => (await db.query('SELECT status::text AS status FROM applications WHERE request_id = $1 AND contractor_id = $2', [req, who])).rows;
const NOTICE = 'type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system';
const notices = async (who) => (await db.query(`SELECT ${NOTICE} FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
/** The quote door the app uses (core's D13 inserts as the person, through row security): a quote by `who` on `req`. */
const fileQuote = (client, req, who) => client.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000)`, [req, who]);

describe('W1 the deletion first: the write waits at the owner\'s row, and is written hidden once the account has left', () => {
  for (const kind of Object.keys(WRITES)) {
    test(`${kind} (${WRITES[kind].door}'s door): waited at «accounts»; hidden after`, async () => {
      const L = await mk('يغادر والكتابة تُرسل');
      const leaver = await connect(), writer = await clientFor(WRITES[kind].door);
      let end;
      try {
        await begin(leaver, 'app', L);
        await leaver.query('SELECT account_delete($1)', [L]);            // done, not committed: it holds the account's row
        const pid = await begin(writer, WRITES[kind].door, L);
        const writing = settle(WRITES[kind].write(writer, L));
        assert.equal(await waitBlocked(pid), true, `the ${kind} did not wait for the deletion: the window is open`);
        assert.deepEqual(await queuedOn(pid), ['accounts'], `the ${kind} waited somewhere other than at the account's row`);
        await leaver.query('COMMIT');
        end = await writing;
        await writer.query('COMMIT');
      } finally { await closeAll(leaver, writer); }
      assert.equal(end.ok, true, `the write did not go through: ${JSON.stringify(end)}`);
      assert.equal(await isDeleted(L), true, 'CONTROL: the account left');
      assert.equal(await shown(kind, L), false, `a ${kind} written while its account was leaving is shown after it left`);
    });
  }
});

describe('W2 the write first: the deletion waits at the owner\'s row, then hides the row with the rest', () => {
  for (const kind of Object.keys(WRITES)) {
    test(`${kind} (${WRITES[kind].door}'s door): the deletion waited at «accounts»; hidden after${kind === 'project' ? ', and closed' : ''}`, async () => {
      const L = await mk('يغادر بعد الكتابة');
      const writer = await clientFor(WRITES[kind].door), leaver = await connect();
      let end;
      try {
        await begin(writer, WRITES[kind].door, L);
        await WRITES[kind].write(writer, L);                             // done, not committed: it holds the account's row
        const pid = await begin(leaver, 'app', L);
        const deleting = settle(leaver.query('SELECT account_delete($1)', [L]));
        assert.equal(await waitBlocked(pid), true, `the deletion did not wait for the ${kind}: the window is open`);
        assert.deepEqual(await queuedOn(pid), ['accounts'], 'the deletion waited somewhere other than at the account\'s row');
        await writer.query('COMMIT');
        end = await deleting;
        await leaver.query('COMMIT');
      } finally { await closeAll(writer, leaver); }
      assert.equal(end.ok, true, `the deletion did not finish: ${JSON.stringify(end)}`);
      assert.equal(await isDeleted(L), true, 'CONTROL: the account left');
      assert.equal(await shown(kind, L), false, `a ${kind} written a moment before the deletion is still shown after it`);
      if (kind === 'project') {
        assert.deepEqual((await db.query('SELECT status::text AS s FROM requests WHERE customer_id = $1', [L])).rows, [{ s: 'closed' }],
          'the project written a moment before the deletion was not closed with the rest (0398)');
      }
    });
  }
});

describe('W3 a suspension, and the end of one, still open', () => {
  test('a row written while the account is being suspended is hidden; while it is being unsuspended, shown; a quote is filed', async () => {
    const mod = await moderator('مشرف');
    const L = await mk('يُعلَّق ثم يعود');
    const race = async (decision, params, kind, who = L, write = (c) => WRITES[kind].write(c, who), door = WRITES[kind].door) => {
      const moderating = await connect(APP_URL), writer = await clientFor(door);
      try {
        await moderating.query('BEGIN');
        await moderating.query(modConfig, [mod, modSession.get(mod)]);
        await moderating.query(decision, params);                        // done, not committed: it holds the account's row
        const pid = await begin(writer, door, who);
        const writing = settle(write(writer));
        assert.equal(await waitBlocked(pid), true, `the write did not wait for: ${decision}`);
        assert.deepEqual(await queuedOn(pid), ['accounts']);
        await moderating.query('COMMIT');
        const end = await writing;
        await writer.query('COMMIT');
        return end;
      } finally { await closeAll(moderating, writer); }
    };
    assert.equal((await race("SELECT account_suspend($1, 'مخالفة', now() + interval '7 days')", [L], 'profile')).ok, true);
    assert.equal(await shown('profile', L), false, 'a row written while its account was being suspended is shown');
    assert.equal((await race("SELECT account_unsuspend($1, 'انتهت المراجعة')", [L], 'listing')).ok, true);
    assert.deepEqual([await shown('profile', L), await shown('listing', L)], [true, true],
      'the end of the suspension did not reach a row written in that moment (or the earlier one)');
    // A suspension withdraws no quote (only a deletion does, 0428), so a quote in that moment is filed like one a moment before.
    const K = await contractor('مقاول يُعلَّق'), C = await mk('عميل'), R = await project(C);
    const end = await race("SELECT account_suspend($1, 'مخالفة', now() + interval '7 days')", [K], null, K, (c) => fileQuote(c, R, K), 'app');
    assert.equal(end.ok, true, `a quote by a contractor suspended in that moment was refused: ${JSON.stringify(end)}`);
    assert.deepEqual(await quoteOf(R, K), [{ status: 'pending' }]);
  });
});

describe('W4 the leaver\'s own quote, the deletion first: it waits, then is refused, and nothing is stored', () => {
  test('refused 42501 session_invalid (quote_contractor_here); the customer is told nothing; CONTROL: another contractor files at once', async () => {
    const L = await contractor('مقاول يغادر'), K = await contractor('مقاول باقٍ'), C = await mk('عميل');
    const R = await project(C);
    const leaver = await connect(), quoting = await connect(APP_URL), other = await connect(APP_URL);
    let end, control;
    try {
      await begin(leaver, 'app', L);
      await leaver.query('SELECT account_delete($1)', [L]);              // done, not committed: it holds the contractor's row
      const pid = await begin(quoting, 'app', L);
      const filing = settle(fileQuote(quoting, R, L));
      assert.equal(await waitBlocked(pid), true, 'the quote did not wait for the deletion: the window is open');
      assert.deepEqual(await queuedOn(pid), ['accounts'], 'the quote waited somewhere other than at the contractor\'s row');
      await begin(other, 'app', K);
      control = await settle(fileQuote(other, R, K), 3000);              // nobody holds K's row: at once
      await other.query('COMMIT');
      await leaver.query('COMMIT');
      end = await filing;
    } finally { await closeAll(leaver, quoting, other); }
    assert.equal(control.ok, true, `CONTROL: another contractor's quote in the same moment did not go at once: ${JSON.stringify(control)}`);
    assert.equal(await isDeleted(L), true, 'CONTROL: the account left');
    assert.deepEqual({ code: end.code, constraint: end.constraint }, { code: '42501', constraint: 'quote_contractor_here' },
      `the quote of an account that has left was not refused: ${JSON.stringify(end)}`);
    // core's isSessionEnded: 42501 and a message that starts `session_invalid`, which the API answers 401 `session_revoked`.
    assert.ok(end.message.startsWith('session_invalid'), `the API would not read this as an ended sign-in: ${end.message}`);
    assert.deepEqual(await quoteOf(R, L), [], 'a quote of an account that has left was stored');
    assert.deepEqual(await quoteOf(R, K), [{ status: 'pending' }]);
    assert.deepEqual(await notices(C), [], 'the customer was told of something');
  });
});

describe('W5 the leaver\'s own quote, the quote first: the deletion waits, then withdraws it and tells its customer', () => {
  test('withdrawn once the quote commits; the customer is told once, in 0428\'s words', async () => {
    const L = await contractor('مقاول يغادر بعد العرض'), C = await mk('عميل');
    const R = await project(C);
    const quoting = await connect(APP_URL), leaver = await connect();
    let end;
    try {
      await begin(quoting, 'app', L);
      await fileQuote(quoting, R, L);                                    // done, not committed: it holds the contractor's row
      const pid = await begin(leaver, 'app', L);
      const deleting = settle(leaver.query('SELECT account_delete($1)', [L]));
      assert.equal(await waitBlocked(pid), true, 'the deletion did not wait for the quote: the window is open');
      assert.deepEqual(await queuedOn(pid), ['accounts'], 'the deletion waited somewhere other than at the contractor\'s row');
      await quoting.query('COMMIT');
      end = await deleting;
      await leaver.query('COMMIT');
    } finally { await closeAll(quoting, leaver); }
    assert.equal(end.ok, true, `the deletion did not finish: ${JSON.stringify(end)}`);
    assert.deepEqual(await quoteOf(R, L), [{ status: 'withdrawn' }], 'the quote filed a moment before the deletion outlived it');
    assert.deepEqual(await notices(C), [WITHDRAWN(R)]);
  });
});

describe('W6 a deletion that rolls back', () => {
  test('the write waited for it, then is shown; the quote waited for it, then is filed: a wait, not a refusal', async () => {
    const L = await mk('يتراجع عن الحذف');
    const leaver = await connect(), writer = await connect(APP_URL);
    let end;
    try {
      await begin(leaver, 'app', L);
      await leaver.query('SELECT account_delete($1)', [L]);
      const pid = await begin(writer, 'app', L);
      const writing = settle(WRITES.profile.write(writer, L));
      assert.equal(await waitBlocked(pid), true, 'the write did not wait for the deletion');
      await leaver.query('ROLLBACK');
      end = await writing;
      await writer.query('COMMIT');
    } finally { await closeAll(leaver, writer); }
    assert.equal(end.ok, true);
    assert.equal(await isDeleted(L), false, 'CONTROL: the deletion was undone');
    assert.equal(await shown('profile', L), true, 'the account stayed and its row is hidden');

    const K = await contractor('مقاول يتراجع'), C = await mk('عميل'), R = await project(C);
    const leaver2 = await connect(), quoting = await connect(APP_URL);
    let filed;
    try {
      await begin(leaver2, 'app', K);
      await leaver2.query('SELECT account_delete($1)', [K]);
      const pid = await begin(quoting, 'app', K);
      const filing = settle(fileQuote(quoting, R, K));
      assert.equal(await waitBlocked(pid), true, 'the quote did not wait for the deletion');
      await leaver2.query('ROLLBACK');
      filed = await filing;
      await quoting.query('COMMIT');
    } finally { await closeAll(leaver2, quoting); }
    assert.equal(filed.ok, true, `the quote was refused after a deletion that rolled back: ${JSON.stringify(filed)}`);
    assert.deepEqual(await quoteOf(R, K), [{ status: 'pending' }]);
  });
});

/** `sql` on a fresh connection with a lock_timeout, rolled back: a wait becomes 55P03 instead of a hang. */
const timed = async (url, setup, sql, params) => {
  const c = await connect(url);
  try {
    await c.query('BEGIN');
    if (setup) await c.query(setup.sql, setup.params);
    await c.query("SELECT set_config('lock_timeout','300ms',true)");
    await (typeof sql === 'function' ? sql(c) : c.query(sql, params));
    return { ok: true };
  } catch (e) { return { code: e.code }; } finally { await closeAll(c); }
};

describe('W7 what the lock does not delay', () => {
  test('while a write holds the owner\'s row: a notice to them and another write of theirs go at once; an edit of the account waits', async () => {
    const L = await mk('يكتب مرتين');
    const writer = await connect(APP_URL);
    try {
      await begin(writer, 'app', L);
      await WRITES.profile.write(writer, L);                             // done, not committed: it holds the account's row FOR SHARE
      assert.deepEqual(await timed(OWNER_URL, null,
        "INSERT INTO notifications (account_id, type, title, body, by_system) VALUES ($1, 'system', 'تنبيه', 'نص', true)", [L]),
      { ok: true }, 'a notice to the account waited for the write (KEY SHARE must not)');
      assert.deepEqual(await timed(OWNER_URL, { sql: "SELECT set_config('app.role','etl',true)", params: [] }, (c) => WRITES.listing.write(c, L)),
        { ok: true }, 'another write of the same owner waited for the first (SHARE beside SHARE must not)');
      assert.deepEqual(await timed(OWNER_URL, null, "UPDATE accounts SET name = 'اسم آخر' WHERE id = $1", [L]),
        { code: '55P03' }, 'CONTROL: an edit of the account did not wait for the write: the row is not held');
    } finally { await closeAll(writer); }
  });
});

describe('W8 the gate\'s order, and the loader', () => {
  test('accounts first: with the contractor\'s row and the project\'s both held, the quote queues at the contractor\'s', async () => {
    const L = await contractor('مقاول'), C = await mk('عميل'), R = await project(C);
    const holdA = await connect(), holdR = await connect(), quoting = await connect(APP_URL);
    try {
      await holdA.query('BEGIN'); await holdA.query('SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [L]);
      await holdR.query('BEGIN'); await holdR.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [R]);
      const pid = await begin(quoting, 'app', L);
      const filing = settle(fileQuote(quoting, R, L));
      assert.equal(await waitBlocked(pid), true, 'CONTROL: the quote did not wait at all');
      assert.deepEqual(await queuedOn(pid), ['accounts'], 'the quote took the project\'s row before the contractor\'s');
      await holdA.query('ROLLBACK');
      assert.equal(await waitBlocked(pid), true, 'CONTROL: the quote did not go on to wait at the project');
      await holdR.query('ROLLBACK');
      assert.equal((await filing).ok, true);
    } finally { await closeAll(holdA, holdR, quoting); }
  });

  test('the loader files a quote of an account that has left (history), and writes such an account\'s row hidden, as before', async () => {
    const L = await contractor('مقاول غادر'), C = await mk('عميل'), R = await project(C);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [L]);
    await inEtl(`INSERT INTO applications (request_id, contractor_id, message, price, status) VALUES ($1, $2, 'عرض', 1000, 'pending')`, [R, L]);
    assert.deepEqual(await quoteOf(R, L), [{ status: 'pending' }]);
    const loader = await connect();
    try {
      await begin(loader, 'loader', L);
      await WRITES.listing.write(loader, L);
      await loader.query('COMMIT');
    } finally { await closeAll(loader); }
    assert.equal(await shown('listing', L), false);
  });
});

// 0398's words to a contractor whose quoted project closed because its customer left, written down independently of the migrations.
// Since 0452 the tap opens the contractor's «عروضي» (`myOffers`), where the quote is still listed.
const CLOSED = { type: 'requestUpdate', title: 'تم إغلاق الطلب', body: 'أُغلق الطلب الذي قدّمت عليه', opens: 'myOffers', target_type: null, target_id: null, actor_id: null, by_system: true };
/** A rejected quote of `who` on `req`, written by the loader: the one kind of row the re-file door moves. */
const rejectedQuote = async (req, who) => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at) VALUES ($1, $2, 'عرض', 1000, 'rejected', now()) RETURNING id`,
  [req, who])).rows[0].id;
const requote = (client, q) => client.query('SELECT application_requote($1)', [q]);
const statusOf = async (q) => (await db.query('SELECT status::text AS status FROM applications WHERE id = $1', [q])).rows[0].status;

describe('W9 the re-file door, in all four orders', () => {
  // account_delete is the owner's alone (the app reaches it through account_delete_confirm, 0224), so the deletion's side runs on
  // the owner's connection with the person's own settings, as every W test above does; the re-file runs through the app's role.
  /** The deletion first and left open; the re-file is started, must queue on `table`; then the deletion commits. */
  const raceOwnerFirst = async (first, second, table) => {
    const A = await connect(), B = await connect(APP_URL);
    let end;
    try {
      await begin(A, 'app', first.who);
      await first.run(A);
      const pid = await begin(B, 'app', second.who);
      const going = settle(second.run(B));
      assert.equal(await waitBlocked(pid), true, 'the re-file did not wait for the deletion: the window is open');
      assert.deepEqual(await queuedOn(pid), [table], `the re-file waited somewhere other than at the ${table} row`);
      await A.query('COMMIT');
      end = await going;
      await B.query(end.ok ? 'COMMIT' : 'ROLLBACK');
    } finally { await closeAll(A, B); }
    return end;
  };
  /** The re-file first, its transaction left open. Since 0510 it is refused at once (`refusedAs`), and a refusal ends what it
   *  locked: the deletion started after it, while the re-file's transaction is still open (aborted, not rolled back), does not
   *  wait for it — settle's ten seconds would answer `pending` if it did. */
  const refileFirst = async (refiler, q, leaver, refusedAs) => {
    const B = await connect(APP_URL), A = await connect();
    let end;
    try {
      await begin(B, 'app', refiler);
      const refile = await settle(requote(B, q));
      assert.deepEqual({ code: refile.code, constraint: refile.constraint }, refusedAs, JSON.stringify(refile));
      await begin(A, 'app', leaver);
      end = await settle(A.query('SELECT account_delete($1)', [leaver]));
      await A.query(end.ok ? 'COMMIT' : 'ROLLBACK');
    } finally { await closeAll(B, A); }
    return end;
  };
  const REFUSED = { code: '23514', constraint: 'quote_refused' };

  test('the leaver\'s own re-file, the deletion first: waits at «accounts», refused as an ended sign-in; the quote stays rejected', async () => {
    const X = await contractor('مقاول يغادر ويعيد التقديم'), C = await mk('عميل'), R = await project(C), Q = await rejectedQuote(R, X);
    const end = await raceOwnerFirst({ who: X, run: (c) => c.query('SELECT account_delete($1)', [X]) }, { who: X, run: (c) => requote(c, Q) }, 'accounts');
    assert.deepEqual({ code: end.code, constraint: end.constraint }, { code: '42501', constraint: 'quote_contractor_here' }, JSON.stringify(end));
    assert.ok(end.message.startsWith('session_invalid'), end.message);
    assert.equal(await statusOf(Q), 'rejected', 'a quote of an account that has left was re-filed');
    assert.deepEqual(await notices(C), []);
  });

  test('the leaver\'s own re-file first: refused `quote_refused` at once (0510), and the deletion after it does not wait; the quote stays rejected', async () => {
    const X = await contractor('مقاول يعيد التقديم ثم يغادر'), C = await mk('عميل'), R = await project(C), Q = await rejectedQuote(R, X);
    const end = await refileFirst(X, Q, X, REFUSED);
    assert.equal(end.ok, true, `the deletion did not finish at once: ${JSON.stringify(end)}`);
    assert.equal(await isDeleted(X), true);
    assert.equal(await statusOf(Q), 'rejected', 'a refused re-file moved the quote');
    assert.deepEqual(await notices(C), [], 'a closed quote the deletion found was withdrawn and told as if it were live');
  });

  test('a re-file on a leaving customer\'s project, the deletion first: no longer waits at «requests» (0510 reads no project), refused `quote_refused` while the deletion is open', async () => {
    const X = await contractor('مقاول'), C = await mk('عميل يغادر'), R = await project(C), Q = await rejectedQuote(R, X);
    const A = await connect(), B = await connect(APP_URL);
    try {
      await begin(A, 'app', C);
      await A.query('SELECT account_delete($1)', [C]);                  // done, not committed: it holds the project FOR UPDATE
      await begin(B, 'app', X);
      const end = await settle(requote(B, Q));
      assert.deepEqual({ code: end.code, constraint: end.constraint }, REFUSED, `answered while the deletion is open: ${JSON.stringify(end)}`);
      await A.query('COMMIT');
    } finally { await closeAll(A, B); }
    assert.deepEqual((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [R])).rows, [{ s: 'closed' }]);
    assert.equal(await statusOf(Q), 'rejected');
  });

  test('a re-file first, on a project whose customer then leaves: refused `quote_refused` at once, and the deletion after it does not wait', async () => {
    const X = await contractor('مقاول يعيد التقديم'), C = await mk('عميل يغادر بعده'), R = await project(C), Q = await rejectedQuote(R, X);
    const end = await refileFirst(X, Q, C, REFUSED);
    assert.equal(end.ok, true, `the deletion did not finish at once: ${JSON.stringify(end)}`);
    assert.deepEqual((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [R])).rows, [{ s: 'closed' }]);
    assert.equal(await statusOf(Q), 'rejected', 'a refused re-file moved the quote');
  });

  test('a stranger re-filing a leaver\'s quote is answered «no such quote», not the leaver\'s state', async () => {
    const X = await contractor('مقاول غادر'), S = await contractor('غريب'), C = await mk('عميل'), R = await project(C), Q = await rejectedQuote(R, X);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [X]);
    const c = await connect(APP_URL);
    try {
      await begin(c, 'app', S);
      const end = await settle(requote(c, Q));
      assert.deepEqual({ code: end.code, constraint: end.constraint }, { code: '23503', constraint: 'quote_is_yours' }, JSON.stringify(end));
    } finally { await closeAll(c); }
  });
});

// ======================================================================================================================================
const bodies = (file, name) => {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  const out = [];
  for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
    assert.ok(open, `${file}: no body found after ${name}(`);
    const start = m.index + open.index + open[0].length;
    const end = sql.indexOf(open[1], start);
    assert.ok(end > start, `${file}: the body of ${name} is not closed`);
    out.push(sql.slice(start, end));
  }
  return out;
};
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;

describe('M the three functions are their last migration\'s with the counted changes, and the file says nothing else', () => {
  // ---- the changes, written here apart from the migration -----------------------------------------------------------------------------
  // trg_set_owner_visible: ONE word, the owner's row read FOR SHARE (and the comment that says why).
  const READ = '    FROM accounts a WHERE a.id = owner_;\n';
  const SELECT = '  SELECT a.deleted_at IS NULL AND NOT account_is_suspended(a)\n    INTO NEW.owner_visible\n';
  const visible = () => `  -- ${NUM}: the owner's row FOR SHARE. A deletion, a suspension or the end of one that is still open holds it FOR NO KEY UPDATE,
  -- so this waits and reads what it decided; the account trigger, which runs only when it commits, would never see this row.
${SELECT}    FROM accounts a WHERE a.id = owner_ FOR SHARE;
`;
  // trg_applications_gate: TWO statements, the contractor's row first, and the refusal after the loader's return.
  const PARENT = '  SELECT * INTO parent FROM requests WHERE id = NEW.request_id FOR SHARE;\n';
  const lockFirst = () => `  -- ${NUM}: the contractor's account row FOR SHARE, before the project's (accounts first). A deletion of that account that is still
  -- open holds it FOR NO KEY UPDATE, so this waits and the check after the loader's return reads what it decided; a quote that
  -- holds it first is waited for by the deletion, which then withdraws it and tells its customer (0428).
  PERFORM 1 FROM accounts WHERE id = NEW.contractor_id FOR SHARE;
${PARENT}`;
  const ETL = '  IF app_is_etl() THEN RETURN NEW; END IF;\n';
  const refusal = () => `${ETL}  -- ${NUM}: AN ACCOUNT THAT HAS LEFT FILES NO QUOTE. Read after the lock above, so a deletion that was open has committed. The
  -- caller's sign-in ended with it: the refusal is that one (0221's words), which the API answers 401 \`session_revoked\`.
  IF EXISTS (SELECT 1 FROM accounts WHERE id = NEW.contractor_id AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'session_invalid: this sign-in has ended' USING ERRCODE = '42501', CONSTRAINT = 'quote_contractor_here';
  END IF;
`;
  // application_requote: the gate's two statements after the ownership check, and its project read FOR SHARE.
  const REFILABLE = "  IF a.status NOT IN ('rejected', 'withdrawn') THEN\n";
  const requoteRefusal = () => `  -- ${NUM}: the contractor's account row FOR SHARE, then AN ACCOUNT THAT HAS LEFT RE-FILES NO QUOTE (the gate's two statements).
  -- After the quote's own lock and the check that it is the caller's, so only one's own quote reaches the refusal.
  PERFORM 1 FROM accounts WHERE id = a.contractor_id FOR SHARE;
  IF NOT app_is_etl() AND EXISTS (SELECT 1 FROM accounts WHERE id = a.contractor_id AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'session_invalid: this sign-in has ended' USING ERRCODE = '42501', CONSTRAINT = 'quote_contractor_here';
  END IF;
${REFILABLE}`;
  const PROJECT = '  SELECT * INTO r FROM requests WHERE id = a.request_id;\n';
  const projectShared = () => `  -- ${NUM}: the project FOR SHARE, as the gate reads it: a deletion of its customer that is still open holds it FOR UPDATE (0398),
  -- so this waits and reads it closed; a re-file that holds it first is waited for, and its contractor is told of the closing.
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR SHARE;
`;
  const FUNCTIONS = [
    ['trg_set_owner_visible', '0175_account_deletion.sql', [[SELECT + READ, () => visible()]], '', false],
    ['trg_applications_gate', '0341_a_hidden_customers_project_takes_no_quote.sql', [[PARENT, lockFirst], [ETL, refusal]], '', false],
    ['application_requote', '0257_a_quote_answers_one_thing.sql', [[REFILABLE, requoteRefusal], [PROJECT, projectShared]], 'uuid', true],
  ];
  for (const [name, earlierFile, changes] of FUNCTIONS) {
    test(`${name}: the migration's body is ${earlierFile.slice(0, 4)}'s with the change${changes.length > 1 ? 's' : ''}; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.equal(earlier?.file, earlierFile);
      let expected = earlier.body;
      for (const [place, changed] of changes) {
        assert.equal(occurrences(expected, place), 1, `a place of the change is not in ${earlierFile.slice(0, 4)}'s body exactly once`);
        expected = expected.replace(place, changed());
      }
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], expected, `${FILE} is not ${earlierFile.slice(0, 4)}'s body plus the counted changes — the restatement changed something else`);
      const last = lastDefinition(name, FILES);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
      assert.equal(rows.length, 1, `exactly one ${name} is installed`);
      assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
    });
  }

  // The re-file door was restated after this file (0510: it moves nothing, a refused or withdrawn quote stays closed). Its
  // account lock and refusal are this file's and must still be there, after the quote's own lock and before the status check;
  // its project read went with the move back to pending it served (0510), so the project pin above holds for this file only.
  test('application_requote: its last definition still holds this file\'s account lock and refusal, after the quote\'s lock', () => {
    const last = lastDefinition('application_requote', FILES);
    assert.ok(last.file > FILE, `the re-file door's last definition is ${last.file}, not one after ${FILE}: this pin reads nothing new`);
    assert.equal(occurrences(last.body, requoteRefusal()), 1, `${last.file} lost ${NUM}'s account lock or its refusal before the status check`);
    const quoteLock = last.body.indexOf('FROM applications WHERE id = p_application FOR UPDATE');
    assert.ok(quoteLock > 0 && quoteLock < last.body.indexOf(requoteRefusal()),
      `${last.file} takes the contractor's account row before the quote's own: the lock order (${NUM}) is reversed`);
  });

  test('the triggers that call them are the set: five tables take their visibility from their owner; quotes are gated on insert', async () => {
    const { rows } = await db.query(
      `SELECT c.relname AS t, p.proname AS f, encode(t.tgargs, 'escape') AS arg,
              (t.tgtype & 2 = 2) AS before, (t.tgtype & 4 = 4) AS ins
         FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_proc p ON p.oid = t.tgfoid
        WHERE NOT t.tgisinternal AND p.proname IN ('trg_set_owner_visible', 'trg_applications_gate') ORDER BY 2, 1`);
    assert.deepEqual(rows.map((r) => [r.f, r.t, r.arg.replace(/\\000$/, ''), r.before, r.ins]), [
      ['trg_applications_gate', 'applications', '', true, true],
      ['trg_set_owner_visible', 'contractor_profiles', 'account_id', true, true],
      ['trg_set_owner_visible', 'listings', 'owner_id', true, true],
      ['trg_set_owner_visible', 'properties', 'owner_id', true, true],
      ['trg_set_owner_visible', 'requests', 'customer_id', true, true],
      ['trg_set_owner_visible', 'sponsored_ads', 'publisher_id', true, true],
    ]);
  });

  test('the file defines the three functions and nothing else, each with its grant', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), FUNCTIONS.map(([name]) => name));
    const top = sql.replace(/AS \$\$[\s\S]*?\$\$;/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|CREATE)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'CREATE OR REPLACE FUNCTION', 'REVOKE', 'CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT']);
  });

  test('the grants are as installed: security definers of the owner, search_path = public; the two triggers nobody\'s, the re-file the app\'s', async () => {
    for (const [name, , , args, app] of FUNCTIONS) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [`${name}(${args})`]);
      assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app, worker: false, ro: false, public: false }, name);
    }
  });
});
