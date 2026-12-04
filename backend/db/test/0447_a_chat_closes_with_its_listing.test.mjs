// منصة مقاولون — 0447 (the owner, 13 Nov 2026; m2m3/chats-plan/PLAN.md, B1): a chat closes with its listing. The pair who agreed
// keeps writing ('agreed'); everyone else who contacted it reads only ('readOnly'); a reopen clears both. A project closes when it is
// done and closed, not at the hire; a close or a cancel by hand closes too; a pause, a takedown and a sponsored ad's chat do not.
//
// Every behaviour is written the way production writes it: as mokawlon_app with the actor set (core's own doors where core has one:
// setPropertyFlags, withdrawProperty, setAvailability, withdrawListing, completeRequest, cancelRequest, setRequestOpen,
// withdrawRequest), NOT in ETL mode, and the notices are read in the receivers' inboxes, counted. The marks land at COMMIT.
//
//   S  the shape: columns, CHECKs, grants (the app reads both, writes neither), the views (appended, security_invoker), the index,
//      the triggers (three deferred constraint triggers, born-closed, the listing twin of 0424), the functions' grants; and the
//      views are 0442's statements with one insertion, file against file.
//   P  property: a deal (agreed / readOnly, the words, the chat a tap opens since 0450), a reopen, a hand close after a reopen (the old taker is no pair),
//      a new deal; a hand close with an open proposal (one notice: the void's); pause and 'reserved' close nothing; a withdrawal; a
//      moderator's takedown and restore close nothing.
//   L  listing: the same set for a good, and listing_deals.reopened_at with 0424's assertions.
//   R  request: the hire closes nothing; completion (and the plan's recount) closes with the hire as the pair; a cancel after a hire
//      keeps that pair; set_open(false/true) and the withdrawal tell each person once; the customer's deletion tells nobody.
//   B  born closed, and race R-2 in both orders with the waiter seen queued on `properties` in pg_locks.
//   X  who is not told, each with its positive twin: the actor (app_account_id() read at COMMIT), a deleted account, a blocked pair
//      (both directions), the ETL, two adverts closed in one transaction (one notice).
//   F  the backfill: replayed from the file over this file's rows, it writes the doors' rows exactly and tells nobody; the invariant.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { setPropertyFlags, withdrawProperty } from '../../core/src/property-write.ts';
import { setAvailability, withdrawListing } from '../../core/src/listing-write.ts';
import { completeRequest, cancelRequest, setRequestOpen, withdrawRequest } from '../../core/src/request-write.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_chat_closes_with_its_listing.sql'));
const BEFORE = '0442_a_chat_says_when_the_other_party_has_left.sql';

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q447-${process.pid}-`;
let db, app, city, n = 0;
const modSession = new Map();

// ---- the words, written down here apart from the migration ------------------------------------------------------------------------
// Where a tap opens: the chat that closed or opened again, by its id (0450; until 0450 the chats page, on «مغلقة» for a close).
const AD = (kind) => (kind === 'request' ? 'المشروع' : 'الإعلان');
const CLOSED = (kind, label, chat) => ({
  type: 'system', title: kind === 'request' ? 'تم إغلاق المشروع' : 'تم إغلاق الإعلان',
  body: `${AD(kind)} «${label}» الذي تواصلت بشأنه لم يعد متاحًا، وأُغلقت المحادثة بشأنه.`,
  opens: null, target_type: 'chat', target_id: chat, actor_id: null, by_system: true,
});
const REOPENED = (kind, label, chat) => ({
  type: 'system', title: kind === 'request' ? 'أُعيد فتح المشروع' : 'أُعيد فتح الإعلان',
  body: `${AD(kind)} «${label}» الذي تواصلت بشأنه متاح من جديد، ويمكنك متابعة المحادثة.`,
  opens: null, target_type: 'chat', target_id: chat, actor_id: null, by_system: true,
});
const SYNC_TITLES = ['تم إغلاق الإعلان', 'تم إغلاق المشروع', 'أُعيد فتح الإعلان', 'أُعيد فتح المشروع'];

// ---- connections and identities ---------------------------------------------------------------------------------------------------
const connect = async (url = OWNER_URL) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role, the way withActor runs one (the marks land at its COMMIT). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** Core's own door, in one transaction of `who` as the app role. */
const viaCore = async (who, work) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const out = await work({ query: async (sql, params = []) => ({ rows: (await app.query(sql, [...params])).rows }) });
    await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asMod = async (mod, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
      [mod, modSession.get(mod)]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** The account's own deletion: the owner login with the person's settings, as 0440's test calls it (account_delete is not the app's). */
const leave = async (who) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await db.query('SELECT account_delete($1)', [who]); await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED');
    for (const sql of [
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM reports WHERE reporter_id IN (${mine}) OR reported_id IN (${mine})`,
      `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
      `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM contractor_jobs_done WHERE account_id IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM properties WHERE owner_id IN (${mine})`,
      `DELETE FROM listings WHERE owner_id IN (${mine})`,
      `DELETE FROM account_moderation WHERE account_id IN (${mine}) OR by_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
beforeEach(async () => { await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair', 'request_flip')"); });

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name, contractor = false) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const moderator = async (name) => {
  const id = await mk(name);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id, s.id, s.family_id]);
  modSession.set(id, s.id);
  return id;
};
/** A live property of `owner` (0396's way: three photos, approved, licence current). */
async function property(owner, title) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `q447-${process.pid}-${++n}`, title, city])).rows[0].id;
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
      [owner, `q447-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q447-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** An open project of `customer` (0437's way). Its details are its chats' label (0439). */
const request = async (customer, details) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [customer, `q447-${process.pid}-${++n}`, details])).rows[0].id;
const quote = async (req, contractor) => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 250000) RETURNING id`, [req, contractor])).rows[0].id;
/** `who` contacts the advert: J2 by advert's two writes, the chat about it and (a property or a good) the contact. */
const chat = async (kind, ad, owner, who) => {
  const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
  if (kind === 'property' || kind === 'listing') assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v, true);
  return id;
};
const general = async (a, b) => (await asApp(a, 'SELECT conversation_open($1, $2, NULL) AS id', [b, ''])).rows[0].id;
const mark = async (id) => (await db.query('SELECT closed_as, closed_at FROM conversations WHERE id = $1', [id])).rows[0];
const marks = async (threads) => { const out = {}; for (const [k, id] of Object.entries(threads)) out[k] = (await mark(id)).closed_as; return out; };
const NOTICE = 'type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system';
const inbox = async (who) => (await db.query(`SELECT ${NOTICE} FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
const titles = async (who) => (await inbox(who)).map((x) => x.title);
/** How many notices of the sync's four titles `who` holds. */
const synced = async (who) => (await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND title = ANY($2)', [who, SYNC_TITLES])).rows[0].n;
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
const propose = async (board, owner, ad, thread) => (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
const answer = async (board, who, deal, yes) => (await asApp(who, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [deal, yes])).rows[0].outcome;
/** A confirmed deal between `owner` and `who` on `ad`, proposed through `thread`. */
const dealt = async (board, owner, ad, thread, who) => {
  const p = await propose(board, owner, ad, thread);
  assert.equal(p.outcome, 'proposed');
  assert.equal(await answer(board, who, p.deal_id, true), 'confirmed');
  return p.deal_id;
};
const answeredAt = async (board, deal) => (await db.query(`SELECT answered_at FROM ${board}_deals WHERE id = $1`, [deal])).rows[0].answered_at;
const flags = (board, owner, ad, patch) => viaCore(owner, (tx) => (board === 'property' ? setPropertyFlags : setAvailability)(tx, ad, patch));
const report = async (reporter, owner, kind, content) => {
  const id = randomUUID();
  await asApp(reporter, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
    VALUES ($1, app_account_id(), $2, $3::report_kind, 'offensive', $4, 'محتوى مسيء')`, [id, owner, kind, content]);
  return id;
};
const iso = (t) => (t === null || t === undefined ? null : new Date(t).toISOString());

