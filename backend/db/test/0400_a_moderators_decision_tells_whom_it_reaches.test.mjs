// منصة مقاولون — 0400 (NOTIFY-ALL D): a moderator's decision tells whom it reaches.
//
//   D1  report_restore is Decision W's, as report_resolve is: a moderator tied to either party is refused (`report_routed`,
//       42501) before anything else is answered or written. Asked of the DOOR, case by case, beside report_resolve's own answer.
//   D2  a restore tells the REPORTER «أُعيد النظر في بلاغك», the way a closing tells them «راجعنا بلاغك»: the same tap, never
//       the outcome, told once as the closing is (a notice carries no report id: once for each tap since the report was filed).
//   D3  a review taken down (review_delete, or a report's takedown) or put back (report_restore) tells the account it is ABOUT.
//   D4  a project turned down while open, or approved again, tells the contractors with a PENDING quote on it.
// The four definers are their previous bodies with the blocks that name 0400 inserted and nothing else (0301's method).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const read = (name) => readFileSync(join(MIGRATIONS, name), 'utf8');

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt. (Each test file has a
// prefix of its own: a file's cleanup deletes every account under it, and the files may run side by side.)
const PREFIX = '+9665597';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

// The words, written down independently of the migration: they are the contract the apps render.
const CLOSE_TITLE = 'راجعنا بلاغك';
const BACK_TITLE = 'أُعيد النظر في بلاغك';
const BACK_BODY = (what) => `أعاد فريق مقاولون النظر في بلاغك عن ${what}. شكرًا لك.`;
const REMOVED = { title: 'أُزيل أحد التقييمات من ملفك', body: 'أزالت الإدارة أحد التقييمات من ملفك بعد المراجعة.' };
const RETURNED = { title: 'أُعيد أحد التقييمات إلى ملفك', body: 'أعادت الإدارة أحد التقييمات إلى ملفك بعد المراجعة.' };
const STOPPED = { title: 'لم يعد الطلب متاحًا', body: 'لم يعد الطلب الذي قدّمت عليه متاحًا.' };
const AGAIN = { title: 'عاد الطلب متاحًا', body: 'عاد الطلب الذي قدّمت عليه متاحًا.' };
// 0534 (MOD-CANCEL, W2, the owner's words of 30 Nov): a published project refused is CANCELLED, and each pending quote's contractor is told so, once, opening «عروضي»:
// STOPPED is now what a project that was only HIDDEN says (a report's takedown of a completed project), and this is what the review door's refusal says.
const CANCELLED = { title: 'تم إلغاء المشروع', body: 'تم إلغاء المشروع الذي قدّمت عليه بقرار من المشرف، وأُلغي عرضك.' };
const SECRET_NOTE = 'ملاحظة-سرية-400-للمشرف';
const OWNER_TITLES = ['تم إخفاء محتوى لك بعد مراجعة بلاغ', 'أُعيد محتواك بعد المراجعة', 'تم حذف تقييمك بعد المراجعة'];

let db, app, worker;
const ids = [];
const modSession = new Map();
let n = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await cleanup();
});
after(async () => {
  try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); }
});

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await inEtl('DELETE FROM accounts WHERE phone LIKE $1', [`${PREFIX}%`]);
}
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** As an elevated moderator, on the app role: the way the API reaches a moderator's door. */
const asMod = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
      [who, modSession.get(who) ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

const mk = async (name, { contractor = false } = {}) => {
  const id = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  ids.push(id);
  return id;
};
/** A listed moderator on a live sign-in who has stepped up for an hour. */
const moderator = async (name = 'مشرف') => {
  const id = await mk(name);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id, s.id, s.family_id]);
  modSession.set(id, s.id);
  return id;
};
const forget = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
const COLS = 'type::text, title, body, target_type::text, target_id, opens::text, actor_id, by_system';
const titled = async (who, title) => (await db.query(`SELECT ${COLS} FROM notifications WHERE account_id = $1 AND title = $2 ORDER BY id`, [who, title])).rows;
const everything = async (who) => (await db.query(`SELECT ${COLS} FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
const noticeCount = async () => (await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1)', [ids])).rows[0].n;
const said = (t, body) => ({ type: 'moderation', title: t, body, target_type: null, target_id: null, opens: null, actor_id: null, by_system: true });

// ---- fixtures: a row of each kind a report can take down -------------------------------------------------------------------
const project = async (customer, { status = 'open', published = true } = {}) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at)
   VALUES ($1, $2, 'ترميم حمامات شقة', $3::request_status, CASE WHEN $4 THEN now() END, CASE WHEN $3 <> 'pending' THEN now() END, CASE WHEN $3 = 'completed' THEN now() END) RETURNING id`,
  [customer, `c400-${process.pid}-${++n}`, status, published])).rows[0].id;
// 0534 (MOD-CANCEL): a report's takedown of a project that was PUBLISHED and is open CANCELS it, and a cancelled project is never put back (`restore_cancelled`).
// What D2 holds is the REPORTER's notice at a restore, so the project it takes down and restores is one a takedown only HIDES: a COMPLETED one.
const HIDE_ONLY = { status: 'completed' };
const quote = async (req, contractor, status = 'pending') => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
   VALUES ($1, $2, 'عرض', 300000, $3::application_status, CASE WHEN $3 = 'rejected' THEN now() END, CASE WHEN $3 = 'withdrawn' THEN now() END) RETURNING id`,
  [req, contractor, status])).rows[0].id;
const property = async (owner) => {
  await db.query('BEGIN');
  try {
    const { rows: [r] } = await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry, location)
       VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200079', '2027-01-01', point(46.7, 24.7)) RETURNING id`, [owner, `c400-p-${process.pid}-${++n}`]);
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [r.id]);
    await db.query('COMMIT'); return r.id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const listing = async (owner) => {
  await db.query('BEGIN');
  try {
    const { rows: [r] } = await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group) VALUES ($1, $2, 'شيول للبيع', 'excavator', 'sale', 'sale') RETURNING id`,
      [owner, `c400-l-${process.pid}-${++n}`]);
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')`, [r.id]);
    await db.query('COMMIT'); return r.id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
