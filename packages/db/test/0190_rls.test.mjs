// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0190_rls.sql`.
//
// A policy that filters nothing looks identical to one that works until
// somebody queries it as the wrong person. So this file never asserts that a
// policy exists — `schema-audit` does that, and it also refuses a `USING (true)`
// that is not named. Here every case is a real query, run three ways: as the
// person the row belongs to, as a stranger, and with no request context at all.
//
// The third is the one that matters most. `app_account_id()` is NULL there, and
// a predicate written `x = NULL` yields NULL rather than true — so a policy that
// fails closed refuses, and one written the other way round admits everybody.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let own, app, worker, ro, A, B, S, city;
before(async () => {
  const url = process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon';
  own = new pg.Client({ connectionString: url });
  app = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_app') });
  worker = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_worker') });
  ro = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_ro') });
  for (const c of [own, app, worker, ro]) await c.connect();
  await own.query('TRUNCATE accounts CASCADE');
  await own.query(`INSERT INTO app_version (platform, min_build) VALUES
    ('ios',0),('android',0),('web',0) ON CONFLICT DO NOTHING`);
  const acc = async (p, n) => (await own.query(
    `INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id`, [p, n])).rows[0].id;
  A = await acc('+966558800101', 'أحمد');
  B = await acc('+966558800102', 'بدر');
  S = await acc('+966558800103', 'غريب');
  city = (await own.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
});
after(async () => { for (const c of [ro, worker, app, own]) await c?.end(); });

/** Counts a query three ways: as the owner of the row, as a stranger, unset. */
async function seenBy(sql, params = []) {
  const out = {};
  for (const [label, who] of [['party', A], ['stranger', S], ['unset', null]]) {
    await app.query('BEGIN');
    if (who) await app.query("SELECT set_config('app.account_id',$1,true)", [who]);
    out[label] = (await app.query(sql, params)).rows.length;
    await app.query('ROLLBACK');
  }
  return out;
}
const asOwner = async (sql, p = []) => (await own.query(sql, p)).rows[0]?.v;

// ---------------------------------------------------------------------------

describe('a private conversation is private', () => {
  before(async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [A]);
    const conv = (await app.query('SELECT conversation_open($1) AS v', [B])).rows[0].v;
    await app.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'سر بيننا')`,
      [conv, A]);
    await app.query('COMMIT');
  });

  test('the base table refuses everyone but the two people in it', async () => {
    assert.deepEqual(await seenBy('SELECT * FROM messages'),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('and so does the view over it, because it runs as its caller', async () => {
    // `firestore.rules:2288` — the thread id was derivable from two published
    // phone numbers, so "an open read here is not «a guest can browse», it is
    // «anyone can read any conversation in the product, signed out»".
    assert.deepEqual(await seenBy('SELECT * FROM chat_threads'),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('and a stranger cannot write into it either', async () => {
    const conv = await asOwner('SELECT id AS v FROM conversations LIMIT 1');
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [S]);
    await assert.rejects(() => app.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'دخيل')`,
      [conv, S]), (e) => ['42501', '23503'].includes(e.code));
    await app.query('ROLLBACK');
  });
});

describe('what a person keeps to themselves', () => {
  before(async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [A]);
    await app.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [A, S]);
    await app.query('INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1,$2)',
                    [A, B]);
    await app.query(`INSERT INTO ideabooks (account_id, title) VALUES ($1,'مطبخي')`, [A]);
    await app.query('COMMIT');
    await own.query(
      `INSERT INTO notifications (account_id, type, title) VALUES ($1,'system','عنوان')`, [A]);
  });

  test('the shortlist, the block, the book and the inbox are the owner’s alone', async () => {
    for (const t of ['saved_contractors', 'blocks', 'ideabooks', 'notifications']) {
      assert.deepEqual(await seenBy(`SELECT * FROM ${t}`),
                       { party: 1, stranger: 0, unset: 0 }, `${t} leaked`);
    }
    assert.match(read('firestore.rules'), /shortlists and ideabooks are the owner's alone/);
  });

  test('and a book’s photos follow the book', async () => {
    const book = await asOwner('SELECT id AS v FROM ideabooks LIMIT 1');
    await own.query(
      `INSERT INTO ideabook_items (book_id, ordinal, image_url)
       VALUES ($1,1,'https://files.mokawlon.com/public/images/v.webp')`, [book]);
    assert.deepEqual(await seenBy('SELECT * FROM ideabook_items'),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('a stranger cannot save something into somebody else’s shortlist', async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [S]);
    await assert.rejects(() => app.query(
      'INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1,$2)', [A, B]),
      (e) => e.code === '42501');
    await app.query('ROLLBACK');
  });
});

