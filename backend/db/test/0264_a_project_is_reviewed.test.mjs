// منصة مقاولون — 0264: the moderator's decision tells the customer and announces the project
// to the contractors it fits (D21); the customer opens or closes their own (D5).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt. 030–036 are the named parts; 040–070 are
// the contractors the announcement chooses among.
const PH = {
  customer: '+966552180030', moderator: '+966552180031', blocked: '+966552180032', unavailable: '+966552180033',
  otherCity: '+966552180034', regionCity: '+966552180035', dead: '+966552180036',
};
const NAMES = { customer: 'سالم العتيبي', customerFirst: 'سالم', moderator: 'مشرف', blocked: 'محجوب', unavailable: 'غير متاح', otherCity: 'من جدة', regionCity: 'من المنطقة', dead: 'محذوف' };
// Thirty-one contractors, DECLARED one by one so the ledger lists what ships (c8, batch 36): a
// generator would assemble phone-shaped values nobody had looked at.
const CONTRACTOR_PHONES = [
  '+966552180040', '+966552180041', '+966552180042', '+966552180043', '+966552180044', '+966552180045',
  '+966552180046', '+966552180047', '+966552180048', '+966552180049', '+966552180050', '+966552180051',
  '+966552180052', '+966552180053', '+966552180054', '+966552180055', '+966552180056', '+966552180057',
  '+966552180058', '+966552180059', '+966552180060', '+966552180061', '+966552180062', '+966552180063',
  '+966552180064', '+966552180065', '+966552180066', '+966552180067', '+966552180068', '+966552180069',
  '+966552180070',
];
const contractorPhone = (i) => { const p = CONTRACTOR_PHONES[i]; if (!p) throw new Error(`no declared phone for contractor ${i}`); return p; };
let db, app, ids = {}, modSession, region, cityA, cityB, cityFar, tradeA, tradeB, tradeC, labelA;
// Trade A: 14 in cityA, i = 0..13 (newest first: created_at = now() - i minutes). Trade B: 14 in
// cityA, i = 14..27, and the two newest of B (14, 15) ALSO hold A. Trade C: 3 in cityA, i = 28..30.
const A = [...Array(14).keys()], B = [...Array(14).keys()].map((i) => i + 14), C = [28, 29, 30];
const con = [];

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  const phones = [...Object.values(PH), ...[...A, ...B, ...C].map(contractorPhone)];
  await cleanup(phones);
  region = (await db.query('SELECT id FROM cities WHERE is_region ORDER BY id LIMIT 1')).rows[0].id;
  [cityA, cityB] = (await db.query('SELECT id FROM cities WHERE NOT is_region AND region_id = $1 ORDER BY id LIMIT 2', [region])).rows.map((r) => r.id);
  cityFar = (await db.query('SELECT id FROM cities WHERE NOT is_region AND region_id <> $1 ORDER BY id LIMIT 1', [region])).rows[0].id;
  assert.ok(cityA && cityB && cityFar, 'the seeds hold a region with two cities and another region');
  const trades = (await db.query('SELECT id, label FROM trades ORDER BY id LIMIT 3')).rows;
  [tradeA, tradeB, tradeC] = trades.map((t) => t.id); labelA = trades[0].label;
  const mk = async (phone, name, { city = cityA, minutesAgo = 0, contractor = true } = {}) => {
    const id = (await db.query(`INSERT INTO accounts (phone, name, city_id, is_canary, created_at)
      VALUES ($1, $2, $3, true, now() - make_interval(mins => $4)) RETURNING id`, [phone, name, city, minutesAgo])).rows[0].id;
    if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    return id;
  };
  const holds = (id, trade, ordinal = 1) => db.query('INSERT INTO contractor_trades (account_id, trade_id, ordinal) VALUES ($1, $2, $3)', [id, trade, ordinal]);
  ids.customer = await mk(PH.customer, NAMES.customer, { contractor: false, city: cityA });
  ids.moderator = await mk(PH.moderator, NAMES.moderator, { contractor: false });
  for (const i of [...A, ...B, ...C]) {
    con[i] = await mk(contractorPhone(i), `مقاول ${i}`, { minutesAgo: i + 10 });
    if (A.includes(i)) await holds(con[i], tradeA);
    if (B.includes(i)) await holds(con[i], tradeB, A.includes(i) ? 2 : 1);
    if (C.includes(i)) await holds(con[i], tradeC);
  }
  await holds(con[14], tradeA, 2); await holds(con[15], tradeA, 2);
  // The excluded, every one of them NEWER than any chosen contractor, so an exclusion that
  // fails is visible: they would be picked first.
  ids.blocked = await mk(PH.blocked, NAMES.blocked, { minutesAgo: 1 }); await holds(ids.blocked, tradeA);
  // A block is set by the person it protects (`trg_blocks_own`), so the fixture says who.
  await asApp(ids.blocked, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.blocked, ids.customer]);
  ids.unavailable = await mk(PH.unavailable, NAMES.unavailable, { minutesAgo: 2 }); await holds(ids.unavailable, tradeA);
  await db.query('UPDATE contractor_profiles SET is_available = false WHERE account_id = $1', [ids.unavailable]);
  ids.otherCity = await mk(PH.otherCity, NAMES.otherCity, { minutesAgo: 3, city: cityFar }); await holds(ids.otherCity, tradeA);
  ids.regionCity = await mk(PH.regionCity, NAMES.regionCity, { minutesAgo: 4, city: cityB }); await holds(ids.regionCity, tradeA);
  ids.dead = await mk(PH.dead, NAMES.dead, { minutesAgo: 5 }); await holds(ids.dead, tradeA);
  await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.dead]);
  // The customer holds trade A too: a customer is never announced their own project.
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.customer]); await holds(ids.customer, tradeA);

  // A LIVE ELEVATION, the way 0243 builds one: a moderators row, a session, an elevation
  // naming the session (the family is derived by a trigger) — and asserted live.
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.moderator]);
  modSession = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days') RETURNING id`, [ids.moderator])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')`, [ids.moderator, modSession]);
  await app.query('BEGIN');
  await app.query("SELECT set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)", [ids.moderator, modSession]);
  assert.equal((await app.query('SELECT app_is_moderator() AS v')).rows[0].v, true, 'the moderator fixture is not elevated');
  await app.query('ROLLBACK');
});
async function cleanup(phones) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [phones]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => {
  if (db) await cleanup([...Object.values(PH), ...[...A, ...B, ...C].map(contractorPhone)]);
  await db?.end(); await app?.end();
});

const asApp = async (who, sql, params = [], session = null) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    if (session) await app.query("SELECT set_config('app.session_id',$1,true)", [session]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asMod = (sql, params = []) => asApp(ids.moderator, sql, params, modSession);
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
let n = 0;
const project = async ({ status = 'pending', city = cityA, trades = [tradeA, tradeB, tradeC], budgetMax = 60000, customer = ids.customer } = {}) => {
  const id = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, city_id, budget_max, published_at, reviewed_at, completed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', $3::request_status, $4, $5,
            CASE WHEN $3::request_status IN ('open','inProgress','completed') THEN now() END,
            CASE WHEN $3::request_status = 'rejected' THEN now() END,
            CASE WHEN $3::request_status = 'completed' THEN now() END) RETURNING id`,
    [customer, `d21-${++n}-${Date.now()}`, status, city, budgetMax])).rows[0].id;
  for (const [i, t] of trades.entries()) await db.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, $3)', [id, t, i + 1]);
  await db.query('DELETE FROM notifications WHERE target_id = $1', [id]);
  return id;
};
const decide = (id, status, note = null) => asMod('SELECT request_review($1, $2::request_status, $3) AS announced', [id, status, note]);
const FIT = 'مشروع جديد يناسب تخصصك', NEW_FOR_ALL = 'مشروع جديد على منصة مقاولون';
// `told` is the FIRST tier (0264's best fits) when it asks for the announcement's type, so every 0264 assertion below
// still reads exactly what it read; `toldTheRest` is 0392's second tier. Both are type `matchingProject`.
const told = async (id, type = 'matchingProject') => (await db.query(
  `SELECT account_id, title, body, actor_id, by_system FROM notifications WHERE target_id = $1 AND type = $2
      AND ($2 <> 'matchingProject' OR title = $3) ORDER BY created_at, account_id`, [id, type, FIT])).rows;
