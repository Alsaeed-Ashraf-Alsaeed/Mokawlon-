// منصة مقاولون — 0454 (phone's walk on the demo phone, 14 Nov 2026: a deal notice quoted a property's title cut through a word, with
// no mark, «… قريبة م»): a notice quotes a title whole, cut at a word, with «…».
//
//   U  the rule: notice_cut on texts built so that each answer is known by construction, not by running the rule: unchanged up to N,
//      a word ending exactly at N, a cut back to a word, one long word (and the half that decides it, at an even and an odd N), the
//      separators and opening marks left hanging, harakat and emoji counted as code points, what is and is not whitespace, NULL in and
//      out, and at most N + 1 over a sweep; an invoker of the owner's that nobody else may execute.
//   W  in the inbox: each of the 29 writers, reached the way production reaches it (the doors as the app role with a session, a
//      moderator elevated, the sweeps as the worker, a void by a plain row change; never in ETL mode), with a long text and a short
//      one: the receiver's notice quotes the long one cut at a word with «…», at its writer's N, and the short one whole.
//   P  the pin: no function that writes a notice cuts with left, substr or substring, but the cuts named here, by their text and
//      count, each with why no notice shows it as cut.
//   M  the file: each writer is its last migration's statement with counted changes (0301's method, file against file), written here
//      apart from the migration; the installed texts are the last migration's; the file holds notice_cut and these statements and
//      nothing else; grants and settings as installed.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { save } from '../../core/src/social.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_notice_quotes_a_title_cut_at_a_word.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q454-${process.pid}-`;
let db, app, worker, n = 0;
const modSession = new Map();

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role, the way withActor runs one; `work` gets a Queryer (core's shape). */
const inApp = async (who, work, role = 'user') => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role',$2,true), set_config('app.account_id',$1,true), set_config('app.session_id',$3,true)",
      [who ?? '', role, (role === 'moderator' && modSession.get(who)) || '']);
    const out = await work({ query: async (sql, params = []) => ({ rows: (await app.query(sql, [...params])).rows }) });
    await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asApp = (who, sql, params = []) => inApp(who, (c) => c.query(sql, params));