describe('the boards are public and the drafts are not', () => {
  before(async () => {
    await own.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
       VALUES ($1,'rls-pending','قيد المراجعة',$2,$3)`, [A, city.id, city.region_id]);
    const live = (await own.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
       VALUES ($1,'rls-live','منشور',$2,$3) RETURNING id`,
      [A, city.id, city.region_id])).rows[0].id;
    await own.query(
      "UPDATE sponsored_ads SET status='approved', reviewed_at=now() WHERE id=$1", [live]);
  });

  test('an approved advert is visible to everyone, including a signed-out reader', async () => {
    assert.deepEqual(await seenBy(`SELECT * FROM sponsored_ads WHERE slug='rls-live'`),
                     { party: 1, stranger: 1, unset: 1 });
  });

  test('a pending one is visible to its author and to nobody else', async () => {
    assert.deepEqual(await seenBy(`SELECT * FROM sponsored_ads WHERE slug='rls-pending'`),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('and the photos on a draft follow the draft', async () => {
    const draft = await asOwner(`SELECT id AS v FROM sponsored_ads WHERE slug='rls-pending'`);
    await own.query(
      `INSERT INTO sponsored_ad_images (ad_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`,
      [draft]);
    const seen = await seenBy(
      `SELECT * FROM sponsored_ad_images i JOIN sponsored_ads a ON a.id = i.ad_id
        WHERE a.slug = 'rls-pending'`);
    assert.deepEqual(seen, { party: 1, stranger: 0, unset: 0 });
  });

  test('a stranger cannot edit an advert that is not theirs', async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [S]);
    const r = await app.query(`UPDATE sponsored_ads SET title='مسروق' WHERE slug='rls-live'`);
    assert.equal(r.rowCount, 0, 'a stranger edited somebody else’s advertisement');
    await app.query('ROLLBACK');
  });
});

describe('the register and the queue are nobody’s', () => {
  test('a moderator triages complaints; nobody else sees one', async () => {
    await own.query(`SELECT complaint_register('سعد','0551119999','ad','موضوع الشكوى',
      'تفاصيل كافية عن شكوى مقدمة للاختبار في هذه الحالة.')`);
    assert.deepEqual(await seenBy('SELECT * FROM complaints'),
                     { party: 0, stranger: 0, unset: 0 });
  });

  test('and the outbox is invisible even to the worker that drains it', async () => {
    // RLS with no policy denies every row to every non-owner role. The worker
    // reaches the queue through `outbox_claim`, which is a definer.
    const direct = (await worker.query('SELECT * FROM outbox')).rows.length;
    assert.equal(direct, 0);
    const claimed = (await worker.query('SELECT * FROM outbox_claim(5)')).rows.length;
    assert.ok(claimed >= 1, 'the worker cannot reach its own queue through the door either');
  });

  test('the migration map is closed to every role but the owner', async () => {
    // Two ways of being closed, and both are: the app and analytics are refused
    // by the grant, the worker keeps SELECT and is refused by RLS having no
    // policy — which returns no rows rather than an error.
    for (const c of [app, ro]) {
      await assert.rejects(() => c.query('SELECT * FROM migration_id_map'),
        (e) => e.code === '42501');
    }
    assert.equal((await worker.query('SELECT * FROM migration_id_map')).rows.length, 0);
  });
});

describe('the three ways a policy is worse than none', () => {
  test('none of them is USING (true) where it should not be', async () => {
    // Asserted in `schema-audit` against a named list; asserted here as a
    // behaviour, on the table where it would matter most.
    assert.deepEqual(await seenBy('SELECT * FROM messages'),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('an unset context refuses rather than admits', async () => {
    // `x = app_account_id()` with no caller is `x = NULL`, which is NULL, which
    // is not true. The inverse — a predicate true because the NULL is on the
    // other side — would admit everybody, and this is what tells them apart.
    await app.query('BEGIN');
    const rows = (await app.query('SELECT count(*)::int AS n FROM notifications')).rows[0].n;
    await app.query('ROLLBACK');
    assert.equal(rows, 0);
  });

  test('and every view runs as its caller, so none of them is a way round', async () => {
    const bad = (await own.query(`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'v'
         AND NOT coalesce((SELECT option_value::boolean
                             FROM pg_options_to_table(c.reloptions)
                            WHERE option_name = 'security_invoker'), false)`)).rows;
    assert.deepEqual(bad, []);
  });
});

describe('what row-level security does not cover, said plainly', () => {
  test('the owner is not filtered, and FORCE is deliberately off', async () => {
    const forced = (await own.query(`
      SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity`)).rows[0].n;
    assert.equal(forced, 0);
    // Which is why the owner sees everything, and why that is safe: the owner is
    // the ETL and the definer functions, and every definer authorises its own
    // caller — enforced by the standing audit, not by intention.
    assert.ok((await own.query('SELECT count(*)::int AS n FROM messages')).rows[0].n >= 1);
    assert.match(read('packages/db/migrations/0190_rls.sql'), /is deliberately not set/);
  });

  test('but the analytics role is filtered like everybody else', async () => {
    await ro.query('BEGIN');
    await ro.query("SELECT set_config('app.account_id',$1,true)", [A]);
    const n = (await ro.query('SELECT count(*)::int AS n FROM messages')).rows[0].n;
    await ro.query('ROLLBACK');
    // It cannot even name itself a person — `app_account_id()` is bound to the
    // two logins entitled to claim one — so the count is zero whatever it says.
    assert.equal(n, 0);
  });
});