// =====================================================================================================================================
describe('S the shape', () => {
  test('the two columns, their CHECKs and comments; the app reads both and writes neither; analytics and the worker read neither', async () => {
    const cols = (await db.query(`SELECT column_name, data_type FROM information_schema.columns
      WHERE table_name = 'conversations' AND column_name IN ('closed_at', 'closed_as') ORDER BY 1`)).rows;
    assert.deepEqual(cols, [{ column_name: 'closed_as', data_type: 'text' }, { column_name: 'closed_at', data_type: 'timestamp with time zone' }]);
    const checks = (await db.query(`SELECT conname, pg_get_constraintdef(oid) AS d FROM pg_constraint
      WHERE conrelid = 'conversations'::regclass AND conname IN ('conversations_closed_as', 'conversations_closed_whole') ORDER BY 1`)).rows;
    assert.deepEqual(checks, [
      { conname: 'conversations_closed_as', d: "CHECK ((closed_as = ANY (ARRAY['agreed'::text, 'readOnly'::text])))" },
      { conname: 'conversations_closed_whole', d: 'CHECK (((closed_at IS NULL) = (closed_as IS NULL)))' },
    ]);
    for (const c of ['closed_at', 'closed_as']) {
      const comment = (await db.query(`SELECT col_description('conversations'::regclass, attnum) AS c FROM pg_attribute
        WHERE attrelid = 'conversations'::regclass AND attname = $1`, [c])).rows[0].c;
      assert.ok(comment?.startsWith('0447: '), `${c} has no comment of its own`);
      const priv = async (role, p) => (await db.query("SELECT has_column_privilege($1, 'conversations', $2, $3) AS v", [role, c, p])).rows[0].v;
      assert.deepEqual([await priv('mokawlon_app', 'SELECT'), await priv('mokawlon_app', 'UPDATE'), await priv('mokawlon_app', 'INSERT')],
        [true, false, false], `${c}: the app reads it and writes it not`);
      assert.deepEqual([await priv('mokawlon_ro', 'SELECT'), await priv('mokawlon_worker', 'SELECT')], [false, false], `${c}: nobody else reads it`);
    }
    // And by behaviour: a party cannot write the mark of their own chat, and the CHECKs refuse a mark that is half there or invented.
    const X = await mk('ناشر الشكل'), Y = await mk('مهتم الشكل');
    const ad = await property(X, 'شقة الشكل');
    const t = await chat('property', ad, X, Y);
    await assert.rejects(asApp(Y, "UPDATE conversations SET closed_as = NULL, closed_at = NULL WHERE id = $1", [t]), { code: '42501' });
    await assert.rejects(inEtl("UPDATE conversations SET closed_as = 'agreed' WHERE id = $1", [t]), { constraint: 'conversations_closed_whole' });
    await assert.rejects(inEtl("UPDATE conversations SET closed_as = 'closed', closed_at = now() WHERE id = $1", [t]), { constraint: 'conversations_closed_as' });
    // A party reads it through both views.
    for (const rel of ['chat_threads', 'chat_threads_open']) {
      assert.deepEqual((await asApp(Y, `SELECT closed_as, closed_at FROM ${rel} WHERE id = $1`, [t])).rows, [{ closed_as: null, closed_at: null }], rel);
    }
  });

  // A PEOPLE CHAT (the owner, 13 Nov 2026, ~18:38: «if a user chatted another user out of any project good or property they have to
  // have a normal chat like any normal chat»): a general chat, and a sponsored ad's (Q4, «not for now»), carry no mark, by the row.
  test('a people chat never closes: the owner role cannot mark a general chat or a sponsored ad\'s (23514), and can mark a property\'s (the control)', async () => {
    const X = await mk('ناشر الناس'), Y = await mk('صديق');
    const ad = await property(X, 'شقة الشاهد على القيد');
    const onProperty = await chat('property', ad, X, Y);
    const people = await general(Y, X);
    // A sponsored ad's chat, as conversation_open files it (the kind and the id; no foreign key, 0436): the row's shape is the subject.
    const [lo, hi] = [X, Y].sort();
    const sponsored = (await inEtl(`INSERT INTO conversations (party_low, party_high, project_summary, advert_kind, advert_id)
      VALUES ($1, $2, 'إعلان ممول', 'sponsoredAd', $3) RETURNING id`, [lo, hi, randomUUID()])).rows[0].id;
    const markAsOwner = async (id) => {
      await db.query('BEGIN');
      try { return (await db.query("UPDATE conversations SET closed_at = now(), closed_as = 'readOnly' WHERE id = $1", [id])).rowCount; }
      catch (e) { return { code: e.code, constraint: e.constraint }; }
      finally { await db.query('ROLLBACK'); }
    };
    for (const [name, id] of [['general', people], ['sponsoredAd', sponsored]]) {
      assert.deepEqual(await markAsOwner(id), { code: '23514', constraint: 'conversations_people_never_close' }, `${name}: a people chat was marked closed`);
    }
    assert.equal(await markAsOwner(onProperty), 1, 'CONTROL: the same write on a property\'s chat is taken');
    assert.deepEqual(await marks({ people, sponsored, onProperty }), { people: null, sponsored: null, onProperty: null });
  });

  test('the people-chat CHECK in the catalogue, with the owner\'s words', async () => {
    const { rows: [c] } = await db.query(`SELECT pg_get_constraintdef(oid) AS d, obj_description(oid, 'pg_constraint') AS note FROM pg_constraint
      WHERE conrelid = 'conversations'::regclass AND conname = 'conversations_people_never_close'`);
    // `advert_kind IS NOT NULL` written out: a CHECK passes on NULL, and a general chat's kind is NULL (the test above, as built
    // first from `advert_kind IN (…)` alone, took a mark on a general chat).
    assert.equal(c?.d, "CHECK (((closed_at IS NULL) OR ((advert_kind IS NOT NULL) AND (advert_kind = ANY (ARRAY['property'::text, 'listing'::text, 'request'::text])))))");
    assert.ok(c.note.startsWith('0447: ') && c.note.includes('they have to have a normal chat like any normal chat'), c.note);
  });

  test('the views end in the mark, the open view has every column of the base view, both keep security_invoker and their grants', async () => {
    const cols = async (rel) => (await db.query(
      `SELECT a.attname, format_type(a.atttypid, a.atttypmod) AS type FROM pg_attribute a
        WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`, [rel])).rows;
    const base = await cols('chat_threads');
    assert.deepEqual(base.slice(-4), [{ attname: 'gone_low', type: 'boolean' }, { attname: 'gone_high', type: 'boolean' },
      { attname: 'closed_at', type: 'timestamp with time zone' }, { attname: 'closed_as', type: 'text' }]);
    assert.deepEqual(await cols('chat_threads_open'), base);
    const opts = (await db.query("SELECT relname, reloptions FROM pg_class WHERE relname IN ('chat_threads', 'chat_threads_open') ORDER BY relname")).rows;
    assert.deepEqual(opts, [{ relname: 'chat_threads', reloptions: ['security_invoker=true'] }, { relname: 'chat_threads_open', reloptions: ['security_invoker=true'] }]);
    const privs = (await db.query(
      `SELECT r.rolname AS role, v.rel, has_table_privilege(r.rolname, v.rel, 'SELECT') AS s
         FROM (VALUES ('chat_threads'), ('chat_threads_open')) v(rel)
        CROSS JOIN (VALUES ('mokawlon_app'), ('mokawlon_ro'), ('mokawlon_worker')) r(rolname) ORDER BY 2, 1`)).rows;
    assert.deepEqual(privs.map((p) => `${p.rel} ${p.role} ${p.s}`), [
      'chat_threads mokawlon_app true', 'chat_threads mokawlon_ro true', 'chat_threads mokawlon_worker false',
      'chat_threads_open mokawlon_app true', 'chat_threads_open mokawlon_ro true', 'chat_threads_open mokawlon_worker false',
    ], 'the grants as 0442 left them');
  });

  test('each view is 0442\'s statement: the base view with ONE insertion, the open view unchanged; no later migration restates either', () => {
    const statement = (sql, head) => {
      const i = sql.indexOf(head); assert.ok(i >= 0, `${head} is not in the file`);
      assert.equal(sql.indexOf(head, i + 1), -1, `${head} is in the file twice`);
      return sql.slice(i, sql.indexOf(';\n', i) + 2);
    };
    const BASE = 'CREATE OR REPLACE VIEW chat_threads WITH', OPEN = 'CREATE OR REPLACE VIEW chat_threads_open WITH';
    const now = readFileSync(join(MIGRATIONS, FILE), 'utf8'), was = readFileSync(join(MIGRATIONS, BEFORE), 'utf8');
    const AT = '         hi.deleted_at IS NOT NULL AS gone_high\n';
    assert.equal(statement(was, BASE).split(AT).length, 2, 'the insertion point is in 0442\'s statement once');
    assert.equal(statement(now, BASE), statement(was, BASE).replace(AT, `         hi.deleted_at IS NOT NULL AS gone_high,
         -- 0447: the chat closed with its advert, and for whom it stays writable.
         c.closed_at, c.closed_as
`));
    assert.equal(statement(now, OPEN), statement(was, OPEN));
    const later = FILES.filter((f) => f > FILE).filter((f) => /VIEW\s+chat_threads(_open)?\b/.test(readFileSync(join(MIGRATIONS, f), 'utf8')));
    assert.deepEqual(later, [], 'a later migration restates a view: this test pins the wrong text');
  });

  test('the index is the sync\'s, partial, and the sync\'s read walks it', async () => {
    assert.equal((await db.query("SELECT indexdef FROM pg_indexes WHERE indexname = 'conversations_about'")).rows[0]?.indexdef,
      'CREATE INDEX conversations_about ON public.conversations USING btree (advert_kind, advert_id) WHERE (advert_id IS NOT NULL)');
    await db.query('BEGIN');
    try {
      await db.query('SET LOCAL enable_seqscan = off');
      const plan = (await db.query(`EXPLAIN (FORMAT JSON) SELECT id FROM conversations WHERE advert_kind = 'property' AND advert_id = $1`,
        [randomUUID()])).rows[0]['QUERY PLAN'];
      assert.match(JSON.stringify(plan), /"Index Name":"conversations_about"/);
    } finally { await db.query('ROLLBACK'); }
  });

  test('the triggers: three deferred constraint triggers with their WHEN, born-closed, and the twin of 0424', async () => {
    const defs = (await db.query(`SELECT t.tgname, pg_get_triggerdef(t.oid) AS d, t.tgdeferrable AS deferrable, t.tginitdeferred AS deferred
      FROM pg_trigger t WHERE t.tgname IN ('properties_chats_follow', 'listings_chats_follow', 'requests_chats_follow',
                                           'conversations_born_closed', 'listings_reopen_deals') ORDER BY 1`)).rows;
    const follow = (name, table, cond) => ({ tgname: name, deferrable: true, deferred: true,
      d: `CREATE CONSTRAINT TRIGGER ${name} AFTER UPDATE ON public.${table} DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (${cond}) EXECUTE FUNCTION trg_advert_chats_follow()` });
    assert.deepEqual(defs, [
      { tgname: 'conversations_born_closed', deferrable: false, deferred: false,
        d: "CREATE TRIGGER conversations_born_closed BEFORE INSERT ON public.conversations FOR EACH ROW WHEN ((new.advert_kind = ANY (ARRAY['property'::text, 'listing'::text, 'request'::text]))) EXECUTE FUNCTION trg_conversation_born_closed()" },
      follow('listings_chats_follow', 'listings', '((old.deal_status IS DISTINCT FROM new.deal_status) OR (old.deleted_at IS DISTINCT FROM new.deleted_at))'),
      { tgname: 'listings_reopen_deals', deferrable: false, deferred: false,
        d: "CREATE TRIGGER listings_reopen_deals AFTER UPDATE ON public.listings FOR EACH ROW WHEN (((old.deal_status = 'sold'::listing_deal_status) AND (new.deal_status IS DISTINCT FROM 'sold'::listing_deal_status))) EXECUTE FUNCTION trg_listings_reopen_deals()" },
      follow('properties_chats_follow', 'properties', '((old.deal_status IS DISTINCT FROM new.deal_status) OR (old.deleted_at IS DISTINCT FROM new.deleted_at))'),
      follow('requests_chats_follow', 'requests', '((old.status IS DISTINCT FROM new.status) OR (old.deleted_at IS DISTINCT FROM new.deleted_at))'),
    ]);
  });

  test('the functions: the owner\'s, search_path = public, executable by no other role; definers where they write or lock', async () => {
    const { rows } = await db.query(
      `SELECT p.proname, p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') OR has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE')
              OR has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') OR has_function_privilege('public', p.oid, 'EXECUTE') AS anyone,
              obj_description(p.oid, 'pg_proc') LIKE '0447: %' AS commented
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
          AND p.proname IN ('advert_closure', 'advert_chats_sync', 'trg_advert_chats_follow', 'trg_conversation_born_closed', 'trg_listings_reopen_deals')
        ORDER BY 1`);
    const f = (proname, definer, vol) => ({ proname, definer, owner: 'mokawlon_owner', config: ['search_path=public'], vol, anyone: false, commented: true });
    assert.deepEqual(rows, [f('advert_chats_sync', true, 'v'), f('advert_closure', false, 's'), f('trg_advert_chats_follow', true, 'v'),
      f('trg_conversation_born_closed', true, 'v'), f('trg_listings_reopen_deals', true, 'v')]);
    await assert.rejects(asApp(await mk('غريب'), "SELECT advert_chats_sync('property', $1, false)", [randomUUID()]), { code: '42501' });
  });

});

