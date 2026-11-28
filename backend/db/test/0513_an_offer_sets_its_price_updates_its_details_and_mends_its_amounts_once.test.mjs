// منصة مقاولون — 0513: an offer sets its missing price and period once («حدد السعر»), updates its details within bounds («تحديث التفاصيل»), and
// mends its agreed amounts once (offrw B4a, the owner, 23 Nov 2026). Every move through the doors as the app role, signed in, in a transaction of
// its own; ETL controls; the race tests MAKE each overlap and PROVE it (the second door seen queued on the project's row in pg_locks, not granted,
// before the first commits), both orders, against a hire, a refusal and a rival's hire.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   OC        offer_changes: the table's shape, its CHECKs (each kind holds exactly the columns `changed` names), its grants, its policies, no index
//             beyond the key, and the cascade.
//   OC-RLS    the offer's two parties and a moderator read its changes; a rival contractor and a stranger read none; the app role cannot write.
//   PS        «حدد السعر»: sets everything missing in one call, once; filed_price is the price set; no round, no `negotiation` move; one `priced` row.
//   PS-REFUSE the refusals by name; a refusal writes nothing and tells nobody; a stranger is one answer.
//   PS-PERIOD the date rules, asked only of dates THIS call set (the stale start, 2.1), every milestone dated (L-8), a length-only offer (2.5).
//   PS-SUMS   the lines and the milestones the call carries must add up to the price it sets, and the old offer's sums are not asked of a period.
//   PS-AFTER-CAP  twenty details rows leave room for the priced row and the re-split (ordinal 1..22).
//   DT        «تحديث التفاصيل»: each field, by key and by place; never an amount; the message 10..500 code points, only when sent (2.8).
//   DT-MERGE  fifteen minutes, the latest step of any kind, no round or booked visit after it; a change and a change back cancel (5.5).
//   DT-CAP / DT-METER  twenty rows, four an hour, a refused save charges nothing.
//   OL        the moderators' record of every message (offer_message_log) and the VOID row a change back leaves: a moderator reads both, no party reads either, by
//             any door or a direct SELECT; sixty messages an offer; void rows count toward the twenty; the meter counts every save (the review's HIGH-1).
//   PS-STANDING  where the price stands «حدد السعر» never changes the money split: the offer's own milestones with only their dates are accepted, anything else is
//             refused by name, `stages` is in the step and «مع المراحل» in the notice (the review's HIGH-2).
//   PS-ONCE   the price is set once by its `priced` row, and the log's ordinal CHECK is out of reach through the doors (the review's MEDIUM-3).
//   DT-TRIM   the stored values are compared trimmed, as the sent ones are (the review's LOW-7).
//   RS        the one re-split of an agreed offer: by key, the agreed price, once.
//   NT        the customer's notice by value, with the offer's id; none to the actor, none in ETL mode, none to a deleted account.
//   AT        each door's step is dated after the locks.
//   LOCK      the project, then the quote: a door queued behind the project holds nothing; both orders against a hire, a refusal, a rival's hire.
//   LEG       rows as the loader writes them (no dates, cost_* lines, a message of 900 characters, an agreed offer whose milestones do not add up).
//   G         one of each function; grants; the helper is nobody's to call.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p513-${process.pid}-`;
let db, app, n = 0;
const session = {};

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who, session[who] ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const named = (code, constraint) => ({ code, constraint });

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE scope IN ('offer_details', 'quote_withdraw') AND key IN (SELECT id::text FROM applications WHERE contractor_id IN (${mine}))`,
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM moderators WHERE account_id IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const NAMES = { customer: 'سالم الحربي', contractor: 'مؤسسة البناء الحديث' };
/** A customer, a contractor, an open project, and the contractor's pending offer at `price` (0: sent with no price, «السعر بعد المعاينة»). */
async function talk(price = 0, o = {}) {
  const customer = await mk(NAMES.customer, false), contractor = await mk(NAMES.contractor);
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
  const q = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price) VALUES ($1, $2, $3, $4, $4) RETURNING id`,
    [req, contractor, o.message ?? 'عرض بسعر مناسب وتنفيذ متقن', price])).rows[0].id;
  return { customer, contractor, req, q };
}
/** Today in Riyadh plus `d` days, as the database says it (a test west of UTC reads the same day). */
const day = async (d) => (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [d])).rows[0].d;
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const label = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

const PRICE = 'SELECT quote_price_set($1, $2, $3, $4::jsonb, $5::date, $6::date, $7::jsonb) AS id';
const priceArgs = (req, o = {}) => [req, o.price ?? null, o.mode ?? null, o.lines === undefined ? null : JSON.stringify(o.lines),
  o.start ?? null, o.end ?? null, o.stages === undefined ? null : JSON.stringify(o.stages)];
const setPrice = (t, o = {}) => asApp(t.contractor, PRICE, priceArgs(t.req, o)).then((r) => r.rows[0].id);
const priceRefused = (who, t, o = {}) => refusal(() => asApp(who, PRICE, priceArgs(t.req, o)));
const DETAILS = 'SELECT quote_details_set($1, $2, $3, $4::jsonb, $5::jsonb) AS id';
const detailsArgs = (req, o = {}) => [req, o.message ?? null, o.warranty ?? null,
  o.titles === undefined ? null : JSON.stringify(o.titles), o.labels === undefined ? null : JSON.stringify(o.labels)];
const setDetails = (t, o = {}) => asApp(t.contractor, DETAILS, detailsArgs(t.req, o)).then((r) => r.rows[0].id);
const detailsRefused = (t, o = {}, who = t.contractor) => refusal(() => asApp(who, DETAILS, detailsArgs(t.req, o)));
const RESPLIT = 'SELECT quote_amounts_resplit($1, $2::jsonb, $3::jsonb) AS id';
const resplitArgs = (req, o = {}) => [req, o.stages === undefined ? null : JSON.stringify(o.stages), o.lines === undefined ? null : JSON.stringify(o.lines)];
const resplit = (t, o = {}) => asApp(t.contractor, RESPLIT, resplitArgs(t.req, o)).then((r) => r.rows[0].id);
const resplitRefused = (t, o = {}, who = t.contractor) => refusal(() => asApp(who, RESPLIT, resplitArgs(t.req, o)));

/** The steps the PARTIES read: a VOID row (a details step a change and a change back left empty) is no step to them, so every assertion below about what an offer's
 *  path shows reads without it. The owner's connection sees every row, so the filter is the reader's own, as core's `changesOf` is. */
const changesOf = async (q) => (await db.query(
  `SELECT ordinal, kind, changed, price::float AS price, starts_on::text AS starts, ends_on::text AS ends, message, warranty, before, at
     FROM offer_changes WHERE application_id = $1 AND NOT void ORDER BY ordinal`, [q])).rows;
/** Every row, void ones too, with `void`: what a moderator reads. */
const allChangesOf = async (q) => (await db.query(
  `SELECT ordinal, kind, changed, message, warranty, before, void FROM offer_changes WHERE application_id = $1 ORDER BY ordinal`, [q])).rows;
/** The moderators' record of every message written through «تحديث التفاصيل». */
const saidOf = async (q) => (await db.query('SELECT ordinal, message FROM offer_message_log WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const offerOf = async (q) => (await db.query(
  `SELECT price::float AS price, filed_price::float AS filed, price_mode AS mode, starts_on::text AS starts, ends_on::text AS ends,
          duration_days AS days, negotiation::text AS negotiation, message, warranty, status::text AS status FROM applications WHERE id = $1`, [q])).rows[0];
