// منصة مقاولون — 0430 (W2): a moderator who has made a deal with a person, on a property or a good and either way round, is connected to
// them, and another moderator decides about them.
//
//   D1  through the doors that make a deal (the owner's `property_deal_propose` / `listing_deal_propose`, the other side's `_answer`),
//       EITHER WAY ROUND: a property the moderator sold to the person, and a good the moderator took from them. While the deal is only
//       proposed the moderator is not connected, and the suspension door would act; once it is accepted, `account_suspend` refuses the
//       moderator («another moderator decides this one»), and a moderator with no deal suspends the same person.
//   D2  the predicate over every state of both tables, both ways round: only `confirmed` connects, a reopened property's deal included;
//       a deal with somebody else connects nobody.
//   M   accounts_related is 0165's body with ONE counted insertion (0301's method, file against file); the installed text is the last
//       migration's; the file says nothing else; STABLE, a definer of the owner, executable by nobody else.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_deal_between_a_moderator_and_a_person_is_a_connection.sql'));
const NUM = FILE?.slice(0, 4);

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665707';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;
const STATES = ['proposed', 'confirmed', 'declined', 'withdrawn', 'voided'];
const REFUSED = { code: '42501', message: 'another moderator decides this one' };

let db, app, city;
const sessionOf = new Map();
let n = 0;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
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
    // The propose meters are keyed by the owner (`deal_propose`) and by owner:taker (`deal_propose_pair`): only this file's.
    await db.query(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')
                      AND split_part(key, ':', 1) IN (SELECT id::text FROM accounts WHERE phone LIKE $1)`, like);
    await db.query(`DELETE FROM account_moderation WHERE account_id IN ${mine} OR by_id IN ${mine}`, like);
    await db.query(`DELETE FROM notifications WHERE account_id IN ${mine}`, like);
    await db.query(`DELETE FROM property_deals WHERE owner_id IN ${mine} OR taker_id IN ${mine}`, like);
    await db.query(`DELETE FROM listing_deals WHERE owner_id IN ${mine} OR taker_id IN ${mine}`, like);
    await db.query(`DELETE FROM advert_contacts WHERE owner_id IN ${mine} OR other_id IN ${mine}`, like);
    // A conversation holds messages, which are records (trg_messages_immutable): the threads go first, as the loader.
    await db.query(`DELETE FROM conversations WHERE party_low IN ${mine} OR party_high IN ${mine}`, like);
    await db.query(`DELETE FROM properties WHERE owner_id IN ${mine}`, like);
    await db.query(`DELETE FROM listings WHERE owner_id IN ${mine}`, like);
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
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, message: e.message }; } };
const mk = async (name) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
/** A moderator with a live elevation on a live session (0165's own fixture). */
const elevate = async () => {
  const mod = await mk('مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
};
/** `account_suspend` as the moderator, on their elevated session. `keep: false` runs the door and rolls it back: would it act? */
const suspend = async (mod, target, { keep = true } = {}) => {
  await db.query('BEGIN');
  try {
    await db.query(`SELECT set_config('app.account_id', $1, true), set_config('app.role', 'moderator', true), set_config('app.session_id', $2, true)`, [mod, sessionOf.get(mod)]);
    await db.query('SELECT account_suspend($1, $2, NULL)', [target, 'سلوك مخالف للشروط']);
    await db.query(keep ? 'COMMIT' : 'ROLLBACK');
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
};
const suspendedAt = async (id) => (await db.query('SELECT suspended_at FROM accounts WHERE id = $1', [id])).rows[0].suspended_at;
const related = async (a, b) => (await db.query('SELECT accounts_related($1, $2) AS v', [a, b])).rows[0].v;

/** One property ad of `owner`, approved and live (its licence current), written the way the loader writes it (0396's fixture). */
async function property(owner) {
  const slug = `w2-${process.pid}-${++n}`;
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'شقة للبيع في حي الملقا', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, slug, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
/** One goods listing of `owner`, approved and live, with its one photograph (0413's fixture). */
async function listing(owner) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [owner, `w2-${tag}`])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/w2-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** The thread the asking side opens with the ad's owner, as the app opens it. */
const thread = async (asker, owner) => (await asApp(asker, 'SELECT conversation_open($1, $2, NULL) AS id', [owner, 'x'])).rows[0].id;
const contact = async (who, kind, ad) => (await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v;
const propose = async (kind, who, ad, t) => (await asApp(who, `SELECT outcome, deal_id FROM ${kind}_deal_propose($1, $2)`, [ad, t])).rows[0];
const answer = async (kind, who, deal) => (await asApp(who, `SELECT outcome, deal_state::text FROM ${kind}_deal_answer($1, true)`, [deal])).rows[0];

describe('D1 a deal made through the doors connects the two once it is accepted, either way round', () => {
  // `seller` owns the ad and proposes; `buyer` contacted it and accepts. One of them is the moderator.
  async function agreed(kind, { seller, buyer, moderator, person }) {
    const ad = kind === 'property' ? await property(seller) : await listing(seller);
    const t = await thread(buyer, seller);
    assert.equal(await contact(buyer, kind, ad), true, 'the buyer contacted the ad');
    const p = await propose(kind, seller, ad, t);
    assert.equal(p.outcome, 'proposed');
    assert.deepEqual([await related(moderator, person), await related(person, moderator)], [false, false],
      'a proposal is the owner\'s act alone: it connects nobody');
    assert.equal(await refusalOf(() => suspend(moderator, person, { keep: false })), null, 'while it is only proposed, the door would act');
    assert.deepEqual(await answer(kind, buyer, p.deal_id), { outcome: 'confirmed', deal_state: 'confirmed' });
  }
  async function barred(moderator, person) {
    assert.deepEqual([await related(moderator, person), await related(person, moderator)], [true, true]);
    assert.deepEqual(await refusalOf(() => suspend(moderator, person)), REFUSED);
    assert.equal(await suspendedAt(person), null, 'the refused moderator suspended nobody');
    const other = await elevate();
    assert.equal(await related(other, person), false, 'the deal connects its two parties and nobody else');
    await suspend(other, person);
    assert.notEqual(await suspendedAt(person), null, 'a moderator with no deal suspends the same person');
  }

  test('a property the moderator sold to the person: refused once the person accepted, and another moderator decides', async () => {
    const moderator = await elevate(); const person = await mk('مشترٍ');
    await agreed('property', { seller: moderator, buyer: person, moderator, person });
    await barred(moderator, person);
  });

  test('a good the moderator took from the person: refused once the moderator accepted, and another moderator decides', async () => {
    const moderator = await elevate(); const person = await mk('بائع');
    await agreed('listing', { seller: person, buyer: moderator, moderator, person });
    await barred(moderator, person);
  });
});

describe('D2 only a confirmed deal connects, in either table, either way round', () => {
  test('every state of a property deal and of a goods deal, the moderator as the owner and as the taker', async () => {
    const a = await mk('أ'); const b = await mk('ب'); const c = await mk('ج');
    for (const kind of ['property', 'listing']) {
      for (const [owner, taker] of [[a, b], [b, a]]) {
        const ad = kind === 'property' ? await property(owner) : await listing(owner);
        const deal = (await inEtl(
          `INSERT INTO ${kind}_deals (${kind}_id, owner_id, taker_id, ${kind}_title) VALUES ($1, $2, $3, 'عنوان') RETURNING id`,
          [ad, owner, taker])).rows[0].id;
        for (const state of STATES) {
          await inEtl(`UPDATE ${kind}_deals SET state = $2::property_deal_state, answered_at = CASE WHEN $2 = 'proposed' THEN NULL ELSE now() END
                        WHERE id = $1`, [deal, state]);
          const want = state === 'confirmed';
          assert.deepEqual([await related(a, b), await related(b, a)], [want, want], `${kind}, ${owner === a ? 'a' : 'b'} the owner, ${state}`);
          assert.deepEqual([await related(a, c), await related(c, b)], [false, false], `${kind}, ${state}: nobody else is connected`);
        }
        if (kind === 'property') {
          // 0424: the ad came back on the market. The deal still happened, and its taker still rates it.
          await inEtl(`UPDATE property_deals SET state = 'confirmed', answered_at = now(), reopened_at = now() WHERE id = $1`, [deal]);
          assert.deepEqual([await related(a, b), await related(b, a)], [true, true], 'a reopened property\'s confirmed deal still connects');
          await inEtl(`UPDATE property_deals SET state = 'voided', reopened_at = NULL WHERE id = $1`, [deal]);
        }
        assert.deepEqual([await related(a, b), await related(b, a)], [false, false], 'the next round starts unconnected');
      }
    }
  });
});

// ======================================================================================================================================
/** Every body `file` gives the function `name`: the text between the dollar quotes of each `CREATE [OR REPLACE] FUNCTION [public.]name(`. */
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

describe('M accounts_related is 0165\'s with one counted insertion, and the file says nothing else', () => {
  // ---- the insertion, written here apart from the generator: after the last arm (the moderator's own quote), before the end ----------
  const AFTER = '                  WHERE ap.contractor_id = p_moderator AND q.customer_id = p_subject)\n';
  const arms = () => `      -- ${NUM} (W2): a CONFIRMED deal on a property or a good, either way round. The owner proposed it naming the other and the
      -- other accepted it, so the target cannot make one alone; a proposal is the owner's act alone, and a refusal, a withdrawal or a
      -- void agreed nothing.
      OR EXISTS (SELECT 1 FROM property_deals d
                  WHERE d.state = 'confirmed'
                    AND ((d.owner_id = p_moderator AND d.taker_id = p_subject)
                      OR (d.owner_id = p_subject AND d.taker_id = p_moderator)))
      OR EXISTS (SELECT 1 FROM listing_deals d
                  WHERE d.state = 'confirmed'
                    AND ((d.owner_id = p_moderator AND d.taker_id = p_subject)
                      OR (d.owner_id = p_subject AND d.taker_id = p_moderator)))
`;

  test('the migration\'s body is 0165\'s with the insertion; the database holds the last migration\'s', async () => {
    const earlier = lastDefinition('accounts_related', FILES.filter((f) => f < FILE));
    assert.equal(earlier?.file, '0165_moderation.sql');
    assert.equal(occurrences(earlier.body, AFTER), 1, 'the place of the insertion is not in 0165\'s body exactly once');
    assert.ok(earlier.body.endsWith(AFTER), 'the insertion goes after the last arm');
    const mine = bodies(FILE, 'accounts_related');
    assert.equal(mine.length, 1);
    assert.equal(mine[0], earlier.body.replace(AFTER, AFTER + arms()), `${FILE} is not 0165's body plus the one insertion — the restatement changed something else`);
    const last = lastDefinition('accounts_related', FILES);
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'accounts_related' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'exactly one accounts_related is installed');
    assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
  });

  test('the file defines accounts_related and nothing else, and runs nothing besides its grant', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['accounts_related']);
    const top = sql.replace(/AS \$\$[\s\S]*?\$\$;/, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|COMMENT)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE']);
  });

  test('as installed: STABLE sql, a security definer of the owner, search_path = public, executable by nobody but the owner', async () => {
    const { rows: [r] } = await db.query(
      `SELECT l.lanname AS lang, p.provolatile AS volatility, p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = 'accounts_related(uuid,uuid)'::regprocedure`);
    assert.deepEqual(r, { lang: 'sql', volatility: 's', definer: true, owner: 'mokawlon_owner', config: ['search_path=public'],
      app: false, worker: false, ro: false, public: false });
  });
});
