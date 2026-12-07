// منصة مقاولون — 0440 (NOTIFY-ALL item 12, after G2): a deal proposal made while the person it names is leaving waits for the
// leaving, and is refused once they have left.
//
//   W1  the deletion first, on both boards: while the person named's deletion is open, the publisher's proposal waits at that
//       person's account row (the overlap PROVEN: the door is seen queued on `accounts`, pg_locks); when the deletion commits, the door
//       answers «taker_gone», no proposal is written and nobody is told; the same ad then takes a proposal to somebody who is here.
//   W2  the proposal first, on both boards: the proposal done and not committed holds the person's row, and the deletion waits there
//       (PROVEN); when the proposal commits, the deletion voids it and tells the publisher once, in 0435's words.
//   W3  a deletion that rolls back: the door waited, then proposes (a wait, not a refusal).
//   W4  a suspension still open (a moderator's `account_suspend`) is waited for, and the door answers «taker_gone»; the end of one
//       (`account_unsuspend` still open) is waited for too, and the door then proposes.
//   W5  where each door waits (a lock_timeout turns a wait into 55P03). The property door: after the refusals that need nobody's row,
//       so a stranger's call about the ad, and the publisher's call with a thread whose other party never contacted the ad, are
//       refused at once while that person's row is held; the CONTROL, the publisher's real proposal, waits. The goods door: first, where
//       0413 locked the person named: a caller who is not a party of the thread is refused at once; a party of it waits.
//   W6  what the lock does not delay, on both boards: while a proposal holds the person's row, a notice to them (a foreign key's KEY
//       SHARE) is written at once, and so is another publisher's proposal naming them (SHARE beside SHARE); the CONTROL, an edit of
//       their account row, waits.
//   M   both doors are their last migration's statement with ONE counted change (0301's method, file against file): the property door
//       gains the lock, the goods door's first lock turns from KEY SHARE to SHARE; the installed texts are the last migration's; the
//       file says nothing else; the grants are as installed and the comments name the duty.
import { test, before, after, beforeEach, describe } from 'node:test';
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
const FILE = FILES.find((f) => f.endsWith('_a_proposal_made_while_the_person_named_leaves_waits_and_is_refused.sql'));
const NUM = FILE?.slice(0, 4);

// No phone at all: the accounts are found by a tag in `legacy_phone`, so no number is written down or built here.
const TAG = `q438-${process.pid}-`;
let db, app, city, n = 0;
const ids = {};
const modSession = new Map();

// 0435's words to a publisher whose proposal a deletion voided, written down independently of the migrations. A tap opens the deal's
// chat (0452: deal_conversation), the pair's thread here; until 0452 the ad.
const GONE = (adTitle, chat) => ({
  type: 'system', title: 'أُلغي طلب التأكيد',
  body: `لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد أخذ «${adTitle}». يمكنك اختيار شخص آخر.`,
  opens: null, target_type: 'chat', target_id: chat, actor_id: null, by_system: true,
});

const connect = async (url = OWNER_URL) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const modConfig = "SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)";

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await inEtl(`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE $1)`, [`${TAG}%`]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`);
  await inEtl(`DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`);
  // A suspension's record names the moderator who made it, and that reference RESTRICTs (an account that decided is never erased).
  await inEtl(`DELETE FROM account_moderation WHERE account_id IN (${mine}) OR by_id IN (${mine})`);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE $1`, [`${TAG}%`]);
}

/** A fresh account. Every test that deletes or suspends somebody makes its own. */
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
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
  db = await connect(); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  ids.owner = await mk('ناشر'); ids.owner2 = await mk('ناشر ثانٍ');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