const toldTheRest = async (id) => (await db.query(
  `SELECT account_id, type::text AS type, title, body, actor_id, by_system FROM notifications WHERE target_id = $1 AND title = $2 ORDER BY account_id`, [id, NEW_FOR_ALL])).rows;
// What the second tier must reach, written as a plain query and not as the door writes it: every contractor profile that is
// available and live, not the customer, with no block either way — whatever the trade or the city.
const everyoneEligible = async (customer) => Number((await db.query(
  `SELECT count(*) FROM contractor_profiles cp JOIN accounts a ON a.id = cp.account_id
    WHERE cp.is_available AND a.id <> $1 AND a.deleted_at IS NULL AND account_is_live(a.id)
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = a.id AND b.blocked_id = $1) OR (b.blocker_id = $1 AND b.blocked_id = a.id))`, [customer])).rows[0].count);
const row = async (id) => (await db.query('SELECT status::text AS status, review_note, published_at, reviewed_by FROM requests WHERE id = $1', [id])).rows[0];
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const DETAILS = 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس';
// The door's excerpts: forty characters, or thirty when a note follows (0243's shape), cut back to the last whole word, with «…»
// (0454's notice_cut). The 40th code point of DETAILS is the space after «في» and the 30th is inside «ودورة».
const EXCERPT = { 40: 'بناء ملحق خارجي من غرفتين ودورة مياه في…', 30: 'بناء ملحق خارجي من غرفتين…' };
const excerpt = (max) => EXCERPT[max];