let riyadh;
const advert = async (publisher) => {
  riyadh ??= (await db.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'")).rows[0];
  return (await db.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id) VALUES ($1, $2, 'إعلان للاختبار', $3, $4) RETURNING id`,
    [publisher, `c400-a-${process.pid}-${++n}`, riyadh.id, riyadh.region_id])).rows[0].id;
};
const photo = async (contractor) => (await db.query(
  `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, is_hidden) VALUES ($1, 1, 'مطبخ', 'https://files.mokawlon.com/public/images/s400.webp', false) RETURNING id`,
  [contractor])).rows[0].id;
const comment = async (contractor, ordinal = 1) => (await db.query(
  `INSERT INTO contractor_comments_legacy (account_id, ordinal, body) VALUES ($1, $2, 'تعليق قديم') RETURNING id`, [contractor, ordinal])).rows[0].id;
const message = async (sender, peer) => {
  const conv = (await asApp(sender, 'SELECT conversation_open($1, $2, NULL) AS id', [peer, 'مرحبا'])).rows[0].id;
  return (await inEtl(`INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1, $2, 'رسالة سيُبلَّغ عنها') RETURNING id`, [conv, sender])).rows[0].id;
};
/** A hire through the customer's own door, completed (a hire is rated once it has ended, 0389): returns the project. */
const hired = async (customer, contractor) => {
  const req = await project(customer);
  const q = await quote(req, contractor);
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  await finishAsHistory(db, req);   // an ended hire, as history (0491)
  return req;
};
/** The customer's review of the contractor, through the door. */
const reviewOf = async (customer, contractor, req) =>
  (await asApp(customer, 'SELECT review_write($1, $2, 4, $3, NULL::jsonb) AS id', [contractor, req, 'عمل جيد'])).rows[0].id;
/** A report as O1 files it: the id minted here, as core mints it. */
const file = async (who, reported, kind, content) => {
  const id = randomUUID();
  await asApp(who, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
    VALUES ($1, app_account_id(), $2, $3::report_kind, 'offensive', $4, 'مشي')`, [id, reported, kind, content]);
  return id;
};
/** Where each kind of report hides its content (report_targets): the table, and the column the takedown writes. */
const HIDES = { askedService: ['requests', 'deleted_at'], property: ['properties', 'deleted_at'], good: ['listings', 'deleted_at'], sponsoredAd: ['sponsored_ads', 'deleted_at'],
  ideaPhoto: ['contractor_portfolio', 'is_hidden'], chatMessage: ['messages', 'deleted_at'], review: ['reviews', 'deleted_at'], comment: ['contractor_comments_legacy', 'deleted_at'] };
const isHidden = async (kind, id) => {
  const [table, col] = HIDES[kind];
  return (await db.query(`SELECT ${col === 'is_hidden' ? 'is_hidden' : 'deleted_at IS NOT NULL'} AS h FROM ${table} WHERE id = $1`, [id])).rows[0].h;
};
const hidden = async (table, id) => (await db.query(`SELECT deleted_at IS NOT NULL AS h FROM ${table} WHERE id = $1`, [id])).rows[0].h;

// ======================================================================================================================
describe('D1 report_restore is Decision W\'s, as report_resolve is', () => {
  let free, tied, P, Q, T;
  before(async () => {
    free = await moderator('مشرف حر'); tied = await moderator('مشرف مرتبط');
    P = await mk('P'); Q = await mk('Q'); T = await mk('T');
    // `accounts_related` is one-directional on purpose (0165): its arms are what the MODERATOR did. The ties are one-directional
    // too, so a mutual fixture cannot make a swapped argument order pass.
    const tie = (reporter, reported) => inEtl(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'مشي')`, [reporter, reported]);
    await tie(tied, P);          // the moderator reported P: their own act
    await tie(tied, Q);          // ... and Q
    await tie(T, tied);          // T reported the MODERATOR: the party's act, not theirs
  });
  /** A report that took something down: the content is hidden at the instant the report says. The free moderator "did it". */
  const takenDown = async ({ reporter, reported, takedown = true }) => {
    const owner = await mk('صاحب المحتوى');
    const req = await project(owner);
    if (takedown) await inEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [req]);
    // took_down_at is the row's own deleted_at, copied inside the database: a JS Date would keep milliseconds only, and the
    // restore compares to the microsecond (it undoes only the hiding this report did).
    const rep = (await inEtl(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id, content_summary, status, resolved_by, resolved_at, took_down, took_down_at)
       VALUES ($1, $2, 'askedService', 'offensive', $3, 'مشي', 'resolved', $4, now(), $5::boolean, CASE WHEN $5::boolean THEN (SELECT deleted_at FROM requests WHERE id = $3) END)
       RETURNING id`,
      [reporter, reported, req, free, takedown])).rows[0].id;
    return { rep, req };
  };
  const state = async (rep, req) => ({
    report: (await db.query('SELECT status::text AS status, resolved_by, resolution_note, took_down, took_down_at FROM reports WHERE id = $1', [rep])).rows[0],
    shown: !(await hidden('requests', req)),
  });
  const gone = async (acct) => { await inEtl('DELETE FROM accounts WHERE id = $1', [acct]); };

  // Each case gets accounts of its own where it needs a stranger: a fixture that shares a stranger quietly stops having one.
  const CASES = [
    ['the REPORTED party is one the moderator reported', true, async () => ({ reporter: await mk('x'), reported: P })],
    ['the REPORTER is one the moderator reported', true, async () => ({ reporter: Q, reported: await mk('x') })],
    ['the moderator IS the reported party', true, async () => ({ reporter: await mk('x'), reported: tied })],
    ['the moderator IS the reporter', true, async () => ({ reporter: tied, reported: await mk('x') })],
    ['a guest reported someone the moderator reported', true, async () => ({ reporter: null, reported: P })],
    ['the reported account is gone, and the reporter is one the moderator reported', true, async () => {
      const ghost = await mk('ghost'); return { reporter: Q, reported: ghost, afterwards: () => gone(ghost) }; }],
    ['two strangers', false, async () => ({ reporter: await mk('x'), reported: await mk('y') })],
    ['a guest reported a stranger', false, async () => ({ reporter: null, reported: await mk('y') })],
    ['a stranger reported an account that is gone', false, async () => {
      const ghost = await mk('ghost'); return { reporter: await mk('x'), reported: ghost, afterwards: () => gone(ghost) }; }],
    ['the PARTY who reported the moderator is reported (the other direction)', false, async () => ({ reporter: await mk('x'), reported: T })],
    ['the PARTY who reported the moderator reports a stranger', false, async () => ({ reporter: T, reported: await mk('y') })],
  ];
  for (const [name, routed, make] of CASES) {
    test(`${name}: ${routed ? 'refused with report_routed, and report_resolve says the same' : 'restored'}`, async () => {
      const c = await make();
      const { rep, req } = await takenDown(c);
      await c.afterwards?.();
      await forget();
      const before = await state(rep, req);
      assert.equal(before.shown, false, 'CONTROL: the content is hidden');
      assert.equal(before.report.took_down, true);
      const got = await refusalOf(() => asMod(tied, 'SELECT report_restore($1)', [rep]));
      if (routed) {
        assert.deepEqual(got, { code: '42501', constraint: 'report_routed' });
        assert.deepEqual(await state(rep, req), before, 'a refused restore changed the report or the content');
        assert.equal(await noticeCount(), 0, 'a refused restore told somebody');
        // THE DOOR BESIDE IT: report_resolve refuses this moderator on this report with the same code and name.
        // 0519: where the moderator IS a party himself, report_resolve says so by its own name (`report_party`: a party never decides, deadlock
        // or not); report_restore is unchanged and keeps saying `report_routed` for him, as for every tie.
        const isParty = name === 'the moderator IS the reported party' || name === 'the moderator IS the reporter';
        assert.deepEqual(await refusalOf(() => asMod(tied, "SELECT report_resolve($1, 'dismissed')", [rep])),
          isParty ? { code: '42501', constraint: 'report_party' } : got);
        // CONTROL: a moderator with no tie restores the same report, so the refusal above was the tie and nothing else.
        await asMod(free, 'SELECT report_restore($1)', [rep]);
        assert.deepEqual((await state(rep, req)).shown, true);
        assert.equal((await state(rep, req)).report.status, 'dismissed');
      } else {
        assert.deepEqual(got, { code: null, constraint: null });
        const after = await state(rep, req);
        assert.deepEqual([after.shown, after.report.status, after.report.resolved_by], [true, 'dismissed', tied]);
      }
    });
  }

  test('the refusal comes BEFORE the answer about the report\'s state, and a report that is not there is the same answer to both', async () => {
    const nothing = await takenDown({ reporter: await mk('x'), reported: P, takedown: false });
    // A tied moderator is routed even where there is nothing to restore; a free one is told there is nothing.
    assert.deepEqual(await refusalOf(() => asMod(tied, 'SELECT report_restore($1)', [nothing.rep])), { code: '42501', constraint: 'report_routed' });
    assert.deepEqual(await refusalOf(() => asMod(free, 'SELECT report_restore($1)', [nothing.rep])), { code: '23514', constraint: 'restore_nothing' });
    // Not there at all: nothing to be tied to, so both are told there is nothing (unchanged).
    for (const m of [tied, free]) {
      assert.deepEqual(await refusalOf(() => asMod(m, 'SELECT report_restore($1)', [randomUUID()])), { code: '23514', constraint: 'restore_nothing' });
    }
    // WHY `FOUND AND` IN THE REFUSAL CANNOT CHANGE AN ANSWER (a mutant without it is equivalent, and is named so): a report that is
    // not there leaves both parties NULL, and relatedness to nobody is never TRUE for any moderator, tied or not (it is NULL, which
    // an IF does not take), so the refusal cannot fire on a report that is not there with or without the guard.
    assert.deepEqual((await db.query('SELECT accounts_related($1, NULL::uuid) IS NOT TRUE AS a, accounts_related($2, NULL::uuid) IS NOT TRUE AS b', [tied, free])).rows, [{ a: true, b: true }]);
  });

  test('a moderator who has not stepped up is still refused first, by name, tied or not (unchanged)', async () => {
    const plain = await mk('مشرف لم يرتفع');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [plain]);
    const { rep } = await takenDown({ reporter: await mk('x'), reported: await mk('y') });
    assert.deepEqual(await refusalOf(() => asMod(plain, 'SELECT report_restore($1)', [rep])), { code: '42501', constraint: 'moderator_elevated' });
  });
});