// =====================================================================================================================================
describe('P a property', () => {
  test('a deal: the pair who agreed keeps writing, the others read only; the general and another advert\'s chats are untouched; each other contact is told ONCE', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد'), H = await mk('هالة');
    const ad = await property(X, 'شقة في الملقا'), other = await property(X, 'شقة أخرى');
    const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z), H: await chat('property', ad, X, H) };
    const g = await general(Y, X), elsewhere = await chat('property', other, X, Y);
    const p = await propose('property', X, ad, t.Z);
    await clear([X, Y, Z, H]);
    assert.equal(await answer('property', Z, p.deal_id, true), 'confirmed');
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'agreed', H: 'readOnly' });
    assert.deepEqual(await marks({ g, elsewhere }), { g: null, elsewhere: null });
    const at = iso(await answeredAt('property', p.deal_id));
    for (const k of ['Y', 'Z', 'H']) assert.equal(iso((await mark(t[k])).closed_at), at, `${k}: closed when the deal was answered`);
    assert.deepEqual(await inbox(Y), [CLOSED('property', 'شقة في الملقا', t.Y)]);
    assert.deepEqual(await inbox(H), [CLOSED('property', 'شقة في الملقا', t.H)]);
    assert.deepEqual((await inbox(X)).map((x) => x.type), ['dealConfirmed'], 'the owner hears only their own door');
    assert.deepEqual(await inbox(Z), [], 'the person who agreed is told nothing more');
  });

  test('a reopen clears every mark and tells the contacts; closed again by hand, the old taker is no pair; a new deal names the new pair', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد'), H = await mk('هالة');
    const ad = await property(X, 'فيلا النرجس');
    const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z), H: await chat('property', ad, X, H) };
    const first = await dealt('property', X, ad, t.Z, Z);
    await clear([X, Y, Z, H]);
    assert.equal((await flags('property', X, ad, { dealStatus: 'available' })).outcome, 'saved');
    assert.deepEqual(await marks(t), { Y: null, Z: null, H: null });
    for (const k of ['Y', 'Z', 'H']) assert.equal((await mark(t[k])).closed_at, null);
    for (const [who, k] of [[Y, 'Y'], [Z, 'Z'], [H, 'H']]) assert.deepEqual(await inbox(who), [REOPENED('property', 'فيلا النرجس', t[k])]);
    assert.deepEqual(await inbox(X), [], 'the owner reopened it');
    // Closed again BY HAND: the reopened deal names nobody (0424), so Z reads only like everyone else.
    await clear([Y, Z, H]);
    assert.equal((await flags('property', X, ad, { dealStatus: 'closed' })).outcome, 'saved');
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'readOnly', H: 'readOnly' });
    for (const [who, k] of [[Y, 'Y'], [Z, 'Z'], [H, 'H']]) assert.deepEqual(await inbox(who), [CLOSED('property', 'فيلا النرجس', t[k])]);
    // Reopened and sold to H: the old deal stays confirmed and reopened, the new one is the pair.
    await flags('property', X, ad, { dealStatus: 'available' });
    await clear([X, Y, Z, H]);
    const second = await dealt('property', X, ad, t.H, H);
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'readOnly', H: 'agreed' });
    assert.deepEqual([await synced(Y), await synced(Z), await synced(H)], [1, 1, 0]);
    const states = (await db.query('SELECT id, state::text AS s, reopened_at IS NOT NULL AS r FROM property_deals WHERE property_id = $1 ORDER BY id', [ad])).rows;
    assert.deepEqual(states, [{ id: first, s: 'confirmed', r: true }, { id: second, s: 'confirmed', r: false }]);
  });

  test('a hand close with an open proposal: all read only, and the person named hears ONE notice, the void\'s, not two', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد'), H = await mk('هالة');
    const ad = await property(X, 'شقة العليا');
    const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z), H: await chat('property', ad, X, H) };
    assert.equal((await propose('property', X, ad, t.H)).outcome, 'proposed');
    await clear([X, Y, Z, H]);
    assert.equal((await flags('property', X, ad, { dealStatus: 'closed' })).outcome, 'saved');
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'readOnly', H: 'readOnly' });
    assert.deepEqual(await inbox(Y), [CLOSED('property', 'شقة العليا', t.Y)]);
    assert.deepEqual(await inbox(Z), [CLOSED('property', 'شقة العليا', t.Z)]);
    assert.deepEqual(await titles(H), ['أُلغي طلب التأكيد'], 'more causes than keys: the void and the close, one person, one notice');
    assert.deepEqual(await inbox(X), []);
  });

  test('a pause and «محجوز» close nothing and tell nobody; the same contacts are told of a close (the twin)', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد');
    const ad = await property(X, 'شقة الياسمين');
    const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z) };
    await clear([X, Y, Z]);
    assert.equal((await flags('property', X, ad, { isActive: false })).outcome, 'saved');
    assert.deepEqual(await marks(t), { Y: null, Z: null }, 'a pause closed the chats (owner, 13 Nov: «2-no»)');
    assert.equal((await flags('property', X, ad, { isActive: true, dealStatus: 'reserved' })).outcome, 'saved');
    assert.deepEqual(await marks(t), { Y: null, Z: null }, '«محجوز» closed the chats');
    assert.deepEqual([await synced(Y), await synced(Z)], [0, 0]);
    assert.equal((await flags('property', X, ad, { dealStatus: 'closed' })).outcome, 'saved');
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'readOnly' });
    assert.deepEqual([await synced(Y), await synced(Z)], [1, 1], 'CONTROL: the same filter sees a close');
  });

  test('the owner\'s withdrawal closes, from its own moment, and nothing reopens it', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف');
    const ad = await property(X, 'أرض الرمال');
    const t = await chat('property', ad, X, Y);
    await clear([Y]);
    assert.equal(await viaCore(X, (tx) => withdrawProperty(tx, ad)), 'withdrawn');
    const gone = (await db.query('SELECT deleted_at FROM properties WHERE id = $1', [ad])).rows[0].deleted_at;
    assert.deepEqual(await mark(t), { closed_as: 'readOnly', closed_at: gone });
    assert.deepEqual(await inbox(Y), [CLOSED('property', 'أرض الرمال', t)]);
    assert.equal((await flags('property', X, ad, { dealStatus: 'available' })).outcome, 'unknown', 'a withdrawn ad takes no switch');
    assert.equal((await mark(t)).closed_as, 'readOnly');
  });

  test('a moderator\'s takedown and its restore close nothing and tell the contacts nothing; the owner\'s withdrawal then does (the twin)', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), R = await mk('مبلّغ'), M = await moderator('مشرف');
    const ad = await property(X, 'شقة البلاغ');
    const t = await chat('property', ad, X, Y);
    const rep = await report(R, X, 'property', ad);
    await clear([X, Y]);
    await asMod(M, "SELECT report_resolve($1, 'resolved'::report_status, NULL, true)", [rep]);
    assert.equal((await db.query('SELECT deleted_at IS NOT NULL AS d FROM properties WHERE id = $1', [ad])).rows[0].d, true, 'CONTROL: it was taken down');
    assert.equal((await mark(t)).closed_as, null, 'a takedown read as the owner\'s withdrawal');
    assert.equal(await synced(Y), 0);
    await asMod(M, 'SELECT report_restore($1)', [rep]);
    assert.equal((await db.query('SELECT deleted_at IS NULL AS d FROM properties WHERE id = $1', [ad])).rows[0].d, true, 'CONTROL: it was put back');
    assert.equal((await mark(t)).closed_as, null);
    assert.equal(await synced(Y), 0);
    assert.equal(await viaCore(X, (tx) => withdrawProperty(tx, ad)), 'withdrawn');
    assert.equal((await mark(t)).closed_as, 'readOnly');
    assert.equal(await synced(Y), 1);
  });
});