const asMod = (who, sql, params = []) => inApp(who, (c) => c.query(sql, params), 'moderator');

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE aggregate_id LIKE '${TAG}%'`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM save_notices WHERE account_id IN (${mine})`,
      `DELETE FROM run_end_notices WHERE advert_id IN (SELECT id FROM properties WHERE owner_id IN (${mine}))`,
      `DELETE FROM rating_reminders WHERE account_id IN (${mine})`,
      `DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM listing_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM request_invitations WHERE contractor_id IN (${mine})`,
      `DELETE FROM saved_properties WHERE account_id IN (${mine})`,
      `DELETE FROM saved_listings WHERE account_id IN (${mine})`,
      `DELETE FROM saved_requests WHERE account_id IN (${mine})`,
      `DELETE FROM project_plans WHERE request_id IN (SELECT id FROM requests WHERE customer_id IN (${mine}))`,
      `DELETE FROM contractor_jobs_done WHERE account_id IN (${mine})`,
      `DELETE FROM engagements WHERE customer_id IN (${mine}) OR contractor_id IN (${mine})`,
      `DELETE FROM applications WHERE contractor_id IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM uploads WHERE account_id IN (${mine})`,
      `DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`,
      `DELETE FROM properties WHERE owner_id IN (${mine})`,
      `DELETE FROM listings WHERE owner_id IN (${mine})`,
      `DELETE FROM account_ratings WHERE account_id IN (${mine})`,
      `DELETE FROM account_delete_codes WHERE account_id IN (${mine})`,
      `DELETE FROM moderator_elevations WHERE account_id IN (${mine})`,
      `DELETE FROM sessions WHERE account_id IN (${mine})`,
      `DELETE FROM moderators WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL); app = await connect(APP_URL); worker = await connect(WORKER_URL);
  assert.deepEqual([(await app.query('SELECT current_user AS u')).rows[0].u, (await worker.query('SELECT current_user AS u')).rows[0].u],
    ['mokawlon_app', 'mokawlon_worker']);
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });
// The pair's meter (three proposals a day) is not what any test here is about.
const unmeter = () => inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair', 'invitation')");
beforeEach(unmeter);

// ---- the texts, each built so its cut is known by construction ----------------------------------------------------------------------
const pts = (s) => [...s].length;
const A = 'شقة واسعة في حي النرجس', B = 'والاستثمارية', C = 'والاستثماريةالتجارية';
/** 56 code points: the 30th is inside B, the 40th inside C, so a cut at 30 keeps A and one at 40 keeps A and B. */
const TITLE = `${A} ${B} ${C}`;
const CUT40 = `${A} ${B}…`, CUT30 = `${A}…`;
const SHORT = 'شقة في النرجس';
/** A text past `n` whose code points n and n + 1 are inside its last word (B), and the words before it, which its cut keeps. */
const past = (n) => {
  const words = ['تشطيب', 'كامل', 'للواجهة', 'مع', 'العزل', 'والدهان', 'في', 'حي', 'الملقا', 'بالرياض'];
  let keep = '';
  for (let i = 0; ; i++) { const next = keep ? `${keep} ${words[i % words.length]}` : words[i % words.length]; if (pts(next) > n - 2) break; keep = next; }
  return { text: `${keep} ${B}`, cut: `${keep}…`, keep };
};
/** `left(x, n)`, as the writers cut before this file. */
const leftCut = (s, k) => [...s].slice(0, k).join('');

describe('the texts are what they say', () => {
  test('TITLE: 56 code points; the old cut at 40 and at 30 lands inside a word, the new keeps the words before it', () => {
    assert.deepEqual([pts(A), pts(`${A} ${B}`), pts(TITLE)], [22, 35, 56]);
    for (const k of [30, 40]) {
      const cps = [...TITLE];
      assert.ok(!/\s/.test(cps[k - 1]) && !/\s/.test(cps[k]), `the ${k}th and the next code point are not inside one word`);
      assert.ok(!leftCut(TITLE, k).endsWith(' '));
    }
    assert.ok(pts(A) >= 15 && pts(`${A} ${B}`) >= 20, 'a cut back keeps at least half');
  });
  test('past(n): what it keeps is half of n or more and two short of it at most, and n and n + 1 are inside its last word', () => {
    for (const k of [50, 60, 80, 280, 300]) {
      const { text, keep } = past(k);
      assert.ok(pts(keep) >= Math.ceil(k / 2) && pts(keep) <= k - 2, `past(${k}) keeps ${pts(keep)}`);
      const cps = [...text];
      assert.ok(!/\s/.test(cps[k - 1]) && !/\s/.test(cps[k]) && pts(text) > k + 1, `past(${k}): the cut is not inside its last word`);
    }
  });
});

// =====================================================================================================================================
describe('U the rule: notice_cut', () => {
  const cut = async (t, k) => (await db.query('SELECT notice_cut($1::text, $2::int) AS v', [t, k])).rows[0].v;

  test('a short text, and an empty one, come back unchanged', async () => {
    assert.equal(await cut(SHORT, 40), SHORT);
    assert.equal(await cut('', 40), '');
  });
  test('a text of exactly N code points comes back unchanged, with no mark; one more and it is cut', async () => {
    assert.equal(await cut('ب'.repeat(40), 40), 'ب'.repeat(40));
    assert.equal(await cut(`${A} ${B}`, 35), `${A} ${B}`);
    assert.equal(await cut('ب'.repeat(41), 40), `${'ب'.repeat(40)}…`);
  });
  test('a word ending exactly at N: all N are kept', async () => {
    assert.equal(pts(`${A} ${B}`), 35);
    assert.equal(await cut(TITLE, 35), `${A} ${B}…`, 'the next code point is a space, so B ended at N');
    assert.equal(await cut(`${A} ${B}، ${C}`, 36), `${A} ${B}…`, 'and a separator ending there goes');
  });
  test('a cut back to the last whole word', async () => {
    assert.equal(await cut(TITLE, 40), CUT40);
    assert.equal(await cut(TITLE, 30), CUT30);
    assert.equal(await cut(TITLE, 36), `${A} ${B}…`, 'the space after B is the 36th: the word before it');
  });
  test('one long word is cut hard, with the mark', async () => {
    assert.equal(await cut('ب'.repeat(60), 40), `${'ب'.repeat(40)}…`);
    assert.equal(await cut(`ب ${'ت'.repeat(60)}`, 40), `ب ${'ت'.repeat(38)}…`, 'a first word of one letter is not half of 40');
  });
  test('the half: a cut back keeps ceil(N/2) code points or more, else the hard cut stays (an even N and an odd one)', async () => {
    assert.equal(await cut(`${'س'.repeat(20)} ${'ص'.repeat(30)}`, 40), `${'س'.repeat(20)}…`, '20 of 40 is half');
    assert.equal(await cut(`${'س'.repeat(19)} ${'ص'.repeat(30)}`, 40), `${'س'.repeat(19)} ${'ص'.repeat(20)}…`, '19 of 40 is not');
    assert.equal(await cut(`${'س'.repeat(21)} ${'ص'.repeat(30)}`, 41), `${'س'.repeat(21)}…`, '21 of 41 is ceil(41/2)');
    assert.equal(await cut(`${'س'.repeat(20)} ${'ص'.repeat(30)}`, 41), `${'س'.repeat(20)} ${'ص'.repeat(20)}…`, '20 of 41 is not');
  });
  test('a separator or an opening mark left hanging goes before the mark: ، , ؛ ; : - – — ( [ «', async () => {
    for (const sep of ['،', ',', '؛', ';', ':', '-', '–', '—', '(', '[', '«']) {
      assert.equal(await cut(`كلمة${sep} ثانية ثالثة`, 5), 'كلمة…', `«${sep}» was kept`);
    }
    assert.equal(await cut('كلمة، — ثانية ثالثة', 7), 'كلمة…', 'a run of them, with the spaces between');
    assert.equal(await cut('كلمة، ثانية ثالثة رابعة', 12), 'كلمة، ثانية…', 'one inside the text stays');
    assert.equal(await cut('«شقة» واسعة جدًا', 5), '«شقة»…', 'a closing mark stays');
  });
  test('Arabic with harakat: each mark is a code point, and a word keeps its marks', async () => {
    const t = 'مُقَاوِلُون مُمْتَازُون جِدًّا';
    assert.equal(pts('مُقَاوِلُون'), 11);
    assert.equal(await cut(t, 20), 'مُقَاوِلُون…');
    assert.equal(await cut(t, 11), 'مُقَاوِلُون…', 'the first word is exactly 11');
  });
  test('an emoji is one code point', async () => {
    const t = '👍👍 👍👍👍 تمام';
    assert.equal(await cut(t, 6), '👍👍 👍👍👍…');
    assert.equal(await cut(t, 4), '👍👍…');
  });
  test('what ends a word: a tab, a line, a no-break space, an ideographic space; not a zero-width non-joiner', async () => {
    for (const ws of ['\t', '\n', '\u00A0', '\u3000']) assert.equal(await cut(`ab${ws}cd ef`, 4), 'ab…', JSON.stringify(ws));
    assert.equal(await cut('ab\u200Ccd ef', 4), 'ab\u200Cc…');
  });
  test('NULL in, NULL out', async () => {
    assert.equal(await cut(null, 40), null);
    assert.equal(await cut('شقة', null), null);
  });
  test('at most N + 1 code points; unchanged up to N; past it, a prefix of the text with nothing hanging, then «…»', async () => {
    const texts = [TITLE, SHORT, 'مُقَاوِلُون مُمْتَازُون جِدًّا', '👍👍 👍👍👍 تمام', 'ب'.repeat(70), 'كلمة، — ثانية ثالثة',
      `${'س'.repeat(19)} ${'ص'.repeat(30)}`, past(80).text];
    let cuts = 0;
    for (const t of texts) {
      for (let k = 0; k <= 62; k++) {
        const v = await cut(t, k);
        assert.ok(pts(v) <= k + 1, `${k}: ${v}`);
        if (pts(t) <= k) { assert.equal(v, t); continue; }
        cuts++;
        assert.ok(v.endsWith('…'), `${k}: no mark`);
        const kept = v.slice(0, -1);
        assert.ok(t.startsWith(kept), `${k}: not a prefix`);
        assert.doesNotMatch(kept, /[\s،,؛;:\-–—([«]$/u, `${k}: something hangs`);
      }
    }
    assert.ok(cuts > 300, `CONTROL: only ${cuts} cuts were made`);
  });
  test('an invoker of the owner\'s: sql, IMMUTABLE, STRICT, PARALLEL SAFE, search_path = public; no other role may execute it', async () => {
    const { rows: [r] } = await db.query(
      `SELECT l.lanname AS lang, p.provolatile AS vol, p.proisstrict AS strict, p.proparallel AS par, p.prosecdef AS definer,
              p.proconfig AS config, pg_get_userbyid(p.proowner) AS owner,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = 'notice_cut(text,integer)'::regprocedure`);
    assert.deepEqual(r, { lang: 'sql', vol: 'i', strict: true, par: 's', definer: false, config: ['search_path=public'], owner: 'mokawlon_owner',
      app: false, worker: false, ro: false, public: false });
  });
});

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name, { contractor = false, canary = true } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, $3) RETURNING id', [`${TAG}${++n}`, name, canary])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
/** A listed moderator on a live sign-in who has stepped up for an hour (0437's way). */
const moderator = async (name) => {
  const id = await mk(name);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id, s.id, s.family_id]);
  modSession.set(id, s.id);
  return id;
};
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
/** A property of `owner` (0396's way: three photos, licence current), pending, or approved and live. */
async function property(owner, title, { live = true } = {}) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `q454-${process.pid}-${++n}`, title, await city()])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  if (live) await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
/** A goods listing of `owner` (0413's way: one photo), pending, or approved and live. */
async function listing(owner, title, { live = true } = {}) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `q454-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q454-' || $2 || '.webp')`, [id, tag]);
    if (live) await db.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** A pending sponsored announcement (0252's way). */
const announcement = async (publisher, title) => (await inEtl(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind) VALUES ($1, $2, $3, 'خدمات مقاولات عامة', 'offering') RETURNING id`,
  [publisher, `q454-${process.pid}-${++n}`, title])).rows[0].id;
/** A project of `customer`: open and shown, or pending; with the trades named. */
const project = async (customer, details, { status = 'open', trades = [] } = {}) => {
  const id = (await inEtl(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, $3, $4::request_status, CASE WHEN $4 = 'open' THEN now() END, CASE WHEN $4 = 'open' THEN now() END) RETURNING id`,
    [customer, `q454-${process.pid}-${++n}`, details, status])).rows[0].id;
  for (const [i, t] of trades.entries()) await inEtl('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, $3)', [id, t, i + 1]);
  return id;
};
/** A project of `customer` hired to `contractor` through the customer's door (0376's way). */
const hired = async (customer, contractor) => {
  const req = await project(customer, 'بناء ملحق خارجي');
  const q = (await inEtl(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  return req;
};
/** `who` contacts the advert as J2 by advert does: the advert's own chat, then the contact. */
const chat = async (kind, ad, owner, who) => {
  const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
  assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v, true);
  return id;
};
const propose = async (board, owner, ad, thread) => { await unmeter(); return (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0]; };
const answer = async (board, who, deal, yes) => (await asApp(who, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [deal, yes])).rows[0].outcome;
const withdraw = async (board, who, deal) => (await asApp(who, `SELECT outcome FROM ${board}_deal_withdraw($1)`, [deal])).rows[0].outcome;
const CODE = "sha256('454'::bytea)";
/** `id` deletes their account through B6, with a code (0452's way). */
const leave = async (id) => {
  await db.query('DELETE FROM account_delete_codes WHERE account_id = $1', [id]);
  await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at) VALUES ($1, ${CODE}, now() + interval '5 minutes')`, [id]);
  assert.equal((await asApp(id, `SELECT outcome FROM account_delete_confirm(${CODE})`)).rows[0].outcome, 'deleted');
};
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
/** The bodies of `who`'s notices titled `title`, oldest first. */
const told = async (who, title) => (await db.query('SELECT body FROM notifications WHERE account_id = $1 AND title = $2 ORDER BY id', [who, title])).rows.map((r) => r.body);
/** The one body `who` was told under `title`. */
const one = async (who, title) => { const b = await told(who, title); assert.equal(b.length, 1, `${title}: ${b.length} notices`); return b[0]; };
/** The long quote is the cut, whole-word, marked once; the old cut is not in the body. */
const quotes = (body, open, want, close, text) => {
  assert.ok(body.includes(`${open}${want}${close}`), `the body does not quote ${open}${want}${close}: ${body}`);
  if (want !== text) {
    assert.ok(!body.includes(text), 'the body quotes the long text whole');
    assert.ok(!body.includes('...'), 'the old mark is in the body');
    assert.equal(body.split('…').length - 1, (want.match(/…/g) ?? []).length, 'a mark too many');
  }
};

// =====================================================================================================================================
for (const [label, text, cut] of [['long', TITLE, CUT40], ['short', SHORT, SHORT]]) {
  for (const board of ['property', 'listing']) {
    const make = board === 'property' ? property : listing;
    const T = board === 'property'
      ? { proposed: 'هل أخذت هذا العقار؟', confirmed: 'تأكيد أخذ عقارك', declined: 'لم يتم تأكيد أخذ العقار' }
      : { proposed: 'هل أخذت هذه السلعة؟', confirmed: 'تأكيد أخذ سلعتك', declined: 'لم يتم تأكيد أخذ السلعة' };
    describe(`W a ${board}'s deal, its rating and its chats, with a ${label} title`, () => {
      // The publisher's name is the same text, so the reply quotes it cut too.
      let X, Y, Z, W;
      const reply = label === 'long' ? past(60) : { text: SHORT, cut: SHORT };
      before(async () => { X = await mk(text); Y = await mk('يوسف'); Z = await mk('زياد'); W = await mk('وليد'); });

      test(`${board}_deal_propose, _answer (no, then yes), advert_chats_sync, ${board}_review_write and _reply`, async () => {
        const ad = await make(X, text);
        const tY = await chat(board, ad, X, Y); await chat(board, ad, X, Z);
        await clear([X, Y, Z]);
        const first = await propose(board, X, ad, tY);
        assert.equal(first.outcome, 'proposed');
        quotes(await one(Y, T.proposed), '«', cut, '»', text);
        assert.equal(await answer(board, Y, first.deal_id, false), 'declined');
        quotes(await one(X, T.declined), '«', cut, '»', text);
        const second = await propose(board, X, ad, tY);
        assert.equal(await answer(board, Y, second.deal_id, true), 'confirmed');
        quotes(await one(X, T.confirmed), '«', cut, '»', text);
        // The close, at COMMIT, to the other contact: the chat's label, which is the advert's title (0439).
        quotes(await one(Z, 'تم إغلاق الإعلان'), '«', cut, '»', text);
        const r = (await asApp(Y, `SELECT outcome, review_id FROM ${board}_review_write($1, 4, 'تعامل جيد')`, [second.deal_id])).rows[0];
        assert.equal(r.outcome, 'written');
        quotes(await one(X, 'وصلك تقييم جديد'), '«', cut, '»', text);
        assert.equal((await asApp(X, `SELECT outcome FROM ${board}_review_reply($1, $2)`, [r.review_id, reply.text])).rows[0].outcome, 'replied');
        assert.equal(await one(Y, 'رد على تقييمك'), `${cut}: ${reply.cut}`);
      });

      test(`${board}_deal_withdraw, trg_${board === 'property' ? 'properties' : 'listings'}_void_deals, and account_delete's voided proposal`, async () => {
        const ad2 = await make(X, text), ad3 = await make(X, text), ad4 = await make(X, text);
        const t2 = await chat(board, ad2, X, Y), t3 = await chat(board, ad3, X, Y), t4 = await chat(board, ad4, X, W);
        await clear([X, Y, W]);
        const p2 = await propose(board, X, ad2, t2);
        assert.equal(await withdraw(board, X, p2.deal_id), 'withdrawn');
        quotes(await one(Y, 'سحب صاحب الإعلان طلب التأكيد'), '«', cut, '»', text);
        assert.equal((await propose(board, X, ad3, t3)).outcome, 'proposed');
        // A plain row change as the owner role, NOT in ETL mode (in ETL mode a void tells nobody: 0434's own arm).
        await db.query(`UPDATE ${board === 'property' ? 'properties' : 'listings'} SET is_active = false WHERE id = $1`, [ad3]);
        quotes(await one(Y, 'أُلغي طلب التأكيد'), '«', cut, '»', text);
        assert.equal((await propose(board, X, ad4, t4)).outcome, 'proposed');
        await leave(W);
        quotes(await one(X, 'أُلغي طلب التأكيد'), '«', cut, '»', text);
      });
    });
  }
}

