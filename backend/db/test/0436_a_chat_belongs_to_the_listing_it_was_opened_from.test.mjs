// منصة مقاولون — 0436: a chat belongs to the listing it was opened from (the owner, 12 Nov 2026, first-hand: «the chat is based on
// the listing, not the user … with every listing chat you have to open a new chat»).
//
//   C1  the door files a thread under what it was opened from: one per pair and advert (a property, a listing, a sponsored ad, a
//       project), one general thread per pair; opening again, from either side, finds the same one; a project's three-argument call
//       (the hiring decisions, 0259–0261) opens the project's own.
//   C2  every malformed or foreign advert is ONE refusal, `conversation_advert`, and writes nothing.
//   C3  the table holds it on its own: NULLS NOT DISTINCT keeps the general thread one per pair; a thread carrying a project is that
//       project's; a kind is one of four and comes with its id.
//   C4  the app reads the two columns (and both views carry them) and writes neither; a stranger reads nothing; one door, the app's.
//   C5  the backfill, run from the migration's own text against threads written as they were before it (in temporary copies of
//       the two tables it reads, so nothing else in the database is in its reach).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = readdirSync(MIGRATIONS).find((f) => /^\d{4}_a_chat_belongs_to_the_listing_it_was_opened_from\.sql$/.test(f));

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665709';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;
const NOWHERE = '00000000-0000-7000-8000-000000000000';
const REFUSED = { code: '23514', constraint: 'conversation_advert' };

let db, app, city;
let n = 0;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  city = (await db.query('SELECT id, region_id FROM cities ORDER BY id LIMIT 1')).rows[0];
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  const mine = '(SELECT id FROM accounts WHERE phone LIKE $1)';
  const like = [`${PREFIX}%`];
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM advert_contacts WHERE owner_id IN ${mine} OR other_id IN ${mine}`, like);
    // A conversation holds messages, which are records (trg_messages_immutable): the threads go first, as the loader.
    await db.query(`DELETE FROM conversations WHERE party_low IN ${mine} OR party_high IN ${mine}`, like);
    await db.query(`DELETE FROM properties WHERE owner_id IN ${mine}`, like);
    await db.query(`DELETE FROM listings WHERE owner_id IN ${mine}`, like);
    await db.query(`DELETE FROM sponsored_ads WHERE publisher_id IN ${mine}`, like);
    await db.query(`DELETE FROM requests WHERE customer_id IN ${mine}`, like);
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
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint }; } };
const mk = async (name) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
const tag = () => `c433-${process.pid}-${++n}`;

/** One property ad of `owner`, approved and live, written the way the loader writes it (0396's fixture). */
async function property(owner) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'شقة للبيع في حي الملقا', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, tag(), city.id])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
/** One goods listing of `owner`, approved and live (0413's fixture). */
async function listing(owner) {
  const t = tag();
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [owner, t])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/' || $2 || '.webp')`, [id, t]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** One sponsored ad of `owner` (0120's fixture). */
const sponsored = async (owner) => (await db.query(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id) VALUES ($1, $2, 'إعلان للاختبار', $3, $4) RETURNING id`,
  [owner, tag(), city.id, city.region_id])).rows[0].id;
/** One project of `customer` (0040's fixture). */
const request = async (customer) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details) VALUES ($1, $2, 'مشروع للاختبار') RETURNING id`, [customer, tag()])).rows[0].id;

/** conversation_open as `who`, with `other` and whatever of (summary, request, kind, advert) is given. */
const open = async (who, other, ...rest) => (await asApp(who,
  `SELECT conversation_open(${['$1', ...rest.map((_, i) => `$${i + 2}`)].join(', ')}) AS id`, [other, ...rest])).rows[0].id;