// =====================================================================================================================================
describe('L a good', () => {
  test('sold through a deal, put back on sale, sold by hand, withdrawn; a pause and a takedown close nothing', async () => {
    const X = await mk('بائع'), Y = await mk('يوسف'), Z = await mk('زياد'), R = await mk('مبلّغ'), M = await moderator('مشرف');
    const ad = await listing(X, 'أسمنت مقاوم');
    const t = { Y: await chat('listing', ad, X, Y), Z: await chat('listing', ad, X, Z) };
    const p = await propose('listing', X, ad, t.Z);
    await clear([X, Y, Z]);
    assert.equal(await answer('listing', Z, p.deal_id, true), 'confirmed');
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'agreed' });
    assert.equal(iso((await mark(t.Y)).closed_at), iso(await answeredAt('listing', p.deal_id)));
    assert.deepEqual(await inbox(Y), [CLOSED('listing', 'أسمنت مقاوم', t.Y)]);
    assert.deepEqual(await inbox(Z), []);
    assert.deepEqual((await inbox(X)).map((x) => x.type), ['dealConfirmed']);
    // Put back on sale: the deal is reopened, every mark is cleared, both are told.
    await clear([X, Y, Z]);
    assert.equal((await flags('listing', X, ad, { dealStatus: 'available' })).outcome, 'saved');
    assert.equal((await db.query('SELECT reopened_at IS NOT NULL AS r FROM listing_deals WHERE id = $1', [p.deal_id])).rows[0].r, true);
    assert.deepEqual(await marks(t), { Y: null, Z: null });
    for (const [who, k] of [[Y, 'Y'], [Z, 'Z']]) assert.deepEqual(await inbox(who), [REOPENED('listing', 'أسمنت مقاوم', t[k])]);
    // A pause and a takedown close nothing.
    await clear([Y, Z]);
    await flags('listing', X, ad, { isActive: false });
    const rep = await report(R, X, 'good', ad);
    await asMod(M, "SELECT report_resolve($1, 'resolved'::report_status, NULL, true)", [rep]);
    assert.deepEqual(await marks(t), { Y: null, Z: null });
    await asMod(M, 'SELECT report_restore($1)', [rep]);
    await flags('listing', X, ad, { isActive: true });
    assert.deepEqual([await synced(Y), await synced(Z)], [0, 0]);
    // Sold by hand: the reopened deal names nobody.
    assert.equal((await flags('listing', X, ad, { dealStatus: 'sold' })).outcome, 'saved');
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'readOnly' });
    assert.deepEqual([await synced(Y), await synced(Z)], [1, 1]);
    // Withdrawn: still closed, nobody told again (nothing changed).
    assert.equal(await viaCore(X, (tx) => withdrawListing(tx, ad)), 'withdrawn');
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'readOnly' });
    assert.deepEqual([await synced(Y), await synced(Z)], [1, 1]);
  });

  test('a withdrawn good, never sold, closes its chats', async () => {
    const X = await mk('بائع'), Y = await mk('يوسف');
    const ad = await listing(X, 'حديد تسليح');
    const t = await chat('listing', ad, X, Y);
    await clear([Y]);
    assert.equal(await viaCore(X, (tx) => withdrawListing(tx, ad)), 'withdrawn');
    assert.equal((await mark(t)).closed_as, 'readOnly');
    assert.deepEqual(await inbox(Y), [CLOSED('listing', 'حديد تسليح', t)]);
  });

  test('listing_deals.reopened_at, 0424\'s twin: the column, its CHECK and trigger; the closer a reread names; what keeps a good sold touches no deal', async () => {
    const X = await mk('بائع'), Y = await mk('يوسف'), Z = await mk('زياد');
    const col = await db.query(`SELECT data_type FROM information_schema.columns WHERE table_name = 'listing_deals' AND column_name = 'reopened_at'`);
    assert.equal(col.rows[0]?.data_type, 'timestamp with time zone');
    const ad = await listing(X, 'بلاط بورسلان');
    const t = { Y: await chat('listing', ad, X, Y), Z: await chat('listing', ad, X, Z) };
    const first = await dealt('listing', X, ad, t.Y, Y);
    const reopened = async (deal) => (await db.query('SELECT reopened_at IS NOT NULL AS r FROM listing_deals WHERE id = $1', [deal])).rows[0].r;
    const closer = async () => (await asApp(X, `SELECT id FROM listing_deals WHERE listing_id = $1 AND state = 'confirmed' AND reopened_at IS NULL`, [ad])).rows.map((r) => r.id);
    assert.equal(await reopened(first), false);
    assert.deepEqual(await closer(), [first]);
    await assert.rejects(asApp(X, 'UPDATE listing_deals SET reopened_at = NULL WHERE id = $1', [first]), { code: '42501' });
    await assert.rejects(asApp(X, 'SELECT trg_listings_reopen_deals()'), { code: '42501' });
    // What keeps it sold touches no deal: a pause, a sold-to-sold write.
    await flags('listing', X, ad, { isActive: false });
    await flags('listing', X, ad, { dealStatus: 'sold' });
    assert.equal(await reopened(first), false);
    // «محجوز» is a reopening too; sold again to another person, the second deal is the closer.
    await flags('listing', X, ad, { isActive: true, dealStatus: 'reserved' });
    assert.equal(await reopened(first), true);
    await flags('listing', X, ad, { dealStatus: 'available' });
    const second = await dealt('listing', X, ad, t.Z, Z);
    assert.deepEqual(await closer(), [second]);
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'agreed' });
    // Only a confirmed deal is ever reopened.
    const other = await listing(X, 'رمل أبيض ناعم');
    const ot = await chat('listing', other, X, Y);
    const open = (await propose('listing', X, other, ot)).deal_id;
    await assert.rejects(inEtl('UPDATE listing_deals SET reopened_at = now() WHERE id = $1', [open]), { constraint: 'listing_deals_reopened_confirmed' });
  });
});

