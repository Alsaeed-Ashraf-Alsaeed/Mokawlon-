// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0150_social.sql`.
//
// Three private things: who a person will not hear from, what they are
// considering, and what they are planning. `firestore.rules:22` — "shortlists
// and ideabooks are the owner's alone."
//
// The one test worth reading first is the ideabook snapshot. Every other
// denormalised copy in this schema has been dropped for a join; this one is
// kept, because `idea_model.dart:53` says it is the feature — a mood board has
// to survive the contractor taking the photo down.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const IDEA = 'mobile-app/lib/data/models/idea_model.dart';

let db, a, b, c, city;
before(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon' });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const acc = async (p, n) => (await db.query(
    `INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id`, [p, n])).rows[0].id;
  a = await acc('+966552200001', 'أحمد');
  b = await acc('+966552200002', 'بدر');
  c = await acc('+966552200003', 'كريم');
  city = (await db.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
async function as(who, body) {
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                 [who]);
  try { const out = await body(); await db.query('COMMIT'); return out; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}

// ---------------------------------------------------------------------------

describe('a block refuses openly, both ways, and lifts cleanly', () => {
  /** A block is set by the person it protects, so the fixture says who. */
  const block = (who, whom) => as(who, () => db.query(
    `INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)
     ON CONFLICT DO NOTHING`, [who, whom]));
  /** Clearing them all is the ETL's, because nobody else may touch another
   *  person's block — which is the property under test. */
  const clearBlocks = async () => {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM blocks');
    await db.query('COMMIT');
  };
  before(() => block(a, b));
  after(clearBlocks);

  test('asked either way round, because both parties are affected', async () => {
    assert.equal(await one('SELECT blocked_between($1,$2) AS v', [a, b]), true);
    assert.equal(await one('SELECT blocked_between($1,$2) AS v', [b, a]), true);
    assert.equal(await one('SELECT blocked_between($1,$2) AS v', [a, c]), false);
  });

  test('and a caller who is neither party learns nothing — signed in or not', async () => {
    // It is a definer over a table whose whole design is that the blocked
    // person cannot see the block, `mokawlon_app` holds EXECUTE, and it takes
    // two arbitrary ids. The caller check was `WHEN NOT (app_is_system() OR
    // app_account_id() IN (p_a, p_b)) THEN false`, which could not fire for the
    // caller who had proved least: with no session `app_account_id()` is NULL,
    // the whole expression is NULL, and `CASE WHEN NULL` takes the ELSE. A
    // signed-out caller read zero rows from `blocks` and got the graph back
    // through this function with the direction intact. (`mokawlon-90`.)
    const url = (process.env.DATABASE_URL
      || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon')
      .replace('mokawlon_owner', 'mokawlon_app');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    const ask = async (x, y) =>
      (await client.query('SELECT blocked_between($1,$2) AS v', [x, y])).rows[0].v;
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.role','guest',true)");
      assert.equal(await ask(a, b), false, 'a signed-out caller read the block graph');
      assert.equal(await ask(b, a), false);
      await client.query('ROLLBACK');

      await client.query('BEGIN');
      await client.query("SELECT set_config('app.role','user',true)");
      await client.query("SELECT set_config('app.account_id',$1,true)", [c]);
      assert.equal(await ask(a, b), false, 'a stranger read a block they are not in');
      await client.query('ROLLBACK');

      // ...and a party still gets the truth, or the guard has eaten the feature.
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.role','user',true)");
      await client.query("SELECT set_config('app.account_id',$1,true)", [b]);
      assert.equal(await ask(a, b), true, 'the blocked party cannot see their own block');
      await client.query('ROLLBACK');
    } finally { await client.end(); }
  });

  test('nobody blocks themselves', async () => {
    await assert.rejects(() => block(a, a), (e) => e.code === '23514');
  });

  test('unblocking is a first-class action, so the delete stays open', async () => {
    assert.equal(await one(
      "SELECT has_table_privilege('mokawlon_app','blocks','DELETE') AS v"), true);
    assert.match(read('firestore.rules'), /Unblocking is a first-class action/);
  });

  test('the blocker cannot open a thread with the person they blocked', async () => {
    await assert.rejects(() => as(a, () => db.query('SELECT conversation_open($1)', [b])),
      (e) => e.message === 'blocked');
  });

  test('and so is the blocked party, since decision P', async () => {
    // INVERTED BY DECISION P, and the old claim is kept here rather than left in
    // the history: this asserted "the blocked party CAN, because refusing would
    // tell them". Once every send is refused, silence at this door postpones the
    // disclosure by one step and buys an empty conversation row (`mokawlon-2f`).
    // The gravestone in 0150 carries the full reasoning it replaced.
    await assert.rejects(() => as(b, () => db.query('SELECT conversation_open($1)', [a])),
      (e) => e.message === 'blocked');
  });

  test('while a pair with no block between them opens normally', async () => {
    // The control. Without it the refusal above shows only that something
    // raised, not that the block is what raised it.
    const id = await as(b, () => one('SELECT conversation_open($1) AS v', [c]));
    assert.ok(id);
    await db.query('DELETE FROM conversations WHERE id=$1', [id]);
  });

  test('and a block belongs to the person who set it', async () => {
    // ON THE OWNER CONNECTION, which is what `as()` gives — so this measures the
    // TRIGGER. The owner is not subject to RLS, the forged row is visible, the
    // DELETE proceeds and `trg_blocks_own` raises. The app's real path is
    // different and is tested below; both hold, by different mechanisms.
    await assert.rejects(() => as(c, () => db.query(
      'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [a, c])),
      (e) => e.code === '42501');
    await assert.rejects(() => as(c, () => db.query(
      'DELETE FROM blocks WHERE blocker_id=$1', [a])), (e) => e.code === '42501');
  });

  test('and neither forgery works as the app either, though they fail differently',
    async () => {
      // `mokawlon-3a` measured this after their own retraction, and it is the half
      // nobody had tested: the app CAN block and unblock (column grants), so the
      // question that matters is whether it can act as somebody else.
      //
      // THE TWO FORGERIES FAIL BY DIFFERENT MECHANISMS. The INSERT raises from
      // `trg_blocks_own`. The DELETE does not raise AT ALL — RLS filters the row
      // out of the forger's view before any trigger sees it, so it returns
      // DELETE 0 quietly. A test written as "A cannot delete B's block" that
      // only checked the call did not throw would therefore pass identically on
      // a build where A COULD delete it.
      //
      // So the row count is the assertion, and it is counted AS OWNER: counting
      // from the forger's own session is worthless, because RLS hides the row
      // either way. I made exactly that mistake in the probe that checked this.
      //
      // WHICH LAYER HOLDS WHICH ARM, measured rather than assumed. Widening
      // `blocks_own` to USING(true) WITH CHECK(true) reds THIS test and only this
      // test, so the delete arm is pinned by RLS. Neutering `trg_blocks_own`'s
      // identity check reds the owner-path test above and NOT this one.
      //
      // WHICH ORDER, measured rather than inferred (`mokawlon-2f` corrected me
      // here): at HEAD the TRIGGER refuses the forged insert — Postgres runs
      // BEFORE-INSERT triggers first and evaluates WITH CHECK on the resulting
      // row afterwards, so the policy is the backstop rather than the gatekeeper.
      // Neuter the trigger and the same insert starts failing on the policy
      // instead. I had it the other way round, inferred from "neutering the
      // trigger does not red this test" — an observation equally consistent with
      // either order, so it settled nothing.
      //
      // Either way the insert arm is belt-and-braces: two layers refuse it
      // independently and no single mutation can falsify it. Kept as
      // documentation of that rather than as a guard — but the order matters,
      // because a reader debugging a future change looks at the first layer.
      await clearBlocks();
      const app = new pg.Client({ connectionString: (process.env.DATABASE_URL
        || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon')
        .replace('mokawlon_owner', 'mokawlon_app') });
      await app.connect();
      const asApp = async (who, sql, params) => {
        await app.query('BEGIN');
        try {
          await app.query(
            "SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
          const r = await app.query(sql, params);
          await app.query('COMMIT');
          return r;
        } catch (e) { await app.query('ROLLBACK'); throw e; }
      };
      const ownedBy = (who) => one('SELECT count(*)::int AS v FROM blocks WHERE blocker_id=$1', [who]);
      try {
        // POSITIVE CONTROL: b really can block, so a later zero means refused
        // rather than "the app cannot write here at all".
        await asApp(b, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [b, a]);
        assert.equal(await ownedBy(b), 1, 'the app could not create its own block');

        await assert.rejects(
          () => asApp(a, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [b, c]),
          (e) => e.code === '42501', 'a forged INSERT was allowed');
        assert.equal(await ownedBy(b), 1, 'a forged block landed in someone else\'s name');

        // No rejection expected here — that is the point.
        const del = await asApp(a, 'DELETE FROM blocks WHERE blocker_id=$1', [b]);
        assert.equal(del.rowCount, 0, 'the forger deleted rows it should not see');
        assert.equal(await ownedBy(b), 1,
          'somebody else\'s block was deleted, and nothing raised to say so');
      } finally { await app.end(); await clearBlocks(); }
    });

  test('and an existing thread is not sendable either, since decision P', async () => {
    // INVERTED BY DECISION P. This asserted the opposite — that the thread stays
    // sendable "because a block is silent" — quoting backend/functions/index.js: "The
    // message is still written ... and the sender is not told they have been
    // blocked."
    //
    // That sentence is still in the legacy file, so the assertion on it is KEPT
    // and re-purposed: it is no longer a spec this schema implements but a
    // DIVERGENCE it deliberately makes. Deleting it would lose the record that
    // the two systems now differ here on purpose.
    await clearBlocks();
    const conv = await as(a, () => one('SELECT conversation_open($1,$2) AS v', [b, 'مشروع']));
    await block(a, b);
    await assert.rejects(() => as(b, () => db.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'مرحبا')`,
      [conv, b])), (e) => e.message === 'blocked');
    // AND THE REFUSAL PREVENTED THE WRITE, rather than raising after it. A raise
    // that does not stop the row reads as a pass from the caller's side.
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM messages WHERE conversation_id=$1', [conv]), 0,
      'the message was written anyway, so the refusal prevented nothing');
    assert.match(read('backend/functions/index.js'), /sender is not told they have been blocked/,
      'the legacy policy this diverges from is gone — the divergence note needs revisiting');
  });

  test('and the BLOCKER is refused too, deliberately rather than by inheritance', async () => {
    // Symmetry falls out of `blocked_between`, which is exactly why it is
    // asserted instead of assumed (`mokawlon-2f`). P answers for the blocked
    // party; the blocker sending into a thread they opened is a third path, and
    // its answer is "unblock them first" — chosen, not inherited.
    await clearBlocks();
    const conv = await as(a, () => one('SELECT conversation_open($1,$2) AS v', [b, 'مشروع']));
    await block(a, b);
    await assert.rejects(() => as(a, () => db.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'أنا')`,
      [conv, a])), (e) => e.message === 'blocked');
  });

  test('and the guard itself tells a non-party nothing, with the control', async () => {
    // `conversation_blocked` is a definer taking a conversation id, so without a
    // caller check it answers "is this pair blocked" about ANY thread — the block
    // graph again, one conversation at a time. Same oracle shape as
    // `blocked_between` above, so it gets the same test.
    //
    // The POSITIVE CONTROL is the half that makes it mean anything: a party must
    // get `true` on the SAME fixture, or the stranger's `false` shows only that
    // nothing was blocked rather than that anything was withheld.
    //
    // ASKED AS THE APP ROLE, NOT AS OWNER, and that is what makes the test able
    // to fail at all. `app_is_system()` is `session_user IN (mokawlon_owner,
    // mokawlon_worker)` and this file connects as OWNER, so on `db` the permit
    // branch is taken for every caller and the ELSE is unreachable. The first
    // version of this test asked as `c` over the owner connection: it could not
    // have passed, and written the other way round it could not have FAILED —
    // an oracle test that asserts nothing, added to close an unasserted premise.
    // Exactly the class schema-audit names: a suite that never changes role
    // cannot see it.
    await clearBlocks();
    const conv = await as(a, () => one('SELECT conversation_open($1,$2) AS v', [b, 'مشروع']));
    await block(a, b);
    const url = (process.env.DATABASE_URL
      || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon')
      .replace('mokawlon_owner', 'mokawlon_app');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    const asRole = async (role, who) => {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.role',$1,true)", [role]);
      if (who) await client.query("SELECT set_config('app.account_id',$1,true)", [who]);
      try {
        return (await client.query('SELECT conversation_blocked($1) AS v', [conv])).rows[0].v;
      } finally { await client.query('ROLLBACK'); }
    };
    try {
      // The signed-out path is the one that leaked here before, in the sibling:
      // `app_account_id()` is NULL, `NULL IN (...)` is NULL, and `CASE WHEN NULL`
      // takes the ELSE — which is why the permit is the WHEN.
      assert.equal(await asRole('guest', null), false,
        'a signed-out caller read the block graph one conversation at a time');
      assert.equal(await asRole('user', c), false,
        'a signed-in stranger read it');
      // THE POSITIVE CONTROL. Without it, both falses above are also what a
      // guard that answers nothing to anybody would print.
      assert.equal(await asRole('user', a), true,
        'a party gets nothing either, so the guard has eaten the feature');
    } finally { await client.end(); }
  });

  test('and the same refusal when the block runs the other way', async () => {
    // WITHOUT THIS, SYMMETRY IS UNASSERTED — measured, not supposed: a mutant
    // narrowing the check to `blocker_id = party_low` SURVIVED the round. Every
    // other fixture here calls block(a, b), and `conversation_open` sets
    // party_low = least(a, b); the accounts are inserted a, b, c with time-ordered
    // uuidv7 defaults, so `a` is ALWAYS party_low. The one direction the mutant
    // keeps is therefore the only direction anything exercises, and the refusal
    // rides on `blocked_between` happening to be symmetric rather than on
    // anything pinning it — the inheritance `mokawlon-2f` said to decide instead.
    await clearBlocks();
    const conv = await as(a, () => one('SELECT conversation_open($1,$2) AS v', [b, 'مشروع']));
    await block(b, a);                    // the HIGH party blocks the low one
    for (const who of [a, b]) {
      await assert.rejects(() => as(who, () => db.query(
        `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'مرحبا')`,
        [conv, who])), (e) => e.message === 'blocked',
        'a block set by the high party did not refuse this sender');
    }
  });

  test('and unblocking restores both directions, so the refusal cannot latch', async () => {
    // The lapsed-suspension bug in another costume (`mokawlon-2f`): a refusal
    // that outlives its cause hides a relationship for good, and nothing else
    // here would notice.
    await clearBlocks();
    const conv = await as(a, () => one('SELECT conversation_open($1,$2) AS v', [b, 'مشروع']));
    await block(a, b);
    await assert.rejects(() => as(b, () => db.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'قبل')`,
      [conv, b])), (e) => e.message === 'blocked');
    await clearBlocks();
    for (const who of [a, b]) {
      await as(who, () => db.query(
        `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'بعد')`,
        [conv, who]));
    }
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM messages WHERE conversation_id=$1', [conv]), 2,
      'the refusal latched past the unblock');
  });

  test('and the thread leaves the list while the block stands', async () => {
    await block(a, b);
    assert.equal(await one('SELECT count(*)::int AS v FROM chat_threads'), 1);
    assert.equal(await one('SELECT count(*)::int AS v FROM chat_threads_open'), 0);
    await clearBlocks();
    assert.equal(await one('SELECT count(*)::int AS v FROM chat_threads_open'), 1);
  });
});

describe('a shortlist entry disappears with the thing it points at', () => {
  test('which it did not in Firestore — the id was a string', async () => {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    const listing = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group,
                             city_id, region_id, migrated)
       VALUES ($1,'l-saved','أسمنت مقاوم','cement','sale','sale',$2,$3,true) RETURNING id`,
      [b, city.id, city.region_id])).rows[0].id;
    await db.query('COMMIT');
    await db.query('INSERT INTO saved_listings (account_id, listing_id) VALUES ($1,$2)',
                   [a, listing]);
    assert.equal(await one('SELECT count(*)::int AS v FROM saved_listings'), 1);
    await db.query('DELETE FROM listings WHERE id=$1', [listing]);
    assert.equal(await one('SELECT count(*)::int AS v FROM saved_listings'), 0);
  });

  test('saving twice is one save', async () => {
    await db.query('INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1,$2)',
                   [a, b]);
    await assert.rejects(() => db.query(
      'INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1,$2)', [a, b]),
      (e) => e.code === '23505');
  });

  test('and there is nothing in one to edit', async () => {
    for (const t of ['saved_contractors', 'saved_listings', 'saved_requests', 'saved_properties']) {
      assert.equal(await one(`SELECT has_table_privilege('mokawlon_app',$1,'UPDATE') AS v`, [t]),
                   false, `${t} is updatable`);
      assert.equal(await one(`SELECT has_table_privilege('mokawlon_app',$1,'DELETE') AS v`, [t]),
                   true, `${t} cannot be unsaved`);
    }
  });

  test('the four read as one list, in the vocabulary the clients switch on', async () => {
    const kinds = (await db.query(
      'SELECT DISTINCT kind::text FROM saved_all ORDER BY 1')).rows.map((r) => r.kind);
    assert.deepEqual(kinds, ['contractor']);
    const all = (await db.query(
      `SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid
        WHERE t.typname='saved_kind' ORDER BY e.enumsortorder`)).rows.map((r) => r.enumlabel);
    assert.deepEqual(all, ['contractor', 'listing', 'request', 'property']);
  });
});

describe('a دفتر أفكار keeps its photos when the contractor takes them down', () => {
  let book, photo;
  before(async () => {
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [b]);
    photo = (await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url)
       VALUES ($1, 1, 'فيلا بالملقا', 'https://files.mokawlon.com/public/images/v.webp')
       RETURNING id`, [b])).rows[0].id;
    book = await as(a, async () => (await db.query(
      `INSERT INTO ideabooks (account_id, title) VALUES ($1,'مطبخي') RETURNING id`, [a]))
      .rows[0].id);
    await db.query(
      `INSERT INTO ideabook_items (book_id, ordinal, image_url, title, contractor_id,
                                   contractor_name, portfolio_id, note)
       VALUES ($1,1,'https://files.mokawlon.com/public/images/v.webp','فيلا بالملقا',
               $2,'بدر',$3,'مثل هذا لكن رخام أفتح')`, [book, b, photo]);
  });

  test('the copy is the feature, and the model says so', () => {
    assert.match(read(IDEA), /except inside a saved \[IdeaItem\], which is deliberate/);
  });

  test('so deleting the portfolio photo empties the link and keeps the item', async () => {
    await db.query('DELETE FROM contractor_portfolio WHERE id=$1', [photo]);
    const row = (await db.query(
      `SELECT image_url, contractor_name, note, portfolio_id, still_published
         FROM ideabook_contents WHERE book_id=$1`, [book])).rows[0];
    assert.equal(row.image_url, 'https://files.mokawlon.com/public/images/v.webp');
    assert.equal(row.contractor_name, 'بدر');
    assert.equal(row.note, 'مثل هذا لكن رخام أفتح');
    assert.equal(row.portfolio_id, null, 'the link survived a photo that did not');
    assert.equal(row.still_published, false);
  });

  test('and deleting the contractor keeps it too', async () => {
    await db.query(
      `INSERT INTO ideabook_items (book_id, ordinal, image_url, contractor_id, contractor_name)
       VALUES ($1,2,'https://files.mokawlon.com/public/images/w.webp',$2,'كريم')`, [book, c]);
    await db.query('DELETE FROM accounts WHERE id=$1', [c]);
    assert.equal(await one(
      `SELECT contractor_name AS v FROM ideabook_items WHERE book_id=$1 AND ordinal=2`, [book]),
      'كريم');
  });

  test('the same photo is not saved into one book twice', async () => {
    await assert.rejects(() => db.query(
      `INSERT INTO ideabook_items (book_id, ordinal, image_url)
       VALUES ($1, 3, 'https://files.mokawlon.com/public/images/v.webp')`, [book]),
      (e) => e.code === '23505');
  });

  test('sixty photos, the number three other places already agree on', async () => {
    const cap = Number(/kMaxIdeabookItems = (\d+)/.exec(read(IDEA))[1]);
    assert.equal(cap, 60);
    assert.match(read('firestore.rules'), new RegExp(`isBoundedList\\('items', ${cap}\\)`));
    await assert.rejects(() => db.query(
      `INSERT INTO ideabook_items (book_id, ordinal, image_url)
       VALUES ($1, $2, 'https://x/over.webp')`, [book, cap + 1]), (e) => e.code === '23514');
  });

  test('and twenty books, which bounds the cold start', async () => {
    const cap = Number(/kMaxIdeabooks = (\d+)/.exec(read(IDEA))[1]);
    assert.equal(cap, 20);
    for (let i = (await one(
      'SELECT count(*)::int AS v FROM ideabooks WHERE account_id=$1', [a])); i < cap; i++) {
      await db.query('INSERT INTO ideabooks (account_id, title) VALUES ($1,$2)', [a, `دفتر ${i}`]);
    }
    await assert.rejects(() => db.query(
      'INSERT INTO ideabooks (account_id, title) VALUES ($1,$2)', [a, 'واحد أكثر']),
      (e) => e.code === '23514');
  });

  test('an item moving moves the book, because the cover is its newest photo', async () => {
    const before = await one('SELECT updated_at AS v FROM ideabooks WHERE id=$1', [book]);
    await db.query('DELETE FROM ideabook_items WHERE book_id=$1 AND ordinal=2', [book]);
    assert.ok(await one('SELECT updated_at AS v FROM ideabooks WHERE id=$1', [book]) > before);
  });

  test('and the selection is private even though the photos are not', async () => {
    for (const col of ['title']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_ro','ideabooks',$1,'SELECT') AS v`, [col]), false);
    }
    for (const col of ['note', 'photo_note', 'contractor_name']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_ro','ideabook_items',$1,'SELECT') AS v`, [col]),
        false, `analytics reads ideabook_items.${col}`);
    }
    assert.match(read('firestore.rules'), /the photos in it are public, the selection is not/);
  });
});