beforeEach(async () => { await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`); });

/** A live property of `owner` (0396's way: three photos, approved, licence current). */
async function property(owner, title) {
  const slug = `q438-${process.pid}-${++n}`;
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, slug, title, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
/** A live goods listing of `owner` (0413's way: one photo, approved). */
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [owner, `q438-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q438-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** The pair's thread about nothing in particular (0436: a thread names an advert, or none). */
async function thread(a, b) {
  const [lo, hi] = [a, b].sort();
  const { rows: [t] } = await db.query('SELECT id FROM conversations WHERE party_low = $1 AND party_high = $2 AND advert_id IS NULL', [lo, hi]);
  if (t) return t.id;
  return (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
}
const BOARDS = {
  property: { make: property, deals: 'property_deals', col: 'property_id' },
  listing: { make: listing, deals: 'listing_deals', col: 'listing_id' },
};
/** `taker` contacts `ad`, and the thread the publisher proposes through is returned. */
async function contacted(board, ad, owner, taker) {
  assert.equal((await asApp(taker, 'SELECT advert_contact_note($1, $2) AS v', [board, ad])).rows[0].v, true);
  return thread(owner, taker);
}
/** The door, on `client`, inside the transaction the caller opened. */
const door = (client, board, ad, th) => client.query(`SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, th]);
const dealOf = async (board, deal) => (await db.query(`SELECT state::text AS state FROM ${BOARDS[board].deals} WHERE id = $1`, [deal])).rows[0];
const dealsOn = async (board, ad) => (await db.query(`SELECT state::text AS state FROM ${BOARDS[board].deals} WHERE ${BOARDS[board].col} = $1`, [ad])).rows;
const NOTICE = 'type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system';
const notices = async (who) => (await db.query(`SELECT ${NOTICE} FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
const clearInboxes = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
const isDeleted = async (who) => (await db.query('SELECT deleted_at IS NOT NULL AS d FROM accounts WHERE id = $1', [who])).rows[0].d;

// ======================================================================================================================================
// Each overlap is MADE and PROVEN: the second party is seen queued on a row lock (pg_locks, not granted) before the first finishes, so
// a pass is the order of the locks and not the timing. The timer does not hold the process open.
const settle = (promise, ms = 10000) => Promise.race([promise.then((r) => ({ ok: true, row: r.rows?.[0] ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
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
/** A transaction of `who`, started and not finished: the person's own settings are set, and the pid is returned. */
const asPerson = async (client, who) => {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  return (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;
};
const closeAll = async (...clients) => {
  for (const c of clients) { await c.query('ROLLBACK').catch(() => {}); await c.end().catch(() => {}); }
};

describe('W1 the deletion first: the proposal waits at the person named\'s row, and is refused once they have left', () => {
  for (const board of ['property', 'listing']) {
    test(`${board}: «taker_gone»; no proposal is written and nobody is told; the ad then takes a proposal to somebody who is here`, async () => {
      const L = await mk('يغادر والطلب يُرسل');
      const ad = await BOARDS[board].make(ids.owner, 'إعلان النافذة');
      const th = await contacted(board, ad, ids.owner, L);
      await clearInboxes([ids.owner, L]);
      const leaver = await connect(), publisher = await connect(APP_URL);
      let end;
      try {
        await asPerson(leaver, L);
        await leaver.query('SELECT account_delete($1)', [L]);          // done, not committed: it holds the person's row
        const pid = await asPerson(publisher, ids.owner);
        const proposing = settle(door(publisher, board, ad, th));
        assert.equal(await waitBlocked(pid), true, 'the proposal did not wait for the deletion: the window is open');
        assert.deepEqual(await queuedOn(pid), ['accounts'], 'the proposal waited somewhere other than at the person named\'s row');
        await leaver.query('COMMIT');
        end = await proposing;
        await publisher.query('COMMIT');
      } finally { await closeAll(leaver, publisher); }
      assert.equal(await isDeleted(L), true, 'CONTROL: the account left');
      assert.deepEqual(end, { ok: true, row: { outcome: 'taker_gone', deal_id: null } });
      assert.deepEqual(await dealsOn(board, ad), [], 'a proposal was written');
      assert.deepEqual([await notices(ids.owner), await notices(L)], [[], []], 'somebody was told of a proposal that was not made');
      const B = await mk('مشترٍ باقٍ');
      const th2 = await contacted(board, ad, ids.owner, B);
      assert.equal((await asApp(ids.owner, `SELECT outcome FROM ${board}_deal_propose($1, $2)`, [ad, th2])).rows[0].outcome, 'proposed',
        'CONTROL: the ad takes a proposal to somebody who is here');
    });
  }
});

describe('W2 the proposal first: the deletion waits at the person named\'s row, then voids the proposal and tells the publisher', () => {
  for (const board of ['property', 'listing']) {
    test(`${board}: voided once the proposal commits, and the publisher is told once, in 0435's words`, async () => {
      const L = await mk('يغادر بعد الطلب');
      const ad = await BOARDS[board].make(ids.owner, 'إعلان السباق');
      const th = await contacted(board, ad, ids.owner, L);
      await clearInboxes([ids.owner, L]);
      const publisher = await connect(APP_URL), leaver = await connect();
      let made, end;
      try {
        await asPerson(publisher, ids.owner);
        made = (await door(publisher, board, ad, th)).rows[0];          // done, not committed: it holds the person's row
        assert.equal(made.outcome, 'proposed');
        const pid = await asPerson(leaver, L);
        const deleting = settle(leaver.query('SELECT account_delete($1)', [L]));
        assert.equal(await waitBlocked(pid), true, 'the deletion did not wait for the proposal: the window is open');
        assert.deepEqual(await queuedOn(pid), ['accounts'], 'the deletion waited somewhere other than at the person named\'s row');
        await publisher.query('COMMIT');
        end = await deleting;
        await leaver.query('COMMIT');
      } finally { await closeAll(publisher, leaver); }
      assert.equal(end.ok, true, `the deletion did not finish: ${JSON.stringify(end)}`);
      assert.equal(await isDeleted(L), true, 'CONTROL: the account left');
      assert.deepEqual(await dealOf(board, made.deal_id), { state: 'voided' }, 'the proposal made in that moment outlived the deletion');
      assert.deepEqual(await notices(ids.owner), [GONE('إعلان السباق', th)]);
    });
  }
});

describe('W3 a deletion that rolls back', () => {
  test('the proposal waited for it, then goes through: a wait, not a refusal', async () => {
    const L = await mk('يتراجع عن الحذف');
    const ad = await property(ids.owner, 'إعلان التراجع');
    const th = await contacted('property', ad, ids.owner, L);
    await clearInboxes([ids.owner, L]);
    const leaver = await connect(), publisher = await connect(APP_URL);
    let end;
    try {
      await asPerson(leaver, L);
      await leaver.query('SELECT account_delete($1)', [L]);
      const pid = await asPerson(publisher, ids.owner);
      const proposing = settle(door(publisher, 'property', ad, th));
      assert.equal(await waitBlocked(pid), true, 'the proposal did not wait for the deletion');
      await leaver.query('ROLLBACK');
      end = await proposing;
      await publisher.query('COMMIT');
    } finally { await closeAll(leaver, publisher); }
    assert.equal(await isDeleted(L), false, 'CONTROL: the deletion was undone');
    assert.equal(end.row?.outcome, 'proposed', `the proposal did not go through: ${JSON.stringify(end)}`);
    assert.deepEqual(await dealOf('property', end.row.deal_id), { state: 'proposed' });
    assert.deepEqual((await notices(L)).map((x) => x.type), ['dealProposed']);
  });
});

describe('W4 a suspension, and the end of one, still open', () => {
  test('suspended in that moment: «taker_gone»; unsuspended in that moment: proposed', async () => {
    const mod = await moderator('مشرف');
    const L = await mk('يُعلَّق ثم يعود');
    const ad = await property(ids.owner, 'إعلان التعليق');
    const th = await contacted('property', ad, ids.owner, L);
    const race = async (decision, params) => {
      const moderating = await connect(APP_URL), publisher = await connect(APP_URL);
      try {
        await moderating.query('BEGIN');
        await moderating.query(modConfig, [mod, modSession.get(mod)]);
        await moderating.query(decision, params);                       // done, not committed: it holds the person's row
        const pid = await asPerson(publisher, ids.owner);
        const proposing = settle(door(publisher, 'property', ad, th));
        assert.equal(await waitBlocked(pid), true, `the proposal did not wait for: ${decision}`);
        assert.deepEqual(await queuedOn(pid), ['accounts']);
        await moderating.query('COMMIT');
        const end = await proposing;
        await publisher.query('COMMIT');
        return end;
      } finally { await closeAll(moderating, publisher); }
    };
    assert.deepEqual(await race("SELECT account_suspend($1, 'مخالفة', now() + interval '7 days')", [L]),
      { ok: true, row: { outcome: 'taker_gone', deal_id: null } }, 'a proposal named a person suspended in the same moment');
    assert.deepEqual(await dealsOn('property', ad), []);
    const back = await race("SELECT account_unsuspend($1, 'انتهت المراجعة')", [L]);
    assert.equal(back.row?.outcome, 'proposed', `the end of the suspension was not read: ${JSON.stringify(back)}`);
  });
});

/** The publisher's call, alone in its transaction, with a lock_timeout: a wait becomes 55P03 instead of a hang. */
const doorTimed = async (who, board, ad, th) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('lock_timeout','300ms',true)", [who]);
    const r = (await door(app, board, ad, th)).rows[0];
    await app.query('ROLLBACK');
    return { outcome: r.outcome };
  } catch (e) { await app.query('ROLLBACK'); return { code: e.code }; }
};

/** A row of each person in `who` held FOR NO KEY UPDATE, as a deletion or a suspension holds it, until `run` is done. */
const holding = async (who, run) => {
  const holder = await connect();
  try {
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM accounts WHERE id = ANY($1) FOR NO KEY UPDATE', [who]);
    return await run();
  } finally { await closeAll(holder); }
};

describe('W5 where each door waits', () => {
  test('property: after every refusal that needs nobody\'s row; a stranger and a person who never contacted the ad are refused at once', async () => {
    const L = await mk('صفّه مقفول'), S = await mk('غريب'), C = await mk('لم يتواصل');
    const ad = await property(ids.owner, 'إعلان الرفض أولًا');
    const th = await contacted('property', ad, ids.owner, L);
    const strangers = await thread(S, L), uncontacted = await thread(ids.owner, C);
    await holding([L, C], async () => {
      assert.deepEqual(await doorTimed(S, 'property', ad, strangers), { outcome: 'unknown' }, 'a stranger\'s call reached the lock');
      assert.deepEqual(await doorTimed(ids.owner, 'property', ad, uncontacted), { outcome: 'unknown' }, 'a person who never contacted the ad was locked');
      assert.deepEqual(await doorTimed(ids.owner, 'property', ad, th), { code: '55P03' }, 'CONTROL: the real proposal did not wait for the held row');
    });
  });
  test('listing: first, where 0413 locked the person named; a caller who is not a party of the thread is refused at once, a party waits', async () => {
    const L = await mk('صفّه مقفول'), S = await mk('غريب'), X = await mk('ليس في المحادثة');
    const ad = await listing(ids.owner, 'سلعة الرفض أولًا');
    await contacted('listing', ad, ids.owner, L);
    const strangers = await thread(S, L);
    await holding([L], async () => {
      assert.deepEqual(await doorTimed(X, 'listing', ad, strangers), { outcome: 'unknown' }, 'a caller outside the thread reached the lock');
      assert.deepEqual(await doorTimed(S, 'listing', ad, strangers), { code: '55P03' }, 'a party of the thread did not wait at the first lock: it moved');
    });
  });
});

describe('W6 what the lock does not delay', () => {
  for (const board of ['property', 'listing']) {
    test(`${board}: while a proposal holds the person's row, a notice to them and another publisher's proposal naming them go through at once; an edit of their row waits (the CONTROL)`, async () => {
      const L = await mk('يصله إشعار');
      const ad = await BOARDS[board].make(ids.owner, 'إعلان القفل');
      const ad2 = await BOARDS[board].make(ids.owner2, 'إعلان ناشر آخر');
      const th = await contacted(board, ad, ids.owner, L);
      const th2 = await contacted(board, ad2, ids.owner2, L);
      const publisher = await connect(APP_URL), other = await connect(), second = await connect(APP_URL);
      const timed = async (sql, params) => {
        await other.query('BEGIN');
        try {
          await other.query("SELECT set_config('app.role','etl',true), set_config('lock_timeout','300ms',true)");
          await other.query(sql, params);
          return 'done';
        } catch (e) { return e.code; } finally { await other.query('ROLLBACK'); }
      };
      try {
        await asPerson(publisher, ids.owner);
        assert.equal((await door(publisher, board, ad, th)).rows[0].outcome, 'proposed');   // not committed: it holds the row
        assert.equal(await timed(`INSERT INTO notifications (account_id, type, title, body, by_system) VALUES ($1, 'moderation', 'تجربة', 'تجربة', true)`, [L]),
          'done', 'a notice to the person named waited for the proposal');
        await asPerson(second, ids.owner2);
        await second.query("SELECT set_config('lock_timeout','300ms',true)");
        const r = await settle(door(second, board, ad2, th2));
        assert.deepEqual(r.row?.outcome ?? r, 'proposed', 'another publisher\'s proposal naming the same person waited for the first');
        assert.equal(await timed('UPDATE accounts SET name = name WHERE id = $1', [L]), '55P03',
          'CONTROL: an edit of the person\'s row did not wait: the proposals hold no lock on it');
      } finally { await closeAll(publisher, other, second); }
    });
  }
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

describe('M both doors are their last migration\'s with one counted change, and the file says nothing else', () => {
  // ---- the two changes, written here apart from the generator ------------------------------------------------------------------------
  // property: one statement, right before the «is the person named live» line.
  const ANCHOR = "  IF NOT account_is_live(taker) THEN outcome := 'taker_gone'; RETURN; END IF;\n";
  const lock = () => `  -- ${NUM}: the person named's account row FOR SHARE before they are read as live. A deletion or a suspension of that account that
  -- is still open holds the row FOR NO KEY UPDATE (0412), which SHARE waits for, so the line below reads what it decided, never the
  -- row before it. Without this, a proposal made in that moment named an account that had left and stayed open (0435's window).
  -- A notice to this person (KEY SHARE) does not wait for this lock, nor does another proposal naming them (SHARE beside SHARE).
  PERFORM 1 FROM accounts WHERE id = taker FOR SHARE;
`;
  // listing: 0413's own first lock on the person named, its mode only.
  const KEYSHARE = '  PERFORM 1 FROM accounts WHERE id = taker FOR KEY SHARE;\n';
  const listingLock = () => `  -- ${NUM}: FOR SHARE, not FOR KEY SHARE. A deletion or a suspension of that account that is still open holds the row FOR NO KEY
  -- UPDATE (0412), which SHARE waits for and KEY SHARE did not, so every read below sees what it decided, never the row before it.
  -- Without this, a proposal made in that moment named an account that had left and stayed open (0435's window). The door waits
  -- here holding nothing else. A notice to this person (KEY SHARE) does not wait for this lock, nor does another proposal naming them
  -- (SHARE beside SHARE).
  PERFORM 1 FROM accounts WHERE id = taker FOR SHARE;
`;
  const DOORS = [['property_deal_propose', '0396_a_property_deal_is_proposed_and_answered.sql', ANCHOR, () => lock() + ANCHOR],
    ['listing_deal_propose', '0413_a_good_is_taken_through_a_deal_and_rated_once.sql', KEYSHARE, listingLock]];
  for (const [name, earlierFile, place, changed] of DOORS) {
    test(`${name}: the migration's body is ${earlierFile.slice(0, 4)}'s with the change; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.equal(earlier?.file, earlierFile);
      assert.equal(occurrences(earlier.body, place), 1, `the place of the change is not in ${earlierFile.slice(0, 4)}'s body exactly once`);
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], earlier.body.replace(place, changed()), `${FILE} is not ${earlierFile.slice(0, 4)}'s body plus the one change — the restatement changed something else`);
      const last = lastDefinition(name, FILES);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
      assert.equal(rows.length, 1, `exactly one ${name} is installed`);
      assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
    });
  }

  test('the file defines the two doors and nothing else, each with its comment and its grant', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), DOORS.map(([name]) => name));
    const top = sql.replace(/AS \$\$[\s\S]*?\$\$;/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'COMMENT', 'REVOKE', 'GRANT', 'CREATE OR REPLACE FUNCTION', 'COMMENT', 'REVOKE', 'GRANT']);
  });

  test('the grants are as installed: security definers of the owner, search_path = public, executable by the app and nobody else; the comments name the duty', async () => {
    for (const [name] of DOORS) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public,
                obj_description(p.oid, 'pg_proc') AS comment
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [name === 'listing_deal_propose' ? 'listing_deal_propose(uuid,uuid,numeric)' : `${name}(uuid,uuid)`]);
      // 0556 (goods PT1c-b) gave the goods door a third argument, the amount: the installed signature is read by name.
      const { comment, ...grant } = r;
      assert.deepEqual(grant, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: true, worker: false, ro: false, public: false }, name);
      assert.ok(comment.endsWith(` ${NUM}: the person named's account row is taken FOR SHARE before they are read as live, so a deletion or a suspension of that account that is still open is waited for, and a proposal never names an account that left in the same moment.`), `${name}: the comment does not name the duty`);
    }
  });
});
