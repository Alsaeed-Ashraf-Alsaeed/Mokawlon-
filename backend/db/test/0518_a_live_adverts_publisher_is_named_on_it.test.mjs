// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// 0518 (the owner, 25 Nov 2026, first-hand, pathwalk item 37 «1-a»): a LIVE sponsored advert names the person who published it by their display
// name, and by nothing else.
//
//   N  the name: a guest and a signed-in stranger read the publisher's name through the advert; a name with spaces round it comes back trimmed;
//      an account with no name, or a blank one, answers NULL (the card says «أحد المستخدمين»); a name changed later is read live.
//   L  only a LIVE advert answers: pending, rejected, paused, run ended, withdrawn, owner suspended and owner deleted each answer NULL, and so does
//      an id that is no advert. The control arm of each is the same advert while live.
//   S  the shape: one text, taken by the ADVERT's id (an account id is not a key to it: it answers NULL), and the function names no phone, picture or id.
//   G  the grants: the app may call it; the worker, the read-only role and PUBLIC may not; a STABLE definer with a pinned search_path.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');

const TAG = `q518-${process.pid}-`;
let db, app, ro, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One statement of `who` as the app role, the way withActor runs one (`who` null: a guest). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params);
    await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** What the function answers for `ad`, read as `who`. */
const nameOf = async (who, ad) => (await asApp(who, 'SELECT ad_publisher_name($1::uuid) AS v', [ad])).rows[0].v;

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}

before(async () => {
  db = await connect(OWNER_URL); app = await connect(APP_URL); ro = await connect(RO_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await ro?.end(); } });