// =====================================================================================================================================
describe('W review_reply: a contractor answers a review', () => {
  for (const [label, reply] of [['long', past(60)], ['short', { text: SHORT, cut: SHORT }]]) {
    test(`a ${label} reply`, async () => {
      const S = await mk('مقاول', { contractor: true }), R = await mk('راشد');
      const id = (await inEtl("INSERT INTO reviews (subject_id, rater_id, rate, body, legacy) VALUES ($1, $2, 4, 'جيد', true) RETURNING id", [S, R])).rows[0].id;
      await clear([R]);
      await asApp(S, 'SELECT review_reply($1, $2)', [id, reply.text]);
      assert.equal(await one(R, 'رد على تقييمك'), `مقاول: ${reply.cut}`);
    });
  }
});

// =====================================================================================================================================
describe('W the moderators\' decisions: property_review, listing_review, ad_review, request_review', () => {
  let M, O;
  const note = past(80);
  before(async () => { M = await moderator('مشرف'); O = await mk('صاحب'); });
  const DOORS = [
    ['property', (t) => property(O, t, { live: false }), 'SELECT property_review($1, $2::moderation_status, $3, 30)', ['تم نشر إعلانك العقاري', 'تم اعتماد إعلانك العقاري'], 'لم يتم نشر إعلانك العقاري'],
    ['listing', (t) => listing(O, t, { live: false }), 'SELECT listing_review($1, $2::moderation_status, $3, 30)', ['تم نشر عرضك في السوق', 'تم اعتماد عرضك'], 'لم يتم نشر عرضك'],
    ['sponsoredAd', (t) => announcement(O, t), 'SELECT ad_review($1, $2::moderation_status, $3, 30)', ['تم نشر إعلانك المموّل', 'تم اعتماد إعلانك المموّل'], 'لم يتم نشر إعلانك المموّل'],
  ];
  for (const [kind, make, door, yesTitles, noTitle] of DOORS) {
    for (const [label, text, c40, c30] of [['long', TITLE, CUT40, CUT30], ['short', SHORT, SHORT, SHORT]]) {
      test(`${kind}: approved, refused, and refused with a reason, a ${label} title`, async () => {
        const yes = await make(text), no = await make(text), why = await make(text);
        await clear([O]);
        await asMod(M, door, [yes, 'approved', null]);
        const [approved] = (await db.query('SELECT title, body FROM notifications WHERE account_id = $1 ORDER BY id', [O])).rows;
        assert.ok(yesTitles.includes(approved.title), approved.title);
        quotes(approved.body, '"', c40, '"', text);
        await clear([O]);
        await asMod(M, door, [no, 'rejected', null]);
        quotes(await one(O, noTitle), '"', c40, '"', text);
        await clear([O]);
        await asMod(M, door, [why, 'rejected', label === 'long' ? note.text : SHORT]);
        const body = await one(O, noTitle);
        assert.ok(body.endsWith(`"${c30}": ${label === 'long' ? note.cut : SHORT}`), body);
        if (label === 'long') assert.ok(!body.includes('...') && body.split('…').length - 1 === 2, body);
      });
    }
  }

  test('request_review: the customer\'s three, and the announcement to a contractor of its trade and to every other', async () => {
    const trade = (await db.query('SELECT id, label FROM trades ORDER BY id LIMIT 1')).rows[0];
    assert.ok(pts(trade.label) <= 30, 'CONTROL: the trade\'s label is short enough to be quoted whole');
    const K = await mk('مقاول التخصص', { contractor: true }), K2 = await mk('مقاول آخر', { contractor: true });
    await inEtl('INSERT INTO contractor_trades (account_id, trade_id, ordinal) VALUES ($1, $2, 1)', [K, trade.id]);
    for (const [label, text, c40, c30] of [['long', TITLE, CUT40, CUT30], ['short', SHORT, SHORT, SHORT]]) {
      const withTrade = await project(O, text, { status: 'pending', trades: [trade.id] });
      const bare = await project(O, text, { status: 'pending' });
      const no = await project(O, text, { status: 'pending' }), why = await project(O, text, { status: 'pending' });
      await clear([O, K, K2]);
      await asMod(M, 'SELECT request_review($1, $2::request_status, $3)', [withTrade, 'open', null]);
      quotes(await one(O, 'تم نشر مشروعك'), '"', c40, '"', text);
      assert.ok((await one(K, 'مشروع جديد يناسب تخصصك')).startsWith(`تم نشر مشروع "${trade.label}"`), `${label}: the trade's label`);
      assert.ok((await one(K2, 'مشروع جديد على منصة مقاولون')).startsWith(`تم نشر مشروع "${trade.label}"`), `${label}: the first trade`);
      await clear([O, K, K2]);
      // No trade: every contractor is told, by the brief's own cut (at 40) cut again at 30.
      await asMod(M, 'SELECT request_review($1, $2::request_status, $3)', [bare, 'open', null]);
      for (const who of [K, K2]) assert.ok((await one(who, 'مشروع جديد على منصة مقاولون')).startsWith(`تم نشر مشروع "${c30}"`), `${label}: no trade`);
      await clear([O]);
      await asMod(M, 'SELECT request_review($1, $2::request_status, $3)', [no, 'rejected', null]);
      quotes(await one(O, 'لم يتم نشر مشروعك'), '"', c40, '"', text);
      await clear([O]);
      await asMod(M, 'SELECT request_review($1, $2::request_status, $3)', [why, 'rejected', label === 'long' ? note.text : SHORT]);
      assert.equal(await one(O, 'لم يتم نشر مشروعك'), `مشروعك "${c30}": ${label === 'long' ? note.cut : SHORT}`);
    }
  });
});