const rounds = async (q) => Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count);
const inbox = async (who) => (await db.query(
  'SELECT title, body, actor_id, target_type::text AS target_type, target_id, application_id, by_system FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows;
const told = async (t) => [(await inbox(t.customer)).length, (await inbox(t.contractor)).length];
const stagesOf = async (q) => (await db.query(
  'SELECT stage_key AS k, title, amount::float AS amount, duration_days AS d, note, ends_on::text AS ends FROM proposed_stages WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const linesOf = async (q) => (await db.query(
  'SELECT ordinal, label, amount::float AS amount FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const putStages = (q, rows) => inEtl(
  `INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on)
   SELECT $1, w.n::smallint, w.v->>'k', w.v->>'title', (w.v->>'amount')::numeric, (w.v->>'d')::smallint, w.v->>'note', (w.v->>'ends')::date
     FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS w(v, n)`, [q, JSON.stringify(rows)]);
const putLines = (q, rows) => inEtl(
  `INSERT INTO quote_price_lines (application_id, ordinal, label, amount)
   SELECT $1, w.n::smallint, w.v->>'label', (w.v->>'amount')::numeric FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS w(v, n)`,
  [q, JSON.stringify(rows)]);
/** What the app sends for a milestone list: key, title, amount, and an end date when it has one. */
const stage = (k, title, amount, endsOn) => ({ stageKey: k, title, amount, ...(endsOn ? { endsOn } : {}) });

const FSI = String.fromCodePoint(0x2068), PDI = String.fromCodePoint(0x2069);
const YOURS = named('23503', 'quote_is_yours'), CLOSED = named('23514', 'quote_negotiable'), OPEN = named('23514', 'project_open');
const BLOCKED = named('23514', 'offer_blocked'), PRICED = named('23514', 'already_priced'), NEEDS_PRICE = named('22023', 'set_price_required');
const NEEDS_PERIOD = named('22023', 'period_incomplete'), ROUND_OPEN = named('23514', 'round_open'), NOTHING = named('23514', 'nothing_changed');
const FULL = named('23514', 'details_full'), LIMIT = named('54000', 'details_limit'), SHORT = named('22023', 'message_short'), LONG = named('22023', 'message_long');
const UNNAMED = named('22023', 'stage_unnamed'), LINE_UNNAMED = named('22023', 'line_unnamed');
const STAGES_CHANGED = named('23514', 'stages_changed'), LINES_CHANGED = named('23514', 'lines_changed');
const NOT_AGREED = named('23514', 'not_agreed'), ONCE = named('23514', 'already_resplit'), NO_NEED = named('23514', 'nothing_to_resplit');
const MISMATCH = named('23514', 'stages_mismatch'), LINES_MISMATCH = named('23514', 'lines_mismatch'), UNPRICED = named('23514', 'stage_unpriced');
const A_MESSAGE = (i) => `رسالة محدثة رقم ${i} للعميل عن العرض`;
/** Ages every change row of an offer by an hour and clears the meter: the next save is a new row, not a merge, and is not metered out. */
const age = async (q) => {
  await db.query("UPDATE offer_changes SET at = at - interval '1 hour' WHERE application_id = $1", [q]);
  await db.query("DELETE FROM rate_limits WHERE scope = 'offer_details' AND key = $1", [q]);
};
/** An agreed offer whose milestones do not add up: loaded as the loader writes one (an accepted counter, a price the milestones did not follow). */
async function agreedMismatch(o = {}) {
  const t = await talk(180000);
  await putStages(t.q, [
    { k: 'a', title: 'الأساسات', amount: 80000, d: 20, note: 'حفر وصب', ends: null },
    { k: 'b', title: 'الهيكل', amount: 70000, d: 30, note: '', ends: null },
    { k: 'c', title: 'التشطيب', amount: 50000, d: 40, note: 'دهان', ends: null }]);     // 200000 against 180000
  await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
               VALUES ($1, 1, $2, 'customer', 'counter', 180000, 0, 'ميزانيتي'), ($1, 2, $3, 'contractor', 'accepted', 180000, 0, '')`,
    [t.q, t.customer, t.contractor]);
  await inEtl("UPDATE applications SET negotiation = 'agreed' WHERE id = $1", [t.q]);
  if (o.parts) {
    await inEtl("UPDATE applications SET price_mode = 'parts' WHERE id = $1", [t.q]);
    await putLines(t.q, [{ label: 'مواد', amount: 120000 }, { label: 'عمالة', amount: 80000 }]);   // 200000 against 180000
  }
  return t;
}
const FIX = [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 50000 }];     // 180000

describe('0513 OC the log of what a contractor did to a sent offer', () => {
  test('OC: the table has a key and nothing else indexed; each CHECK holds a kind to exactly the columns it names', async () => {
    const idx = (await db.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'offer_changes'")).rows.map((r) => r.indexname);
    assert.deepEqual(idx, ['offer_changes_pkey'], 'an index nobody queries is write amplification: the key is the foreign key\'s referencing side and the order every reader asks for');
    const t = await talk(0);
    const ins = (o) => refusal(() => db.query(
      `INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, price, starts_on, ends_on, message, warranty, before)
       VALUES ($1, $2, $3, $4::text[], now(), $5, $6, $7, $8, $9, $10::jsonb)`,
      [t.q, o.ordinal ?? 1, o.kind, o.changed, o.price ?? null, o.starts ?? null, o.ends ?? null, o.message ?? null, o.warranty ?? null,
       o.before === undefined ? null : JSON.stringify(o.before)]));
    const d = await day(10), e = await day(20);
    // A good row of each kind is accepted (the control: a refusal below is the CHECK's, not a fixture's).
    assert.equal(await ins({ kind: 'priced', changed: ['price', 'period'], price: 100, starts: d, ends: e }), null);
    assert.equal(await ins({ ordinal: 2, kind: 'details', changed: ['message'], message: 'رسالة جديدة للعميل', before: { message: 'x' } }), null);
    assert.equal(await ins({ ordinal: 3, kind: 'resplit', changed: ['stages', 'lines'], price: 100 }), null);
    const refusedBy = async (what, o, constraint) => assert.deepEqual(await ins(o), named('23514', constraint), what);
    // The kind, the ordinal, the lengths and the price.
    await refusedBy('an unknown kind', { kind: 'moved', changed: ['price'], price: 1 }, 'offer_changes_kind_check');
    await refusedBy('ordinal 24', { ordinal: 24, kind: 'resplit', changed: ['stages'], price: 1 }, 'offer_changes_ordinal_check');   // 0515: 1..23, room for a second priced step
    await refusedBy('ordinal 0', { ordinal: 0, kind: 'resplit', changed: ['stages'], price: 1 }, 'offer_changes_ordinal_check');
    await refusedBy('a price of zero', { ordinal: 4, kind: 'resplit', changed: ['stages'], price: 0 }, 'offer_changes_price_check');
    await refusedBy('a price above 100,000,000', { ordinal: 4, kind: 'resplit', changed: ['stages'], price: 100000001 }, 'offer_changes_price_check');
    await refusedBy('a message of 501 code points', { ordinal: 4, kind: 'details', changed: ['message'], message: 'ب'.repeat(501), before: {} }, 'offer_changes_message_check');
    await refusedBy('a warranty of 121', { ordinal: 4, kind: 'details', changed: ['warranty'], warranty: 'ب'.repeat(121), before: {} }, 'offer_changes_warranty_check');
    await refusedBy('a `before` past 20000 bytes', { ordinal: 4, kind: 'details', changed: ['message'], message: 'رسالة جديدة للعميل', before: { message: 'ب'.repeat(10001) } }, 'offer_changes_before_check');
    // 500 code points is the limit and passes: the unit is the code point, not a byte (an Arabic letter is two) and not a grapheme.
    assert.equal(await ins({ ordinal: 4, kind: 'details', changed: ['message'], message: '😀'.repeat(500), before: {} }), null, '500 emoji');
    // Each kind holds exactly its own columns, and `changed` names them.
    await refusedBy('priced: a change no kind names', { ordinal: 5, kind: 'priced', changed: ['message'], price: 1 }, 'offer_changes_priced');
    await refusedBy('priced: price named, no price', { ordinal: 5, kind: 'priced', changed: ['price'] }, 'offer_changes_priced');
    await refusedBy('priced: a price and no `price` in changed', { ordinal: 5, kind: 'priced', changed: ['stages'], price: 1 }, 'offer_changes_priced');
    await refusedBy('priced: period named, no dates', { ordinal: 5, kind: 'priced', changed: ['period'] }, 'offer_changes_priced');
    await refusedBy('priced: half a period', { ordinal: 5, kind: 'priced', changed: ['period'], starts: d }, 'offer_changes_priced');
    await refusedBy('priced: a message on a priced row', { ordinal: 5, kind: 'priced', changed: ['price'], price: 1, message: 'x' }, 'offer_changes_priced');
    await refusedBy('priced: an empty `changed`', { ordinal: 5, kind: 'priced', changed: [] }, 'offer_changes_priced');
    await refusedBy('priced: a duplicate-padded `changed` past four', { ordinal: 5, kind: 'priced', changed: ['price', 'price', 'price', 'price', 'price'], price: 1 }, 'offer_changes_priced');
    await refusedBy('details: a price on a details row', { ordinal: 5, kind: 'details', changed: ['message'], message: 'رسالة جديدة للعميل', price: 5, before: {} }, 'offer_changes_details');
    await refusedBy('details: message named, none given', { ordinal: 5, kind: 'details', changed: ['message'], before: {} }, 'offer_changes_details');
    await refusedBy('details: a message not named', { ordinal: 5, kind: 'details', changed: ['warranty'], warranty: '', message: 'رسالة جديدة للعميل', before: {} }, 'offer_changes_details');
    await refusedBy('details: no `before`', { ordinal: 5, kind: 'details', changed: ['stage_titles'] }, 'offer_changes_details');
    await refusedBy('details: a date on a details row', { ordinal: 5, kind: 'details', changed: ['stage_titles'], starts: d, ends: e, before: {} }, 'offer_changes_details');
    await refusedBy('details: the start date is not a detail', { ordinal: 5, kind: 'details', changed: ['starts_on'], before: {} }, 'offer_changes_details');
    await refusedBy('resplit: no price', { ordinal: 5, kind: 'resplit', changed: ['stages'] }, 'offer_changes_resplit');
    await refusedBy('resplit: a message', { ordinal: 5, kind: 'resplit', changed: ['stages'], price: 1, message: 'x' }, 'offer_changes_resplit');
    await refusedBy('resplit: a change no kind names', { ordinal: 5, kind: 'resplit', changed: ['price'], price: 1 }, 'offer_changes_resplit');
    // A NULL element in `changed` is not a member of any set: it is refused, not waved through.
    await refusedBy('a NULL element', { ordinal: 5, kind: 'resplit', changed: [null], price: 1 }, 'offer_changes_resplit');
    // The key: one row per (offer, ordinal).
    assert.deepEqual(await ins({ ordinal: 3, kind: 'resplit', changed: ['stages'], price: 1 }), named('23505', 'offer_changes_pkey'));
    // The cascade: the offer's change rows go with it (nothing hangs off a deleted offer).
    assert.ok((await changesOf(t.q)).length >= 4);
    await inEtl('DELETE FROM applications WHERE id = $1', [t.q]);
    assert.equal((await changesOf(t.q)).length, 0);
  });

  test('OC: grants, row security and its two policies', async () => {
    const c = (await db.query("SELECT relrowsecurity AS rls, relforcerowsecurity AS forced FROM pg_class WHERE oid = 'offer_changes'::regclass")).rows[0];
    assert.deepEqual(c, { rls: true, forced: false });
    const pol = (await db.query("SELECT polname, polcmd FROM pg_policy WHERE polrelid = 'offer_changes'::regclass ORDER BY 1")).rows;
    assert.deepEqual(pol.map((p) => [p.polname, p.polcmd]), [['offer_changes_moderator', 'r'], ['offer_changes_party', 'r']], 'SELECT policies only: nothing is written through the table');
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro', 'public']) {
      for (const priv of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
        assert.equal((await db.query('SELECT has_table_privilege($1, $2, $3) AS p', [role, 'offer_changes', priv])).rows[0].p, false, `${role} ${priv}`);
      }
    }
    assert.equal((await db.query("SELECT has_table_privilege('mokawlon_app', 'offer_changes', 'SELECT') AS p")).rows[0].p, true);
    for (const role of ['mokawlon_worker', 'mokawlon_ro', 'public'])
      assert.equal((await db.query('SELECT has_table_privilege($1, $2, $3) AS p', [role, 'offer_changes', 'SELECT'])).rows[0].p, false, `${role} SELECT`);
  });

  test('OC-RLS: the offer\'s two parties and a moderator read its changes; a rival contractor and a stranger read none; the app role cannot write one', async () => {
    const t = await talk(0);
    await setPrice(t, { price: 150000, start: await day(10), end: await day(40) });
    const rival = await mk('مقاول منافس'), stranger = await mk('شخص غريب', false);
    await inEtl("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض منافس', 120000)", [t.req, rival]);
    const mod = await mk('مشرف', false);
    session[mod] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [mod, session[mod]]);
    const read = async (who) => Number((await asApp(who, 'SELECT count(*) FROM offer_changes WHERE application_id = $1', [t.q])).rows[0].count);
    assert.deepEqual([await read(t.contractor), await read(t.customer), await read(mod)], [1, 1, 1], 'the contractor, the customer, a moderator');
    assert.deepEqual([await read(rival), await read(stranger)], [0, 0], 'a rival contractor on the same project, and a stranger');
    for (const sql of ["INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, price) VALUES ($1, 9, 'resplit', ARRAY['stages'], now(), 1)",
      "UPDATE offer_changes SET at = now() WHERE application_id = $1", 'DELETE FROM offer_changes WHERE application_id = $1'])
      for (const who of [t.contractor, t.customer])
        assert.equal((await refusal(() => asApp(who, sql, [t.q])))?.code, '42501', `${sql} as an offer's party`);
  });
});