const mk = async (name) =>
  (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
/** An approved, running, switched-on advert of `publisher`: the strip's own definition of live. */
async function liveAd(publisher, over = '') {
  const id = (await inEtl(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, price_text, status, reviewed_at, is_active, owner_visible, expires_at)
     VALUES ($1, $2, 'إعلان ممول للتجربة', 'تفاصيل', 'offering', '25', 'approved', now(), true, true, now() + interval '30 days') RETURNING id`,
    [publisher, `q518-${process.pid}-${++n}`])).rows[0].id;
  if (over) await inEtl(`UPDATE sponsored_ads SET ${over} WHERE id = $1`, [id]);
  return id;
}
const isLive = async (id) => (await db.query('SELECT count(*)::int AS c FROM sponsored_ads_live WHERE id = $1', [id])).rows[0].c === 1;

describe('N: the name, to a guest and to a stranger', () => {
  test('a live advert says its publisher\'s display name, trimmed, to a guest and to another signed-in account', async () => {
    const publisher = await mk('  مؤسسة النور للمقاولات  ');
    const stranger = await mk('زائر');
    const ad = await liveAd(publisher);
    assert.equal(await isLive(ad), true, 'CONTROL: the advert is live');
    assert.equal(await nameOf(null, ad), 'مؤسسة النور للمقاولات', 'a guest');
    assert.equal(await nameOf(stranger, ad), 'مؤسسة النور للمقاولات', 'a signed-in stranger');
    assert.equal(await nameOf(publisher, ad), 'مؤسسة النور للمقاولات', 'its own publisher');
  });

  test('an account with no name, or a blank one, answers NULL, and a name changed later is read live', async () => {
    const nameless = await mk('');
    const blank = await mk('   ');
    const renamed = await mk('الاسم القديم');
    const a1 = await liveAd(nameless), a2 = await liveAd(blank), a3 = await liveAd(renamed);
    assert.equal(await nameOf(null, a1), null, 'no name');
    assert.equal(await nameOf(null, a2), null, 'a blank name');
    assert.equal(await nameOf(null, a3), 'الاسم القديم');
    await inEtl("UPDATE accounts SET name = 'الاسم الجديد' WHERE id = $1", [renamed]);
    assert.equal(await nameOf(null, a3), 'الاسم الجديد', 'a copy taken at publish time would still say the old one');
  });
});

describe('L: only a live advert answers', () => {
  const NOT_LIVE = [
    ['pending', "status = 'pending'"],
    ['rejected', "status = 'rejected', review_note = 'مرفوض'"],
    ['paused by its publisher', 'is_active = false'],
    ['its run ended', "expires_at = now() - interval '1 minute'"],
    ['withdrawn', 'deleted_at = now()'],
  ];
  for (const [what, set] of NOT_LIVE) {
    test(`${what}: NULL, and live again it answers`, async () => {
      const publisher = await mk(`ناشر ${what}`);
      const ad = await liveAd(publisher);
      assert.equal(await nameOf(null, ad), `ناشر ${what}`, 'CONTROL: live, it answers');
      // A pending row is the one an edit makes; the others are what each door writes. The owner writes them here, as the sweep and the doors do.
      await inEtl(`UPDATE sponsored_ads SET ${set} WHERE id = $1`, [ad]);
      assert.equal(await isLive(ad), false, 'the view agrees it is not live');
      assert.equal(await nameOf(null, ad), null, `${what} still names its publisher`);
    });
  }

  test('its owner suspended, or deleted: NULL', async () => {
    const suspended = await mk('موقوف'), deleted = await mk('محذوف');
    const a1 = await liveAd(suspended), a2 = await liveAd(deleted);
    assert.equal(await nameOf(null, a1), 'موقوف', 'CONTROL');
    await inEtl("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [suspended]);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [deleted]);
    assert.equal(await isLive(a1), false);
    assert.equal(await isLive(a2), false);
    assert.equal(await nameOf(null, a1), null, 'a suspended publisher\'s name');
    assert.equal(await nameOf(null, a2), null, 'a deleted publisher\'s name');
  });
});

describe('S: it is taken by the advert and gives back one text', () => {
  test('an account id, a random id and NULL answer NULL: the function cannot be asked about a person', async () => {
    const publisher = await mk('ناشر معروف');
    const ad = await liveAd(publisher);
    assert.equal(await nameOf(null, ad), 'ناشر معروف', 'CONTROL');
    assert.equal(await nameOf(null, publisher), null, 'the publisher\'s ACCOUNT id is a key to nothing');
    assert.equal(await nameOf(null, '00000000-0000-4000-8000-000000000000'), null);
    assert.equal(await nameOf(null, null), null);
  });

  test('it returns text, takes one uuid, and its body names no phone, picture or id of the person', async () => {
    const { rows: [f] } = await db.query(
      `SELECT pg_get_function_result(p.oid) AS result, pg_get_function_arguments(p.oid) AS args, pg_get_functiondef(p.oid) AS def
         FROM pg_proc p WHERE p.oid = 'ad_publisher_name(uuid)'::regprocedure`);
    assert.equal(f.result, 'text');
    assert.equal(f.args, 'p_ad uuid');
    const body = f.def.slice(f.def.indexOf('SELECT'));
    for (const out of ['phone', 'image_url', 'email', 'legacy', 'whatsapp', 'contact']) {
      assert.ok(!body.includes(out), `the body reads ${out}`);
    }
    assert.ok(/SELECT nullif\(app_trim\(p\.name\), ''\)\s+FROM sponsored_ads_live l/.test(body),
      'the one column returned is the trimmed name, read through the live view');
  });
});

describe('G: the grants', () => {
  test('the app may call it; the worker, the read-only role and PUBLIC may not; a STABLE definer with a pinned search_path', async () => {
    const { rows: [f] } = await db.query(
      `SELECT p.prosecdef, p.provolatile, p.proconfig,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              EXISTS (SELECT 1 FROM aclexplode(p.proacl) x WHERE x.grantee = 0) AS public
         FROM pg_proc p WHERE p.oid = 'ad_publisher_name(uuid)'::regprocedure`);
    assert.deepEqual(f, { prosecdef: true, provolatile: 's', proconfig: ['search_path=public'], app: true, worker: false, ro: false, public: false });
  });

  test('the read-only role is refused, by the database', async () => {
    const publisher = await mk('ناشر');
    const ad = await liveAd(publisher);
    await assert.rejects(ro.query('SELECT ad_publisher_name($1::uuid)', [ad]), (e) => e.code === '42501');
  });
});