// =====================================================================================================================================
describe('W a project and its schedule: request_invite, plan_stage_move, plan_stage_photos_set, plan_close_answer', () => {
  test('request_invite: a brief past 50, and a short one', async () => {
    const C = await mk('عميل'), K = await mk('مقاول مدعو', { contractor: true, canary: false });
    for (const brief of [past(50), { text: SHORT, cut: SHORT }]) {
      const req = await project(C, brief.text);
      await clear([K]);
      assert.equal((await asApp(C, 'SELECT request_invite($1, $2) AS v', [req, K])).rows[0].v, true);
      const body = await one(K, 'دعوة لتقديم عرض');
      assert.ok(body.endsWith(`: ${brief.cut}`), body);
      if (brief.text !== SHORT) assert.ok(!body.includes(brief.text) && !body.includes('...'), body);
    }
  });

  test('plan_stage_move and plan_stage_photos_set: a milestone with a long title and one with a short one', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await hired(C, K);
    await asApp(C, 'SELECT plan_open($1)', [req]);
    await asApp(C, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: TITLE, amount: 100000 }, { id: 's2', title: SHORT, amount: 50000 }])]);
    await asApp(K, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
    const [s1, s2] = await Promise.all(['s1', 's2'].map(async (k) => (await db.query('SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = $2', [req, k])).rows[0].id));
    const move = (who, stage, to, note = null) => asApp(who, 'SELECT plan_stage_move($1, $2::stage_status, $3, NULL)', [stage, to, note]);
    const missing = past(280);
    for (const [stage, text, c] of [[s1, TITLE, CUT40], [s2, SHORT, SHORT]]) {
      await clear([C, K]);
      await move(K, stage, 'inProgress');
      quotes(await one(C, 'بدأ تنفيذ مرحلة'), '"', c, '"', text);
      // The pictures while it is under way: once approved, a milestone's evidence is the record (0314).
      const up = (await db.query(`INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
        VALUES ($1, 'stage_evidence', $2, 'image/webp', 64, now()) RETURNING id`, [K, `stages/${K}/q454-${++n}.webp`])).rows[0].id;
      assert.equal((await asApp(K, 'SELECT outcome FROM plan_stage_photos_set($1, $2::uuid[])', [stage, [up]])).rows[0].outcome, 'set');
      assert.equal(await one(C, 'صور جديدة لمرحلة في مشروعك'), `أضاف المقاول صورًا لمرحلة "${c}".`);
      await move(K, stage, 'submitted');
      quotes(await one(C, 'مرحلة بانتظار الاعتماد'), '"', c, '"', text);
      await move(C, stage, 'inProgress', stage === s1 ? missing.text : SHORT);
      assert.equal(await one(K, 'المرحلة لم تكتمل بعد'), `أعاد العميل مرحلة "${c}" لاستكمالها. ما ينقص: ${stage === s1 ? missing.cut : SHORT}`);
      await move(K, stage, 'submitted');
      await move(C, stage, 'approved');
      quotes(await one(K, 'تم اعتماد المرحلة'), '"', c, '"', text);
    }
  });

  test('plan_close_answer: a refusal\'s reason past 300, and a short one', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    for (const reason of [past(300), { text: SHORT, cut: SHORT }]) {
      const req = await hired(C, K);
      await asApp(C, 'SELECT plan_open($1)', [req]);
      await asApp(C, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }])]);
      await asApp(K, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
      await asApp(C, 'SELECT plan_close_ask($1)', [req]);
      await clear([C]);
      await asApp(K, 'SELECT plan_close_answer($1, false, $2)', [req, reason.text]);
      assert.equal(await one(C, 'رُفض طلب حذف الخطة'), `رفض المقاول حذف خطة المراحل والدفعات، فبقيت كما هي. السبب: ${reason.cut}`);
    }
  });
});