describe('0513 PS «حدد السعر»', () => {
  test('PS: a priceless offer with no period takes both in one call: the price, filed_price, the dates, the length; no round, no `negotiation`; one priced row; the customer told', async () => {
    const t = await talk(0);
    const d = await day(10), e = await day(40);
    assert.equal(await setPrice(t, { price: 150000, start: d, end: e }), t.q, 'the door answers the offer\'s id');
    assert.deepEqual(await offerOf(t.q), { price: 150000, filed: 150000, mode: 'total', starts: d, ends: e, days: 31, negotiation: 'none',
      message: 'عرض بسعر مناسب وتنفيذ متقن', warranty: '', status: 'pending' });
    assert.equal(await rounds(t.q), 0, 'it is not a round');
    const ch = await changesOf(t.q);
    assert.equal(ch.length, 1);
    assert.deepEqual([ch[0].ordinal, ch[0].kind, ch[0].changed, ch[0].price, ch[0].starts, ch[0].ends, ch[0].message, ch[0].warranty, ch[0].before],
      [1, 'priced', ['price', 'period'], 150000, d, e, null, null, null]);
    assert.deepEqual((await inbox(t.customer)).map((x) => [x.title, x.body, x.actor_id, x.target_type, x.target_id, x.application_id, x.by_system]),
      [['تم تحديد سعر العرض ومدته', `تم تحديد سعر عرض ${NAMES.contractor}: 150,000 ريال، ومدة التنفيذ من ${label(d)} إلى ${label(e)}`, t.contractor, 'request', t.req, t.q, false]]);
    assert.deepEqual(await inbox(t.contractor), [], 'the actor was told of their own act');
    // Once: the second call, from this or another device, is already_priced and changes nothing.
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 200000, start: d, end: e }), PRICED);
    assert.equal((await offerOf(t.q)).price, 150000);
    assert.equal((await changesOf(t.q)).length, 1);
    assert.equal((await inbox(t.customer)).length, 1);
  });

  test('PS: the price alone (the period was sent) and the period alone (the price was sent): each sets only what was missing, and says so', async () => {
    const d = await day(5), e = await day(25);
    const a = await talk(0);
    await inEtl('UPDATE applications SET starts_on = $2, ends_on = $3 WHERE id = $1', [a.q, d, e]);
    await setPrice(a, { price: 90000.5 });
    assert.deepEqual([(await offerOf(a.q)).price, (await offerOf(a.q)).starts, (await offerOf(a.q)).days], [90000.5, d, 21], 'the period it was sent with stays');
    let ch = await changesOf(a.q);
    assert.deepEqual([ch[0].changed, ch[0].price, ch[0].starts, ch[0].ends], [['price'], 90000.5, null, null]);
    assert.deepEqual((await inbox(a.customer)).map((x) => [x.title, x.body]), [['تم تحديد سعر العرض', `تم تحديد سعر عرض ${NAMES.contractor}: 90,000.50 ريال`]]);
    const b = await talk(70000);
    await setPrice(b, { start: d, end: e });
    assert.deepEqual([(await offerOf(b.q)).price, (await offerOf(b.q)).filed, (await offerOf(b.q)).starts], [70000, 70000, d], 'the price it was sent with stands, and filed_price is still the one it was sent at');
    ch = await changesOf(b.q);
    assert.deepEqual([ch[0].changed, ch[0].price, ch[0].starts, ch[0].ends], [['period'], null, d, e]);
    assert.deepEqual((await inbox(b.customer)).map((x) => [x.title, x.body]), [['تم تحديد مدة العرض', `تم تحديد مدة تنفيذ عرض ${NAMES.contractor}: من ${label(d)} إلى ${label(e)}`]]);
  });

  test('PS-REFUSE: a missing dimension is named, a value that exists is never changed, a stranger is one answer; a refusal writes nothing and tells nobody', async () => {
    const t = await talk(0);
    const d = await day(10), e = await day(40);
    const before_ = JSON.stringify([await offerOf(t.q), await changesOf(t.q), await told(t)]);
    // Everything missing is set in this call: the price missing, the period missing or half, a price of nothing.
    assert.deepEqual(await priceRefused(t.contractor, t, { start: d, end: e }), NEEDS_PRICE, 'no price');
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 0, start: d, end: e }), NEEDS_PRICE, 'a price of zero');
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000 }), NEEDS_PERIOD, 'no dates');
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: d }), NEEDS_PERIOD, 'half a period');
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, end: e }), NEEDS_PERIOD, 'half a period, the other half');
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: e, end: d }), named('23514', 'applications_period_order'), 'the end before the start');
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: d, end: await day(10 + 3650) }), named('23514', 'applications_period_length'), 'ten years');
    assert.equal(JSON.stringify([await offerOf(t.q), await changesOf(t.q), await told(t)]), before_, 'a refusal wrote or told something');
    // A stranger to the offer is the one answer, whoever they are, and holds no lock on the project to find out.
    const rival = await mk('مقاول منافس'), stranger = await mk('شخص غريب', false);
    for (const who of [t.customer, rival, stranger]) assert.deepEqual(await priceRefused(who, t, { price: 100000, start: d, end: e }), YOURS);
    assert.deepEqual(await refusal(() => asApp(t.contractor, PRICE, priceArgs('00000000-0000-0000-0000-000000000000', { price: 1, start: d, end: e }))), YOURS, 'no such project: the same answer');
    assert.deepEqual(await refusal(() => asApp(t.contractor, PRICE, priceArgs(null, { price: 1, start: d, end: e }))), YOURS);
    // A value that exists is never changed here, even for the same number.
    await setPrice(t, { price: 100000, start: d, end: e });
    for (const o of [{ price: 100000, start: d, end: e }, { price: 90000 }, { start: d, end: e }, { mode: 'parts' }, { lines: [{ label: 'مواد', amount: 1 }] }, {}])
      assert.deepEqual(await priceRefused(t.contractor, t, o), PRICED, JSON.stringify(o));
    // An offer with only its period given refuses the price-side arguments no more than the period's.
    const u = await talk(80000);
    assert.deepEqual(await priceRefused(u.contractor, u, { price: 90000, start: d, end: e }), PRICED, 'the price exists: it is never changed');
    assert.deepEqual(await priceRefused(u.contractor, u, { start: d }), NEEDS_PERIOD);
    assert.equal((await offerOf(u.q)).price, 80000);
  });

  test('PS-REFUSE: closed offers, a closed or hidden project, a block: each by name, nothing written or told', async () => {
    const d = await day(10), e = await day(40);
    for (const [status, extra] of [['rejected', ", decided_at = now()"], ['withdrawn', ", withdrawn_at = now()"], ['approved', ", decided_at = now()"]]) {
      const t = await talk(0);
      await inEtl(`UPDATE applications SET status = '${status}'${extra} WHERE id = $1`, [t.q]);
      assert.deepEqual(await priceRefused(t.contractor, t, { price: 1000, start: d, end: e }), CLOSED, status);
      assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(1) }), CLOSED, `${status}, details`);
      assert.deepEqual(await resplitRefused(t, { stages: FIX }), CLOSED, `${status}, resplit`);
    }
    for (const [what, sql] of [['closed', "UPDATE requests SET status = 'closed' WHERE id = $1"], ['deleted', 'UPDATE requests SET deleted_at = now() WHERE id = $1'],
                               ['its customer hidden', 'UPDATE requests SET owner_visible = false WHERE id = $1']]) {
      const t = await talk(0);
      await inEtl(sql, [t.req]);
      assert.deepEqual(await priceRefused(t.contractor, t, { price: 1000, start: d, end: e }), OPEN, what);
      assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(1) }), OPEN, `${what}, details`);
      assert.equal((await changesOf(t.q)).length, 0);
      assert.deepEqual(await told(t), [0, 0]);
    }
    for (const blocker of ['customer', 'contractor']) {
      const t = await talk(0);
      const other = blocker === 'customer' ? 'contractor' : 'customer';
      // 0528: a block through the app now ENDS the offer, and the door then answers the closed offer (`quote_negotiable`, said by its state); `blocked` is what a pair the LOADER blocked answers (a zombie: history
      // keeps its state, 0261), which is the pair this test keeps. The closed offer's own answers are tested in 0528's file and api/test/offer-block-bl1.db.test.ts.
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t[blocker], t[other]]);
      const told0 = await told(t);                                    // a loaded block tells nobody
      assert.deepEqual(await priceRefused(t.contractor, t, { price: 1000, start: d, end: e }), BLOCKED, `${blocker} blocked`);
      assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(1) }), BLOCKED, `${blocker} blocked, details`);
      assert.equal((await changesOf(t.q)).length, 0);
      assert.deepEqual(await told(t), told0, 'a refused door told somebody');
    }
  });

  test('PS-REFUSE: a counter waiting on a priceless offer holds the price (round_open); a waiting counter on a priced one holds the milestones\' amounts', async () => {
    const d = await day(10), e = await day(40);
    const t = await talk(0);
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 120000, 0, 'ميزانيتي')`, [t.q, t.customer]);
    await inEtl("UPDATE applications SET negotiation = 'countered' WHERE id = $1", [t.q]);
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 150000, start: d, end: e }), ROUND_OPEN);
    assert.equal((await offerOf(t.q)).price, 0);
    // Once the contractor has declined it, nothing waits and the price may be set.
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 2, $2, 'contractor', 'declined', 0, 0, '')`, [t.q, t.contractor]);
    await inEtl("UPDATE applications SET negotiation = 'declined' WHERE id = $1", [t.q]);
    await setPrice(t, { price: 150000, start: d, end: e });
    assert.equal((await offerOf(t.q)).price, 150000);
    // A priced offer with a waiting counter: its period may be set, with the milestone amounts it has; other amounts are the talk's.
    const u = await talk(200000);
    await putStages(u.q, [{ k: 'a', title: 'الأساسات', amount: 120000, d: 20, note: '', ends: null }, { k: 'b', title: 'التشطيب', amount: 80000, d: 30, note: '', ends: null }]);
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 180000, 0, 'ميزانيتي')`, [u.q, u.customer]);
    await inEtl("UPDATE applications SET negotiation = 'countered' WHERE id = $1", [u.q]);
    const m = await day(20);
    assert.deepEqual(await priceRefused(u.contractor, u, { start: d, end: e, stages: [stage('a', 'الأساسات', 110000, m), stage('b', 'التشطيب', 90000, e)] }), ROUND_OPEN, 'amounts moved around a waiting counter');
    assert.deepEqual((await stagesOf(u.q)).map((s) => s.amount), [120000, 80000]);
    await setPrice(u, { start: d, end: e, stages: [stage('a', 'الأساسات', 120000, m), stage('b', 'التشطيب', 80000, e)] });
    assert.deepEqual((await stagesOf(u.q)).map((s) => [s.amount, s.ends]), [[120000, m], [80000, e]]);
    assert.equal((await offerOf(u.q)).negotiation, 'countered', 'the talk is not touched');
  });
});

describe('0513 PS-PERIOD the dates', () => {
  test('PS-STALE-START (2.1): a start that has passed and that this call did not set never refuses the price; the dates a call sets must not be past or a year ahead', async () => {
    const t = await talk(0);
    const past = await day(-3), e = await day(20);
    await inEtl('UPDATE applications SET starts_on = $2, ends_on = $3 WHERE id = $1', [t.q, past, e]);     // the period it was sent with, whose start has since passed
    await setPrice(t, { price: 100000 });
    assert.equal((await offerOf(t.q)).price, 100000, 'the price is refused for a start the contractor did not touch');
    assert.equal((await offerOf(t.q)).starts, past);
    // The dates this call SETS are asked.
    const u = await talk(0);
    assert.deepEqual(await priceRefused(u.contractor, u, { price: 100000, start: past, end: e }), named('23514', 'start_in_past'));
    assert.deepEqual(await priceRefused(u.contractor, u, { price: 100000, start: await day(400), end: await day(420) }), named('23514', 'start_too_far'));
    assert.equal(await setPrice(u, { price: 100000, start: await day(0), end: e }), u.q, 'today is not past (Riyadh\'s day)');
    assert.equal((await offerOf(u.q)).starts, await day(0));
  });

  test('PS-PERIOD-UNDATED (L-8): a period set on an offer with milestones needs every milestone dated in the call', async () => {
    const t = await talk(0);
    const d = await day(10), m = await day(25), e = await day(40);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 0, d: 20, note: '', ends: null }, { k: 'b', title: 'التشطيب', amount: 0, d: 30, note: '', ends: null }]);
    const before_ = JSON.stringify([await offerOf(t.q), await stagesOf(t.q)]);
    // No milestones sent: the stored ones are undated.
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: d, end: e }), named('23514', 'stages_undated'));
    // Sent with one undated.
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: d, end: e, stages: [stage('a', 'الأساسات', 60000, m), stage('b', 'التشطيب', 40000)] }), named('23514', 'stages_undated'));
    // Sent dated, but outside the period; with amounts that do not add up to the price; unpriced.
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: d, end: e, stages: [stage('a', 'الأساسات', 60000, await day(9)), stage('b', 'التشطيب', 40000, e)] }), named('23514', 'stage_outside_period'));
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: d, end: e, stages: [stage('a', 'الأساسات', 60000, m), stage('b', 'التشطيب', 30000, e)] }), MISMATCH);
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: d, end: e, stages: [stage('a', 'الأساسات', 100000, m), stage('b', 'التشطيب', 0, e)] }), named('23514', 'stage_unpriced'));
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, start: d, end: e, stages: [stage('a', 'الأساسات', 50000, e), stage('b', 'التشطيب', 50000, e)] }), named('23514', 'stage_same_end'));
    assert.equal(JSON.stringify([await offerOf(t.q), await stagesOf(t.q)]), before_, 'a refused call left a change in the offer or its milestones');
    assert.equal(await setPrice(t, { price: 100000, start: d, end: e, stages: [stage('a', 'الأساسات', 60000, m), stage('b', 'التشطيب', 40000, e)] }), t.q);
    assert.deepEqual((await stagesOf(t.q)).map((s) => [s.k, s.amount, s.ends]), [['a', 60000, m], ['b', 40000, e]]);
    assert.deepEqual((await changesOf(t.q))[0].changed, ['price', 'period', 'stages']);
    // A duplicated key and thirteen milestones are the milestones' door's names.
    const u = await talk(0);
    assert.deepEqual(await priceRefused(u.contractor, u, { price: 100, start: d, end: e, stages: [stage('a', 'x', 50, m), stage('a', 'y', 50, e)] }), named('22023', 'duplicate_stage'));
  });

  test('PS-DURATION (2.5): a length-only offer (days, no dates) is given dates, and the length follows them; it is not «period blank» for the offer\'s own page, but it is for this door', async () => {
    const t = await talk(120000);
    await inEtl('UPDATE applications SET duration_days = 45 WHERE id = $1', [t.q]);
    const d = await day(10), m = await day(30), e = await day(54);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 70000, d: 20, note: '', ends: null }, { k: 'b', title: 'التشطيب', amount: 50000, d: 25, note: '', ends: null }]);
    assert.deepEqual(await priceRefused(t.contractor, t, { start: d, end: e }), named('23514', 'stages_undated'), 'the milestones of its days are dated in the call');
    await setPrice(t, { start: d, end: e, stages: [stage('a', 'الأساسات', 70000, m), stage('b', 'التشطيب', 50000, e)] });
    assert.deepEqual([(await offerOf(t.q)).starts, (await offerOf(t.q)).ends, (await offerOf(t.q)).days, (await offerOf(t.q)).price], [d, e, 45, 120000]);
    assert.deepEqual((await changesOf(t.q))[0].changed, ['period', 'stages']);
    // The milestones' days follow their dates (0303's door).
    assert.deepEqual((await stagesOf(t.q)).map((s) => s.d), [21, 24]);
  });
});

describe('0513 PS-SUMS the lists a call carries add up to the price it sets', () => {
  test('PS-SUMS: parts — the lines are the price, refused by name when they are not; a total may carry explaining lines that do not add up', async () => {
    const d = await day(10), e = await day(40);
    const t = await talk(0);
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, mode: 'parts', start: d, end: e }), named('23514', 'lines_required'));
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, mode: 'parts', start: d, end: e, lines: [{ label: 'مواد', amount: 60000 }, { label: 'عمالة', amount: 30000 }] }), LINES_MISMATCH);
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, mode: 'parts', start: d, end: e, lines: [{ label: '  ', amount: 100000 }] }), LINE_UNNAMED);
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 100000, mode: 'parts', start: d, end: e, lines: [{ label: 'مواد', amount: 0.001 }, { label: 'عمالة', amount: 100000 }] }), named('22023', 'line_amount'));
    assert.deepEqual(await linesOf(t.q), [], 'a refused call left lines');
    await setPrice(t, { price: 100000, mode: 'parts', start: d, end: e, lines: [{ label: 'مواد', amount: 60000 }, { label: 'عمالة', amount: 40000 }] });
    assert.deepEqual((await offerOf(t.q)).mode, 'parts');
    assert.deepEqual((await linesOf(t.q)).map((l) => [l.label, l.amount]), [['مواد', 60000], ['عمالة', 40000]]);
    assert.deepEqual((await changesOf(t.q))[0].changed, ['price', 'period', 'lines']);
    // A total with lines that explain it: the lines are not held to the sum.
    const u = await talk(0);
    await setPrice(u, { price: 100000, mode: 'total', start: d, end: e, lines: [{ label: 'مواد', amount: 30000 }] });
    assert.deepEqual([(await offerOf(u.q)).mode, (await linesOf(u.q)).length], ['total', 1]);
  });

  test('PS-SUMS: a period set on a priced offer is not refused for sums the contractor cannot mend in that call (a legacy parts offer whose lines never added up)', async () => {
    const d = await day(10), e = await day(40);
    const t = await talk(180000);
    await inEtl("UPDATE applications SET price_mode = 'parts' WHERE id = $1", [t.q]);
    await putLines(t.q, [{ label: 'مواد', amount: 120000 }, { label: 'عمالة', amount: 80000 }]);    // 200000 against a price of 180000: the price talk moved it
    await setPrice(t, { start: d, end: e });
    assert.deepEqual([(await offerOf(t.q)).starts, (await offerOf(t.q)).price], [d, 180000]);
    assert.deepEqual((await linesOf(t.q)).map((l) => l.amount), [120000, 80000], 'its lines are not rewritten');
  });
});

describe('0513 PS-AFTER-CAP twenty details rows leave room', () => {
  test('PS-AFTER-CAP: after twenty details rows «حدد السعر» is ordinal 21 and the re-split ordinal 22; the cap counts details rows only', async () => {
    const t = await talk(0);
    for (let i = 1; i <= 20; i++) { await age(t.q); await setDetails(t, { message: A_MESSAGE(i) }); }
    assert.equal((await changesOf(t.q)).length, 20);
    await age(t.q);
    assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(21) }), FULL, 'the 21st details row');
    const d = await day(10), e = await day(40);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 0, d: 20, note: '', ends: null }, { k: 'b', title: 'التشطيب', amount: 0, d: 30, note: '', ends: null }]);
    await setPrice(t, { price: 100000, start: d, end: e, stages: [stage('a', 'الأساسات', 60000, await day(25)), stage('b', 'التشطيب', 40000, e)] });
    assert.deepEqual((await changesOf(t.q)).map((c) => c.ordinal).slice(-2), [20, 21]);
    // Now agreed, with milestones that do not add up: the 22nd.
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 90000, 0, 'ميزانيتي'), ($1, 2, $3, 'contractor', 'accepted', 90000, 0, '')`, [t.q, t.customer, t.contractor]);
    await inEtl("UPDATE applications SET negotiation = 'agreed', price = 90000 WHERE id = $1", [t.q]);
    await resplit(t, { stages: [{ stageKey: 'a', amount: 50000 }, { stageKey: 'b', amount: 40000 }] });
    const ch = await changesOf(t.q);
    assert.deepEqual([ch.length, ch.at(-1).ordinal, ch.at(-1).kind], [22, 22, 'resplit']);
  });
});

describe('0513 DT-CAP-ONLY-DETAILS the cap is twenty DETAILS rows', () => {
  test('DT-CAP: nineteen details rows, «حدد السعر», the re-split: the twentieth details row is still taken, the twenty-first is details_full (the cap counts details rows, not every step)', async () => {
    const t = await talk(0);
    for (let i = 1; i <= 19; i++) { await age(t.q); await setDetails(t, { message: A_MESSAGE(i) }); }
    await setPrice(t, { price: 100000, start: await day(10), end: await day(40) });
    assert.equal((await changesOf(t.q)).length, 20, 'nineteen details rows and the priced row: twenty steps');
    await age(t.q);
    await setDetails(t, { message: A_MESSAGE(20) });                       // the twentieth DETAILS row, the twenty-first step
    assert.deepEqual([(await changesOf(t.q)).length, (await changesOf(t.q)).filter((c) => c.kind === 'details').length], [21, 20]);
    await age(t.q);
    assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(21) }), FULL, 'the twenty-first details row');
  });
});