// =====================================================================================================================================
describe('R a project', () => {
  /** A customer's open project, with K1 who will be hired, K2 with a pending quote, K3 who only chatted; each has a chat about it. */
  const scene = async (details) => {
    const C = await mk('عميل'), K1 = await mk('مقاول أول', true), K2 = await mk('مقاول ثان', true), K3 = await mk('مقاول ثالث', true);
    const req = await request(C, details);
    const q1 = await quote(req, K1), q2 = await quote(req, K2);
    const t = { K2: await chat('request', req, C, K2), K3: await chat('request', req, C, K3) };
    return { C, K1, K2, K3, req, q1, q2, t };
  };
  const hire = async (s) => {
    await asApp(s.C, "SELECT application_decide($1, 'approved')", [s.q1]);
    s.t.K1 = (await db.query(`SELECT id FROM conversations WHERE advert_kind = 'request' AND advert_id = $1 AND $2 IN (party_low, party_high)`, [s.req, s.K1])).rows[0].id;
  };

  test('the hire closes nothing; completion closes, the hire is the pair, and the hired contractor hears only the door', async () => {
    const s = await scene('ترميم حمامات شقة');
    await clear([s.C, s.K1, s.K2, s.K3]);
    await hire(s);
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [s.req])).rows[0].s, 'inProgress', 'CONTROL: hired');
    assert.deepEqual(await marks(s.t), { K2: null, K3: null, K1: null }, 'the hire closed the project\'s chats (owner, 13 Nov: «when the project is done and closed»)');
    assert.deepEqual([await synced(s.K1), await synced(s.K2), await synced(s.K3)], [0, 0, 0]);
    await clear([s.C, s.K1, s.K2, s.K3]);
    // 0491: while the hired contractor can answer, the customer's door finishes nothing (the project closes when both agree):
    // core's refusal by name, and nothing closed. It finishes alone once they cannot — K1 suspended, who is still written
    // notices (0464 leaves out the deleted only), so what K1 hears below is still the door's alone.
    assert.deepEqual(await viaCore(s.C, (tx) => completeRequest(tx, s.req)), { outcome: 'close_by_both' });
    assert.deepEqual(await marks(s.t), { K2: null, K3: null, K1: null }, 'a refused finish closed the project\'s chats');
    await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [s.K1]);
    assert.deepEqual(await viaCore(s.C, (tx) => completeRequest(tx, s.req)), { outcome: 'completed' });
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly', K1: 'agreed' });
    const done = (await db.query('SELECT completed_at FROM requests WHERE id = $1', [s.req])).rows[0].completed_at;
    assert.equal(iso((await mark(s.t.K3)).closed_at), iso(done));
    assert.deepEqual(await titles(s.K1), ['تم إنجاز المشروع'], 'the hire hears the door, not the close');
    assert.deepEqual(await inbox(s.K2), [CLOSED('request', 'ترميم حمامات شقة', s.t.K2)]);
    assert.deepEqual(await inbox(s.K3), [CLOSED('request', 'ترميم حمامات شقة', s.t.K3)]);
    assert.deepEqual(await inbox(s.C), []);
  });

  // THE PAIR'S OWN RULE, where nothing else stands in front of it. In every door above the hire is told by the door itself (0300,
  // 0390), so «already told in this transaction» keeps the close from it too, and a taker who confirms is the actor. The bare
  // completion door, without core's notice to the hire after it, is the one path where only «into agreed tells nobody» does.
  test('the bare completion door, with no notice of its own to the hire: the hire still hears nothing of the close, the others do', async () => {
    const s = await scene('تبليط ساحة');
    await hire(s);
    await clear([s.C, s.K1, s.K2, s.K3]);
    // 0491: the bare door finishes alone only once the hired contractor cannot answer: K1 suspended. A suspended account is
    // still written notices (0464 leaves out the deleted only), so «into agreed tells nobody» is still what keeps the close
    // from K1 here.
    await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [s.K1]);
    await asApp(s.C, 'SELECT request_complete($1)', [s.req]);
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly', K1: 'agreed' });
    assert.deepEqual(await inbox(s.K1), [], 'the pair who agreed was told of the close');
    assert.deepEqual([await synced(s.K2), await synced(s.K3)], [1, 1], 'CONTROL: the others are told through the same filter');
  });

  test('the plan\'s last payment completes the project and closes its chats the same way', async () => {
    const s = await scene('بناء ملحق خارجي');
    await hire(s);
    await asApp(s.C, 'SELECT plan_open($1)', [s.req]);
    await asApp(s.C, 'SELECT plan_save_structure($1, $2::jsonb)', [s.req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }])]);
    await asApp(s.K1, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [s.req]);
    const stage = (await db.query("SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = 's1'", [s.req])).rows[0].id;
    const move = (who, next) => asApp(who, 'SELECT plan_stage_move($1, $2::stage_status, NULL)', [stage, next]);
    await move(s.K1, 'inProgress'); await move(s.K1, 'submitted'); await move(s.C, 'approved');
    await clear([s.C, s.K1, s.K2, s.K3]);
    await move(s.C, 'paid');
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [s.req])).rows[0].s, 'completed', 'CONTROL: the recount completed it');
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly', K1: 'agreed' });
    assert.deepEqual([await synced(s.K1), await synced(s.K2), await synced(s.K3)], [0, 1, 1]);
  });

  test('a cancel after a hire: the hire it ended is still the pair (the cancel arm); the others read only', async () => {
    const s = await scene('تشطيب فيلا');
    await hire(s);
    await clear([s.C, s.K1, s.K2, s.K3]);
    assert.equal((await viaCore(s.C, (tx) => cancelRequest(tx, s.req))).outcome, 'cancelled');
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly', K1: 'agreed' });
    const cancelled = (await db.query('SELECT cancelled_at FROM requests WHERE id = $1', [s.req])).rows[0].cancelled_at;
    assert.equal(iso((await mark(s.t.K1)).closed_at), iso(cancelled));
    assert.deepEqual(await titles(s.K1), ['تم إلغاء المشروع'], 'the hire hears the door, not the close');
    assert.deepEqual([await synced(s.K2), await synced(s.K3)], [1, 1]);
  });

  test('closed and reopened by hand: a pending quote hears the door ONCE each way, a chat alone hears the close and the reopen', async () => {
    const s = await scene('صيانة مكيفات');
    await clear([s.C, s.K1, s.K2, s.K3]);
    assert.deepEqual(await viaCore(s.C, (tx) => setRequestOpen(tx, s.req, false)), { outcome: 'set', status: 'closed' });
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly' });
    assert.deepEqual(await titles(s.K2), ['تم إغلاق الطلب'], 'more causes than keys: the door and the close, one notice');
    assert.deepEqual(await inbox(s.K3), [CLOSED('request', 'صيانة مكيفات', s.t.K3)]);
    assert.deepEqual(await titles(s.K1), ['تم إغلاق الطلب'], 'K1 quoted and has no chat: the door alone');
    await clear([s.C, s.K1, s.K2, s.K3]);
    assert.deepEqual(await viaCore(s.C, (tx) => setRequestOpen(tx, s.req, true)), { outcome: 'set', status: 'open' });
    assert.deepEqual(await marks(s.t), { K2: null, K3: null });
    assert.deepEqual(await titles(s.K2), ['تم إعادة فتح الطلب']);
    assert.deepEqual(await inbox(s.K3), [REOPENED('request', 'صيانة مكيفات', s.t.K3)]);
    assert.deepEqual(await inbox(s.C), []);
  });

  test('the withdrawal closes: a pending quote hears the door once, a chat alone hears the close', async () => {
    const s = await scene('دهان شقة');
    await clear([s.C, s.K1, s.K2, s.K3]);
    assert.equal(await viaCore(s.C, (tx) => withdrawRequest(tx, s.req)), 'withdrawn');
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly' });
    assert.deepEqual(await titles(s.K2), ['تم حذف الطلب']);
    assert.deepEqual(await inbox(s.K3), [CLOSED('request', 'دهان شقة', s.t.K3)]);
  });

  // 0533 (MOD-CANCEL): this test held that a moderator's takedown of an open project closed NO chat (it was a hide, not a withdrawal). A takedown of a PUBLISHED project now CANCELS it
  // (status closed + cancelled_at + the mark), and a cancelled project's chats close like any cancelled project's: read-only, a chat partner with no offer told once by the sync's own
  // notice; an offer-holder who also chatted is told once, by the cancel (the sync skips whoever was told in the same transaction); and its restore is refused. The chat trigger reads the
  // status, so the COMMIT is what writes the close (the moderator's door commits before anything is read here).
  test('0533: a moderator\'s takedown of an open project CANCELS it, so its chats close read-only and each person is told once; its restore is refused and closes and tells nothing more', async () => {
    const s = await scene('تركيب مصاعد');
    const R = await mk('مبلّغ'), M = await moderator('مشرف');
    const rep = await report(R, s.C, 'askedService', s.req);
    await clear([s.C, s.K1, s.K2, s.K3]);
    await asMod(M, "SELECT report_resolve($1, 'resolved'::report_status, NULL, true)", [rep]);
    assert.equal((await db.query('SELECT deleted_at IS NOT NULL AS d FROM requests WHERE id = $1', [s.req])).rows[0].d, true, 'CONTROL: it was taken down');
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly' }, 'a cancelled project\'s chats close');
    assert.deepEqual(await inbox(s.K3), [CLOSED('request', 'تركيب مصاعد', s.t.K3)], 'a chat partner with no offer: the close, once');
    assert.deepEqual(await titles(s.K2), ['تم إلغاء المشروع'], 'an offer-holder who chatted: the cancel\'s notice, once; the close is not a second one');
    assert.deepEqual(await titles(s.K1), ['تم إلغاء المشروع']);
    await clear([s.C, s.K1, s.K2, s.K3]);
    await assert.rejects(() => asMod(M, 'SELECT report_restore($1)', [rep]), (e) => e.constraint === 'restore_cancelled');
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly' });
    assert.deepEqual([await synced(s.K2), await synced(s.K3)], [0, 0]);
    assert.equal(await viaCore(s.C, (tx) => withdrawRequest(tx, s.req)), 'unknown', 'the customer\'s delete finds a project that is already gone');
  });

  test('the customer leaves: the open project\'s chats close and NOBODY is told by them (0442); the same filter heard a close the moment before', async () => {
    const s = await scene('عزل أسطح');
    const twin = await request(s.C, 'تمديدات كهرباء');
    const tt = await chat('request', twin, s.C, s.K3);
    await clear([s.C, s.K1, s.K2, s.K3]);
    await viaCore(s.C, (tx) => setRequestOpen(tx, twin, false));
    assert.equal((await mark(tt)).closed_as, 'readOnly');
    assert.equal(await synced(s.K3), 1, 'CONTROL: the filter below sees the sync\'s notice');
    // And a property of the customer's: a leaving publisher's ads do not close (owner_visible moves, not deal_status).
    const ad = await property(s.C, 'شقة العميل');
    const at = await chat('property', ad, s.C, s.K3);
    await clear([s.K1, s.K2, s.K3]);
    await leave(s.C);
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [s.req])).rows[0].s, 'closed', 'CONTROL: the deletion closed the project');
    assert.deepEqual(await marks(s.t), { K2: 'readOnly', K3: 'readOnly' });
    assert.equal((await mark(at)).closed_as, null, 'a leaving publisher\'s ad is not closed');
    assert.deepEqual([await synced(s.K1), await synced(s.K2), await synced(s.K3)], [0, 0, 0]);
  });
});