const row = async (id) => (await db.query('SELECT advert_kind, advert_id, request_id, project_summary FROM conversations WHERE id = $1', [id])).rows[0];
const threadsOf = async (a, b) => Number((await db.query(
  'SELECT count(*) AS n FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [a, b])).rows[0].n);

describe('C1 the door files a thread under what it was opened from', () => {
  test('one thread per pair and advert, one general thread per pair, each found again from either side; a project\'s three-argument call opens its own', async () => {
    const o = await mk('مالك'), v = await mk('زائر');
    const P = await property(o), L = await listing(o), S = await sponsored(o), R = await request(o);
    const G = await open(v, o);
    assert.equal(await open(v, o, 'سؤال'), G, 'a second general thread for the pair');
    assert.equal(await open(o, v), G, 'the other side opened another general thread');
    const TP = await open(v, o, 'شقة', null, 'property', P);
    const TL = await open(v, o, 'أسمنت', null, 'listing', L);
    const TS = await open(v, o, 'إعلان', null, 'sponsoredAd', S);
    const TR = await open(o, v, 'مشروع', R);            // the hiring decisions call it so (0259–0261), as the project's customer
    assert.equal(new Set([G, TP, TL, TS, TR]).size, 5, 'two of the five shared a thread');
    assert.equal(await open(o, v, 'x', null, 'property', P), TP, 'the owner opened another thread about the same property');
    assert.equal(await open(v, o, 'x', null, 'listing', L), TL);
    assert.equal(await open(v, o, 'x', null, 'sponsoredAd', S), TS);
    assert.equal(await open(v, o, 'x', null, 'request', R), TR, 'the project by kind is not the project by request');
    assert.equal(await open(v, o, 'x', R, 'request', R), TR);
    assert.equal(await threadsOf(o, v), 5);
    assert.deepEqual(await row(G), { advert_kind: null, advert_id: null, request_id: null, project_summary: '' });
    assert.deepEqual(await row(TP), { advert_kind: 'property', advert_id: P, request_id: null, project_summary: 'شقة' });
    assert.deepEqual(await row(TL), { advert_kind: 'listing', advert_id: L, request_id: null, project_summary: 'أسمنت' });
    assert.deepEqual(await row(TS), { advert_kind: 'sponsoredAd', advert_id: S, request_id: null, project_summary: 'إعلان' });
    assert.deepEqual(await row(TR), { advert_kind: 'request', advert_id: R, request_id: R, project_summary: 'مشروع' });
  });

  test('another pair about the same advert has its own thread; the advert is not the thread', async () => {
    const o = await mk('مالك'), v = await mk('زائر'), w = await mk('زائر آخر');
    const P = await property(o);
    const a = await open(v, o, 'x', null, 'property', P), b = await open(w, o, 'x', null, 'property', P);
    assert.notEqual(a, b);
    assert.deepEqual([(await row(a)).advert_id, (await row(b)).advert_id], [P, P]);
  });
});

describe('C2 a malformed or foreign advert is one refusal and writes nothing', () => {
  test('a third person\'s advert, no such advert, a kind that is none of the four, half an advert, a project beside another advert', async () => {
    const o = await mk('مالك'), v = await mk('زائر'), x = await mk('غريب');
    const P = await property(o), X = await property(x), R = await request(o), R2 = await request(o);
    const cases = [
      ['a third person\'s property', ['x', null, 'property', X]],
      ['a third person\'s project', ['x', await request(x)]],
      ['a third person\'s sponsored ad', ['x', null, 'sponsoredAd', await sponsored(x)]],
      ['no such property', ['x', null, 'property', NOWHERE]],
      ['a listing named as a property', ['x', null, 'property', await listing(o)]],
      ['a kind that is none of the four', ['x', null, 'nope', P]],
      ['a kind with no id', ['x', null, 'property', null]],
      ['an id with no kind', ['x', null, null, P]],
      ['a project beside a property', ['x', R, 'property', P]],
      ['a project beside another project', ['x', R, 'request', R2]],
    ];
    for (const [label, args] of cases) {
      assert.deepEqual(await refusalOf(() => open(v, o, ...args)), REFUSED, label);
    }
    assert.equal(await threadsOf(o, v), 0, 'a refusal wrote a thread');
    assert.ok(await open(v, o, 'x', null, 'property', P), 'CONTROL: the same pair opens about the owner\'s own property');
  });

  test('the door\'s other refusals are unchanged: no caller, oneself, nobody there, a block (on creation only)', async () => {
    const o = await mk('مالك'), v = await mk('زائر');
    const P = await property(o);
    assert.deepEqual(await refusalOf(() => asApp(null, 'SELECT conversation_open($1)', [o])), { code: '42501', constraint: 'signed_in' });
    assert.deepEqual(await refusalOf(() => open(v, v, 'x', null, 'property', P)), { code: '23514', constraint: 'conversation_pair' });
    assert.deepEqual(await refusalOf(() => open(v, NOWHERE, 'x')), { code: '23503', constraint: 'conversation_other' });
    const before = await open(v, o, 'x', null, 'property', P);
    const L = await listing(o);
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o, v]);
    try {
      assert.equal(await open(v, o, 'x', null, 'property', P), before, 'a thread that stands is found through a block (0150)');
      assert.deepEqual(await refusalOf(() => open(v, o, 'x', null, 'listing', L)), { code: '42501', constraint: 'blocked' }, 'a new one is not');
    } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [o, v]); }
  });
});