describe('0513 DT «تحديث التفاصيل»', () => {
  test('DT: the message, the warranty, the milestones\' and the parts\' names — each by key or by place, never an amount or a date; the row says what changed and what it was', async () => {
    const t = await talk(150000, { message: 'عرض بسعر مناسب وتنفيذ متقن' });
    const d = await day(10), e = await day(40);
    await inEtl('UPDATE applications SET starts_on = $2, ends_on = $3, warranty = $4 WHERE id = $1', [t.q, d, e, 'ضمان سنة']);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 90000, d: 15, note: 'حفر', ends: await day(25) }, { k: 'b', title: 'الهيكل', amount: 60000, d: 15, note: '', ends: e }]);
    await putLines(t.q, [{ label: 'مواد', amount: 100000 }, { label: 'عمالة', amount: 50000 }]);
    const all = { message: '  عرض محدث بتفاصيل أوضح للعميل  ', warranty: 'ضمان سنتين', titles: [{ stageKey: 'a', title: 'أعمال الأساسات' }, { stageKey: 'b', title: 'الهيكل الإنشائي' }],
                  labels: [{ ordinal: 1, label: 'مواد البناء' }, { ordinal: 2, label: 'عمالة التنفيذ' }] };
    assert.equal(await setDetails(t, all), t.q);
    assert.deepEqual([(await offerOf(t.q)).message, (await offerOf(t.q)).warranty], ['عرض محدث بتفاصيل أوضح للعميل', 'ضمان سنتين'], 'the message is stored trimmed');
    assert.deepEqual((await stagesOf(t.q)).map((s) => [s.k, s.title, s.amount, s.d, s.note, s.ends]),
      [['a', 'أعمال الأساسات', 90000, 15, 'حفر', await day(25)], ['b', 'الهيكل الإنشائي', 60000, 15, '', e]], 'only the names moved');
    assert.deepEqual((await linesOf(t.q)).map((l) => [l.label, l.amount]), [['مواد البناء', 100000], ['عمالة التنفيذ', 50000]]);
    assert.deepEqual([(await offerOf(t.q)).price, (await offerOf(t.q)).starts, (await offerOf(t.q)).ends, (await offerOf(t.q)).negotiation], [150000, d, e, 'none']);
    const ch = await changesOf(t.q);
    assert.equal(ch.length, 1);
    assert.deepEqual([ch[0].kind, ch[0].changed, ch[0].message, ch[0].warranty, ch[0].price, ch[0].starts], ['details', ['message', 'warranty', 'stage_titles', 'line_labels'], 'عرض محدث بتفاصيل أوضح للعميل', 'ضمان سنتين', null, null]);
    assert.deepEqual(ch[0].before, { message: 'عرض بسعر مناسب وتنفيذ متقن', warranty: 'ضمان سنة',
      stage_titles: { a: 'الأساسات', b: 'الهيكل' }, line_labels: ['مواد', 'عمالة'] }, 'the values before the row\'s first save (a moderator reads every message the offer carried)');
    assert.equal(await rounds(t.q), 0);
  });

  test('DT: the notice names what THIS save changed, once per save; none to the actor', async () => {
    const t = await talk(150000);
    await inEtl("UPDATE applications SET warranty = 'ضمان سنة' WHERE id = $1", [t.q]);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 150000, d: 15, note: '', ends: null }]);
    await putLines(t.q, [{ label: 'مواد', amount: 150000 }]);
    const body = async () => (await inbox(t.customer)).at(-1);
    await setDetails(t, { message: A_MESSAGE(1) });
    assert.deepEqual([(await body()).title, (await body()).body], ['تم تحديث تفاصيل العرض', `تم تحديث رسالة عرض ${NAMES.contractor}`]);
    assert.deepEqual([(await body()).application_id, (await body()).actor_id, (await body()).target_id], [t.q, t.contractor, t.req]);
    await setDetails(t, { warranty: 'ضمان سنتين' });
    assert.equal((await body()).body, `تم تحديث ضمان عرض ${NAMES.contractor}`);
    await setDetails(t, { warranty: '' });
    assert.equal((await body()).body, `تم حذف الضمان من عرض ${NAMES.contractor}`, 'a warranty cleared');
    await setDetails(t, { titles: [{ stageKey: 'a', title: 'أعمال الأساسات' }] });
    assert.equal((await body()).body, `تم تحديث أسماء المراحل في عرض ${NAMES.contractor}`);
    await age(t.q);
    await setDetails(t, { labels: [{ ordinal: 1, label: 'مواد البناء' }] });
    assert.equal((await body()).body, `تم تحديث أسماء البنود في عرض ${NAMES.contractor}`);
    await age(t.q);
    await setDetails(t, { message: A_MESSAGE(2), warranty: 'ضمان ثلاث سنوات' });
    assert.equal((await body()).body, `تم تحديث تفاصيل عرض ${NAMES.contractor}: الرسالة والضمان`);
    await age(t.q);
    await setDetails(t, { message: A_MESSAGE(3), warranty: 'ضمان خمس سنوات', titles: [{ stageKey: 'a', title: 'الأساسات' }] });
    assert.equal((await body()).body, `تم تحديث تفاصيل عرض ${NAMES.contractor}: الرسالة والضمان وأسماء المراحل`);
    assert.equal((await inbox(t.customer)).length, 7, 'every save told the customer, once');
    assert.deepEqual(await inbox(t.contractor), []);
  });

  test('DT-MSG-LEGACY (2.8): the message is checked only when sent, in code points; a legacy 900-character message does not refuse a save of the warranty', async () => {
    const t = await talk(150000);
    await inEtl('UPDATE applications SET message = $2 WHERE id = $1', [t.q, 'ب'.repeat(900)]);
    await setDetails(t, { warranty: 'ضمان سنة' });
    assert.equal((await offerOf(t.q)).message.length, 900, 'the legacy message is untouched');
    assert.deepEqual(await detailsRefused(t, { message: 'قصيرة' }), SHORT);
    assert.deepEqual(await detailsRefused(t, { message: '         ' }), SHORT, 'blank by the client\'s trim');
    assert.deepEqual(await detailsRefused(t, { message: 'ب'.repeat(501) }), LONG);
    assert.deepEqual(await detailsRefused(t, { message: '😀'.repeat(501) }), LONG, '501 emoji');
    assert.deepEqual(await detailsRefused(t, { message: 'ب'.repeat(9) }), SHORT);
    // The limits themselves pass: ten, and five hundred (two bytes a letter, four an emoji).
    await age(t.q);
    await setDetails(t, { message: 'ب'.repeat(10) });
    await age(t.q);
    await setDetails(t, { message: '😀'.repeat(500) });
    assert.equal([...(await offerOf(t.q)).message].length, 500);
    assert.deepEqual(await detailsRefused(t, { warranty: 'ب'.repeat(121) }), named('23514', 'applications_warranty_length'));
    assert.equal((await changesOf(t.q)).every((c) => c.message === null || [...c.message].length <= 500), true);
  });

  test('DT-KEYS: the names are the offer\'s whole key set, each named; an offer with no line rows (cost_*) ignores line labels; nothing changed is refused', async () => {
    const t = await talk(150000);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 90000, d: 15, note: '', ends: null }, { k: 'b', title: 'الهيكل', amount: 60000, d: 15, note: '', ends: null }]);
    await putLines(t.q, [{ label: 'مواد', amount: 100000 }, { label: 'عمالة', amount: 50000 }]);
    const before_ = JSON.stringify([await stagesOf(t.q), await linesOf(t.q), await changesOf(t.q)]);
    assert.deepEqual(await detailsRefused(t, { titles: [{ stageKey: 'a', title: 'س' }] }), STAGES_CHANGED, 'a key missing');
    assert.deepEqual(await detailsRefused(t, { titles: [{ stageKey: 'a', title: 'س' }, { stageKey: 'z', title: 'ص' }] }), STAGES_CHANGED, 'a key that is not the offer\'s');
    assert.deepEqual(await detailsRefused(t, { titles: [{ stageKey: 'a', title: 'س' }, { stageKey: 'a', title: 'ص' }] }), STAGES_CHANGED, 'a key twice');
    assert.deepEqual(await detailsRefused(t, { titles: [{ stageKey: 'a', title: '   ' }, { stageKey: 'b', title: 'ص' }] }), UNNAMED);
    assert.deepEqual(await detailsRefused(t, { labels: [{ ordinal: 1, label: 'x' }] }), LINES_CHANGED);
    assert.deepEqual(await detailsRefused(t, { labels: [{ ordinal: 1, label: 'x' }, { ordinal: 3, label: 'y' }] }), LINES_CHANGED);
    assert.deepEqual(await detailsRefused(t, { labels: [{ ordinal: 1, label: ' ' }, { ordinal: 2, label: 'y' }] }), LINE_UNNAMED);
    assert.deepEqual(await detailsRefused(t, { titles: [{ stageKey: 'a', title: 'ب'.repeat(121) }, { stageKey: 'b', title: 'ص' }] }), named('22023', 'details_shape'));
    assert.deepEqual(await detailsRefused(t, { labels: [{ ordinal: 1, label: 'ب'.repeat(61) }, { ordinal: 2, label: 'y' }] }), named('22023', 'details_shape'));
    assert.equal(JSON.stringify([await stagesOf(t.q), await linesOf(t.q), await changesOf(t.q)]), before_, 'a refusal wrote something');
    assert.deepEqual(await told(t), [0, 0]);
    // Nothing to change: every field the stored value, however spelled with spaces.
    assert.deepEqual(await detailsRefused(t, { message: '  عرض بسعر مناسب وتنفيذ متقن  ', warranty: '', titles: [{ stageKey: 'a', title: ' الأساسات ' }, { stageKey: 'b', title: 'الهيكل' }],
                                                labels: [{ ordinal: 1, label: 'مواد' }, { ordinal: 2, label: 'عمالة' }] }), NOTHING);
    assert.deepEqual(await detailsRefused(t, {}), NOTHING, 'no field at all');
    // An old offer (cost_* columns, no line rows): the labels are ignored, so a sheet that draws them read only cannot loop.
    const u = await talk(100000);
    await inEtl('UPDATE applications SET cost_labour = 60000, cost_materials = 40000 WHERE id = $1', [u.q]);
    assert.deepEqual(await detailsRefused(u, { labels: [{ ordinal: 1, label: 'المصنعية' }, { ordinal: 2, label: 'المواد' }] }), NOTHING, 'ignored, so nothing changed (not lines_changed)');
    await setDetails(u, { labels: [{ ordinal: 1, label: 'المصنعية' }], message: A_MESSAGE(1) });
    assert.deepEqual((await changesOf(u.q))[0].changed, ['message'], 'the ignored labels did not make a change');
  });

  test('DT-OPEN, DT-AGREED: not blocked by an open round or an agreement; no amount, no `negotiation`, no price moves', async () => {
    const t = await talk(200000);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 200000, d: 30, note: '', ends: null }]);
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 180000, 0, 'ميزانيتي')`, [t.q, t.customer]);
    await inEtl("UPDATE applications SET negotiation = 'countered' WHERE id = $1", [t.q]);
    await setDetails(t, { message: A_MESSAGE(1), titles: [{ stageKey: 'a', title: 'الأعمال كلها' }] });
    assert.deepEqual([(await offerOf(t.q)).price, (await offerOf(t.q)).negotiation, (await stagesOf(t.q))[0].amount], [200000, 'countered', 200000]);
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 2, $2, 'contractor', 'accepted', 180000, 0, '')`, [t.q, t.contractor]);
    await inEtl("UPDATE applications SET negotiation = 'agreed', price = 180000 WHERE id = $1", [t.q]);
    await age(t.q);
    await setDetails(t, { warranty: 'ضمان سنة' });
    assert.deepEqual([(await offerOf(t.q)).price, (await offerOf(t.q)).negotiation, (await offerOf(t.q)).warranty], [180000, 'agreed', 'ضمان سنة']);
    assert.equal(await rounds(t.q), 2, 'no round was written');
  });
});