// =====================================================================================================================================
// Each overlap is MADE and PROVEN: the second party is seen queued on a row lock (pg_locks, not granted) before the first finishes.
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
const asPerson = async (client, who) => {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  return (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;
};
const closeAll = async (...clients) => { for (const c of clients) { await c.query('ROLLBACK').catch(() => {}); await c.end().catch(() => {}); } };
const OPEN = 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id';
const HAND_CLOSE = "UPDATE properties SET deal_status = 'closed' WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL";

describe('B born closed', () => {
  test('a chat opened about a closed advert is born read only, or agreed for the pair; it tells nobody', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد');
    const ad = await property(X, 'دوبلكس');
    // Z contacted the ad and the deal was made through the pair's general chat (a contact from before 0436): no chat about the ad.
    assert.equal((await asApp(Z, "SELECT advert_contact_note('property', $1) AS v", [ad])).rows[0].v, true);
    const deal = await dealt('property', X, ad, await general(Z, X), Z);
    await clear([X, Y, Z]);
    const tz = (await asApp(Z, OPEN, [X, '', 'property', ad])).rows[0].id;
    const ty = (await asApp(Y, OPEN, [X, '', 'property', ad])).rows[0].id;
    const at = await answeredAt('property', deal);
    assert.deepEqual(await mark(tz), { closed_as: 'agreed', closed_at: at });
    assert.deepEqual(await mark(ty), { closed_as: 'readOnly', closed_at: at });
    assert.deepEqual([await synced(X), await synced(Y), await synced(Z)], [0, 0, 0]);
    // A sponsored ad's chat and a general chat are born open, and stay so (owner, 13 Nov: «4-not for now»).
    assert.equal((await mark(await general(Y, X))).closed_as, null);
  });

  for (const first of ['insert', 'close']) {
    test(`R-2, the ${first} first: the chat opened while its ad closes ends read only, and the waiter is queued on properties`, async () => {
      const X = await mk('ناشر'), Y = await mk('يوسف');
      const ad = await property(X, 'شقة السباق');
      const opener = await connect(APP_URL), closer = await connect(APP_URL);
      let opened;
      try {
        if (first === 'insert') {
          await asPerson(opener, Y);
          opened = (await opener.query(OPEN, [X, '', 'property', ad])).rows[0].id;   // done, not committed: it holds the ad FOR SHARE
          const pid = await asPerson(closer, X);
          const closing = settle(closer.query(HAND_CLOSE, [ad]));
          assert.equal(await waitBlocked(pid), true, 'the close did not wait for the chat being opened');
          assert.deepEqual(await queuedOn(pid), ['properties']);
          await opener.query('COMMIT');
          assert.equal((await closing).ok, true);
          await closer.query('COMMIT');
        } else {
          await asPerson(closer, X);
          assert.equal((await closer.query(HAND_CLOSE, [ad])).rowCount, 1);   // done, not committed: it holds the ad's row
          const pid = await asPerson(opener, Y);
          const opening = settle(opener.query(OPEN, [X, '', 'property', ad]));
          assert.equal(await waitBlocked(pid), true, 'the chat was opened without waiting for the close');
          assert.deepEqual(await queuedOn(pid), ['properties']);
          await closer.query('COMMIT');                                        // its sync runs here, and cannot see the chat yet
          const r = await opening;
          assert.equal(r.ok, true, JSON.stringify(r));
          opened = r.row.id;
          await opener.query('COMMIT');
        }
      } finally { await closeAll(opener, closer); }
      assert.equal((await mark(opened)).closed_as, 'readOnly', 'a chat opened in that moment was left open');
    });
  }
});