// =====================================================================================================================================
describe('W the favourites: trg_saved_advert_tells_owner, trg_saved_person_or_project_tells_owner', () => {
  for (const [label, text, c] of [['long', TITLE, CUT40], ['short', SHORT, SHORT]]) {
    test(`a property, a good and a project saved, each with a ${label} title, through core's save`, async () => {
      const O = await mk('صاحب'), S = await mk('حافظ', { contractor: true });
      const p = await property(O, text), l = await listing(O, text), r = await project(O, text);
      await clear([O]);
      for (const [kind, id] of [['property', p], ['listing', l], ['request', r]]) assert.equal(await inApp(S, (c2) => save(c2, kind, id)), 'saved');
      assert.deepEqual((await told(O, 'أُضيف عرضك إلى المفضلة')), [`حفظ أحد المستخدمين "${c}" في المفضلة.`, `حفظ أحد المستخدمين "${c}" في المفضلة.`]);
      assert.equal(await one(O, 'أُضيف مشروعك إلى المفضلة'), `حفظ أحد المقاولين مشروع "${c}" في المفضلة.`);
    });
  }
});

// =====================================================================================================================================
describe('W the worker\'s sweeps: ended_runs_tell_owners, property_licence_sweep, owner_alerts_sweep, rating_reminders_sweep', () => {
  test('ended_runs_tell_owners: a run that ended, a long title and a short one', async () => {
    const O = await mk('صاحب');
    for (const [text, c] of [[TITLE, CUT40], [SHORT, SHORT]]) {
      const p = await property(O, text);
      await inEtl("UPDATE properties SET expires_at = now() - interval '2 minutes' WHERE id = $1", [p]);
      await clear([O]);
      await worker.query('SELECT ended_runs_tell_owners(200)');
      quotes(await one(O, 'انتهت مدة عرض عقارك'), '«', c, '»', text);
    }
  });

  test('property_licence_sweep: a licence past its date, a title past 60 and a short one', async () => {
    const O = await mk('صاحب');
    const long = past(60);
    assert.ok(pts(long.text) <= 80, 'CONTROL: a property\'s title holds 80');
    for (const [text, c] of [[long.text, long.cut], [SHORT, SHORT]]) {
      const p = await property(O, text);
      await inEtl("UPDATE properties SET ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date - 1 WHERE id = $1", [p]);
      await clear([O]);
      await worker.query('SELECT property_licence_sweep(200)');
      quotes(await one(O, 'انتهى ترخيص إعلانك العقاري'), '«', c, '»', text);
    }
  });

  test('owner_alerts_sweep: a case number as the alert carries it, and one past 40 (a hard cut: it has no space)', async () => {
    const P = await mk('المنصة');
    await inEtl('UPDATE accounts SET is_platform = true WHERE id = $1', [P]);
    const long = `MK-2026-${'7'.repeat(40)}`;
    for (const [kase, c] of [['MK-2026-000123', 'MK-2026-000123'], [long, `${long.slice(0, 40)}…`]]) {
      await db.query(`SELECT outbox_emit('complaint.no_decider', 'complaint', $1, $2, jsonb_build_object('case', $3::text, 'due', now(), 'to', '[]'::jsonb))`,
        [`${TAG}${++n}`, `${TAG}nodecider-${n}`, kase]);
      await clear([P]);
      await worker.query('SELECT owner_alerts_sweep(200)');
      assert.equal(await one(P, 'شكوى لا يبتّ فيها أحد'), `لا يوجد مشرف بلا صلة بطرفي الشكوى رقم \u2066${c}\u2069 ليبتّ فيها. يُرجى متابعتها.`);
    }
  });

  test('rating_reminders_sweep: a property deal and a goods deal confirmed four days ago, a long title and a short one', async () => {
    const O = await mk('صاحب'), K = await mk('آخذ');
    for (const board of ['property', 'listing']) {
      for (const [text, c] of [[TITLE, CUT40], [SHORT, SHORT]]) {
        const ad = await (board === 'property' ? property : listing)(O, text);
        const th = await chat(board, ad, O, K);
        const p = await propose(board, O, ad, th);
        assert.equal(p.outcome, 'proposed');
        assert.equal(await answer(board, K, p.deal_id, true), 'confirmed');
        // Four days back, as 0453's own test moves a deal its doors confirmed: inside the three-to-ten-day window.
        await inEtl(`UPDATE ${board}_deals SET answered_at = now() - interval '4 days', proposed_at = now() - interval '5 days' WHERE id = $1`, [p.deal_id]);
        await clear([K]);
        await worker.query('SELECT rating_reminders_sweep(200)');
        quotes(await one(K, 'لم تقيّم بعد'), '«', c, '»', text);
      }
    }
  });
});