describe('C3 the table holds it on its own', () => {
  test('one general thread per pair and one per advert (NULLS NOT DISTINCT); a project is its thread\'s advert; a kind is one of four and has its id', async () => {
    const o = await mk('مالك'), v = await mk('زائر');
    const P = await property(o), R = await request(o);
    const [lo, hi] = [o, v].sort();
    const ins = (cols, vals) => refusalOf(() => inEtl(
      `INSERT INTO conversations (party_low, party_high${cols}) VALUES ($1, $2${vals.map((_, i) => `, $${i + 3}`).join('')})`, [lo, hi, ...vals]));
    const DUP = { code: '23505', constraint: 'conversations_pair_advert' };
    assert.equal(await ins('', []), null, 'CONTROL: the general thread');
    assert.deepEqual(await ins('', []), DUP, 'a second general thread');
    assert.equal(await ins(', advert_kind, advert_id', ['property', P]), null, 'CONTROL: the property\'s');
    assert.deepEqual(await ins(', advert_kind, advert_id', ['property', P]), DUP, 'a second thread about the same property');
    assert.deepEqual(await ins(', request_id', [R]), { code: '23514', constraint: 'conversations_request_is_advert' }, 'a project with no advert');
    assert.deepEqual(await ins(', request_id, advert_kind, advert_id', [R, 'property', P]), { code: '23514', constraint: 'conversations_request_is_advert' });
    assert.deepEqual(await ins(', request_id, advert_kind, advert_id', [R, 'request', P]), { code: '23514', constraint: 'conversations_request_is_advert' }, 'another advert than the project');
    assert.equal(await ins(', request_id, advert_kind, advert_id', [R, 'request', R]), null, 'CONTROL: the project\'s own');
    assert.deepEqual(await ins(', advert_kind', ['property']), { code: '23514', constraint: 'conversations_advert_whole' });
    assert.deepEqual(await ins(', advert_id', [P]), { code: '23514', constraint: 'conversations_advert_whole' });
    assert.deepEqual(await ins(', advert_kind, advert_id', ['nope', P]), { code: '23514', constraint: 'conversations_advert_kind' });
    // A project deleted outright: its threads keep their advert and lose the request (0140's ON DELETE SET NULL), and stand.
    await inEtl('DELETE FROM conversations WHERE party_low = $1 AND party_high = $2', [lo, hi]);
    const t = await open(o, v, 'مشروع', R);
    await inEtl('DELETE FROM requests WHERE id = $1', [R]);
    assert.deepEqual(await row(t), { advert_kind: 'request', advert_id: R, request_id: null, project_summary: 'مشروع' });
  });
});

describe('C4 who reads and writes the two columns', () => {
  test('the app reads them through the table and both views and writes neither; a stranger reads nothing; one door, executable by the app alone', async () => {
    const o = await mk('مالك'), v = await mk('زائر'), x = await mk('غريب');
    const P = await property(o);
    const TP = await open(v, o, 'شقة', null, 'property', P);
    for (const rel of ['conversations', 'chat_threads', 'chat_threads_open']) {
      assert.deepEqual((await asApp(v, `SELECT advert_kind, advert_id FROM ${rel} WHERE id = $1`, [TP])).rows, [{ advert_kind: 'property', advert_id: P }], rel);
      assert.deepEqual((await asApp(o, `SELECT advert_kind, advert_id FROM ${rel} WHERE id = $1`, [TP])).rows, [{ advert_kind: 'property', advert_id: P }], `${rel}, the owner`);
      assert.deepEqual((await asApp(x, `SELECT advert_kind FROM ${rel} WHERE id = $1`, [TP])).rows, [], `${rel}: a stranger`);
    }
    for (const sql of ["UPDATE conversations SET advert_kind = 'listing' WHERE id = $1", 'UPDATE conversations SET advert_id = NULL WHERE id = $1']) {
      assert.equal((await refusalOf(() => asApp(v, sql, [TP])))?.code, '42501', sql);
    }
    const [lo, hi] = [o, v].sort();
    assert.equal((await refusalOf(() => asApp(v, "INSERT INTO conversations (party_low, party_high, advert_kind, advert_id) VALUES ($1, $2, 'listing', $3)", [lo, hi, P])))?.code, '42501');
    assert.deepEqual(await row(TP), { advert_kind: 'property', advert_id: P, request_id: null, project_summary: 'شقة' }, 'a refused write changed the row');
    const doors = (await db.query("SELECT p.oid::regprocedure::text AS sig FROM pg_proc p WHERE p.proname = 'conversation_open' AND p.pronamespace = 'public'::regnamespace")).rows;
    assert.deepEqual(doors.map((d) => d.sig), ['conversation_open(uuid,text,uuid,text,uuid)'], 'the three-argument door is gone: ONE signature, so no call is ambiguous');
    const can = async (role) => (await db.query("SELECT has_function_privilege($1, 'conversation_open(uuid,text,uuid,text,uuid)', 'EXECUTE') AS v", [role])).rows[0].v;
    assert.deepEqual([await can('mokawlon_app'), await can('mokawlon_worker'), await can('mokawlon_ro')], [true, false, false]);
  });
});