// =====================================================================================================================================
describe('X who is not told, each beside a twin who is', () => {
  /** A close of `ad` by a door that names `actor`, as the owner login with that person's settings: the actor is read at COMMIT. */
  const closeAs = async (actor, ad) => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [actor]);
      await db.query("UPDATE properties SET deal_status = 'closed' WHERE id = $1", [ad]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };

  test('the actor: app_account_id() is still the transaction\'s at COMMIT, so the person who acted is not told; another actor, and they are', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد'), U = await mk('آخر');
    const ad = await property(X, 'شقة الفاعل'), ad2 = await property(X, 'شقة الشاهد');
    const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z) };
    const t2 = await chat('property', ad2, X, Y);
    await clear([Y, Z]);
    await closeAs(Y, ad);
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'readOnly' });
    assert.deepEqual([await synced(Y), await synced(Z)], [0, 1], 'the actor was told what they did, or nobody was');
    await closeAs(U, ad2);
    assert.equal((await mark(t2)).closed_as, 'readOnly');
    assert.equal(await synced(Y), 1, 'CONTROL: Y is told when somebody else acts');
  });

  test('a deleted account is not told; a live one on the same ad is', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), D = await mk('مغادر');
    const ad = await property(X, 'شقة المغادر');
    const t = { Y: await chat('property', ad, X, Y), D: await chat('property', ad, X, D) };
    await leave(D);
    await clear([Y, D]);
    await flags('property', X, ad, { dealStatus: 'closed' });
    assert.deepEqual(await marks(t), { Y: 'readOnly', D: 'readOnly' });
    assert.deepEqual([await synced(Y), await synced(D)], [1, 0]);
  });

  test('a blocked pair is not told, whoever blocked whom; a pair with no block is', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد'), H = await mk('هالة');
    const ad = await property(X, 'شقة الحظر');
    const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z), H: await chat('property', ad, X, H) };
    await asApp(Y, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [Y, X]);
    await asApp(X, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [X, Z]);
    await clear([Y, Z, H]);
    await flags('property', X, ad, { dealStatus: 'closed' });
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'readOnly', H: 'readOnly' });
    assert.deepEqual([await synced(Y), await synced(Z), await synced(H)], [0, 0, 1]);
  });

  test('in ETL mode the chats are marked and nobody is told; the same close outside it tells', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف');
    const ad = await property(X, 'شقة التحميل'), ad2 = await property(X, 'شقة الحية');
    const t = await chat('property', ad, X, Y), t2 = await chat('property', ad2, X, Y);
    await clear([Y]);
    await inEtl("UPDATE properties SET deal_status = 'closed' WHERE id = $1", [ad]);
    assert.equal((await mark(t)).closed_as, 'readOnly');
    assert.equal(await synced(Y), 0);
    await flags('property', X, ad2, { dealStatus: 'closed' });
    assert.equal((await mark(t2)).closed_as, 'readOnly');
    assert.equal(await synced(Y), 1);
  });

  test('two ads closed in ONE transaction tell a person who chatted about both ONCE (one notice per person per action)', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد');
    const a1 = await property(X, 'شقة أولى'), a2 = await property(X, 'شقة ثانية');
    const t = { Y1: await chat('property', a1, X, Y), Y2: await chat('property', a2, X, Y), Z2: await chat('property', a2, X, Z) };
    await clear([Y, Z]);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [X]);
      for (const ad of [a1, a2]) assert.equal((await app.query(HAND_CLOSE, [ad])).rowCount, 1);
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    assert.deepEqual(await marks(t), { Y1: 'readOnly', Y2: 'readOnly', Z2: 'readOnly' });
    assert.deepEqual([await synced(Y), await synced(Z)], [1, 1]);
  });
});

