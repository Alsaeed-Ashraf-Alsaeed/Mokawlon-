// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// 0498: nobody publishes anything or contacts anyone without Nafath (the owner, 20 Nov 2026, first-hand: «no one can publish a
// project or a good or contacting anyone without nafath verficatIon», «so to publish a good or a project or to message anyone you
// have to verify through nafath first», «1- yes anythng should require nafath»).
//
//   S  the switch, read one way: on only for the JSON value true, for the new guards and the property advert's alike.
//   G  every guard is a trigger, armed: on its table, BEFORE, on its event, firing trg_needs_nafath with its argument.
//   C  created: each new publication and each new contact is refused to an unverified account (42501 nafath_required) and let
//      through for a verified one; with the switch off, nobody is asked.
//   P  put back before the public by its own account: a project reopened or sent back, a good, a property advert or a sponsored
//      ad edited, switched back on or taken back from sold or closed, a quote put back to pending by its contractor, a visit
//      proposed or confirmed. (Since 0510 the re-file door moves nothing: a withdrawn quote is answered `quote_withdrawn`, by
//      its own name and never by Nafath, and the guard is measured on the row as the other table writes are.)
//   N  not asked: the ETL, a session that names no account, a moderator's decision, the other party's move, a take-down.
//
// The table writes are made on the owner's connection with the actor set, as 0245 does: they measure the triggers. The doors
// that are definers (conversation_open, message_send, application_round, application_visit, application_requote,
// request_set_open, request_resubmit, request_invite, contractor_contacted) are called as the app role, signed in.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q498-${process.pid}-`;
const ON = '{"requiredForPublishers": true}';
const NAFATH = { code: '42501', constraint: 'nafath_required' };
let db, app, n = 0, hadSwitch;