describe('0264 names, oracle, grants', () => {
  test('every refusal in both doors is named, and none is a real constraint', async () => {
    const { rows } = await db.query(`SELECT proname, count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises, count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
      FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
      WHERE proname IN ('request_review', 'request_set_open') GROUP BY 1 ORDER BY 1`);
    assert.equal(rows.length, 2);
    for (const r of rows) { assert.ok(Number(r.raises) >= 3, `${r.proname}: ${r.raises}`); assert.equal(Number(r.named), Number(r.raises), `${r.proname} has an unnamed raise`); }
    for (const name of ['moderator_elevated', 'decision_required', 'request_reviewable', 'open_required', 'request_is_yours', 'request_toggleable'])
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0, `${name} collides with a real constraint`);
  });
  test('a signed-in customer is not a moderator; a moderator finds no project where there is none — one answer', async () => {
    const id = await project();
    assert.deepEqual(await refusalOf(() => asApp(ids.customer, "SELECT request_review($1, 'open')", [id])), { code: '42501', constraint: 'moderator_elevated' });
    assert.equal((await row(id)).status, 'pending');
    for (const bad of [NOWHERE, await project({ status: 'inProgress' }), await project({ status: 'completed' })])
      assert.deepEqual(await refusalOf(() => decide(bad, 'open')), { code: '23503', constraint: 'request_reviewable' });
    const withdrawn = await project(); await db.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [withdrawn]);
    assert.deepEqual(await refusalOf(() => decide(withdrawn, 'open')), { code: '23503', constraint: 'request_reviewable' }, 'a withdrawn project was decided on');
    assert.equal((await told(withdrawn)).length + (await told(withdrawn, 'moderation')).length, 0);
    for (const s of ['pending', 'inProgress', 'completed', 'closed', null])
      assert.deepEqual(await refusalOf(() => decide(id, s)), { code: '22023', constraint: 'decision_required' }, String(s));
  });
  test('the doors are the app\'s alone', async () => {
    for (const sig of ['request_review(uuid,request_status,text)', 'request_set_open(uuid,boolean)']) {
      const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro`, [sig])).rows[0];
      assert.deepEqual(g, { app: true, worker: false, ro: false }, sig);
    }
  });
});

describe('0264 D21: the decision tells the customer and announces the project', () => {
  test('THE ANNOUNCEMENT: 5 trades, 12 newest per trade, once each, 25 in all, in the project\'s city — the excluded stay excluded', async () => {
    const id = await project();
    const announced = Number((await decide(id, 'open')).rows[0].announced);
    const r = await row(id);
    assert.equal(r.status, 'open'); assert.ok(r.published_at, 'open without published_at'); assert.equal(r.reviewed_by, ids.moderator);
    const t = await told(id);
    const rest = (await toldTheRest(id)).length;
    assert.equal(announced, 25 + rest, 'the door\'s own count, both tiers'); assert.equal(t.length, 25, 'the rows of the first tier');
    const who = new Set(t.map((x) => x.account_id));
    // The twelve newest of trade A's fourteen; the two oldest (12, 13) not.
    for (const i of A.slice(0, 12)) assert.ok(who.has(con[i]), `A's contractor ${i} was not told`);
    for (const i of [12, 13]) assert.ok(!who.has(con[i]), `A's contractor ${i} is the 13th/14th newest and was told`);
    // Everyone excluded, each of whom is NEWER than every contractor chosen.
    for (const [k, v] of Object.entries({ blocked: ids.blocked, unavailable: ids.unavailable, otherCity: ids.otherCity, regionCity: ids.regionCity, dead: ids.dead, customer: ids.customer }))
      assert.ok(!who.has(v), `${k} was announced the project`);
    // Each once, credited to the FIRST trade whose page of twelve holds them: 14 and 15 hold A
    // and B, but they are A's 15th and 16th newest and B's two newest, so B's words reach them
    // (Firebase read A's page of twelve, then B's, and skipped nobody twice). Nobody is told twice.
    assert.equal(who.size, 25, 'somebody was told twice');
    const cityName = (await db.query('SELECT name_ar FROM cities WHERE id = $1', [cityA])).rows[0].name_ar;
    const labelB = (await db.query('SELECT label FROM trades WHERE id = $1', [tradeB])).rows[0].label;
    const bodyFor = (label) => `تم نشر مشروع "${label}" في ${cityName} بميزانية حتى 60,000 ريال. قدّم عرضك الآن`;
    for (const [i, label] of [[0, labelA], [11, labelA], [14, labelB], [15, labelB], [25, labelB]]) {
      const x = t.find((y) => y.account_id === con[i]);
      assert.deepEqual([x.title, x.body, x.actor_id, x.by_system], ['مشروع جديد يناسب تخصصك', bodyFor(label), ids.customer, true], `contractor ${i}`);
    }
    // B's page of twelve is 14..25, all told; C fills the last slot with its newest, 28.
    for (const i of [...B.slice(0, 12), 28]) assert.ok(who.has(con[i]), `contractor ${i} was not told`);
    for (const i of [26, 27, 29, 30]) assert.ok(!who.has(con[i]), `contractor ${i} was told past the caps`);
    // And the customer, in the sibling doors' shape.
    const c = await told(id, 'moderation');
    assert.deepEqual(c.map((x) => [x.account_id, x.title, x.body, x.actor_id, x.by_system]),
      [[ids.customer, 'تم نشر مشروعك', `مشروعك "${excerpt(40)}" ظاهر الآن للمقاولين، وسيصلك عرض قريبًا`, ids.moderator, true]]);
  });
  test('a project is new ONCE: a second publication announces nobody (a re-publication of a legacy refusal; 0534)', async () => {
    const id = await project();
    const first = Number((await decide(id, 'open')).rows[0].announced);
    assert.equal(first, 25 + (await toldTheRest(id)).length);
    // 0534 (MOD-CANCEL): refusing a project that was PUBLISHED now CANCELS it (a moderator's cancel; the door asks for the reason), and a cancelled project is not
    // decided again, so the re-publication this test makes is of a LEGACY row: a refusal made before 0534, which is `rejected` with `published_at` set. It is
    // planted as the owner (the loader's mode), the way no door makes one any more.
    await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
    await db.query("UPDATE requests SET status = 'rejected', review_note = 'نحتاج صورًا للموقع' WHERE id = $1", [id]); await db.query('COMMIT');
    assert.equal(Number((await decide(id, 'open')).rows[0].announced), 0, 'a re-publication announced the project again');
    assert.equal((await told(id)).length, 25);
    assert.equal((await toldTheRest(id)).length, first - 25, 'a re-publication told the rest again');
    assert.equal((await told(id, 'moderation')).length, 2, 'the publication, and its re-publication: the planted refusal told nobody');
  });
  test('the place: a region reaches every city in it; no place reaches everyone; no budget, no budget words', async () => {
    const inRegion = await project({ city: region, trades: [tradeA], budgetMax: 0 });
    await decide(inRegion, 'open');
    let who = new Set((await told(inRegion)).map((x) => x.account_id));
    assert.ok(who.has(ids.regionCity), 'a contractor in another city of the region was left out'); assert.ok(!who.has(ids.otherCity), 'another region\'s contractor was told');
    const regionName = (await db.query('SELECT name_ar FROM cities WHERE id = $1', [region])).rows[0].name_ar;
    assert.equal((await told(inRegion))[0].body, `تم نشر مشروع "${labelA}" في ${regionName}. قدّم عرضك الآن`);
    const anywhere = await project({ city: null, trades: [tradeA] });
    await decide(anywhere, 'open');
    who = new Set((await told(anywhere)).map((x) => x.account_id));
    assert.ok(who.has(ids.otherCity) && who.has(ids.regionCity), 'a project with no place did not reach every city');
    assert.equal(who.size, 12, 'one trade: twelve, wherever they are');
    assert.equal((await told(anywhere))[0].body, `تم نشر مشروع "${labelA}" بميزانية حتى 60,000 ريال. قدّم عرضك الآن`);
  });
  test('a rejection records the note, trimmed and capped, and the customer reads it; an approval clears it', async () => {
    const id = await project();
    await decide(id, 'rejected', '  ' + 'أ'.repeat(600));
    let r = await row(id);
    assert.equal(r.status, 'rejected'); assert.equal(r.review_note.length, 500); assert.equal(r.published_at, null);
    let c = (await told(id, 'moderation')).at(-1);
    assert.equal(c.title, 'لم يتم نشر مشروعك'); assert.equal(c.body, `مشروعك "${excerpt(30)}": ${'أ'.repeat(80)}…`);
    await decide(id, 'rejected', null);
    c = (await told(id, 'moderation')).at(-1);
    assert.equal(c.body, `مشروعك "${excerpt(40)}" لم يُقبل. يمكنك تعديله وإعادة إرساله`);
    assert.equal((await row(id)).review_note, '');
    await decide(id, 'rejected', 'صور غير واضحة'); await decide(id, 'open', 'ignored on approval');
    r = await row(id);
    assert.equal(r.review_note, '', 'a rejection note survived the approval'); assert.equal(r.status, 'open');
  });
  test('THE EXCLUSIONS COME BEFORE THE PAGE OF TWELVE (Elsaid, 23 Sep): a trade whose twelve newest are unavailable reaches the ones behind them', async () => {
    // Firebase paged first and filtered after, so this project announced to nobody (c8's
    // build). Here the twelve newest of trade A step out; trade A has sixteen live holders in
    // the city (0–15), so the four behind the page — 12, 13, and 14/15 who hold A second — are
    // told, and they are exactly the four Firebase's page could never reach.
    const newest = A.slice(0, 12).map((i) => con[i]);
    await db.query('UPDATE contractor_profiles SET is_available = false WHERE account_id = ANY($1)', [newest]);
    try {
      const id = await project({ trades: [tradeA] });
      const announced = Number((await decide(id, 'open')).rows[0].announced);
      assert.equal((await told(id)).length, 4, 'the page was taken before the exclusions');
      assert.equal(announced, 4 + (await toldTheRest(id)).length);
      const who = new Set((await told(id)).map((x) => x.account_id));
      for (const i of A.slice(0, 12)) assert.ok(!who.has(con[i]), `unavailable contractor ${i} was told`);
      for (const i of [12, 13, 14, 15]) assert.ok(who.has(con[i]), `available contractor ${i}, behind the page, was not told`);
    } finally {
      await db.query('UPDATE contractor_profiles SET is_available = true WHERE account_id = ANY($1)', [newest]);
    }
  });
  test('EVERY OTHER CONTRACTOR IS TOLD TOO (owner, 10 Nov): any trade, any city, once — and the exclusions hold', async () => {
    const id = await project();
    const announced = Number((await decide(id, 'open')).rows[0].announced);
    const fits = await told(id), rest = await toldTheRest(id);
    const everyone = await everyoneEligible(ids.customer);
    assert.equal(fits.length, 25, 'the first tier is 0264\'s, unchanged');
    assert.equal(rest.length, everyone - 25, 'every eligible contractor is told, the 25 fits by their own words');
    assert.equal(announced, everyone, 'the door counts both tiers');
    const hears = new Set([...fits, ...rest].map((x) => x.account_id));
    assert.equal(hears.size, fits.length + rest.length, 'somebody heard of one project twice');
    assert.equal(hears.size, everyone);
    const restSet = new Set(rest.map((x) => x.account_id));
    // The ones the first tier left out — behind its page of twelve, past its cap of 25, another city — are in the second.
    for (const i of [12, 13, 26, 27, 29, 30]) assert.ok(restSet.has(con[i]), `contractor ${i} was not told the project is new`);
    assert.ok(restSet.has(ids.otherCity), 'a contractor in another region was not told: "all the contractors" has no place');
    // And the exclusions of the first tier hold for the second.
    for (const [k, v] of Object.entries({ blocked: ids.blocked, unavailable: ids.unavailable, dead: ids.dead, customer: ids.customer }))
      assert.ok(!hears.has(v), `${k} was announced the project`);
    // The words, the actor, the system mark, and the type that the existing «مشاريع جديدة» switch mutes.
    const cityName = (await db.query('SELECT name_ar FROM cities WHERE id = $1', [cityA])).rows[0].name_ar;
    const x = rest.find((y) => y.account_id === con[12]);
    assert.deepEqual([x.type, x.title, x.body, x.actor_id, x.by_system],
      ['matchingProject', NEW_FOR_ALL, `تم نشر مشروع "${labelA}" في ${cityName} بميزانية حتى 60,000 ريال. اطّلع عليه وقدّم عرضك`, ids.customer, true]);
    assert.ok(!x.body.includes('يناسب'), 'the second tier must not claim the project suits a trade it may not');
  });
  test('the second tier with no place and no budget says neither; a rejection or a re-publication tells the rest nothing', async () => {
    const id = await project({ city: null, trades: [tradeB], budgetMax: 0 });
    await decide(id, 'open');
    const rest = await toldTheRest(id);
    assert.ok(rest.length > 0);
    const labelB = (await db.query('SELECT label FROM trades WHERE id = $1', [tradeB])).rows[0].label;
    assert.ok(rest.every((y) => y.body === `تم نشر مشروع "${labelB}". اطّلع عليه وقدّم عرضك`), 'the first trade\'s name, no place, no budget words');
    const rejected = await project();
    await decide(rejected, 'rejected', 'ناقص');
    assert.equal((await toldTheRest(rejected)).length, 0, 'a project that was refused was announced');
    await decide(id, 'open');
    assert.equal((await toldTheRest(id)).length, rest.length, 'a second approval told the rest again');
  });
  test('a moderator deciding on their own project is told too, with no actor (0420; it was 0243\'s exception)', async () => {
    // The owner, 12 Nov 2026, first-hand: «send notifation». A notice never names its receiver as its actor
    // (notifications_check), so the moderator's own notice has none. The announcement is unchanged.
    const own = await project({ customer: ids.moderator, trades: [tradeA] });
    const ownAnnounced = Number((await decide(own, 'open')).rows[0].announced);
    assert.equal((await told(own)).length, 12);
    assert.equal(ownAnnounced, 12 + (await toldTheRest(own)).length);
    const moderation = await told(own, 'moderation');
    assert.deepEqual(moderation.map((r) => [r.account_id, r.title, r.actor_id, r.by_system]), [[ids.moderator, 'تم نشر مشروعك', null, true]]);
  });
});