// ======================================================================================================================
describe('D2 a restore tells the reporter the report was looked at again', () => {
  let mod, reporter, customer, contractor;
  before(async () => {
    mod = await moderator(); reporter = await mk('مبلّغ'); customer = await mk('عميل'); contractor = await mk('مقاول', { contractor: true });
  });
  // One row of every kind a restore can put back. `target`/`place` are written here and not read from the migration: the
  // tap is the contract the apps render. A profile and an offer are acted on through the account and are never restored.
  const KINDS = [
    ['askedService', 'طلب مشروع', async () => { const c = await project(customer, HIDE_ONLY); return { content: c, reported: customer, target: ['request', c] }; }],
    ['property', 'إعلان عقاري', async () => { const c = await property(customer); return { content: c, reported: customer, target: ['property', c] }; }],
    ['good', 'إعلان في سوق المواد', async () => { const c = await listing(customer); return { content: c, reported: customer, target: ['listing', c] }; }],
    ['sponsoredAd', 'إعلان ممول', async () => { const c = await advert(customer); return { content: c, reported: customer, target: ['sponsoredAd', c] }; }],
    ['ideaPhoto', 'عمل في الأعمال السابقة', async () => { const c = await photo(contractor); return { content: c, reported: contractor, target: ['worker', contractor] }; }],
    ['chatMessage', 'رسالة', async () => { const c = await message(customer, contractor); return { content: c, reported: customer, place: 'myChats' }; }],
    ['review', 'تقييم', async () => {
      const req = await hired(customer, contractor); const c = await reviewOf(customer, contractor, req);
      return { content: c, reported: customer, target: ['worker', contractor] }; }],
    ['comment', 'تعليق', async () => { const c = await comment(contractor); return { content: c, reported: contractor, place: 'account' }; }],
  ];
  for (const [kind, what, make] of KINDS) {
    test(`${kind}: told once, «أُعيد النظر في بلاغك», the tap the closing's was, the outcome and the note nowhere`, async () => {
      await forget();
      const k = await make();
      const rep = await file(reporter, k.reported, kind, k.content);
      await asMod(mod, 'SELECT report_resolve($1, $2::report_status, $3, true)', [rep, 'resolved', SECRET_NOTE]);
      assert.equal(await isHidden(kind, k.content), true, 'CONTROL: the takedown happened');
      assert.deepEqual(await titled(reporter, BACK_TITLE), [], 'told before any restore');
      await asMod(mod, 'SELECT report_restore($1, $2)', [rep, SECRET_NOTE]);
      const closing = await titled(reporter, CLOSE_TITLE);
      const back = await titled(reporter, BACK_TITLE);
      assert.equal(closing.length, 1, 'CONTROL: the closing told the reporter');
      assert.equal(closing[0].type, 'moderation', 'the closing is a moderation notice (0407)');
      assert.deepEqual(back, [{ type: 'moderation', title: BACK_TITLE, body: BACK_BODY(what), target_type: k.target?.[0] ?? null, target_id: k.target?.[1] ?? null,
        opens: k.place ?? null, actor_id: null, by_system: true }]);
      // The same tap as the closing's, kind by kind: the two copies of the mapping cannot drift apart unseen.
      assert.deepEqual([back[0].target_type, back[0].target_id, back[0].opens], [closing[0].target_type, closing[0].target_id, closing[0].opens]);
      // Nobody but the reporter, and no note, no outcome ("restored", "taken down"), no moderator anywhere in it.
      for (const who of [k.reported, mod]) assert.deepEqual(await titled(who, BACK_TITLE), []);
      // 0407: the takedown and the restore the OWNER was told (0377) are moderation notices too, for every kind a report can take down —
      // report_tells_owner chose its type by the kind (system, requestUpdate, propertyUpdate, listingUpdate, sponsoredAdUpdate) before.
      const owner = (await db.query('SELECT type::text AS type FROM notifications WHERE account_id = $1 AND title = ANY($2) ORDER BY id', [k.reported, OWNER_TITLES])).rows;
      assert.deepEqual(owner.map((r) => r.type), ['moderation', 'moderation'], 'the owner\'s takedown and restore notices');
      const all = (await db.query('SELECT title || body AS t FROM notifications WHERE account_id = ANY($1)', [ids])).rows.map((r) => r.t).join(' ');
      assert.ok(!all.includes(SECRET_NOTE), 'the moderator\'s note travelled');
      assert.ok(!back[0].body.includes('أُعيد المحتوى') && !back[0].body.includes('أُخفي'), 'the outcome travelled');
    });
  }

  test('once per report: a second restore, and a report put back in the queue and restored again, tell the reporter nothing more', async () => {
    await forget();
    const req = await project(customer, HIDE_ONLY);
    const rep = await file(reporter, customer, 'askedService', req);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
    await asMod(mod, 'SELECT report_restore($1)', [rep]);
    await asMod(mod, 'SELECT report_restore($1)', [rep]);           // took_down is a historical fact: this one puts nothing back
    assert.equal((await titled(reporter, BACK_TITLE)).length, 1, 'a second restore told again');
    await asMod(mod, "SELECT report_resolve($1, 'pending')", [rep]);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
    await asMod(mod, 'SELECT report_restore($1)', [rep]);
    assert.equal((await titled(reporter, BACK_TITLE)).length, 1, 'the second takedown and restore told again');
    assert.equal((await titled(reporter, CLOSE_TITLE)).length, 1, 'CONTROL: 0387\'s once-per-report rule is still the closing\'s');
  });

  test('a later report of the same thing, taken down and restored again, is told again: the window is "since this report was filed"', async () => {
    await forget();
    const req = await project(customer, HIDE_ONLY);
    for (const round of [1, 2]) {
      const rep = await file(reporter, customer, 'askedService', req);
      await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
      await asMod(mod, 'SELECT report_restore($1)', [rep]);
      assert.equal((await titled(reporter, BACK_TITLE)).length, round, `round ${round}`);
    }
  });

  test('the once-per-report check tells one thing from another: two projects, a message and a comment, restored for one reporter, are four notices', async () => {
    await forget();
    const who = await mk('مقاول آخر', { contractor: true });
    // ALL FOUR ARE FILED FIRST: the check looks at notices created since THIS report was filed, so a report filed after another
    // one's restore never sees that notice at all, and the comparison of the target would never be what decides.
    const reports = [];
    for (const [kind, reported, content] of [
      ['askedService', customer, await project(customer, HIDE_ONLY)], ['askedService', customer, await project(customer, HIDE_ONLY)],
      ['chatMessage', customer, await message(customer, who)], ['comment', who, await comment(who)]]) {
      reports.push(await file(reporter, reported, kind, content));
    }
    for (const rep of reports) {
      await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
      await asMod(mod, 'SELECT report_restore($1)', [rep]);
    }
    const taps = (await titled(reporter, BACK_TITLE)).map((r) => [r.target_type, r.opens]);
    assert.deepEqual(taps, [['request', null], ['request', null], [null, 'myChats'], [null, 'account']], 'the four were not told as four');
    assert.equal(new Set((await titled(reporter, BACK_TITLE)).map((r) => r.target_id)).size, 3, 'two projects, and two with no target id');
    // WHY THE CHECK NEED NOT COMPARE target_type (a mutant that does not is equivalent, and is named so): the same id and the same
    // place cannot belong to two types — a target id without its type is a row the table refuses.
    const e = await refusalOf(() => inEtl(`INSERT INTO notifications (account_id, type, title, body, target_id, by_system) VALUES ($1, 'system', 'x', 'y', $2, true)`, [reporter, randomUUID()]));
    assert.equal(e.code, '23514', 'a target id with no type was stored');
  });

  // THE LIMIT, NAMED (found by mokawlon-25's audit, a reading; here it is run). A notice carries no report id, so "told once" is
  // once for each TAP since the report was filed, as 0387's closing is. A chat message reported from outside its chat (the reporter
  // here is in neither: 0452 sends a reporter who is one of the chat's two people to the chat itself, and holds that in its own test)
  // and a comment have no target, so for them the tap is the place; an idea photo opens the contractor's page, so two photos of one
  // contractor share a tap. If a report id
  // ever reaches the notice and this test is made to expect six, the header's "Who is told" bullet D2, ONCE goes with it.
  test('the limit: reports of things that open the same page, filed before the first restore, are told once — two messages, two comments, two photos of one contractor — and the closing is told the same way', async () => {
    await forget();
    const rep6 = await mk('مبلّغ ثانٍ');
    const who = await mk('مقاول رابع', { contractor: true });
    const second = (await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, is_hidden) VALUES ($1, 2, 'حمام', 'https://files.mokawlon.com/public/images/s400b.webp', false) RETURNING id`,
      [who])).rows[0].id;
    // ALL SIX ARE FILED FIRST, as in the test above: the check looks at notices created since THIS report was filed.
    const filed = [];
    for (const [kind, reported, content] of [
      ['chatMessage', customer, await message(customer, who)], ['chatMessage', customer, await message(customer, who)],
      ['comment', who, await comment(who, 1)], ['comment', who, await comment(who, 2)],
      ['ideaPhoto', who, await photo(who)], ['ideaPhoto', who, second]]) {
      filed.push(await file(rep6, reported, kind, content));
    }
    for (const rep of filed) {
      await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
      await asMod(mod, 'SELECT report_restore($1)', [rep]);
    }
    // CONTROL: all six were taken down and put back, so what is counted below is what the check let through, not what never ran.
    assert.equal((await db.query("SELECT count(*)::int AS n FROM reports WHERE id = ANY($1) AND status = 'dismissed'", [filed])).rows[0].n, 6);
    const tap = (r) => [r.target_type, r.target_id, r.opens];
    const back = (await titled(rep6, BACK_TITLE)).map(tap);
    assert.deepEqual(back, [[null, null, 'myChats'], [null, null, 'account'], ['worker', who, null]], 'six reports were not told as three');
    assert.deepEqual((await titled(rep6, CLOSE_TITLE)).map(tap), back, 'the closing is told differently from the restore');
  });

  test('a review of someone with no contractor profile (a customer rated by a contractor): the closing and the restore both send the reporter to the account page', async () => {
    await forget();
    const req = await hired(customer, contractor);
    const rid = (await asApp(contractor, 'SELECT review_write($1, $2, 5, $3, NULL::jsonb) AS id', [customer, req, 'عميل متعاون'])).rows[0].id;
    await forget();
    const rep = await file(reporter, contractor, 'review', rid);                         // the writer is the reported party
    await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
    await asMod(mod, 'SELECT report_restore($1)', [rep]);
    const [closing] = await titled(reporter, CLOSE_TITLE);
    const [back] = await titled(reporter, BACK_TITLE);
    assert.deepEqual([closing.target_type, closing.target_id, closing.opens], [null, null, 'account'], 'CONTROL: 0387\'s fallback');
    assert.deepEqual([back.target_type, back.target_id, back.opens, back.body], [null, null, 'account', BACK_BODY('تقييم')]);
    // And the account the review is about is sent to the same page, for the removal and for the return alike.
    assert.deepEqual((await everything(customer)).map((r) => [r.title, r.target_type, r.target_id, r.opens]),
      [[REMOVED.title, null, null, 'account'], [RETURNED.title, null, null, 'account']]);
  });

  test('a restore that puts nothing back still tells the reporter (the report\'s decision changed); it tells the owner nothing (0377)', async () => {
    await forget();
    const req = await project(customer, HIDE_ONLY);
    const rep = await file(reporter, customer, 'askedService', req);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
    await inEtl('UPDATE requests SET deleted_at = NULL WHERE id = $1', [req]);       // shown again some other way
    await forget();
    await asMod(mod, 'SELECT report_restore($1)', [rep]);
    assert.equal((await titled(reporter, BACK_TITLE)).length, 1);
    assert.deepEqual(await titled(customer, 'أُعيد محتواك بعد المراجعة'), [], 'the owner was told a restore that put nothing back');
  });

  test('a guest\'s report and a deleted reporter tell nobody; a refused restore (nothing to restore) tells nobody', async () => {
    await forget();
    const req = await project(customer, HIDE_ONLY);
    const guest = randomUUID();
    await inEtl(`INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary) VALUES ($1, NULL, $2, 'askedService', 'offensive', $3, 'مشي')`, [guest, customer, req]);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [guest]);
    await asMod(mod, 'SELECT report_restore($1)', [guest]);
    const leaver = await mk('مبلّغ غادر');
    const req2 = await project(customer, HIDE_ONLY);
    const rep2 = await file(leaver, customer, 'askedService', req2);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep2]);
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [leaver]);
    await forget();
    await asMod(mod, 'SELECT report_restore($1)', [rep2]);
    assert.equal(await noticeCount() - (await titled(customer, 'أُعيد محتواك بعد المراجعة')).length, 0, 'somebody besides the owner was told');
    const none = await file(reporter, customer, 'askedService', await project(customer, HIDE_ONLY));
    await forget();
    assert.equal((await refusalOf(() => asMod(mod, 'SELECT report_restore($1)', [none]))).constraint, 'restore_nothing');
    assert.equal(await noticeCount(), 0);
  });

  test('the loader: called under its role the helper tells nobody; under any other role it tells (the control)', async () => {
    await forget();
    const req = await project(customer, HIDE_ONLY);
    const rep = await file(reporter, customer, 'askedService', req);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
    const call = async (role) => {
      await db.query('BEGIN');
      try { await db.query("SELECT set_config('app.role',$1,true)", [role]); await db.query('SELECT report_restore_tells_reporter($1)', [rep]); await db.query('COMMIT'); }
      catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    await call('etl');
    assert.deepEqual(await titled(reporter, BACK_TITLE), []);
    await call('moderator');
    assert.equal((await titled(reporter, BACK_TITLE)).length, 1);
  });
});

// ======================================================================================================================
describe('D3 a review taken down or put back tells the account it is about', () => {
  let mod, writer, subject, reporter;
  before(async () => {
    mod = await moderator(); writer = await mk('كاتب التقييم'); subject = await mk('المقاول المقيَّم', { contractor: true }); reporter = await mk('مبلّغ');
  });
  // The hire and the review write notices of their own (to the contractor and to the customer); the tests look at what the
  // MODERATOR's act adds, so those are forgotten before it.
  const fresh = async () => { const req = await hired(writer, subject); const rid = await reviewOf(writer, subject, req); await forget(); return rid; };

  test('review_delete: the reviewed contractor is told once, their page opens, no writer and no reason travel; the writer\'s notice is 0377\'s', async () => {
    await forget();
    const rid = await fresh();
    await asMod(mod, 'SELECT review_delete($1, $2)', [rid, SECRET_NOTE]);
    await asMod(mod, 'SELECT review_delete($1, $2)', [rid, SECRET_NOTE]);           // already gone: a silent no-op, as before
    assert.deepEqual((await titled(subject, REMOVED.title)), [{ type: 'moderation', title: REMOVED.title, body: REMOVED.body, target_type: 'worker', target_id: subject,
      opens: null, actor_id: null, by_system: true }]);
    assert.deepEqual(await titled(writer, 'تم حذف تقييمك بعد المراجعة'), [{ type: 'moderation', title: 'تم حذف تقييمك بعد المراجعة', body: 'حذفت الإدارة تقييمك بعد مراجعته.',
      target_type: 'worker', target_id: subject, opens: null, actor_id: null, by_system: true }], 'CONTROL: the writer\'s notice (0377) is unchanged');
    const all = (await db.query('SELECT title || body AS t, actor_id FROM notifications WHERE account_id = ANY($1)', [ids])).rows;
    assert.ok(all.every((r) => !r.t.includes(SECRET_NOTE) && r.actor_id === null), 'a reason or an actor travelled');
    // The writer is not told the subject's words, nor the subject the writer's.
    assert.deepEqual(await titled(writer, REMOVED.title), []);
    assert.deepEqual(await titled(subject, 'تم حذف تقييمك بعد المراجعة'), []);
    assert.deepEqual(await titled(mod, REMOVED.title), []);
  });

  test('a report\'s takedown and its undoing: the reviewed contractor is told both, the writer is told what 0377 says; a second report on hidden content tells nobody again', async () => {
    await forget();
    const rid = await fresh();
    const rep = await file(reporter, writer, 'review', rid);
    const second = await file(reporter, writer, 'review', rid);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', $2, true)", [rep, SECRET_NOTE]);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', $2, true)", [second, SECRET_NOTE]);      // hides nothing: tells nobody
    assert.deepEqual((await titled(subject, REMOVED.title)).map((r) => [r.body, r.target_type, r.target_id, r.opens]), [[REMOVED.body, 'worker', subject, null]]);
    assert.deepEqual((await titled(writer, 'تم إخفاء محتوى لك بعد مراجعة بلاغ')).length, 1, 'CONTROL: 0377\'s C2 to the writer');
    await asMod(mod, 'SELECT report_restore($1, $2)', [rep, SECRET_NOTE]);
    assert.deepEqual((await titled(subject, RETURNED.title)).map((r) => [r.type, r.body, r.target_type, r.target_id, r.opens, r.by_system, r.actor_id]),
      [['moderation', RETURNED.body, 'worker', subject, null, true, null]]);
    assert.equal((await titled(writer, 'أُعيد محتواك بعد المراجعة')).length, 1, 'CONTROL: 0377\'s C3 to the writer');
    assert.deepEqual(await titled(writer, RETURNED.title), []);
    // The subject was told two things in all, and the reporter (who is neither) was told neither.
    assert.deepEqual((await everything(subject)).map((r) => r.title), [REMOVED.title, RETURNED.title]);
    for (const t of [REMOVED.title, RETURNED.title]) assert.deepEqual(await titled(reporter, t), []);
  });

  test('a restore that puts nothing back tells the reviewed account nothing (the review was never hidden by this report)', async () => {
    await forget();
    const rid = await fresh();
    const rep = await file(reporter, writer, 'review', rid);
    await asMod(mod, "SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
    await inEtl('UPDATE reviews SET deleted_at = NULL, deleted_by = NULL WHERE id = $1', [rid]);    // shown again some other way
    await forget();
    await asMod(mod, 'SELECT report_restore($1)', [rep]);
    assert.deepEqual(await titled(subject, RETURNED.title), []);
  });

  test('a reviewed account with no contractor profile (a customer rated by a contractor) is sent to the account page, not to a worker page', async () => {
    await forget();
    const req = await hired(writer, subject);
    const rid = (await asApp(subject, 'SELECT review_write($1, $2, 5, $3, NULL::jsonb) AS id', [writer, req, 'عميل متعاون'])).rows[0].id;
    await forget();
    assert.equal((await db.query('SELECT 1 FROM contractor_profiles WHERE account_id = $1', [writer])).rowCount, 0, 'CONTROL: the customer has no contractor profile');
    await asMod(mod, 'SELECT review_delete($1)', [rid]);
    assert.deepEqual(await titled(writer, REMOVED.title), [{ type: 'moderation', title: REMOVED.title, body: REMOVED.body, target_type: null, target_id: null,
      opens: 'account', actor_id: null, by_system: true }]);
  });

  test('an account that is deleted is told nothing; the writer\'s own rule is unchanged', async () => {
    await forget();
    const rid = await fresh();
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [subject]);
    try {
      await asMod(mod, 'SELECT review_delete($1)', [rid]);
      assert.deepEqual(await everything(subject), []);
      assert.equal((await titled(writer, 'تم حذف تقييمك بعد المراجعة')).length, 1);
    } finally { await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [subject]); }
  });

  test('the loader: called under its role the helper tells nobody; under any other role it tells (the control)', async () => {
    await forget();
    const rid = await fresh();
    const call = async (role, restored) => {
      await db.query('BEGIN');
      try { await db.query("SELECT set_config('app.role',$1,true)", [role]); await db.query('SELECT review_tells_subject($1, $2)', [rid, restored]); await db.query('COMMIT'); }
      catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    await call('etl', false); await call('etl', true);
    assert.deepEqual(await everything(subject), []);
    await call('moderator', false); await call('moderator', true);
    assert.deepEqual((await everything(subject)).map((r) => r.title), [REMOVED.title, RETURNED.title]);
    // WHY `IF r.kind = 'review'` IN report_tells_owner CANNOT CHANGE AN ANSWER (a mutant without it is equivalent, and is named so):
    // the helper finds its review by id, and a project's, a listing's or a message's id is never a review's.
    const anyOther = await project(writer);
    await forget();
    await db.query('BEGIN');
    try { await db.query("SELECT set_config('app.role','moderator',true)"); await db.query('SELECT review_tells_subject($1, false), review_tells_subject($2, true)', [anyOther, randomUUID()]); await db.query('COMMIT'); }
    catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await noticeCount(), 0, 'an id that is no review\'s told somebody');
    // A flag that was lost is refused, not read as «removed» (the one-NULL probe holds every definer to this).
    assert.deepEqual(await refusalOf(() => call('moderator', null)), { code: '22023', constraint: 'restored_required' });
    assert.equal(await noticeCount(), 0, 'a NULL flag wrote a notice');
  });
});

// ======================================================================================================================
describe('D4 a project turned down while open, or approved again, tells the contractors waiting on it', () => {
  let mod, customer, A, B, R, W, H, M;
  before(async () => {
    mod = await moderator('مشرف المشاريع'); customer = await mk('عميل');
    [A, B, R, W, H] = [await mk('مقاول أ', { contractor: true }), await mk('مقاول ب', { contractor: true }), await mk('مقاول مرفوض', { contractor: true }),
      await mk('مقاول سحب', { contractor: true }), await mk('مقاول غادر', { contractor: true })];
    M = mod;
  });
  const decide = (req, status, note = null) => asMod(mod, 'SELECT request_review($1, $2::request_status, $3) AS told', [req, status, note]);
  const titles = (who) => everything(who).then((rows) => rows.map((r) => r.title));
  const statusOf = async (req) => (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s;

  // 0466 (16 Nov 2026): the tap opens «عروضي», as the same words after a report's takedown do; it opened nothing.
  // 0534: refusing a project that was published CANCELS it: each pending quote is rejected and marked, and its contractor told W2 (the cancel's notice, not the old «لم يعد الطلب متاحًا»).
  test('turned down: each pending quote\'s contractor is told once, by the cancel\'s own words, and the tap opens «عروضي»; the answered, the withdrawn, the departed and the moderator are not', async () => {
    await forget();
    const req = await project(customer);
    const qs = { A: await quote(req, A), B: await quote(req, B), R: await quote(req, R, 'rejected'), W: await quote(req, W, 'withdrawn'),
      H: await quote(req, H), M: await quote(req, M) };
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [H]);
    try {
      const out = (await decide(req, 'rejected', 'ملاحظة للعميل')).rows[0].told;
      assert.equal(out, 0, 'a turn-down announces nothing');
      for (const who of [A, B]) {
        assert.deepEqual(await everything(who), [{ type: 'moderation', title: CANCELLED.title, body: CANCELLED.body, target_type: null, target_id: null, opens: 'myOffers',
          actor_id: null, by_system: true }]);
      }
      for (const who of [R, W, H, M]) assert.deepEqual(await everything(who), [], 'a contractor who should not be told was');
      // The customer's own notice is the cancel's W1 now (0534): by the system, no actor, opening «طلباتي», the moderator's note in it.
      const mine = await everything(customer);
      assert.equal(mine.length, 1);
      assert.deepEqual([mine[0].title, mine[0].target_type, mine[0].target_id, mine[0].actor_id, mine[0].opens], ['تم إلغاء مشروعك بقرار من المشرف', null, null, null, 'myRequests']);
      // The quotes: every one that was pending is now rejected and marked (the departed contractor's and the moderator's too: they are closed, only never told); the answered stays rejected, the withdrawn withdrawn, unmarked.
      assert.deepEqual((await db.query('SELECT status::text AS s, cancelled_by_moderator_at IS NOT NULL AS marked FROM applications WHERE request_id = $1 ORDER BY id', [req])).rows,
        [{ s: 'rejected', marked: true }, { s: 'rejected', marked: true }, { s: 'rejected', marked: false }, { s: 'withdrawn', marked: false }, { s: 'rejected', marked: true }, { s: 'rejected', marked: true }]);
      assert.equal(await statusOf(req), 'closed');
      assert.ok(Object.keys(qs).length === 6);
    } finally { await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [H]); }
  });

  test('turned down again tells nobody again; approved again tells the same contractors, opening the project, and the first-publication announcement does not run', async () => {
    await forget();
    const req = await project(customer);
    await quote(req, A); await quote(req, B);
    // 0534: refusing a published project through the door cancels it now, and a cancelled project is not decided again; what is put back here is a LEGACY refusal
    // (`rejected` with `published_at` set, made before 0534), planted as the loader writes one.
    await inEtl("UPDATE requests SET status = 'rejected', review_note = 'ملاحظة' WHERE id = $1", [req]);
    await decide(req, 'rejected', 'ملاحظة');
    await forget();
    await decide(req, 'rejected', 'ملاحظة');                             // rejected -> rejected: nothing changed
    assert.equal(await noticeCount() - (await titles(customer)).length, 0, 'a second turn-down told a contractor');
    await forget();
    const back = (await decide(req, 'open')).rows[0].told;               // rejected -> open, published once: a return
    assert.equal(back, 0, 'a return is not a first publication: the announcement must not run');
    for (const who of [A, B]) {
      assert.deepEqual(await everything(who), [{ type: 'moderation', title: AGAIN.title, body: AGAIN.body, target_type: 'request', target_id: req, opens: null,
        actor_id: null, by_system: true }]);
    }
    // And no contractor anywhere was told «a new project» again.
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM notifications WHERE type = 'matchingProject' AND target_id = $1`, [req])).rows[0].n, 0);
    await forget();
    await decide(req, 'open');                                           // open -> open: nothing changed
    for (const who of [A, B]) assert.deepEqual(await everything(who), []);
  });

  test('a project that was never open has no quote holders to tell: a first publication tells the existing announcement\'s recipients and not these', async () => {
    await forget();
    const req = await project(customer, { status: 'pending', published: false });
    await quote(req, A);                                                 // a quote the loader wrote; the door would not file it
    await decide(req, 'rejected');
    assert.deepEqual(await everything(A), [], 'a first rejection told a quote holder');
    await decide(req, 'open');                                           // never published before: this IS the first publication
    assert.deepEqual((await titles(A)).filter((t) => t === AGAIN.title || t === STOPPED.title), [], 'a first publication used the return notice');
  });

  test('a customer who blocked the contractor is told nothing less: the moderation notice is not silenced by a block', async () => {
    await forget();
    const req = await project(customer);
    await quote(req, A);
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [customer, A]);
    try {
      await decide(req, 'rejected', 'ملاحظة للعميل');
      assert.deepEqual(await titles(A), [CANCELLED.title]);
    } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [customer, A]); }
  });

  test('a project that has a hire is not reviewable at all (unchanged): the refusal tells nobody', async () => {
    await forget();
    const req = await project(customer);
    const q = await quote(req, A);
    await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
    await forget();
    assert.equal((await refusalOf(() => decide(req, 'rejected'))).constraint, 'request_reviewable');
    assert.equal(await noticeCount(), 0);
  });
});