// =====================================================================================================================================
describe('F the backfill and the invariant, over every chat this file made', () => {
  const ours = `(party_low IN (${mine}) OR party_high IN (${mine})) AND advert_kind IN ('property', 'listing', 'request')`;

  // THE ONE MOMENT NO ROW RECORDS. A close by hand stamps nothing but the advert's updated_at, which the next move of the advert (a
  // withdrawal, an edit, its owner's account leaving) moves again; the live close read it at its own COMMIT, the backfill reads it
  // later. The plan accepted that for the rows the backfill finds (only the shared test server has any, and its data is erased when
  // the app ships). So the comparison is exact on every column, the closing moment of such a row excepted, and the rows excepted
  // are named: the good sold by hand and then withdrawn (two chats), and the project closed by hand whose customer then left.
  test('replayed from the file, the backfill writes the rows the doors wrote, on every column, and tells nobody', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const found = [...sql.matchAll(/^SELECT advert_chats_sync\([\s\S]*?;$/gm)].map((m) => m[0]);
    assert.equal(found.length, 1, 'the backfill is not one statement in the file');
    const rows = async () => (await db.query(`SELECT id, to_jsonb(c) AS r FROM conversations c WHERE ${ours} ORDER BY id`)).rows;
    const told = async () => (await db.query(`SELECT count(*)::int AS n FROM notifications WHERE account_id IN (${mine})`)).rows[0].n;
    const doors = await rows();
    const kinds = new Set(doors.map((d) => `${d.r.advert_kind}:${d.r.closed_as}`));
    for (const k of ['property:agreed', 'property:readOnly', 'property:null', 'listing:agreed', 'listing:readOnly', 'listing:null',
      'request:agreed', 'request:readOnly', 'request:null']) assert.ok(kinds.has(k), `CONTROL: no ${k} row to compare`);
    await db.query('BEGIN');
    try {
      const before = await told();
      await db.query(`UPDATE conversations SET closed_as = NULL, closed_at = NULL WHERE ${ours}`);
      await db.query(found[0]);
      const after = await rows();
      const without = (list) => list.map(({ id, r }) => ({ id, r: { ...r, closed_at: r.closed_at === null ? null : 'set' } }));
      assert.deepEqual(without(after), without(doors), 'a backfilled row is not the row the door wrote');
      const moved = [];
      for (const [i, { r }] of after.entries()) {
        if (r.closed_at === doors[i].r.closed_at) continue;
        const { rows: [a] } = await db.query(`SELECT u.updated_at, coalesce(p.title, l.title, q.details) AS label
            FROM (SELECT $1::uuid AS id) x LEFT JOIN properties p ON p.id = x.id LEFT JOIN listings l ON l.id = x.id LEFT JOIN requests q ON q.id = x.id,
                 LATERAL (SELECT coalesce(p.updated_at, l.updated_at, q.updated_at) AS updated_at) u`, [r.advert_id]);
        assert.equal(Date.parse(r.closed_at), a.updated_at.getTime(), `${a.label}: the backfill took something other than the advert's last move`);
        assert.ok(Date.parse(doors[i].r.closed_at) < Date.parse(r.closed_at), `${a.label}: the backfill dated a close before the door did`);
        moved.push(`${r.advert_kind} ${a.label}`);
      }
      assert.deepEqual(moved.sort(), ['listing أسمنت مقاوم', 'listing أسمنت مقاوم', 'request تمديدات كهرباء'],
        'the closing moment differs where it is recorded, or not where it is not');
      assert.equal(await told(), before, 'the backfill told somebody');
    } finally { await db.query('ROLLBACK'); }
  });

  test('the invariant: every chat about a property, a good or a project carries the mark its advert\'s rule gives', async () => {
    const { rows } = await db.query(
      `SELECT c.id, c.closed_as, CASE WHEN NOT a.closed THEN NULL
                                      WHEN c.party_low = a.agreed_low AND c.party_high = a.agreed_high THEN 'agreed'
                                      ELSE 'readOnly' END AS rule
         FROM conversations c CROSS JOIN LATERAL advert_closure(c.advert_kind, c.advert_id) a
        WHERE ${ours}`);
    assert.ok(rows.length >= 40, `CONTROL: only ${rows.length} chats were checked`);
    assert.deepEqual(rows.filter((r) => r.closed_as !== r.rule), []);
  });
});