describe('0264 D5: the customer closes and reopens, and the applicants with a stake are told', () => {
  // Filed pending, then moved (0262's fixture): `applications_check1/2` want the stamps.
  const quote = async (req, contractor, status = 'pending') => {
    const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`, [req, contractor])).rows[0].id;
    if (status === 'withdrawn') await db.query("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [q]);
    else if (status !== 'pending') await db.query("UPDATE applications SET status = $2::application_status, decided_at = now() WHERE id = $1", [q, status]);
  };
  test('close tells pending and hired quotes only; the same state again tells nobody; reopen announces nobody', async () => {
    const id = await project({ status: 'open' });
    await quote(id, con[0]); await quote(id, con[1], 'rejected'); await quote(id, con[2], 'withdrawn');
    assert.equal((await asApp(ids.customer, 'SELECT request_set_open($1, false) AS s', [id])).rows[0].s, 'closed');
    assert.equal((await row(id)).status, 'closed');
    let t = await told(id, 'requestUpdate');
    assert.deepEqual(t.map((x) => [x.account_id, x.title, x.body, x.actor_id, x.by_system]),
      [[con[0], 'تم إغلاق الطلب', `تم إغلاق طلب ${NAMES.customerFirst} الذي قدّمت عليه`, ids.customer, false]]);
    assert.equal((await asApp(ids.customer, 'SELECT request_set_open($1, false) AS s', [id])).rows[0].s, 'closed');
    assert.equal((await told(id, 'requestUpdate')).length, 1, 'closing a closed project told somebody');
    assert.equal((await asApp(ids.customer, 'SELECT request_set_open($1, true) AS s', [id])).rows[0].s, 'open');
    t = await told(id, 'requestUpdate');
    assert.deepEqual([t[1].title, t[1].body], ['تم إعادة فتح الطلب', `تمت إعادة فتح طلب ${NAMES.customerFirst} الذي قدّمت عليه`]);
    assert.equal((await told(id)).length, 0, 'a reopen announced «مشروع جديد»');
  });
  test('not yours and not there are ONE answer; only open/closed toggle; NULL is named', async () => {
    const id = await project({ status: 'open' });
    const stranger = await refusalOf(() => asApp(con[3], 'SELECT request_set_open($1, false)', [id]));
    const missing = await refusalOf(() => asApp(con[3], 'SELECT request_set_open($1, false)', [NOWHERE]));
    assert.deepEqual(stranger, missing); assert.deepEqual(stranger, { code: '23503', constraint: 'request_is_yours' });
    assert.equal((await row(id)).status, 'open');
    for (const st of ['pending', 'inProgress', 'completed', 'rejected']) {
      const other = await project({ status: st });
      assert.deepEqual(await refusalOf(() => asApp(ids.customer, 'SELECT request_set_open($1, false)', [other])), { code: '23514', constraint: 'request_toggleable' }, st);
    }
    assert.deepEqual(await refusalOf(() => asApp(ids.customer, 'SELECT request_set_open($1, NULL)', [id])), { code: '22023', constraint: 'open_required' });
    const withdrawn = await project({ status: 'open' }); await db.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [withdrawn]);
    assert.deepEqual(await refusalOf(() => asApp(ids.customer, 'SELECT request_set_open($1, false)', [withdrawn])), { code: '23503', constraint: 'request_is_yours' });
  });
  test('the loader closes anybody\'s project and tells nobody', async () => {
    const id = await project({ status: 'open' }); await quote(id, con[0]);
    assert.equal((await asEtl('SELECT request_set_open($1, false) AS s', [id])).rows[0].s, 'closed');
    assert.equal((await told(id, 'requestUpdate')).length, 0);
  });
});