// S4 of the shared server's after-migrate.sql, READ FROM THE FILE, so what this runs is what a deploy runs.
const AFTER_MIGRATE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'staging', 'after-migrate.sql'), 'utf8');
const S4s = AFTER_MIGRATE.match(/INSERT INTO app_config \(key, value, note, is_public\)\nVALUES \('nafath'[\s\S]*?SELECT key, value FROM app_config WHERE key = 'nafath';/g);
const S4 = S4s?.length === 1 ? S4s[0] : null;

/** Several statements in ONE transaction, as `role` (the ETL, or a person), the first row's id passed to later steps. */
const inOne = async (role, who, steps) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', $1, true), set_config('app.account_id', $2, true)", [role, who ?? '']);
    let first;
    for (const [sql, params] of steps) {
      const r = await db.query(sql, typeof params === 'function' ? params(first) : params ?? []);
      first ??= r.rows[0]?.id;
    }
    await db.query('COMMIT');
    return first;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const inEtl = (sql, params = []) => inOne('etl', null, [[sql, params]]);
const asActor = (who, sql, params = []) => inOne('user', who, [[sql, params]]);
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** 0511 (L4): request_resubmit and request_edit_tells_applicants have no caller, and EXECUTE is revoked from every app-facing role. What these tests hold is
 *  the BODY, so it is called as the owner role (the definer runs as its owner either way), with the session settings the API gives a request. */
const asBody = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** null when the write went through, else what refused it. */
const refusal = async (fn) => {
  try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; }
};
const switchTo = async (value) => {
  await db.query("DELETE FROM app_config WHERE key = 'nafath'");
  if (value !== null) await db.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1::jsonb)", [value]);
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine}) OR actor_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM rate_limits WHERE scope = 'request_flip' AND key IN (SELECT id::text FROM requests WHERE customer_id IN (${mine}))`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM properties WHERE owner_id IN (${mine})`,
    `DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  // The switch is global, so its old value is put back in `after` whatever happens.
  hadSwitch = (await db.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows[0] ?? null;
  await cleanup();
});
after(async () => {
  if (db) {
    await db.query("DELETE FROM app_config WHERE key = 'nafath'");
    if (hadSwitch) await db.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1)", [hadSwitch.value]);
    await cleanup();
  }
  await db?.end(); await app?.end();
});

// `canary` false for a contractor the directory must show (an invitation and «تواصل» ask for one): it leaves canaries out.
const mk = async (name, { contractor = false, verified = false, canary = true } = {}) => {
  const id = await inEtl(
    'INSERT INTO accounts (legacy_phone, name, is_canary, nafath_verified_at) VALUES ($1, $2, $3, $4) RETURNING id',
    [`${TAG}${++n}`, name, canary, verified ? new Date() : null]);
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const city = async () => (await db.query('SELECT id, region_id FROM cities ORDER BY id LIMIT 1')).rows[0];

// Each publication, as its owner would make it: `role` 'user' is the person acting; 'etl' a fixture.
const REQUEST = [`INSERT INTO requests (customer_id, slug, details) VALUES ($1, $2, 'تشطيب شقة من ثلاث غرف') RETURNING id`];
const project = (who, role = 'user') => inOne(role, who, [[REQUEST[0], [who, `${TAG}${++n}`]]]);
const openProject = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'تشطيب شقة من ثلاث غرف', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
const good = (who, role = 'user') => inOne(role, who, [
  [`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
    VALUES ($1, $2, 'إسمنت مقاوم', 'cement', 'sale', 'sale', 22, true) RETURNING id`, [who, `${TAG}${++n}`]],
  [`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q497-' || $2 || '.webp')`,
    (id) => [id, `${n}`]],
]);
const advert = (who, role = 'user') => inOne(role, who, [
  [`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, ad_license_number,
                            ad_license_expiry, status)
    VALUES ($1, $2, 'فيلا للبيع في حي النرجس', 'villa', 'sale', 'sale', 400, '7000012345',
            (now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'pending') RETURNING id`, [who, `${TAG}${++n}`]],
  [`INSERT INTO property_images (property_id, ordinal, url)
    VALUES ($1, 1, 'https://x/1.webp'), ($1, 2, 'https://x/2.webp'), ($1, 3, 'https://x/3.webp')`, (id) => [id]],
]);
const ad = async (who, role = 'user') => {
  const c = await city();
  return inOne(role, who, [[`INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
    VALUES ($1, $2, 'إعلان للاختبار', $3, $4) RETURNING id`, [who, `${TAG}${++n}`, c.id, c.region_id]]]);
};
const quote = async (contractor, req, role = 'user') => inOne(role, contractor, [[
  `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 10000) RETURNING id`,
  [req, contractor]]]);
const chat = async (who, other) => (await asApp(who, 'SELECT conversation_open($1) AS id', [other])).rows[0].id;
const say = (who, conv, text) => asApp(who, 'SELECT id FROM message_send($1, $2, NULL)', [conv, text]);
const approve = (table, id) => inEtl(`UPDATE ${table} SET status = 'approved', reviewed_at = now(),
                                        expires_at = now() + interval '30 days' WHERE id = $1`, [id]);