// ======================================================================================================================
describe('0400 the four definers are their previous bodies plus the blocks that name 0400, and the grants say who may call what', () => {
  // 0407 and 0408 restate three of the four (report_tells_owner, review_delete, request_review) to move their notices to the type
  // `moderation`, so what is INSTALLED for those three is theirs, and the 0407 test holds it. What these three tests hold is 0400's
  // own text: the body its migration wrote, read from the migration. report_restore was not restated: it is read installed.
  const installed = async (sig) => (await db.query('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [sig])).rows[0].prosrc;
  const m400 = () => read('0400_a_moderators_decision_tells_whom_it_reaches.sql');
  const bodyOf = (sql, re, what) => { const m = sql.match(re); assert.ok(m, `${what} was not found in its migration`); return m[1]; };
  /** The text from `from` to the end of `to` (inclusive), which must be there exactly once. */
  const piece = (src, from, to) => {
    assert.equal(src.split(from).length, 2, `the start of the piece is not there exactly once: ${from.slice(0, 50)}`);
    const start = src.indexOf(from), end = src.indexOf(to, start) + to.length;
    assert.ok(end > start + to.length - 1, 'the end of the piece was not found');
    return src.slice(start, end);
  };
  const m377 = () => read('0377_what_a_moderator_takes_down_or_puts_back_is_told.sql');

  test('report_tells_owner is 0377\'s body with one line inserted, at the end', async () => {
    const original = bodyOf(m377(), /CREATE FUNCTION report_tells_owner\(p_report uuid, p_restored boolean\) RETURNS void\nLANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/, 'report_tells_owner');
    const now = bodyOf(m400(), /CREATE OR REPLACE FUNCTION report_tells_owner\(p_report uuid, p_restored boolean\) RETURNS void\nLANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/, 'report_tells_owner in 0400');
    const block = piece(now, '  -- 0400 (NOTIFY-ALL D3)', 'PERFORM review_tells_subject(r.content_id, p_restored); END IF;\n');
    assert.ok(block.length < 400, 'the inserted block was not isolated');
    assert.equal(now.replace(block, ''), original, 'removing the 0400 block does not give back 0377 — the restatement changed something else');
    assert.ok(now.indexOf('FROM accounts a WHERE a.id = r.reported_id') < now.indexOf(block), 'the writer\'s notice comes first');
  });

  test('report_restore is 0377\'s body with exactly two blocks inserted: Decision W after the lock, the reporter\'s notice at the end', async () => {
    const original = bodyOf(m377(), /CREATE OR REPLACE FUNCTION public\.report_restore\(p_report uuid, p_note text DEFAULT NULL::text\)\n RETURNS void\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS \$function\$([\s\S]*?)\$function\$;/, 'report_restore');
    // 0511 restated report_restore once more, with ONE block of its own after «nothing hidden here» (a replaced project is not put back):
    // what is installed is 0400's two blocks and that one, and the 0511 test holds it. Here it is taken out, so 0400's claim stays exact.
    const installedNow = await installed('report_restore(uuid,text)');
    // 0534 (MOD-CANCEL) added a second refusal inside that block, `restore_cancelled`, beside `restore_replaced`: the piece to take out ends after it.
    const x = piece(installedNow, '  -- 0511: A PROJECT ITS CUSTOMER REPLACED IS NOT PUT BACK.', "CONSTRAINT = 'restore_cancelled';\n    END IF;\n  END IF;\n");
    assert.ok(x.length < 2400, 'the 0511 and 0534 blocks were not isolated');
    const now = installedNow.replace(x, '');
    const w = piece(now, '\n  -- 0400 (NOTIFY-ALL D1)', "'report_routed';\n  END IF;\n");
    const tell = piece(now, '  -- 0400 (NOTIFY-ALL D2)', 'PERFORM report_restore_tells_reporter(p_report);\n');
    assert.ok(w.length < 1300 && tell.length < 500, 'a block was not isolated');
    assert.equal(now.replace(w, '').replace(tell, ''), original, 'removing the 0400 blocks does not give back 0377 — the restatement changed something else');
    // W sits right after the row is locked and before the answer about its state; the notice after the owner's.
    assert.ok(now.indexOf('FOR UPDATE;') < now.indexOf(w) && now.indexOf(w) < now.indexOf('restore_nothing'));
    assert.ok(now.indexOf('report_tells_owner(p_report, true)') < now.indexOf(tell));
    // The refusal is report_resolve's, argument for argument: the same two calls, the moderator FIRST, the same words and name.
    // 0519: report_resolve now asks them through `report_conflict(moderator, report)` (one body for the door and the card's reads, and
    // the deadlock permit beside it), so the two calls are read in THAT body; report_restore keeps them inline, and keeps W unchanged.
    const resolve = installed('report_resolve(uuid,report_status,text,boolean)');
    const conflict = installed('report_conflict(uuid,uuid)');
    for (const part of ['accounts_related(app_account_id(), r.reported_id)', 'accounts_related(app_account_id(), r.reporter_id)']) {
      assert.ok(w.includes(part), part);
    }
    for (const part of ['accounts_related(p_moderator, r.reported_id)', 'accounts_related(p_moderator, r.reporter_id)']) {
      assert.ok((await conflict).includes(part), part);
    }
    assert.ok((await resolve).includes('report_conflict(app_account_id(), p_report)'));
    const refusal = "'this report is routed to a moderator without a connection to either party' USING ERRCODE = '42501', CONSTRAINT = 'report_routed'";
    assert.ok(w.includes(refusal) && (await resolve).includes(refusal));
  });

  test('review_delete is 0377\'s body with one line inserted, inside the block that already tells the writer', async () => {
    const original = bodyOf(m377(), /CREATE OR REPLACE FUNCTION public\.review_delete\(p_review uuid, p_reason text DEFAULT NULL::text\)\n RETURNS void\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS \$function\$([\s\S]*?)\$function\$;/, 'review_delete');
    const now = bodyOf(m400(), /CREATE OR REPLACE FUNCTION public\.review_delete\(p_review uuid, p_reason text DEFAULT NULL::text\)\n RETURNS void\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS \$function\$([\s\S]*?)\$function\$;/, 'review_delete in 0400');
    const block = piece(now, '    -- 0400 (NOTIFY-ALL D3)', 'PERFORM review_tells_subject(p_review, false);\n');
    assert.ok(block.length < 300);
    assert.equal(now.replace(block, ''), original, 'removing the 0400 line does not give back 0377 — the restatement changed something else');
    assert.ok(now.indexOf('IF gone > 0 AND NOT app_is_etl() THEN') < now.indexOf(block), 'the line must be inside the guarded block');
  });

  test('request_review is 0392\'s body with one block inserted, after the customer\'s notice and before the first-publication return', async () => {
    const original = bodyOf(read('0392_every_contractor_hears_of_a_new_project.sql'), /CREATE OR REPLACE FUNCTION request_review\(p_id uuid, p_status request_status, p_note text DEFAULT NULL\)\nRETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/, 'request_review');
    const now = bodyOf(m400(), /CREATE OR REPLACE FUNCTION request_review\(p_id uuid, p_status request_status, p_note text DEFAULT NULL\)\nRETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/, 'request_review in 0400');
    const block = piece(now, '  -- 0400 (NOTIFY-ALL D4)', '     WHERE o.request_id = p_id AND o.status = \'pending\' AND o.contractor_id <> me;\n  END IF;\n\n');
    assert.ok(block.length < 2100 && block.includes('INSERT INTO notifications'), 'the inserted block was not isolated');
    assert.equal(now.replace(block, ''), original, 'removing the 0400 block does not give back 0392 — the restatement changed something else');
    assert.ok(now.indexOf("'لم يتم نشر مشروعك'") < now.indexOf(block) && now.indexOf(block) < now.indexOf('IF NOT first_publication THEN RETURN 0; END IF;'));
  });

  test('the three doors are the app\'s alone, and the three helpers are nobody\'s: by the catalogue, and by building the refusal', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig, p.prosecdef AS definer, p.proconfig AS cfg,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.proname IN ('report_restore', 'review_delete', 'request_review', 'report_tells_owner', 'review_tells_subject', 'report_restore_tells_reporter')
        ORDER BY 1`);
    const d = (sig, app) => ({ sig, definer: true, cfg: ['search_path=public'], app, worker: false, ro: false, anyone: false });
    assert.deepEqual(rows, [d('report_restore(uuid,text)', true), d('report_restore_tells_reporter(uuid)', false), d('report_tells_owner(uuid,boolean)', false),
      d('request_review(uuid,request_status,text)', true), d('review_delete(uuid,text)', true), d('review_tells_subject(uuid,boolean)', false)].sort((a, b) => (a.sig < b.sig ? -1 : 1)));
    // Built, not only read: the app role and the worker are refused the helpers by Postgres itself.
    const who = await mk('محاول');
    for (const sql of ['SELECT review_tells_subject($1, true)', 'SELECT report_restore_tells_reporter($1)', 'SELECT report_tells_owner($1, true)']) {
      assert.equal((await refusalOf(() => asApp(who, sql, [randomUUID()]))).code, '42501', sql);
      assert.equal((await refusalOf(() => worker.query(sql, [randomUUID()]))).code, '42501', sql);
    }
    for (const sql of ['SELECT report_restore($1)', 'SELECT review_delete($1)', "SELECT request_review($1, 'open')"]) {
      assert.equal((await refusalOf(() => worker.query(sql, [randomUUID()]))).code, '42501', sql);
    }
    // A caller who is not a moderator is refused by the door itself, before it reads anything.
    assert.deepEqual(await refusalOf(() => asApp(who, 'SELECT report_restore($1)', [randomUUID()])), { code: '42501', constraint: 'moderator_elevated' });
  });
});