// =====================================================================================================================================
// THE PIN. Every function that writes a notice, read from the catalogue (so a writer added later is read too), with its comments
// taken out: a cut by left, substr or substring is either one of these, by its text and count, or the test fails. Each says why no
// notice shows it as it was cut; a notice that quotes one of them cuts it again, through notice_cut.
const STORED = {
  note: 'the moderator\'s note as stored (review_note); the notice quotes it cut again at 80, through notice_cut',
  reply: 'the reply as stored; the notice quotes it cut again at 60, through notice_cut',
  body: 'a rating\'s words as stored; no notice quotes them',
  deal: 'the deal row\'s copy of the title, at its column\'s 80; every notice that quotes it cuts it again at 40, through notice_cut',
};
const KEEP = [
  ['account_unsuspend', 'left(reason, 500)', 1, 'the lift\'s reason in account_moderation; the notice says no reason'],
  ['ad_review', 'left(p_note, 300)', 1, STORED.note],
  ['listing_review', 'left(p_note, 300)', 1, STORED.note],
  ['property_review', 'left(p_note, 300)', 1, STORED.note],
  ['request_review', "left(btrim(coalesce(p_note, '')), 500)", 1, STORED.note],
  ['application_decide', 'left(r.details, 200)', 1, 'the chat\'s label as conversation_open stores it; advert_chats_sync quotes it cut again at 40'],
  // 0489: application_round stores no cut note any more: a message over 280 is refused (round_note_long), not cut, and
  // the notice quotes it through notice_cut.
  ['property_deal_propose', "left(coalesce(nullif(app_trim(p.title), ''), 'عقارك'), 80)", 1, STORED.deal],
  ['listing_deal_propose', "left(coalesce(nullif(app_trim(l.title), ''), 'سلعتك'), 80)", 1, STORED.deal],
  ['property_review_reply', "left(coalesce(app_trim(p_reply), ''), 400)", 1, STORED.reply],
  ['listing_review_reply', "left(coalesce(app_trim(p_reply), ''), 400)", 1, STORED.reply],
  ['review_reply', 'left(app_trim(p_reply), 300)', 1, STORED.reply],
  ['property_review_write', "left(coalesce(app_trim(p_body), ''), 400)", 1, STORED.body],
  ['listing_review_write', "left(coalesce(app_trim(p_body), ''), 400)", 1, STORED.body],
  ['review_write', "left(app_trim(coalesce(p_body, '')), 400)", 1, STORED.body],
  ['review_delete', 'left(p_reason, 300)', 1, 'the delete\'s reason on the review; the notice never says it (0377)'],
  ['plan_recount', "left(coalesce((SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id WHERE rt.request_id = e.request_id ORDER BY rt.ordinal LIMIT 1), 'مشروع'), 200)", 1,
    'a completed job\'s title in contractor_jobs_done; no notice quotes it'],
  ['plan_save_structure', "left(coalesce(nullif(e->>'title', ''), 'مرحلة'), 120)", 1, 'a milestone\'s title as stored, at its column\'s 120; a notice quotes it cut again at 40'],
  ['plan_stage_move', "left(regexp_replace(app_trim(p_note), '\\s+', ' ', 'g'), 280)", 1, 'the milestone\'s note as stored; the notice cuts this move\'s note itself, through notice_cut'],
  ['verification_decide', "left(coalesce(nullif(btrim(coalesce(p_note, '')), ''), CASE WHEN p_status = 'verified' THEN 'تم توثيق حسابك بعد المراجعة' ELSE 'لم يتم قبول طلب التوثيق بعد المراجعة' END), 500)", 1,
    'the note as stored and sent whole as the body: 500 is the bound of both columns (verification_requests.note, notifications.body), '
    + 'so a mark would make 501, which both refuse; P5\'s schema refuses a note over 500, so through the door it never cuts'],
];