describe('0498 nobody publishes anything or contacts anyone without Nafath', () => {
  test('S: the switch is on only for the JSON value true, and every guard reads it that way', async () => {
    const plain = await mk('عميل');
    const cases = [
      [null, false], ['{}', false], [ON, true], ['{"requiredForPublishers": false}', false],
      ['{"requiredForPublishers": "true"}', false], ['{"requiredForPublishers": 1}', false],
      ['{"requiredForPublishers": null}', false], ['{"requiredForPublishers": [true]}', false],
      ['{"requiredForPublishers": {"on": true}}', false],
    ];
    for (const [value, want] of cases) {
      await switchTo(value);
      assert.equal((await db.query('SELECT nafath_required() AS v')).rows[0].v, want, `app_config nafath = ${value}`);
      assert.equal((await asApp(plain, 'SELECT nafath_stops_me() AS v')).rows[0].v, want, `the caller stopped, at ${value}`);
    }
    // The string "true", which the property guard's old `::boolean` took as on: now off for it as for the rest, so an
    // unverified advertiser publishes, and the same advertiser is refused at the JSON value true.
    await switchTo('{"requiredForPublishers": "true"}');
    assert.ok(await advert(plain), 'the property guard read the string "true" as on');
    await switchTo(ON);
    assert.deepEqual(await refusal(() => advert(plain)), NAFATH);
  });

  test('G: every guard is an armed trigger, BEFORE its event, firing trg_needs_nafath with the owner column it asks', async () => {
    const { rows } = await db.query(
      `SELECT c.relname AS t, g.tgname AS name, g.tgtype::int AS type,
              encode(g.tgargs, 'escape') AS args, g.tgqual IS NOT NULL AS has_when
         FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid
        WHERE g.tgfoid = 'trg_needs_nafath'::regproc AND NOT g.tgisinternal AND g.tgenabled = 'O'
        ORDER BY 1, 2`);
    // tgtype: 1 ROW, 2 BEFORE, 4 INSERT, 16 UPDATE. Each guard fires before the row lands, on one event.
    const shape = rows.map((r) => [r.t, r.name, (r.type & 2) === 2 ? 'before' : 'after',
      (r.type & 4) ? 'insert' : (r.type & 16) ? 'update' : '?', r.args.replace(/\\000$/, ''), r.has_when]);
    assert.deepEqual(shape, [
      ['applications', 'applications_needs_nafath', 'before', 'insert', '', false],
      ['applications', 'applications_refile_needs_nafath', 'before', 'update', 'contractor_id', true],
      ['applications', 'applications_visit_needs_nafath', 'before', 'update', '', true],
      ['conversations', 'conversations_needs_nafath', 'before', 'insert', '', false],
      ['listings', 'listings_needs_nafath', 'before', 'insert', '', false],
      ['listings', 'listings_republish_needs_nafath', 'before', 'update', 'owner_id', true],
      ['messages', 'messages_needs_nafath', 'before', 'insert', '', false],
      ['negotiation_rounds', 'negotiation_rounds_needs_nafath', 'before', 'insert', '', false],
      ['properties', 'properties_republish_needs_nafath', 'before', 'update', 'owner_id', true],
      ['request_invitations', 'request_invitations_needs_nafath', 'before', 'insert', '', false],
      ['requests', 'requests_needs_nafath', 'before', 'insert', '', false],
      ['requests', 'requests_republish_needs_nafath', 'before', 'update', 'customer_id', true],
      ['sponsored_ads', 'sponsored_ads_needs_nafath', 'before', 'insert', '', false],
      ['sponsored_ads', 'sponsored_ads_republish_needs_nafath', 'before', 'update', 'publisher_id', true],
    ]);
    // The edit guards read the `pending` their table's `_publish` trigger makes of an edit only if they fire after it.
    for (const t of ['listings', 'properties', 'sponsored_ads']) {
      const names = (await db.query(
        `SELECT g.tgname FROM pg_trigger g WHERE g.tgrelid = $1::regclass AND NOT g.tgisinternal
            AND (g.tgtype::int & 2) = 2 AND (g.tgtype::int & 16) = 16 ORDER BY g.tgname`, [t])).rows.map((r) => r.tgname);
      assert.ok(names.indexOf(`${t}_publish`) >= 0 && names.indexOf(`${t}_publish`) < names.indexOf(`${t}_republish_needs_nafath`),
        `${t}: the guard fires before ${t}_publish, so an edit passes with the status it came with (${names.join(', ')})`);
    }
  });

  test('C: every new publication and every new contact is refused to an unverified account, and not to a verified one', async () => {
    await switchTo(null);
    const plain = await mk('عميل'), sure = await mk('عميل موثّق', { verified: true });
    const builder = await mk('مقاول', { contractor: true });
    const sureBuilder = await mk('مقاول موثّق', { contractor: true, verified: true, canary: false });
    const someone = await mk('شخص آخر', { verified: true });
    // Made while the switch is off: what the doors below need to stand on.
    const req = await openProject(sure), plainReq = await openProject(plain);
    const q = await quote(sureBuilder, plainReq, 'etl');
    const conv = await chat(sure, plain);
    await switchTo(ON);

    const doors = [
      ['a project', (who) => project(who)],
      ['a good', (who) => good(who)],
      ['a property advert', (who) => advert(who)],
      ['a sponsored ad', (who) => ad(who)],
      ['a chat', (who) => chat(who, someone)],
    ];
    for (const [what, door] of doors) {
      assert.deepEqual(await refusal(() => door(plain)), NAFATH, `${what}: an unverified account went through`);
      assert.equal(await refusal(() => door(sure)), null, `${what}: a verified account was refused`);
    }
    // A message, in a thread opened before: the unverified side cannot write in it, the verified side can.
    assert.deepEqual(await refusal(() => say(plain, conv, 'مرحبا')), NAFATH, 'a message from an unverified account');
    assert.equal(await refusal(() => say(sure, conv, 'مرحبا')), null, 'a message from a verified account');
    // A quote, on a project open to quotes.
    assert.deepEqual(await refusal(() => quote(builder, req)), NAFATH, 'a quote from an unverified contractor');
    assert.equal(await refusal(() => quote(sureBuilder, req)), null, 'a quote from a verified contractor');
    // A price round: the unverified customer's counter is refused, the verified contractor's goes through.
    const round = (who, price) => asApp(who, "SELECT application_round($1, 'counter', $2, 0, 'سعر آخر')", [q, price]);
    assert.deepEqual(await refusal(() => round(plain, 9000)), NAFATH, 'a price round from an unverified customer');
    assert.equal(await refusal(() => round(sureBuilder, 9500)), null, 'a price round from a verified contractor');
    // An invitation to quote: the customer's.
    const invite = (who, project_) => asApp(who, 'SELECT request_invite($1, $2) AS v', [project_, sureBuilder]);
    assert.deepEqual(await refusal(() => invite(plain, plainReq)), NAFATH, 'an invitation from an unverified customer');
    const other = await openProject(sure);
    assert.equal(await refusal(() => invite(sure, other)), null, 'an invitation from a verified customer');
    // «تواصل»: asked first, before the contractor is read.
    const contacted = (who) => asApp(who, 'SELECT contractor_contacted($1) AS n', [sureBuilder]);
    assert.deepEqual(await refusal(() => contacted(plain)), NAFATH, '«تواصل» from an unverified account');
    assert.equal(await refusal(() => contacted(sure)), null, '«تواصل» from a verified account');

    // A hire opens the pair's chat inside application_decide, so it is a contact too: refused to the unverified customer,
    // whose project and quote stay as they were, and made by a verified one.
    const hire = (who, quoteId) => asApp(who, "SELECT application_decide($1, 'approved')", [quoteId]);
    assert.deepEqual(await refusal(() => hire(plain, q)), NAFATH, 'a hire by an unverified customer');
    assert.deepEqual((await db.query(
      `SELECT a.status::text AS quote, r.status::text AS project FROM applications a JOIN requests r ON r.id = a.request_id
        WHERE a.id = $1`, [q])).rows[0], { quote: 'pending', project: 'open' }, 'the refused hire changed something');
    const sureQuote = (await db.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2',
      [req, sureBuilder])).rows[0].id;
    assert.equal(await refusal(() => hire(sure, sureQuote)), null, 'a hire by a verified customer');

    // The switch off: nobody is asked, the unverified included.
    await switchTo(null);
    for (const [what, door] of doors) assert.equal(await refusal(() => door(plain)), null, `${what}, the switch off`);
    assert.equal(await refusal(() => say(plain, conv, 'مرحبا')), null, 'a message, the switch off');
  });

  test('P: put back before the public by its own unverified account is refused; by a verified one it is not', async () => {
    await switchTo(null);
    const plain = await mk('مالك'), sure = await mk('مالك موثّق', { verified: true });
    const builder = await mk('مقاول', { contractor: true }), sureBuilder = await mk('مقاول موثّق', { contractor: true, verified: true });
    const customer = await mk('عميل موثّق', { verified: true });
    const both = async (make) => [await make(plain), await make(sure)];
    // A project closed by its customer, and one a moderator refused.
    const [closedP, closedS] = await both(async (who) => {
      const id = await openProject(who);
      await asApp(who, 'SELECT request_set_open($1, false)', [id]);
      return id;
    });
    const [refusedP, refusedS] = await both(async (who) => {
      const id = await project(who, 'etl');
      await inEtl("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [id]);
      return id;
    });
    // A good, an advert and an ad, approved and then switched off; a good sold and an advert closed.
    const [offGoodP, offGoodS] = await both(async (who) => {
      const id = await good(who, 'etl'); await approve('listings', id);
      await asActor(who, 'UPDATE listings SET is_active = false WHERE id = $1', [id]);
      return id;
    });
    const [soldP, soldS] = await both(async (who) => {
      const id = await good(who, 'etl'); await approve('listings', id);
      await asActor(who, "UPDATE listings SET deal_status = 'sold' WHERE id = $1", [id]);
      return id;
    });
    const [offAdvertP, offAdvertS] = await both(async (who) => {
      const id = await advert(who, 'etl'); await approve('properties', id);
      await asActor(who, 'UPDATE properties SET is_active = false WHERE id = $1', [id]);
      return id;
    });
    const [closedAdvertP, closedAdvertS] = await both(async (who) => {
      const id = await advert(who, 'etl'); await approve('properties', id);
      await asActor(who, "UPDATE properties SET deal_status = 'closed' WHERE id = $1", [id]);
      return id;
    });
    const [offAdP, offAdS] = await both(async (who) => {
      const id = await ad(who, 'etl'); await approve('sponsored_ads', id);
      await asActor(who, 'UPDATE sponsored_ads SET is_active = false WHERE id = $1', [id]);
      return id;
    });
    // An approved good and ad, edited: their `_publish` trigger sends the edit back to `pending`.
    const [liveGoodP, liveGoodS] = await both(async (who) => { const id = await good(who, 'etl'); await approve('listings', id); return id; });
    const [liveAdP, liveAdS] = await both(async (who) => { const id = await ad(who, 'etl'); await approve('sponsored_ads', id); return id; });
    const [liveAdvertP, liveAdvertS] = await both(async (who) => { const id = await advert(who, 'etl'); await approve('properties', id); return id; });
    // A quote each contractor withdrew, and one each a visit is proposed on, on a verified customer's open project.
    const req = await openProject(customer);
    const [goneP, goneS] = [await quote(builder, req, 'etl'), await quote(sureBuilder, req, 'etl')];
    await asApp(builder, 'SELECT application_withdraw($1)', [goneP]);
    await asApp(sureBuilder, 'SELECT application_withdraw($1)', [goneS]);
    const req2 = await openProject(customer);
    const [visitP, visitS] = [await quote(builder, req2, 'etl'), await quote(sureBuilder, req2, 'etl')];
    await switchTo(ON);

    const moves = [
      ['a project reopened', (who, id) => asApp(who, 'SELECT request_set_open($1, true)', [id]), closedP, closedS],
      ['a refused project sent back', (who, id) => asBody(who, 'SELECT request_resubmit($1)', [id]), refusedP, refusedS],
      ['a good switched back on', (who, id) => asActor(who, 'UPDATE listings SET is_active = true WHERE id = $1', [id]), offGoodP, offGoodS],
      ['a good taken back from sold', (who, id) => asActor(who, "UPDATE listings SET deal_status = 'available' WHERE id = $1", [id]), soldP, soldS],
      ['a good edited', (who, id) => asActor(who, "UPDATE listings SET title = 'إسمنت مقاوم للكبريتات' WHERE id = $1", [id]), liveGoodP, liveGoodS],
      ['an advert switched back on', (who, id) => asActor(who, 'UPDATE properties SET is_active = true WHERE id = $1', [id]), offAdvertP, offAdvertS],
      ['an advert taken back from closed', (who, id) => asActor(who, "UPDATE properties SET deal_status = 'available' WHERE id = $1", [id]), closedAdvertP, closedAdvertS],
      ['an advert edited', (who, id) => asActor(who, "UPDATE properties SET title = 'فيلا واسعة للبيع' WHERE id = $1", [id]), liveAdvertP, liveAdvertS],
      ['an ad switched back on', (who, id) => asActor(who, 'UPDATE sponsored_ads SET is_active = true WHERE id = $1', [id]), offAdP, offAdS],
      ['an ad edited', (who, id) => asActor(who, "UPDATE sponsored_ads SET title = 'إعلان معدّل' WHERE id = $1", [id]), liveAdP, liveAdS],
    ];
    for (const [what, move, mineP, mineS] of moves) {
      assert.deepEqual(await refusal(() => move(plain, mineP)), NAFATH, `${what}, by an unverified owner`);
      assert.equal(await refusal(() => move(sure, mineS)), null, `${what}, by a verified owner`);
    }
    // The edits reached `pending` (the `_publish` triggers), so the guard read the status the edit made.
    for (const [t, id] of [['listings', liveGoodS], ['properties', liveAdvertS], ['sponsored_ads', liveAdS]]) {
      assert.equal((await db.query(`SELECT status::text AS s FROM ${t} WHERE id = $1`, [id])).rows[0].s, 'pending', `${t}: the edit`);
    }
    // A quote its contractor withdrew. Since 0510 the re-file door moves nothing (a withdrawn quote stays closed, the owner,
    // 23 Nov 2026), so it writes nothing for the guard to ask about: both contractors are answered by the quote's own name,
    // never sent to Nafath for a move nobody can make, and nothing moves.
    const requote = (whom, id) => asApp(whom, 'SELECT application_requote($1)', [id]);
    const WITHDRAWN = { code: '23514', constraint: 'quote_withdrawn' };
    assert.deepEqual(await refusal(() => requote(builder, goneP)), WITHDRAWN, 'a re-file by an unverified contractor');
    assert.deepEqual(await refusal(() => requote(sureBuilder, goneS)), WITHDRAWN, 'a re-file by a verified contractor');
    // The guard under the door is still armed: the row put back to pending as its contractor, written as the table writes
    // above are, is asked.
    const back = (whom, id) => asActor(whom, "UPDATE applications SET status = 'pending' WHERE id = $1", [id]);
    assert.deepEqual(await refusal(() => back(builder, goneP)), NAFATH, 'a quote put back to pending by its unverified contractor');
    assert.equal(await refusal(() => back(sureBuilder, goneS)), null, 'a quote put back to pending by its verified contractor');
    // A site visit proposed by the contractor, and one the customer proposes and the contractor confirms.
    const soon = new Date(Date.now() + 3 * 86400e3).toISOString();
    const visit = (whom, id, status, at = null) =>
      asApp(whom, 'SELECT application_visit($1, $2::visit_status, $3::timestamptz)', [id, status, at]);
    assert.deepEqual(await refusal(() => visit(builder, visitP, 'proposed', soon)), NAFATH, 'a visit proposed by an unverified contractor');
    assert.equal(await refusal(() => visit(sureBuilder, visitS, 'proposed', soon)), null, 'a visit proposed by a verified contractor');
    await visit(customer, visitP, 'proposed', soon);
    assert.deepEqual(await refusal(() => visit(builder, visitP, 'confirmed')), NAFATH, 'a visit confirmed by an unverified contractor');
  });

  test('N: the ETL, a session with no account, a moderator, the other party and a take-down are not asked', async () => {
    await switchTo(ON);
    const plain = await mk('مالك'), builder = await mk('مقاول', { contractor: true });
    const customer = await mk('عميل موثّق', { verified: true });
    const sureBuilder = await mk('مقاول موثّق', { contractor: true, verified: true });
    // The ETL loads history, and a session that names no account is the system's.
    assert.ok(await project(plain, 'etl'), 'the ETL was asked');
    assert.ok(await inOne('user', null, [[REQUEST[0], [plain, `${TAG}${++n}`]]]), 'a session with no account was asked');
    // Somebody else's decision is theirs, not the owner's, even when they are not verified themselves: a verified customer's
    // refused project put back on the board by an account that is not its customer (what a moderator's approval is).
    const req = await project(customer, 'etl');
    await inEtl("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [req]);
    assert.equal(await refusal(() => asActor(plain, "UPDATE requests SET status = 'open', published_at = now() WHERE id = $1", [req])), null,
      'a decision by somebody other than the owner was taken as the owner\'s');
    // The other party's move: an unverified customer bringing back a verified contractor's turned-down quote.
    const req2 = await openProject(plain);
    const q = await quote(sureBuilder, req2, 'etl');
    await asApp(plain, "SELECT application_decide($1, 'rejected')", [q]);
    assert.equal(await refusal(() => asApp(plain, "SELECT application_decide($1, 'pending')", [q])), null,
      'the customer\'s move on a quote was taken as the contractor\'s');
    // Take-downs, by the unverified owner: a project closed, a good switched off and marked sold, a quote withdrawn.
    const mineReq = await openProject(plain);
    assert.equal(await refusal(() => asApp(plain, 'SELECT request_set_open($1, false)', [mineReq])), null, 'closing a project');
    const g = await good(plain, 'etl'); await approve('listings', g);
    assert.equal(await refusal(() => asActor(plain, 'UPDATE listings SET is_active = false WHERE id = $1', [g])), null, 'switching a good off');
    assert.equal(await refusal(() => asActor(plain, "UPDATE listings SET deal_status = 'sold' WHERE id = $1", [g])), null, 'marking a good sold');
    const q3 = await quote(builder, await openProject(customer), 'etl');
    assert.equal(await refusal(() => asApp(builder, 'SELECT application_withdraw($1)', [q3])), null, 'withdrawing a quote');
  });
});

describe('0498 S4: the shared server turns the switch on at every deploy (after-migrate.sql)', () => {
  test('one statement, found in the file; it turns the switch on, keeps the row\'s other fields, and runs again unchanged', async () => {
    assert.ok(S4, 'S4 is not in after-migrate.sql exactly once');
    const run = async () => { await db.query('BEGIN'); try { await db.query(S4); await db.query('COMMIT'); } catch (e) { await db.query('ROLLBACK'); throw e; } };
    const row = async () => (await db.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows.map((r) => r.value);
    await switchTo(null);
    await run();
    assert.deepEqual(await row(), [{ requiredForPublishers: true }]);
    assert.equal((await db.query('SELECT nafath_required() AS v')).rows[0].v, true, 'the row S4 writes does not turn the guards on');
    await run();
    assert.deepEqual(await row(), [{ requiredForPublishers: true }], 'a second deploy changed the row');
    // Turned off by hand in the meantime, with a field of its own: the deploy turns it back on and keeps the field.
    await switchTo('{"requiredForPublishers": false, "kept": 1}');
    await run();
    assert.deepEqual(await row(), [{ requiredForPublishers: true, kept: 1 }]);
    await switchTo(null);
  });
});