describe('a withdrawn message leaves the preview as well as the thread', () => {
  let d;
  before(async () => {
    // A fresh counterparty: `c` was deleted above, to prove a saved photo
    // outlives the person who took it.
    d = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966552200004','دانة') RETURNING id`))
      .rows[0].id;
  });

  test('which is the half a complainant actually sees', async () => {
    const conv = await as(a, () => one('SELECT conversation_open($1,$2) AS v', [d, 'مشروع']));
    await as(a, () => db.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'الأولى')`,
      [conv, a]));
    await as(a, () => db.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'رسالة مسيئة')`,
      [conv, a]));
    const bad = await one(
      'SELECT id AS v FROM messages WHERE conversation_id=$1 ORDER BY id DESC LIMIT 1', [conv]);
    const before = (await db.query(
      'SELECT last_message_text, unread_low, unread_high FROM conversations WHERE id=$1',
      [conv])).rows[0];
    assert.equal(before.last_message_text, 'رسالة مسيئة');

    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('UPDATE messages SET deleted_at = now() WHERE id=$1', [bad]);
    await db.query('COMMIT');

    const after = (await db.query(
      'SELECT last_message_text, unread_low, unread_high FROM conversations WHERE id=$1',
      [conv])).rows[0];
    assert.equal(after.last_message_text, 'الأولى', 'the removed text is still on the list screen');
    const recipientBefore = before.party_low === a ? before.unread_high : before.unread_low;
    void recipientBefore;
    assert.ok((after.unread_low + after.unread_high) < (before.unread_low + before.unread_high),
      'the badge still counts a message that no longer exists');
  });

  test('and putting it back puts the preview back', async () => {
    const bad = await one(
      'SELECT id AS v FROM messages WHERE deleted_at IS NOT NULL ORDER BY id DESC LIMIT 1');
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('UPDATE messages SET deleted_at = NULL WHERE id=$1', [bad]);
    await db.query('COMMIT');
    assert.equal(await one(
      `SELECT last_message_text AS v FROM conversations
        WHERE id = (SELECT conversation_id FROM messages WHERE id=$1)`, [bad]), 'رسالة مسيئة');
  });
});