/** `src` with its `--` comments blanked, string literals kept. */
const uncommented = (src) => {
  let out = '', i = 0;
  while (i < src.length) {
    if (src[i] === "'") { const j = src.indexOf("'", i + 1); const end = j === -1 ? src.length : j + 1; out += src.slice(i, end); i = end; while (src[i] === "'") { const k = src.indexOf("'", i + 1); out += src.slice(i, k + 1); i = k + 1; } continue; }
    if (src.startsWith('--', i)) { const j = src.indexOf('\n', i); i = j === -1 ? src.length : j; continue; }
    out += src[i++];
  }
  return out;
};
/** Every `left(…)`, `substr(…)` and `substring(…)` in `code`, its arguments balanced past string literals, whitespace collapsed. */
const cutsIn = (code) => {
  const out = [];
  for (const m of code.matchAll(/(?<![A-Za-z0-9_$.])(left|substr|substring)\s*\(/gi)) {
    let depth = 0, i = m.index + m[0].length - 1;
    for (; i < code.length; i++) {
      if (code[i] === "'") { i = code.indexOf("'", i + 1); while (code[i + 1] === "'") i = code.indexOf("'", i + 2); continue; }
      if (code[i] === '(') depth++;
      else if (code[i] === ')' && --depth === 0) break;
    }
    out.push(`${m[1].toLowerCase()}${code.slice(m.index + m[1].length, i + 1).replace(/^\s*\(/, '(').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')')}`);
  }
  return out;
};

describe('P the pin: what a function that writes a notice cuts, it cuts through notice_cut, but the stored cuts named here', () => {
  test('every left, substr or substring in those functions is named here, by its text and count; and every name here is one', async () => {
    const { rows } = await db.query(
      `SELECT p.proname AS f, p.prosrc AS src FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
        WHERE s.nspname = 'public' AND p.prosrc ~* 'insert\\s+into\\s+(public\\.)?notifications\\M' ORDER BY 1`);
    assert.ok(rows.length >= 64, `CONTROL: only ${rows.length} functions write a notice: the catalogue query has stopped matching`);
    const found = new Map();
    for (const r of rows) for (const c of cutsIn(uncommented(r.src))) found.set(`${r.f} | ${c}`, (found.get(`${r.f} | ${c}`) ?? 0) + 1);
    const want = new Map(KEEP.map(([f, c, k]) => [`${f} | ${c}`, k]));
    assert.equal(want.size, KEEP.length, 'a cut is named twice');
    for (const [, , , why] of KEEP) assert.ok(why.length > 20, 'a cut is named without its reason');
    const unnamed = [...found].filter(([key, k]) => want.get(key) !== k).map(([key, k]) => `${key} ×${k}`);
    assert.deepEqual(unnamed, [], 'a function that writes a notice cuts with left, substr or substring where no reason is named here: if a notice '
      + 'shows what it cuts, cut it with notice_cut(x, N); if not, name it here with why');
    const stale = [...want].filter(([key, k]) => found.get(key) !== k).map(([key, k]) => `${key} ×${k}`);
    assert.deepEqual(stale, [], 'these are named here and are not in the installed functions so many times');
  });

  test('CONTROL: the reading finds a cut in a comment nowhere, one inside a string literal once, and balances the arguments', () => {
    assert.deepEqual(cutsIn(uncommented("x := left(a, 1); -- left(b, 2)\ny := 'it''s left(c, 3)' || left(f(d, ')'), 4);")),
      ['left(a, 1)', "left(c, 3)", "left(f(d, ')'), 4)"]);
    assert.deepEqual(cutsIn('notice_left(a, 1) || x.left(b) || SUBSTR(c, 1, 2) || substring(d FROM 1)'), ['substr(c, 1, 2)', 'substring(d FROM 1)']);
  });
});

// =====================================================================================================================================
describe('M the file: each writer is its last migration\'s statement with counted changes, and the file says nothing else', () => {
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

  // ---- the changes, written here apart from the migration -----------------------------------------------------------------------
  const plain = (x, k, times = 1) => [`left(${x}, ${k})`, `notice_cut(${x}, ${k})`, times];
  const ended = (x, k, mark) => [`CASE WHEN length(${x}) > ${k} THEN left(${x}, ${k}) || '${mark}' ELSE ${x} END`, `notice_cut(${x}, ${k})`, 1];
  const DECIDE = [[...ended('row_.title', 40, '…').slice(0, 2), 2], ended('row_.title', 30, '…'), ended('note_', 80, '…')];
  const REPLY = [["left(v_name, 40) || ': ' || CASE WHEN length(v_text) > 60 THEN left(v_text, 60) || '...' ELSE v_text END",
    "notice_cut(v_name, 40) || ': ' || notice_cut(v_text, 60)", 1]];
  const W = (name, sig, grant, swaps) => ({ name, sig, app: grant === 'app', worker: grant === 'worker', swaps });
  const WRITERS = [
    W('property_deal_propose', 'property_deal_propose(uuid,uuid)', 'app', [plain('v_title', 40)]),
    W('property_deal_answer', 'property_deal_answer(uuid,boolean)', 'app', [plain('d.property_title', 40, 2)]),
    W('property_deal_withdraw', 'property_deal_withdraw(uuid)', 'app', [plain('d.property_title', 40)]),
    W('trg_properties_void_deals', 'trg_properties_void_deals()', null, [plain('v.property_title', 40)]),
    W('listing_deal_propose', 'listing_deal_propose(uuid,uuid)', 'app', [plain('v_title', 40)]),
    W('listing_deal_answer', 'listing_deal_answer(uuid,boolean)', 'app', [plain('d.listing_title', 40, 2)]),
    W('listing_deal_withdraw', 'listing_deal_withdraw(uuid)', 'app', [plain('d.listing_title', 40)]),
    W('trg_listings_void_deals', 'trg_listings_void_deals()', null, [plain('v.listing_title', 40)]),
    W('account_delete', 'account_delete(uuid)', null, [plain('v.title', 40)]),
    W('property_review_write', 'property_review_write(uuid,numeric,text)', 'app', [plain('d.property_title', 40)]),
    W('property_review_reply', 'property_review_reply(uuid,text)', 'app', REPLY),
    W('listing_review_write', 'listing_review_write(uuid,numeric,text)', 'app', [plain('d.listing_title', 40)]),
    W('listing_review_reply', 'listing_review_reply(uuid,text)', 'app', REPLY),
    W('review_reply', 'review_reply(uuid,text)', 'app', [ended('text_', 60, '...')]),
    W('property_review', 'property_review(uuid,moderation_status,text,integer)', 'app', DECIDE),
    W('listing_review', 'listing_review(uuid,moderation_status,text,integer)', 'app', DECIDE),
    W('ad_review', 'ad_review(uuid,moderation_status,text,integer)', 'app', DECIDE),
    W('request_review', 'request_review(uuid,request_status,text)', 'app', [ended('r.details', 40, '…'), ended('r.details', 30, '…'),
      ended('note_', 80, '…'), ended('m.label', 30, '...'),
      ['CASE WHEN length(coalesce(first_trade, excerpt)) > 30\n                   THEN left(coalesce(first_trade, excerpt), 30) || \'...\'\n'
        + '                   ELSE coalesce(first_trade, excerpt) END', 'notice_cut(coalesce(first_trade, excerpt), 30)', 1]]),
    W('request_invite', 'request_invite(uuid,uuid)', 'app', [ended('summary', 50, '...')]),
    W('plan_stage_move', 'plan_stage_move(uuid,stage_status,text,text[])', 'app', [ended('s.title', 40, '...'),
      ["nullif(left(regexp_replace(app_trim(p_note), '\\s+', ' ', 'g'), 280), '')", "nullif(notice_cut(regexp_replace(app_trim(p_note), '\\s+', ' ', 'g'), 280), '')", 1]]),
    W('plan_stage_photos_set', 'plan_stage_photos_set(uuid,uuid[])', 'app', [ended('s.title', 40, '...')]),
    W('plan_close_answer', 'plan_close_answer(uuid,boolean,text)', 'app', [plain("app_trim(regexp_replace(coalesce(p_reason, ''), '\\s+', ' ', 'g'))", 300)]),
    W('trg_saved_advert_tells_owner', 'trg_saved_advert_tells_owner()', null,
      [["CASE WHEN length(v_title) > 40 THEN left(v_title, 40) || '...' ELSE coalesce(v_title, '') END", "coalesce(notice_cut(v_title, 40), '')", 1]]),
    W('trg_saved_person_or_project_tells_owner', 'trg_saved_person_or_project_tells_owner()', null,
      [["CASE WHEN length(v_detail) > 40 THEN left(v_detail, 40) || '…' ELSE coalesce(v_detail, '') END", "coalesce(notice_cut(v_detail, 40), '')", 1]]),
    W('advert_chats_sync', 'advert_chats_sync(text,uuid,boolean)', null, [plain("app_trim(regexp_replace(ch.project_summary, '[[:space:]]+', ' ', 'g'))", 40)]),
    W('ended_runs_tell_owners', 'ended_runs_tell_owners(integer)', 'worker', [plain("coalesce(nullif(app_trim(d.title), ''), 'إعلانك')", 40)]),
    W('property_licence_sweep', 'property_licence_sweep(integer)', 'worker', [plain("coalesce(nullif(g.title, ''), 'عقارك')", 60)]),
    W('owner_alerts_sweep', 'owner_alerts_sweep(integer)', 'worker', [plain("coalesce(r.payload->>'case', '')", 40)]),
    W('rating_reminders_sweep', 'rating_reminders_sweep(integer)', 'worker', [plain("coalesce(nullif(app_trim(d.property_title), ''), 'العقار')", 40),
      plain("coalesce(nullif(app_trim(d.listing_title), ''), 'السلعة')", 40)]),
  ];

  test('CONTROL: twenty-nine writers, forty-six counted changes', () => {
    assert.equal(WRITERS.length, 29);
    assert.equal(WRITERS.reduce((sum, w) => sum + w.swaps.reduce((s, [, , k]) => s + k, 0), 0), 46);
  });
  for (const w of WRITERS) {
    test(`${w.name}: the migration's body is the last one's with its counted changes; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(w.name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `no earlier definition of ${w.name}`);
      let want = earlier.body;
      for (const [from, to, count] of w.swaps) {
        assert.equal(occurrences(want, from), count, `${w.name}: ${JSON.stringify(from.slice(0, 70))} is not in ${earlier.file}'s body ${count} time(s)`);
        want = want.split(from).join(to);
      }
      const mine = bodies(FILE, w.name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], want, `${FILE} is not ${earlier.file}'s body with the counted changes: the restatement changed something else`);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [w.name]);
      assert.equal(rows.length, 1, `exactly one ${w.name} is installed`);
      assert.equal(rows[0].prosrc, lastDefinition(w.name, FILES).body, 'the installed text is not the last migration\'s');
    });
  }

  test('notice_cut: the installed text is the last migration\'s', async () => {
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'notice_cut' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].prosrc, lastDefinition('notice_cut', FILES).body);
  });

  test('the file defines notice_cut, then the twenty-nine, each with its grant, and writes nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['notice_cut', ...WRITERS.map((w) => w.name)]);
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    const want = ['CREATE FUNCTION', 'COMMENT', 'REVOKE'];
    for (const w of WRITERS) want.push('CREATE OR REPLACE FUNCTION', 'REVOKE', ...(w.app || w.worker ? ['GRANT'] : []));
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]), want);
  });

  test('grants and settings as installed: definers of the owner, search_path = public, volatile; who may execute each, as before', async () => {
    for (const w of WRITERS) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [w.sig]);
      assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 'v', app: w.app, worker: w.worker, ro: false, public: false }, w.name);
    }
  });
});