describe('0513 DT-MERGE fifteen minutes, the latest step, a change and a change back', () => {
  test('DT-MERGE: saves inside the window merge into one row: the union of the fields, the newest values, the first save\'s `before`, `at` moved; each save told', async () => {
    const t = await talk(150000);
    await setDetails(t, { message: A_MESSAGE(1) });
    const first = (await changesOf(t.q))[0];
    await sleep(30);
    await setDetails(t, { warranty: 'ضمان سنتين' });
    await setDetails(t, { message: A_MESSAGE(2) });
    const ch = await changesOf(t.q);
    assert.equal(ch.length, 1, 'three saves, one step');
    assert.deepEqual([ch[0].ordinal, ch[0].changed, ch[0].message, ch[0].warranty], [1, ['message', 'warranty'], A_MESSAGE(2), 'ضمان سنتين']);
    assert.deepEqual(ch[0].before, { message: 'عرض بسعر مناسب وتنفيذ متقن', warranty: '' }, 'the values before the ROW\'s first save');
    assert.ok(ch[0].at.getTime() > first.at.getTime(), 'the step\'s moment moved to the last save');
    assert.equal((await inbox(t.customer)).length, 3, 'three saves, three notices');
  });

  test('DT-MERGE: older than fifteen minutes, or a round after it, or a priced row as the latest: a new row', async () => {
    const t = await talk(150000);
    await setDetails(t, { message: A_MESSAGE(1) });
    await db.query("UPDATE offer_changes SET at = now() - interval '16 minutes' WHERE application_id = $1", [t.q]);
    await setDetails(t, { message: A_MESSAGE(2) });
    assert.deepEqual((await changesOf(t.q)).map((c) => c.ordinal), [1, 2], 'a row 16 minutes old is not merged into');
    // A round after the row.
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 140000, 0, 'ميزانيتي')`, [t.q, t.customer]);
    await setDetails(t, { warranty: 'ضمان سنة' });
    assert.deepEqual((await changesOf(t.q)).map((c) => [c.ordinal, c.changed]), [[1, ['message']], [2, ['message']], [3, ['warranty']]], 'a round came after the latest row: it is not the latest step');
    // A priced row is never merged into.
    const u = await talk(0);
    await setPrice(u, { price: 100000, start: await day(10), end: await day(40) });
    await setDetails(u, { message: A_MESSAGE(1) });
    assert.deepEqual((await changesOf(u.q)).map((c) => [c.ordinal, c.kind]), [[1, 'priced'], [2, 'details']]);
  });

  test('DT-MERGE-AFTER-VISIT (9.4, the review\'s LOW-6): a visit whose moment falls BETWEEN the row\'s and now blocks a merge (the merge would leap over it); a visit still to come, a visit before the row, a visit of none: a merge', async () => {
    const visit = (q, who, status, when) => inEtl(
      `UPDATE applications SET visit_status = '${status}', visit_at = now() ${when}, visit_proposed_by = $2 WHERE id = $1`, [q, who]);
    // BETWEEN: the row is ten minutes old and the visit five minutes ago, so the path reads row, visit, now: a merge would move the row to now, over the visit.
    const t = await talk(150000);
    await setDetails(t, { message: A_MESSAGE(1) });
    await db.query("UPDATE offer_changes SET at = now() - interval '10 minutes' WHERE application_id = $1", [t.q]);
    await visit(t.q, t.customer, 'confirmed', "- interval '5 minutes'");
    await setDetails(t, { warranty: 'ضمان سنة' });
    assert.deepEqual((await changesOf(t.q)).map((c) => [c.ordinal, c.changed]), [[1, ['message']], [2, ['warranty']]], 'a visit between the row and now: a new row');
    // STILL TO COME: a visit proposed for tomorrow sorts after now, and a merge leaps over nothing. (The first rule blocked it: a row that could have been merged was a new row.)
    const s = await talk(150000);
    await setDetails(s, { message: A_MESSAGE(1) });
    await visit(s.q, s.customer, 'proposed', "+ interval '1 day'");
    await setDetails(s, { warranty: 'ضمان سنة' });
    assert.deepEqual((await changesOf(s.q)).map((c) => [c.ordinal, c.changed]), [[1, ['message', 'warranty']]], 'a visit still to come sorts after now: a merge');
    // BEFORE THE ROW: a visit that sorts before the row\'s moment does not stop a merge either.
    const u = await talk(150000);
    await visit(u.q, u.customer, 'confirmed', "- interval '2 days'");
    await setDetails(u, { message: A_MESSAGE(1) });
    await setDetails(u, { warranty: 'ضمان سنة' });
    assert.equal((await changesOf(u.q)).length, 1, 'a visit before the row leaves the merge alone');
    // A visit that came to nothing (status none) is not a step, whatever its moment.
    const w = await talk(150000);
    await setDetails(w, { message: A_MESSAGE(1) });
    await db.query("UPDATE offer_changes SET at = now() - interval '10 minutes' WHERE application_id = $1", [w.q]);
    await inEtl("UPDATE applications SET visit_status = 'none', visit_at = now() - interval '5 minutes' WHERE id = $1", [w.q]);
    await setDetails(w, { warranty: 'ضمان سنة' });
    assert.equal((await changesOf(w.q)).length, 1);
  });

  test('DT-REVERT (5.5; the review\'s HIGH-1): a change and a change back inside the window cancel for the PARTIES — the field is dropped, an emptied row is made VOID and hidden, the notices already sent stand — and the row is KEPT, with what it said, for a moderator', async () => {
    const t = await talk(150000);
    const original = (await offerOf(t.q)).message;
    await setDetails(t, { message: A_MESSAGE(1) });
    assert.equal((await changesOf(t.q)).length, 1);
    await setDetails(t, { message: original });                       // back to what it was before the row's first save
    assert.equal((await changesOf(t.q)).length, 0, 'the parties read no step: the emptied row is hidden');
    assert.deepEqual((await allChangesOf(t.q)).map((c) => [c.ordinal, c.void, c.changed, c.message, c.before]), [[1, true, ['message'], A_MESSAGE(1), { message: original }]],
      'the row is kept, void, holding what it last said and what the message was before it');
    assert.equal((await offerOf(t.q)).message, original);
    assert.equal((await inbox(t.customer)).length, 2, 'both saves told the customer: the notice already sent stands, and the second says what it changed');
    // The next change is a NEW row, past the void one (a void row is no step to merge into, and its ordinal is spent).
    await setDetails(t, { warranty: 'ضمان سنة' });
    assert.deepEqual((await changesOf(t.q)).map((c) => [c.ordinal, c.changed]), [[2, ['warranty']]]);
    assert.deepEqual((await allChangesOf(t.q)).map((c) => [c.ordinal, c.void]), [[1, true], [2, false]]);
    // Two fields, one reverted: the row keeps the other, with its own `before`, and is not void.
    const u = await talk(150000);
    await setDetails(u, { message: A_MESSAGE(1), warranty: 'ضمان سنة' });
    await setDetails(u, { message: 'عرض بسعر مناسب وتنفيذ متقن' });
    const ch = await changesOf(u.q);
    assert.deepEqual([ch.length, ch[0].changed, ch[0].message, ch[0].warranty, ch[0].before], [1, ['warranty'], null, 'ضمان سنة', { warranty: '' }]);
    assert.deepEqual((await allChangesOf(u.q)).map((c) => c.void), [false]);
    // Names that go and come back cancel the same way; a changed name that stays is kept.
    const v = await talk(150000);
    await putStages(v.q, [{ k: 'a', title: 'الأساسات', amount: 150000, d: 15, note: '', ends: null }]);
    await setDetails(v, { titles: [{ stageKey: 'a', title: 'أعمال الأساسات' }] });
    await setDetails(v, { titles: [{ stageKey: 'a', title: 'الأساسات' }] });
    assert.equal((await changesOf(v.q)).length, 0);
    assert.deepEqual((await allChangesOf(v.q)).map((c) => [c.void, c.changed]), [[true, ['stage_titles']]], 'void, and kept');
    // A warranty set and cleared again, and a part's name changed and changed back: the same.
    const x = await talk(150000);
    await putLines(x.q, [{ label: 'مواد', amount: 150000 }]);
    await setDetails(x, { warranty: 'ضمان سنة' });
    await setDetails(x, { warranty: '' });
    assert.equal((await changesOf(x.q)).length, 0, 'a warranty set and cleared');
    await setDetails(x, { labels: [{ ordinal: 1, label: 'مواد البناء' }] });
    assert.deepEqual((await changesOf(x.q)).map((c) => c.changed), [['line_labels']]);
    await setDetails(x, { labels: [{ ordinal: 1, label: 'مواد' }] });
    assert.equal((await changesOf(x.q)).length, 0, 'a part\'s name changed and changed back');
    assert.deepEqual((await allChangesOf(x.q)).map((c) => c.void), [true, true]);
    // A change back OUTSIDE the window is a change like any other: a second row, and neither is void.
    const w = await talk(150000);
    const first = (await offerOf(w.q)).message;
    await setDetails(w, { message: A_MESSAGE(1) });
    await age(w.q);
    await setDetails(w, { message: first });
    assert.deepEqual((await changesOf(w.q)).map((c) => [c.ordinal, c.changed, c.message]), [[1, ['message'], A_MESSAGE(1)], [2, ['message'], first]]);
    assert.deepEqual((await allChangesOf(w.q)).map((c) => c.void), [false, false]);
  });
});

/** An elevated moderator, signed in on a session of its own (the fixture OC-RLS builds). */
const mkModerator = async () => {
  const mod = await mk('مشرف', false);
  session[mod] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [mod, session[mod]]);
  return mod;
};

describe('0513 OL the moderators\' record of what an offer said (the review\'s HIGH-1)', () => {
  const B = 'نص مسيء للعميل كان ظاهرا عشر دقائق ثم أعيد', C = 'رسالة ثالثة مهذبة ومختلفة تماما عن الأولى';

  test('OL: A→B→A and A→B→C are read back by a moderator (the record and the void row) and refused to every party under row security: customer, contractor, a rival, a stranger, a deleted party', async () => {
    const t = await talk(150000);
    const A = (await offerOf(t.q)).message;
    await setDetails(t, { message: B });
    await setDetails(t, { message: A });                                          // A -> B -> A, inside the window
    const u = await talk(150000);
    await setDetails(u, { message: B });
    await setDetails(u, { message: C });                                          // A -> B -> C
    // What the PARTIES' path shows: nothing for A→B→A, and only C (with A before it) for A→B→C. B is in neither.
    assert.deepEqual(await changesOf(t.q), []);
    assert.deepEqual((await changesOf(u.q)).map((c) => [c.changed, c.message, c.before]), [[['message'], C, { message: A }]]);
    // What a MODERATOR reads: every message that was written, in order, and the void row with what it said.
    assert.deepEqual((await saidOf(t.q)).map((x) => [x.ordinal, x.message]), [[1, B], [2, A]], 'A→B→A');
    assert.deepEqual((await saidOf(u.q)).map((x) => [x.ordinal, x.message]), [[1, B], [2, C]], 'A→B→C: B was never on the path the parties read');
    assert.deepEqual((await allChangesOf(t.q)).map((c) => [c.void, c.message, c.before]), [[true, B, { message: A }]]);
    // A save that changes no message writes no record.
    await setDetails(t, { warranty: 'ضمان سنة' });
    assert.equal((await saidOf(t.q)).length, 2);

    // THE MATRIX, direct SELECT as each role: the record and the void rows, whatever they ask and however they filter.
    const rival = await mk('مقاول منافس'), stranger = await mk('شخص غريب', false), mod = await mkModerator();
    await inEtl("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض منافس', 120000)", [t.req, rival]);
    const v = await talk(150000);
    const vA = (await offerOf(v.q)).message;
    await setDetails(v, { message: B }); await setDetails(v, { message: vA });
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = ANY($1::uuid[])', [[v.customer, v.contractor]]);
    const count = async (who, sql, p) => Number((await asApp(who, sql, p)).rows[0].n);
    const log = (who, q) => count(who, 'SELECT count(*) AS n FROM offer_message_log WHERE application_id = $1', [q]);
    const everyLog = (who) => count(who, 'SELECT count(*) AS n FROM offer_message_log', []);
    const voids = (who, q) => count(who, 'SELECT count(*) AS n FROM offer_changes WHERE application_id = $1 AND void', [q]);
    const rows = (who, q) => count(who, 'SELECT count(*) AS n FROM offer_changes WHERE application_id = $1', [q]);
    for (const [who, what] of [[t.customer, 'the offer\'s customer'], [t.contractor, 'the offer\'s own contractor'], [rival, 'a rival on the same project'], [stranger, 'a stranger'],
                               [v.customer, 'a deleted customer'], [v.contractor, 'a deleted contractor']]) {
      const q = who === v.customer || who === v.contractor ? v.q : t.q;
      assert.equal(await log(who, q), 0, `${what}: the record, by offer`);
      assert.equal(await everyLog(who), 0, `${what}: the record, the whole table`);
      assert.equal(await voids(who, q), 0, `${what}: a void row, asked for by name`);
    }
    // The parties' own path: t has one visible step (the warranty), the void one is not among the rows they read.
    assert.deepEqual([await rows(t.customer, t.q), await rows(t.contractor, t.q), await rows(rival, t.q)], [1, 1, 0], 'the void row is no row to a party');
    assert.equal(await rows(t.customer, u.q) + await rows(rival, u.q), 0, 'and another offer\'s rows are not theirs');
    // A moderator reads all of it.
    assert.deepEqual([await log(mod, t.q), await log(mod, u.q), await voids(mod, t.q), await rows(mod, t.q)], [2, 2, 1, 2]);
    // No party touches the record or the void flag: the app role holds SELECT only.
    for (const sql of ["INSERT INTO offer_message_log (application_id, ordinal, message, at) VALUES ($1, 9, 'x', now())", 'UPDATE offer_message_log SET message = $2 WHERE application_id = $1',
      'DELETE FROM offer_message_log WHERE application_id = $1', 'UPDATE offer_changes SET void = false WHERE application_id = $1'])
      for (const who of [t.contractor, t.customer, rival, mod])
        assert.equal((await refusal(() => asApp(who, sql, sql.includes('$2') ? [t.q, 'x'] : [t.q])))?.code, '42501', `${sql} as ${who}`);
    // The notices say a message was changed, never what it said.
    assert.equal((await inbox(t.customer)).filter((x) => x.body.includes(B)).length, 0, 'the customer\'s inbox does not carry the withdrawn text');
    assert.equal(JSON.stringify(await offerOf(t.q)).includes(B), false, 'nor does the offer');
  });

  test('OL-REACH: nothing but the details door reads or writes the record, no view carries it, and the three doors are the only functions that name offer_changes', async () => {
    const procs = async (name) => (await db.query('SELECT proname FROM pg_proc WHERE pronamespace = $1::regnamespace AND prosrc ILIKE $2 ORDER BY 1', ['public', `%${name}%`])).rows.map((r) => r.proname);
    const views = async (name) => (await db.query('SELECT viewname FROM pg_views WHERE schemaname = $1 AND definition ILIKE $2 ORDER BY 1', ['public', `%${name}%`])).rows.map((r) => r.viewname);
    assert.deepEqual(await procs('offer_message_log'), ['quote_details_set'], 'the record is written by one door and read by no function');
    assert.deepEqual(await views('offer_message_log'), [], 'no view carries the record');
    assert.deepEqual(await views('offer_changes'), [], 'no view carries the log of steps, so none can show a void row');
    // 0521: and application_decide, which COUNTS the visible rows for the hire's `seenChanges` and reads nothing else of them.
    assert.deepEqual(await procs('offer_changes'), ['application_decide', 'quote_amounts_resplit', 'quote_details_set', 'quote_price_set'], 'only the three doors and the hire\'s count name the table');
    // The record is a table of its own with one SELECT policy, a moderator\'s, a key, and nothing else indexed.
    assert.deepEqual((await db.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'offer_message_log'")).rows.map((r) => r.indexname), ['offer_message_log_pkey']);
    const c = (await db.query("SELECT relrowsecurity AS rls FROM pg_class WHERE oid = 'offer_message_log'::regclass")).rows[0];
    assert.equal(c.rls, true);
    assert.deepEqual((await db.query("SELECT polname, polcmd FROM pg_policy WHERE polrelid = 'offer_message_log'::regclass")).rows.map((p) => [p.polname, p.polcmd]), [['offer_message_log_moderator', 'r']]);
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro', 'public']) {
      for (const priv of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
        assert.equal((await db.query('SELECT has_table_privilege($1, $2, $3) AS p', [role, 'offer_message_log', priv])).rows[0].p, false, `${role} ${priv}`);
      assert.equal((await db.query('SELECT has_table_privilege($1, $2, $3) AS p', [role, 'offer_message_log', 'SELECT'])).rows[0].p, role === 'mokawlon_app', `${role} SELECT`);
    }
    // The shape: a key per (offer, ordinal), 1..60, a message of 1..500 code points, the cascade, and the void flag only on a details row.
    const t = await talk(0);
    const ins = (ordinal, message) => refusal(() => db.query('INSERT INTO offer_message_log (application_id, ordinal, message, at) VALUES ($1, $2, $3, now())', [t.q, ordinal, message]));
    assert.equal(await ins(1, 'رسالة'), null);
    assert.deepEqual(await ins(1, 'مكررة'), named('23505', 'offer_message_log_pkey'));
    assert.deepEqual(await ins(0, 'رسالة'), named('23514', 'offer_message_log_ordinal_check'));
    assert.deepEqual(await ins(61, 'رسالة'), named('23514', 'offer_message_log_ordinal_check'));
    assert.deepEqual(await ins(2, ''), named('23514', 'offer_message_log_message_check'));
    assert.deepEqual(await ins(2, 'ب'.repeat(501)), named('23514', 'offer_message_log_message_check'));
    assert.equal(await ins(2, '😀'.repeat(500)), null, '500 code points: the unit is the code point');
    assert.deepEqual(await refusal(() => db.query(
      "INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, price, void) VALUES ($1, 1, 'resplit', ARRAY['stages'], now(), 1, true)", [t.q])),
      named('23514', 'offer_changes_void_details'), 'only a details row can be void');
    await inEtl('DELETE FROM applications WHERE id = $1', [t.q]);
    assert.equal((await saidOf(t.q)).length, 0, 'the record goes with its offer');
  });

  test('OL-BOUND: sixty messages an offer, the sixty-first message change is details_full (charged nothing, told to nobody); a save that changes no message still goes; void rows count toward the twenty', async () => {
    const t = await talk(150000);
    await inEtl(`INSERT INTO offer_message_log (application_id, ordinal, message, at)
                 SELECT $1, g, 'رسالة رقم ' || g, now() FROM generate_series(1, 60) g`, [t.q]);
    const before_ = await told(t);
    assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(1) }), FULL, 'the sixty-first message');
    assert.equal((await saidOf(t.q)).length, 60, 'nothing was written over');
    assert.deepEqual(await told(t), before_);
    assert.equal(Number((await db.query("SELECT count(*) FROM rate_limits WHERE scope = 'offer_details' AND key = $1", [t.q])).rows[0].count), 0, 'a refused save charged the meter');
    await setDetails(t, { warranty: 'ضمان سنة' });                                 // not a message: no record, and it goes
    assert.deepEqual((await changesOf(t.q)).map((c) => c.changed), [['warranty']]);
    assert.equal((await saidOf(t.q)).length, 60);

    // VOID ROWS COUNT TOWARD THE TWENTY: twenty changes and changes back leave nothing for the parties and fill the cap.
    const u = await talk(150000);
    const A = (await offerOf(u.q)).message;
    for (let i = 1; i <= 20; i++) { await age(u.q); await setDetails(u, { message: A_MESSAGE(i) }); await setDetails(u, { message: A }); }
    assert.equal((await changesOf(u.q)).length, 0, 'twenty cycles, nothing for the parties');
    assert.deepEqual([(await allChangesOf(u.q)).length, (await allChangesOf(u.q)).every((c) => c.void), (await saidOf(u.q)).length], [20, true, 40]);
    await age(u.q);
    const beforeU = await told(u);
    assert.deepEqual(await detailsRefused(u, { message: A_MESSAGE(99) }), FULL, 'the twenty-first row, though the parties read none: a hidden row is a row');
    assert.deepEqual(await told(u), beforeU);
  });

  test('OL-METER: the meter counts EVERY save, a change back included — four an hour, the fifth is details_limit', async () => {
    const t = await talk(150000);
    const A = (await offerOf(t.q)).message;
    for (let i = 1; i <= 2; i++) { await setDetails(t, { message: A_MESSAGE(i) }); await setDetails(t, { message: A }); }      // four saves, nothing left on the path
    assert.equal((await changesOf(t.q)).length, 0);
    assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(3) }), LIMIT, 'the fifth save in the hour');
    assert.equal((await saidOf(t.q)).length, 4, 'the refused save wrote no record');
  });
});

describe('0513 PS-STANDING where the price stands the money split stands (the review\'s HIGH-2)', () => {
  const OWN = (m, e) => [stage('a', 'الأساسات', 120000, m), stage('b', 'التشطيب', 80000, e)];
  async function standing() {
    const t = await talk(200000);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 120000, d: 20, note: 'حفر وصب', ends: null }, { k: 'b', title: 'التشطيب', amount: 80000, d: 30, note: 'دهان', ends: null }]);
    return t;
  }
  const kept = async (t) => JSON.stringify([await stagesOf(t.q), await offerOf(t.q), await changesOf(t.q), await told(t)]);

  test('PS-STANDING: «حدد السعر» on an offer that has its price never changes the money split — a different key set, a different amount (per key), a name or a note: refused by name, nothing written, nobody told', async () => {
    const d = await day(5), m = await day(15), e = await day(30);
    const t = await standing();
    const before_ = await kept(t);
    const refused = async (what, stages, code) => {
      assert.deepEqual(await priceRefused(t.contractor, t, { start: d, end: e, stages }), code, what);
      assert.equal(await kept(t), before_, `${what}: something was written or told`);
    };
    await refused('an empty list would delete them', [], STAGES_CHANGED);
    await refused('a key short', [stage('a', 'الأساسات', 120000, m)], STAGES_CHANGED);
    await refused('a key that is not the offer\'s', [...OWN(m, e), stage('z', 'آخر', 1, e)], STAGES_CHANGED);
    await refused('a different key set of the same size', [stage('a', 'الأساسات', 120000, m), stage('z', 'التشطيب', 80000, e)], STAGES_CHANGED);
    await refused('the amounts re-split, the same keys', [stage('a', 'الأساسات', 199000, m), stage('b', 'التشطيب', 1000, e)], STAGES_CHANGED);
    await refused('the amounts SWAPPED between the keys (the same multiset: a check on the sorted amounts passes it)', [stage('a', 'الأساسات', 80000, m), stage('b', 'التشطيب', 120000, e)], STAGES_CHANGED);
    await refused('a renamed milestone is «تحديث التفاصيل»\'s', [stage('a', 'دفعة مقدمة', 120000, m), stage('b', 'التشطيب', 80000, e)], STAGES_CHANGED);
    await refused('a changed note', [{ ...stage('a', 'الأساسات', 120000, m), note: 'غير ذلك' }, stage('b', 'التشطيب', 80000, e)], STAGES_CHANGED);
    // An agreed offer keeps its split just the same (the amounts are the talk's and the re-split's).
    const g = await standing();
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 200000, 0, 'ميزانيتي'), ($1, 2, $3, 'contractor', 'accepted', 200000, 0, '')`, [g.q, g.customer, g.contractor]);
    await inEtl("UPDATE applications SET negotiation = 'agreed' WHERE id = $1", [g.q]);
    const gBefore = await kept(g);
    assert.deepEqual(await priceRefused(g.contractor, g, { start: d, end: e, stages: [stage('a', 'دفعة مقدمة', 199000, m), stage('z', 'آخر دفعة', 1000, e)] }), STAGES_CHANGED);
    assert.deepEqual(await priceRefused(g.contractor, g, { start: d, end: e, stages: [stage('a', 'الأساسات', 199000, m), stage('b', 'التشطيب', 1000, e)] }), STAGES_CHANGED);
    assert.equal(await kept(g), gBefore);
    assert.equal((await offerOf(g.q)).negotiation, 'agreed');
    // A counter WAITING holds the amounts: a different amount is round_open, a different key set is still stages_changed.
    const w = await standing();
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 190000, 0, 'ميزانيتي')`, [w.q, w.customer]);
    await inEtl("UPDATE applications SET negotiation = 'countered' WHERE id = $1", [w.q]);
    const wBefore = await kept(w);
    assert.deepEqual(await priceRefused(w.contractor, w, { start: d, end: e, stages: [stage('a', 'الأساسات', 80000, m), stage('b', 'التشطيب', 120000, e)] }), ROUND_OPEN, 'amounts swapped while a counter waits');
    assert.deepEqual(await priceRefused(w.contractor, w, { start: d, end: e, stages: [stage('a', 'الأساسات', 120000, m), stage('z', 'التشطيب', 80000, e)] }), STAGES_CHANGED, 'a key set that is not the offer\'s while a counter waits');
    assert.equal(await kept(w), wBefore);
  });

  test('PS-STANDING: the offer\'s own milestones with only their end dates new are accepted: the stored split is rewritten with the dates, `stages` is in the step, and the customer is told «مع المراحل»; without a list the step is the period alone', async () => {
    const d = await day(5), m = await day(15), e = await day(30);
    const t = await standing();
    // The names are compared trimmed, both sides: a padded title is the same title (and what is stored is the offer's own, not the caller's).
    assert.equal(await setPrice(t, { start: d, end: e, stages: [stage('a', 'الأساسات ', 120000, m), stage('b', ' التشطيب', 80000, e)] }), t.q);
    assert.deepEqual((await stagesOf(t.q)).map((s) => [s.k, s.title, s.amount, s.note, s.ends]), [['a', 'الأساسات', 120000, 'حفر وصب', m], ['b', 'التشطيب', 80000, 'دهان', e]],
      'the offer\'s own milestones, each with its own amount, name and note, and the date it was sent');
    assert.deepEqual([(await offerOf(t.q)).price, (await offerOf(t.q)).filed, (await offerOf(t.q)).negotiation, await rounds(t.q)], [200000, 200000, 'none', 0], 'the price stands, no round');
    const ch = await changesOf(t.q);
    assert.deepEqual([ch.length, ch[0].kind, ch[0].changed, ch[0].price, ch[0].starts, ch[0].ends], [1, 'priced', ['period', 'stages'], null, d, e], 'the step says the milestones were dated too');
    assert.deepEqual((await inbox(t.customer)).map((x) => [x.title, x.body]),
      [['تم تحديد مدة العرض', `تم تحديد مدة تنفيذ عرض ${NAMES.contractor}: من ${label(d)} إلى ${label(e)}، مع المراحل`]]);
    // No list sent (the milestones already dated, inside the period): the period alone, no `stages` and no suffix. An empty list on an offer with NO milestones is the same.
    const u = await talk(200000);
    await putStages(u.q, [{ k: 'a', title: 'الأساسات', amount: 120000, d: 20, note: '', ends: m }, { k: 'b', title: 'التشطيب', amount: 80000, d: 30, note: '', ends: e }]);
    await setPrice(u, { start: d, end: e });
    assert.deepEqual([(await changesOf(u.q))[0].changed, (await inbox(u.customer))[0].body], [['period'], `تم تحديد مدة تنفيذ عرض ${NAMES.contractor}: من ${label(d)} إلى ${label(e)}`]);
    assert.deepEqual((await stagesOf(u.q)).map((s) => s.ends), [m, e], 'the milestones are as they were');
    const v = await talk(200000);
    await setPrice(v, { start: d, end: e, stages: [] });
    assert.deepEqual([(await changesOf(v.q))[0].changed, (await inbox(v.customer))[0].body], [['period'], `تم تحديد مدة تنفيذ عرض ${NAMES.contractor}: من ${label(d)} إلى ${label(e)}`]);
  });

  test('PS-STANDING: where the price was blank the caller\'s list IS the split: an empty list written over stored milestones is `stages` in the step and in the notice', async () => {
    const d = await day(5), e = await day(30);
    const t = await talk(0);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 0, d: 20, note: '', ends: null }, { k: 'b', title: 'التشطيب', amount: 0, d: 30, note: '', ends: null }]);
    await setPrice(t, { price: 100000, start: d, end: e, stages: [] });
    assert.deepEqual(await stagesOf(t.q), [], 'the list the caller wrote replaced the stored one');
    assert.deepEqual((await changesOf(t.q))[0].changed, ['price', 'period', 'stages'], 'an empty list is a list written');
    assert.equal((await inbox(t.customer))[0].body, `تم تحديد سعر عرض ${NAMES.contractor}: 100,000 ريال، ومدة التنفيذ من ${label(d)} إلى ${label(e)}، مع المراحل`);
    // No list sent at all: no `stages`. An empty list sent where nothing was stored is a list written all the same: `stages` is named.
    const u = await talk(0);
    await setPrice(u, { price: 100000, start: d, end: e });
    assert.deepEqual((await changesOf(u.q))[0].changed, ['price', 'period']);
    const w = await talk(0);
    await setPrice(w, { price: 100000, start: d, end: e, stages: [] });
    assert.deepEqual([(await changesOf(w.q))[0].changed, (await inbox(w.customer))[0].body.endsWith('، مع المراحل')], [['price', 'period', 'stages'], true]);
  });
});

describe('0513 PS-ONCE the price is set once by its row, and the log\'s ordinal can never be the answer (the review\'s MEDIUM-3)', () => {
  test('PS-ONCE: after the offer is re-filed at no price again, «حدد السعر» prices it AGAIN (0515, LOW-2: the door is closed by the state of the offer, the price AND the period set, not by a priced step); two priced rows; the re-split is ordinal 23 with twenty details', async () => {
    const d = await day(3), e = await day(20);
    const t = await talk(0);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات', amount: 0, d: 5, note: '', ends: null }, { k: 'b', title: 'التشطيب', amount: 0, d: 5, note: '', ends: null }]);
    await inEtl(`INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, warranty, before)
                 SELECT $1, g, 'details', ARRAY['warranty'], now() - interval '2 days' + g * interval '1 minute', 'ضمان ' || g, '{"warranty": ""}'::jsonb FROM generate_series(1, 20) g`, [t.q]);
    await setPrice(t, { price: 60000, start: d, end: e, stages: [stage('a', 'الأساسات', 30000, await day(10)), stage('b', 'التشطيب', 30000, e)] });
    // The live re-file writes the offer's columns as the contractor (applications_own): price 0 is «السعر بعد المعاينة» again, and the door sees a blank price.
    await asApp(t.contractor, 'UPDATE applications SET price = 0 WHERE id = $1', [t.q]);
    // 0515 (LOW-2): such an offer is stuck (a counter is price_not_set), and «حدد السعر» is its way out: it prices again, with a second step.
    await setPrice(t, { price: 60000 });
    assert.deepEqual((await changesOf(t.q)).filter((c) => c.kind === 'priced').map((c) => c.ordinal), [21, 22]);
    assert.deepEqual(await priceRefused(t.contractor, t, { price: 70000 }), PRICED, 'the price and the period stand again: the door is closed');
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 55000, 0, 'ميزانيتي'), ($1, 2, $3, 'contractor', 'accepted', 55000, 0, '')`, [t.q, t.customer, t.contractor]);
    await inEtl("UPDATE applications SET price = 55000, negotiation = 'agreed' WHERE id = $1", [t.q]);
    await resplit(t, { stages: [{ stageKey: 'a', amount: 25000 }, { stageKey: 'b', amount: 30000 }] });
    assert.deepEqual((await changesOf(t.q)).map((c) => [c.ordinal, c.kind]).slice(-3), [[21, 'priced'], [22, 'priced'], [23, 'resplit']], '20 + 2 + 1 = 23: the ordinal CHECK is out of reach through the doors');
  });

  test('PS-ONCE: a row loaded outside the doors at ordinal 23 makes the details door\'s next ordinal 24 — the table\'s own CHECK answers, by name (core maps it to details_full)', async () => {
    const t = await talk(150000);
    await inEtl("INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, price) VALUES ($1, 23, 'resplit', ARRAY['stages'], now() - interval '1 day', 150000)", [t.q]);
    assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(1) }), named('23514', 'offer_changes_ordinal_check'));
    assert.deepEqual(await told(t), [0, 0]);
    assert.equal((await changesOf(t.q)).length, 1, 'nothing was written');
  });
});