describe('C5 the backfill, from the migration\'s own text', () => {
  test('a thread with a project is the project\'s; a pair in touch about ONE advert is that advert\'s, either way round; every other thread stays general', async () => {
    const text = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const start = text.indexOf('-- Filed where the data says'), end = text.indexOf('-- And from now on');
    assert.ok(start > 0 && end > start, 'the backfill is not where this test reads it');
    const backfill = text.slice(start, end);
    assert.equal((backfill.match(/^UPDATE conversations/gm) ?? []).length, 2, 'CONTROL: the two statements, and nothing else, are read');
    const id = () => randomUUID();
    await db.query('BEGIN');
    try {
      // Temporary copies, first on the path: the backfill's unqualified names reach them and nothing else in the database. Written as
      // threads were before 0436, with no advert (and without the check 0436 adds after the backfill).
      await db.query('CREATE TEMP TABLE conversations (LIKE public.conversations INCLUDING DEFAULTS) ON COMMIT DROP');
      await db.query('CREATE TEMP TABLE advert_contacts (LIKE public.advert_contacts INCLUDING DEFAULTS) ON COMMIT DROP');
      await db.query('SET LOCAL search_path = pg_temp, public');
      const thread = async (a, b, req = null) => (await db.query(
        `INSERT INTO conversations (party_low, party_high, request_id) VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3) RETURNING id`,
        [a, b, req])).rows[0].id;
      const contact = (kind, ad, owner, other) => db.query(
        'INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ($1, $2, $3, $4)', [kind, ad, owner, other]);
      const o = id(), R = id(), P1 = id(), P2 = id(), L = id(), Pe = id(), Pf = id();
      const [a, b, c, d, e, f] = [id(), id(), id(), id(), id(), id()];
      const project = await thread(o, a, R); await contact('property', P1, o, a);                          // a project's, whatever else
      const one = await thread(o, b); await contact('listing', L, o, b);                                    // one advert: the listing's
      const two = await thread(o, c); await contact('property', P1, o, c); await contact('property', P2, o, c);   // two: general
      const none = await thread(o, d);                                                                       // none: general
      const theirs = await thread(o, e); await contact('property', Pe, e, o);                               // o contacted e's: e's ad
      const both = await thread(o, f); await contact('property', Pf, f, o); await contact('property', P2, o, f);  // each way once: general
      await db.query(backfill);
      const got = async (t) => (await db.query('SELECT advert_kind, advert_id, request_id FROM conversations WHERE id = $1', [t])).rows[0];
      assert.deepEqual(await got(project), { advert_kind: 'request', advert_id: R, request_id: R });
      assert.deepEqual(await got(one), { advert_kind: 'listing', advert_id: L, request_id: null });
      assert.deepEqual(await got(two), { advert_kind: null, advert_id: null, request_id: null });
      assert.deepEqual(await got(none), { advert_kind: null, advert_id: null, request_id: null });
      assert.deepEqual(await got(theirs), { advert_kind: 'property', advert_id: Pe, request_id: null });
      assert.deepEqual(await got(both), { advert_kind: null, advert_id: null, request_id: null });
      assert.equal((await db.query("SELECT relpersistence AS p FROM pg_class WHERE oid = 'conversations'::regclass")).rows[0].p, 't', 'CONTROL: the copies were the ones written');
    } finally { await db.query('ROLLBACK'); }
  });
});