describe('0513 DT-TRIM the stored values are compared trimmed, as the sent ones are (the review\'s LOW-7)', () => {
  test('DT-TRIM: a stored warranty, milestone name or part name with a trailing space and the same words sent again is nothing_changed — no step, no notice, no charge; a real change beside them is named alone', async () => {
    const t = await talk(100000);
    await inEtl("UPDATE applications SET warranty = 'ضمان سنة ' WHERE id = $1", [t.q]);
    await putStages(t.q, [{ k: 'a', title: 'الأساسات ', amount: 100000, d: 10, note: '', ends: null }]);
    await putLines(t.q, [{ label: 'مواد ', amount: 100000 }]);
    assert.deepEqual(await detailsRefused(t, { warranty: 'ضمان سنة' }), NOTHING, 'the warranty');
    assert.deepEqual(await detailsRefused(t, { titles: [{ stageKey: 'a', title: 'الأساسات' }] }), NOTHING, 'the milestone\'s name');
    assert.deepEqual(await detailsRefused(t, { labels: [{ ordinal: 1, label: 'مواد' }] }), NOTHING, 'the part\'s name');
    assert.deepEqual(await told(t), [0, 0]);
    assert.equal((await changesOf(t.q)).length, 0);
    assert.equal(Number((await db.query("SELECT count(*) FROM rate_limits WHERE scope = 'offer_details' AND key = $1", [t.q])).rows[0].count), 0, 'the refused saves charged the meter');
    // Beside a real change they are not named.
    await setDetails(t, { message: A_MESSAGE(1), warranty: 'ضمان سنة', titles: [{ stageKey: 'a', title: 'الأساسات' }], labels: [{ ordinal: 1, label: 'مواد' }] });
    assert.deepEqual((await changesOf(t.q)).map((c) => c.changed), [['message']]);
    assert.equal((await inbox(t.customer))[0].body, `تم تحديث رسالة عرض ${NAMES.contractor}`);
    // The message too: a legacy message stored with a space, changed, and sent back trimmed, is back (the step is void, not a second row).
    const m = await talk(100000, { message: 'عرض بسعر مناسب وتنفيذ متقن ' });
    await setDetails(m, { message: A_MESSAGE(1) });
    await setDetails(m, { message: 'عرض بسعر مناسب وتنفيذ متقن' });
    assert.deepEqual([(await changesOf(m.q)).length, (await allChangesOf(m.q)).map((c) => c.void)], [0, [true]]);
    // A change back compares trimmed too: the warranty stored with a space, changed, and sent back without it, is back.
    const u = await talk(100000);
    await inEtl("UPDATE applications SET warranty = 'ضمان سنة ' WHERE id = $1", [u.q]);
    await setDetails(u, { warranty: 'ضمان سنتين' });
    assert.deepEqual((await changesOf(u.q)).map((c) => [c.changed, c.before]), [[['warranty'], { warranty: 'ضمان سنة' }]]);
    await setDetails(u, { warranty: 'ضمان سنة' });
    assert.equal((await changesOf(u.q)).length, 0, 'back at the value it had, spaces aside: the step cancels');
    assert.deepEqual((await allChangesOf(u.q)).map((c) => c.void), [true]);
  });
});

describe('0513 DT-CAP, DT-METER the bounds', () => {
  test('DT-CAP: twenty details rows; a merge at the cap passes; the twenty-first is details_full, charged nothing and told to nobody', async () => {
    const t = await talk(150000);
    for (let i = 1; i <= 20; i++) { if (i > 1) await age(t.q); await setDetails(t, { message: A_MESSAGE(i) }); }
    assert.equal((await changesOf(t.q)).length, 20);
    // The twentieth is fresh: a save merges into it, at the cap.
    await setDetails(t, { warranty: 'ضمان سنة' });
    assert.deepEqual([(await changesOf(t.q)).length, (await changesOf(t.q)).at(-1).changed], [20, ['message', 'warranty']]);
    await age(t.q);
    const before_ = await told(t);
    assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(99) }), FULL);
    assert.equal((await changesOf(t.q)).length, 20);
    assert.deepEqual(await told(t), before_);
    assert.equal(Number((await db.query("SELECT count(*) FROM rate_limits WHERE scope = 'offer_details' AND key = $1", [t.q])).rows[0].count), 0, 'a refused save charged the meter');
  });

  test('DT-METER: four an hour, then details_limit (a 429), nothing written or told; a save that changes nothing is not charged', async () => {
    const t = await talk(150000);
    for (let i = 1; i <= 4; i++) {
      assert.deepEqual(await detailsRefused(t, {}), NOTHING, 'a no-op is not charged');
      await setDetails(t, { message: A_MESSAGE(i) });
    }
    const before_ = JSON.stringify([await offerOf(t.q), await changesOf(t.q), await told(t)]);
    assert.deepEqual(await detailsRefused(t, { message: A_MESSAGE(5) }), LIMIT, 'the fifth in the hour');
    assert.equal(JSON.stringify([await offerOf(t.q), await changesOf(t.q), await told(t)]), before_, 'the refused save wrote or told something');
    assert.equal((await inbox(t.customer)).length, 4, 'at most four pushes an hour');
    // The window ends: it goes again.
    await db.query("DELETE FROM rate_limits WHERE scope = 'offer_details' AND key = $1", [t.q]);
    await setDetails(t, { message: A_MESSAGE(6) });
  });
});

describe('0513 RS the one re-split of an agreed offer', () => {
  test('RS: an agreed offer whose milestones do not add up takes new amounts by key at the agreed price, once: a step, a notice, no round', async () => {
    const t = await agreedMismatch();
    // By KEY, in any order: the list is sent last-to-first, so a write by position would give the first milestone the last one's amount.
    assert.equal(await resplit(t, { stages: [...FIX].reverse() }), t.q);
    assert.deepEqual((await stagesOf(t.q)).map((s) => [s.k, s.title, s.amount, s.d, s.note]), [['a', 'الأساسات', 70000, 20, 'حفر وصب'], ['b', 'الهيكل', 60000, 30, ''], ['c', 'التشطيب', 50000, 40, 'دهان']], 'only the amounts, each under its own key');
    assert.deepEqual([(await offerOf(t.q)).price, (await offerOf(t.q)).negotiation], [180000, 'agreed']);
    assert.equal(await rounds(t.q), 2, 'no round');
    const ch = await changesOf(t.q);
    assert.deepEqual([ch.length, ch[0].kind, ch[0].changed, ch[0].price], [1, 'resplit', ['stages'], 180000]);
    assert.deepEqual((await inbox(t.customer)).map((x) => [x.title, x.body, x.application_id, x.actor_id]),
      [['تم تحديث مبالغ العرض', `تم توزيع مبالغ عرض ${NAMES.contractor} من جديد على السعر المتفق عليه 180,000 ريال`, t.q, t.contractor]]);
    assert.deepEqual(await inbox(t.contractor), []);
    // Once.
    assert.deepEqual(await resplitRefused(t, { stages: FIX }), ONCE);
    assert.deepEqual(await resplitRefused(t, { stages: [{ stageKey: 'a', amount: 60000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 60000 }] }), ONCE);
    assert.equal((await changesOf(t.q)).length, 1);
  });

  test('RS: parts too — both lists are mended in the one call; the lines by place; a list left unmended is refused by name and nothing is kept', async () => {
    const t = await agreedMismatch({ parts: true });
    const stages = FIX, lines = [{ ordinal: 1, amount: 110000 }, { ordinal: 2, amount: 70000 }];
    assert.deepEqual(await resplitRefused(t, { stages }), LINES_MISMATCH, 'the lines were not mended');
    assert.deepEqual((await stagesOf(t.q)).map((s) => s.amount), [80000, 70000, 50000], 'a refused call kept the milestones it wrote');
    assert.deepEqual(await resplitRefused(t, { lines }), MISMATCH, 'the milestones were not mended');
    assert.deepEqual((await linesOf(t.q)).map((l) => l.amount), [120000, 80000]);
    assert.equal((await changesOf(t.q)).length, 0);
    await resplit(t, { stages, lines });
    assert.deepEqual((await linesOf(t.q)).map((l) => [l.label, l.amount]), [['مواد', 110000], ['عمالة', 70000]]);
    assert.deepEqual((await changesOf(t.q))[0].changed, ['stages', 'lines']);
  });

  test('RS: refused by name — not agreed, nothing to re-split, a changed key set, wrong sums, an unpriced milestone, a stranger; each writes and tells nothing', async () => {
    // Not agreed: a pending offer with milestones that do not add up.
    const p = await talk(180000);
    await putStages(p.q, [{ k: 'a', title: 'الأساسات', amount: 100000, d: 20, note: '', ends: null }]);
    assert.deepEqual(await resplitRefused(p, { stages: [{ stageKey: 'a', amount: 180000 }] }), NOT_AGREED);
    // Agreed, adding up already.
    const ok = await agreedMismatch();
    await resplit(ok, { stages: FIX });
    const t = await agreedMismatch();
    const before_ = JSON.stringify([await stagesOf(t.q), await told(t)]);
    assert.deepEqual(await resplitRefused(t, { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }] }), STAGES_CHANGED, 'a key short');
    assert.deepEqual(await resplitRefused(t, { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'z', amount: 50000 }] }), STAGES_CHANGED, 'a key that is not the offer\'s');
    assert.deepEqual(await resplitRefused(t, { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'a', amount: 60000 }, { stageKey: 'c', amount: 50000 }] }), STAGES_CHANGED, 'a key twice');
    assert.deepEqual(await resplitRefused(t, { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 60000 }] }), MISMATCH, 'sums that are not the price');
    assert.deepEqual(await resplitRefused(t, { stages: [{ stageKey: 'a', amount: 180000 }, { stageKey: 'b', amount: 0 }, { stageKey: 'c', amount: 0 }] }), UNPRICED, 'a milestone with no price');
    assert.deepEqual(await resplitRefused(t, { lines: [{ ordinal: 1, amount: 180000 }] }), MISMATCH, 'lines ignored (no line rows): the milestones still do not add up');
    assert.deepEqual(await resplitRefused(t, {}), named('22023', 'amounts_required'));
    assert.equal(JSON.stringify([await stagesOf(t.q), await told(t)]), before_);
    const rival = await mk('مقاول منافس'), stranger = await mk('شخص غريب', false);
    for (const who of [t.customer, rival, stranger]) assert.deepEqual(await resplitRefused(t, { stages: FIX }, who), YOURS);
    // No mismatch to mend.
    assert.deepEqual(await resplitRefused(ok, { stages: FIX }), ONCE, 'already re-split');
    const fine = await talk(180000);
    await putStages(fine.q, [{ k: 'a', title: 'الأساسات', amount: 100000, d: 20, note: '', ends: null }, { k: 'b', title: 'الهيكل', amount: 80000, d: 20, note: '', ends: null }]);
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                 VALUES ($1, 1, $2, 'customer', 'counter', 180000, 0, 'ميزانيتي'), ($1, 2, $3, 'contractor', 'accepted', 180000, 0, '')`, [fine.q, fine.customer, fine.contractor]);
    await inEtl("UPDATE applications SET negotiation = 'agreed' WHERE id = $1", [fine.q]);
    assert.deepEqual(await resplitRefused(fine, { stages: [{ stageKey: 'a', amount: 90000 }, { stageKey: 'b', amount: 90000 }] }), NO_NEED);
    // A declined talk (the latest round is a decline) is not an agreement.
    const dec = await agreedMismatch();
    await inEtl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note) VALUES ($1, 3, $2, 'customer', 'declined', 0, 0, '')", [dec.q, dec.customer]);
    assert.deepEqual(await resplitRefused(dec, { stages: FIX }), NOT_AGREED);
  });
});

describe('0513 NT the notices', () => {
  test('NT control: each door in ETL mode writes its step and tells nobody; a refused call tells nobody; a deleted customer is written nothing (0464)', async () => {
    const etl = async (t, sql, params) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [t.contractor]);
        await db.query(sql, params); await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    const t = await talk(0);
    await etl(t, PRICE, priceArgs(t.req, { price: 100000, start: await day(10), end: await day(40) }));
    await etl(t, DETAILS, detailsArgs(t.req, { message: A_MESSAGE(1) }));
    assert.deepEqual((await changesOf(t.q)).map((c) => c.kind), ['priced', 'details'], 'the control: the ETL writes were recorded, so their silence proves nothing');
    const r = await agreedMismatch();
    await etl(r, RESPLIT, resplitArgs(r.req, { stages: FIX }));
    assert.deepEqual((await changesOf(r.q)).map((c) => c.kind), ['resplit']);
    assert.deepEqual([await told(t), await told(r)], [[0, 0], [0, 0]]);
    // A customer who has left is written no notice, by any writer; the step is taken.
    const u = await talk(0);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [u.customer]);
    await inEtl("UPDATE requests SET status = 'open', owner_visible = true WHERE id = $1", [u.req]);
    await setPrice(u, { price: 100000, start: await day(10), end: await day(40) });
    assert.equal((await changesOf(u.q)).length, 1, 'the control: the step was taken');
    assert.deepEqual(await inbox(u.customer), []);
  });
});

describe('0513 AT the step\'s moment is read after the locks', () => {
  const settle = (promise, ms = 15000) => Promise.race([
    promise.then((r) => ({ ok: true, v: r?.rows?.[0]?.id ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
    sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
  const waitBlocked = async (pid) => {
    for (let i = 0; i < 200; i++) {
      if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
      await sleep(50);
    }
    return false;
  };
  const opened = async (who) => {
    const c = new pg.Client({ connectionString: APP_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };
  const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };
  const DOORS = [
    ['«حدد السعر»', async () => { const t = await talk(0); return [t, PRICE, priceArgs(t.req, { price: 100000, start: await day(10), end: await day(40) })]; }],
    ['«تحديث التفاصيل»', async () => { const t = await talk(150000); return [t, DETAILS, detailsArgs(t.req, { message: A_MESSAGE(1) })]; }],
    ['the re-split', async () => { const t = await agreedMismatch(); return [t, RESPLIT, resplitArgs(t.req, { stages: FIX })]; }],
  ];
  for (const [name, make] of DOORS) {
    test(`AT: ${name}: a call that waited for the project is written after it — its \`at\` is not earlier than the moment the project was let go`, async () => {
      const [t, sql, args] = await make();
      const door = await opened(t.contractor);                     // its transaction BEGINS now: now() is this moment
      const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
      let at, released;
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [t.req]);
        const going = settle(door.c.query(sql, args));
        assert.equal(await waitBlocked(door.pid), true, 'the door did not wait for the project');
        await sleep(600);
        released = (await holder.query('SELECT clock_timestamp() AS t')).rows[0].t;
        await holder.query('COMMIT');
        const end = await going;
        assert.equal(end.ok, true, JSON.stringify(end));
        await door.c.query('COMMIT');
        at = (await db.query('SELECT at FROM offer_changes WHERE application_id = $1 ORDER BY ordinal DESC LIMIT 1', [t.q])).rows[0].at;
      } finally { await holder.end().catch(() => {}); await closeAll(door); }
      assert.ok(at.getTime() >= released.getTime(), `the step's moment (${at.toISOString()}) is before the project was let go (${released.toISOString()}): it was read when its transaction began`);
    });
  }
});

describe('0513 LOCK the project, then the quote', () => {
  const settle = (promise, ms = 15000) => Promise.race([
    promise.then((r) => ({ ok: true, v: r?.rows?.[0]?.id ?? r?.rows?.[0]?.v ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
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
  const opened = async (who) => {
    const c = new pg.Client({ connectionString: APP_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };
  const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };
  const free = async (table, id) => {
    const c = new pg.Client({ connectionString: OWNER_URL }); await c.connect();
    try { await c.query('BEGIN'); await c.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE NOWAIT`, [id]); return true; }
    catch (e) { if (e.code === '55P03') return false; throw e; }
    finally { await c.query('ROLLBACK').catch(() => {}); await c.end(); }
  };
  const decide = (target, status) => (c, x) => c.query('SELECT application_decide($1, $2::application_status) AS v', [x[target], status]);
  const rivals = [
    { name: 'a hire', go: decide('q', 'approved') },
    { name: 'a refusal', go: decide('q', 'rejected') },
    { name: 'a rival\'s hire', go: decide('qr', 'approved') },
  ];
  /** Each door, its fixture, and a call that does something. */
  const DOORS = [
    { name: '«حدد السعر»', make: () => talk(0), call: async (c, x) => c.query(PRICE, priceArgs(x.req, { price: 100000, start: await day(10), end: await day(40) })),
      effect: async (x) => (await changesOf(x.q)).length },
    { name: '«تحديث التفاصيل»', make: () => talk(150000), call: (c, x) => c.query(DETAILS, detailsArgs(x.req, { message: A_MESSAGE(1) })),
      effect: async (x) => (await changesOf(x.q)).length },
    { name: 'the re-split', make: () => agreedMismatch(), call: (c, x) => c.query(RESPLIT, resplitArgs(x.req, { stages: FIX })),
      effect: async (x) => (await changesOf(x.q)).length },
  ];
  async function fixture(door) {
    const t = await door.make();
    const rival = await mk('مقاول منافس');
    const qr = (await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 180000) RETURNING id", [t.req, rival])).rows[0].id;
    return { ...t, qr, rival };
  }

  for (const door of DOORS) {
    test(`LOCK: ${door.name} queued behind the project holds NOTHING while it waits, and writes nothing until it has the project`, async () => {
      const t = await fixture(door);
      const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
      const d = await opened(t.contractor);
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [t.req]);
        const going = settle(door.call(d.c, t));
        assert.equal(await waitBlocked(d.pid), true, 'the door did not wait for the project');
        assert.deepEqual(await queuedOn(d.pid), ['requests'], 'the door waited somewhere other than the project');
        assert.equal(await free('applications', t.q), true, 'the door holds the QUOTE while it waits for the project: the order is quote, then project');
        assert.equal(await door.effect(t), 0, 'it wrote before it had the project');
        await holder.query('COMMIT');
        assert.equal((await going).ok, true);
        await d.c.query('COMMIT');
      } finally { await holder.end().catch(() => {}); await closeAll(d); }
      assert.equal(await door.effect(t), 1);
    });

    for (const k of rivals) {
      test(`LOCK: ${door.name}, then ${k.name}: the second waits on the project, nothing deadlocks, and it is answered`, async () => {
        const t = await fixture(door);
        const first = await opened(t.contractor), second = await opened(t.customer);
        let end;
        try {
          assert.equal((await settle(door.call(first.c, t))).ok, true, 'the door, done and not committed: it holds the project and the quote');
          const going = settle(k.go(second.c, t));
          assert.equal(await waitBlocked(second.pid), true, `${k.name} did not wait for the door`);
          assert.deepEqual(await queuedOn(second.pid), ['requests'], `${k.name} waited somewhere other than the project`);
          await first.c.query('COMMIT');
          end = await going;
          await second.c.query('COMMIT').catch(() => {});
        } finally { await closeAll(first, second); }
        assert.equal(end.ok, true, `${k.name} after the door: ${JSON.stringify(end)}`);
        assert.equal(await door.effect(t), 1, 'the door that came first stands');
      });

      test(`LOCK, the other order: ${k.name}, then ${door.name}: the door waits on the project holding nothing, no 40P01, and a named refusal`, async () => {
        const t = await fixture(door);
        const first = await opened(t.customer), second = await opened(t.contractor);
        let end;
        try {
          await k.go(first.c, t);                                         // done, not committed: it holds the project and the quote(s)
          const going = settle(door.call(second.c, t));
          assert.equal(await waitBlocked(second.pid), true, `the door did not wait for ${k.name}`);
          assert.deepEqual(await queuedOn(second.pid), ['requests'], 'the door waited somewhere other than the project');
          await first.c.query('COMMIT');
          end = await going;
        } finally { await closeAll(first, second); }
        // After a hire of this quote, a refusal of it, or a rival's hire (which turns it out), the offer is closed: never a deadlock, never done.
        assert.deepEqual(end, CLOSED, `the door after ${k.name}: ${JSON.stringify(end)}`);
        assert.equal(await door.effect(t), 0, 'a refused door left a step');
      });
    }
  }
});

describe('0513 LEG rows as the loader writes them are driven through the doors as the app role', () => {
  test('LEG, DB-LEGACY-ETL part 2: no dates, cost_* lines, a 900-character message, an agreed offer whose milestones do not add up — «حدد السعر», the details, the re-split', async () => {
    // A loaded offer: a price after a visit, no dates, the old four-way cost columns, no line rows, a long message.
    const t = await talk(0);
    await inEtl("UPDATE applications SET message = $2, cost_labour = 60000, cost_materials = 40000, duration_days = 0 WHERE id = $1", [t.q, 'ب'.repeat(900)]);
    const d = await day(10), e = await day(40);
    await setPrice(t, { price: 100000, start: d, end: e });
    assert.deepEqual([(await offerOf(t.q)).price, (await offerOf(t.q)).starts, (await offerOf(t.q)).message.length], [100000, d, 900]);
    await setDetails(t, { warranty: 'ضمان سنة', labels: [{ ordinal: 1, label: 'المصنعية' }, { ordinal: 2, label: 'المواد' }] });
    assert.deepEqual(await db.query('SELECT cost_labour::float AS l, cost_materials::float AS m FROM applications WHERE id = $1', [t.q]).then((r) => r.rows[0]), { l: 60000, m: 40000 });
    assert.deepEqual((await changesOf(t.q)).map((c) => [c.kind, c.changed]), [['priced', ['price', 'period']], ['details', ['warranty']]]);
    // An agreed offer whose milestones and parts do not add up, loaded.
    const u = await agreedMismatch({ parts: true });
    await resplit(u, { stages: FIX, lines: [{ ordinal: 1, amount: 110000 }, { ordinal: 2, amount: 70000 }] });
    assert.deepEqual((await stagesOf(u.q)).reduce((s, x) => s + x.amount, 0), 180000);
    // And the hire still passes on a re-split offer.
    assert.equal((await asApp(u.customer, "SELECT application_decide($1, 'approved') AS v", [u.q])).rows[0].v, 'approved');
    // DB-LEGACY-AGREED-HIRE: an agreed offer nobody re-split is hired as it is: nothing in this batch refuses the hire of a loaded offer.
    const w = await agreedMismatch();
    assert.equal((await asApp(w.customer, "SELECT application_decide($1, 'approved') AS v", [w.q])).rows[0].v, 'approved');
    assert.equal((await changesOf(w.q)).length, 0);
  });
});

describe('0513 G signatures, grants, the helper', () => {
  test('G: one of each function, a definer on the app\'s search path, the app\'s alone; the lock helper is nobody\'s to call', async () => {
    const want = [['quote_price_set', 'quote_price_set(uuid,numeric,text,jsonb,date,date,jsonb)'],
                  ['quote_details_set', 'quote_details_set(uuid,text,text,jsonb,jsonb)'], ['quote_amounts_resplit', 'quote_amounts_resplit(uuid,jsonb,jsonb)']];
    for (const [fn, sig] of want) {
      const { rows } = await db.query(`SELECT p.oid::regprocedure::text AS f, p.prosecdef AS definer, p.proconfig AS config
        FROM pg_proc p WHERE p.proname = $1 AND p.pronamespace = 'public'::regnamespace`, [fn]);
      assert.deepEqual(rows, [{ f: sig, definer: true, config: ['search_path=public'] }], fn);
      const g = (await db.query(`SELECT r AS role, has_function_privilege(r, $1, 'EXECUTE') AS can FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro']) r ORDER BY r`, [sig])).rows;
      assert.deepEqual(g.map((x) => `${x.role}:${x.can}`), ['mokawlon_app:true', 'mokawlon_ro:false', 'mokawlon_worker:false'], fn);
      assert.equal((await db.query('SELECT has_function_privilege($1, $2, $3) AS p', ['public', sig, 'EXECUTE'])).rows[0].p, false, `${fn}: PUBLIC`);
    }
    const lock = (await db.query("SELECT p.oid::regprocedure::text AS f, p.prosecdef AS definer FROM pg_proc p WHERE p.proname = 'offer_edit_lock' AND p.pronamespace = 'public'::regnamespace")).rows;
    assert.deepEqual(lock, [{ f: 'offer_edit_lock(uuid)', definer: false }]);
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro', 'public'])
      assert.equal((await db.query("SELECT has_function_privilege($1, 'offer_edit_lock(uuid)', 'EXECUTE') AS p", [role])).rows[0].p, false, `${role} may call the lock helper`);
    // DB-DT-NO-START (the owner, 23 Nov 2026: the start date is the schedule's, not a detail): «تحديث التفاصيل» has no date parameter at all.
    const dt = (await db.query("SELECT proargtypes::oid[]::regtype[]::text AS types FROM pg_proc WHERE proname = 'quote_details_set'")).rows[0].types;
    assert.equal(/date|timestamp|numeric/.test(dt), false, `quote_details_set takes ${dt}: a date, an instant or an amount is not a detail`);
    // The app role cannot reach it, even by name.
    const t = await talk(0);
    assert.equal((await refusal(() => asApp(t.contractor, 'SELECT offer_edit_lock($1)', [t.req])))?.code, '42501');
    // A call with nothing to go on writes nothing and is refused (the audit's «handed nothing»): no session, then no quote.
    assert.equal((await refusal(() => db.query('SELECT quote_price_set($1)', [t.req])))?.code, '42501');
    assert.equal((await refusal(() => db.query('SELECT quote_details_set($1)', [t.req])))?.code, '42501');
    assert.equal((await refusal(() => db.query('SELECT quote_amounts_resplit($1)', [t.req])))?.code, '42501');
    assert.equal(Number((await db.query('SELECT count(*) FROM offer_changes WHERE application_id = $1', [t.q])).rows[0].count), 0);
    // The three are not rounds: the round door's tables are untouched and applications' `negotiation` is not in their hands.
    for (const fn of ['quote_price_set', 'quote_details_set', 'quote_amounts_resplit']) {
      const src = (await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [fn])).rows[0].prosrc;
      assert.equal(/INSERT INTO negotiation_rounds|SET\s+negotiation\s*=/i.test(src), false, `${fn} writes a round or moves the negotiation`);
    }
  });

  test('G: the three doors hold no state of their own beyond the offer\'s rows: each leaves pending_offers_count for the reader (no such column is kept)', async () => {
    assert.equal(Number((await db.query("SELECT count(*) FROM pg_attribute WHERE attrelid = 'requests'::regclass AND attname = 'pending_offers_count' AND NOT attisdropped")).rows[0].count), 0,
      'a maintained counter needs a trigger that UPDATEs the project from a writer that holds only the quote (withdraw, account_delete): 40P01 against the round door (offrw-plan/b4/probe-pending-count-deadlock.out)');
    // The reader's question is served by the index applications already has: (request_id, status) leads applications_for_request.
    const def = (await db.query("SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'applications_for_request'")).rows[0].indexdef;
    assert.match(def, /\(request_id, status, /);
  });
});
