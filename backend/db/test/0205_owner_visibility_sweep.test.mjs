// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0205_owner_visibility_sweep.sql`.
//
// A suspension with an end date lapses by the CLOCK, and nothing writes a row when
// the clock passes — so these wait for real: a suspension ends a second after it is
// set, and the tests sleep past it. Faking the lapse with an UPDATE would fire the
// very trigger whose absence is the bug, and the test would pass for that reason.
// (`mokawlon-84` measured the bug with a three-second suspension.)

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

let db, worker, app;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  worker = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_worker') });
  await worker.connect();
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  await app.connect();
});
after(async () => { await db?.end(); await worker?.end(); await app?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let seq = 0;
/** A number built at run time, so no real one is written down here. */
const account = async () => (await db.query(
  `INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مالك', $2) RETURNING id`,
  [`+96655205${String(++seq).padStart(4, '0')}`, `own-0205-${seq}`])).rows[0].id;

/** One advert on each of the three boards the flag lives on. */
async function adverts(owner) {
  const tag = `${seq}-${Math.floor(Math.random() * 1e6)}`;
  await db.query('BEGIN');
  const listing = (await db.query(
    `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group)
     VALUES ($1, $2, 'شيول للبيع', 'excavator', 'sale', 'sale') RETURNING id`, [owner, `l-0205-${tag}`])).rows[0].id;
  await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')`, [listing]);
  await db.query('COMMIT');
  await db.query('BEGIN');
  const property = (await db.query(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                             ad_license_number, ad_license_expiry)
     VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200077', '2999-01-01') RETURNING id`,
    [owner, `p-0205-${tag}`])).rows[0].id;
  await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
    ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [property]);
  await db.query('COMMIT');
  const ad = (await db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details)
     VALUES ($1, $2, 'إعلان مموّل', 'تفاصيل الإعلان هنا') RETURNING id`, [owner, `ad-0205-${tag}`])).rows[0].id;
  return { listing, property, ad };
}

/** The stored flag on all three, as [listing, property, ad]. */
const flags = async (a) => [
  await one('SELECT owner_visible AS v FROM listings WHERE id = $1', [a.listing]),
  await one('SELECT owner_visible AS v FROM properties WHERE id = $1', [a.property]),
  await one('SELECT owner_visible AS v FROM sponsored_ads WHERE id = $1', [a.ad]),
];

/** Suspends until `ms` from now — the trigger hides the adverts. */
const suspendFor = (id, ms) => db.query(
  `UPDATE accounts SET suspended_at = now(), suspended_until = now() + make_interval(secs => $2::float / 1000),
                       suspension_reason = 'تجربة' WHERE id = $1`, [id, ms]);

/** The sweep as the worker, which is the role that will run it. */
const sweep = async (limit = 200) => (await worker.query('SELECT owner_visibility_sweep($1) AS v', [limit])).rows[0].v;

describe('a suspension that ends on its own date puts the adverts back', () => {
  let lapsed, extended, deleted, permanent, again, lapsedAds, extendedAds, deletedAds, permanentAds, againAds;

  before(async () => {
    [lapsed, extended, deleted, permanent, again] = [await account(), await account(), await account(),
      await account(), await account()];
    [lapsedAds, extendedAds, deletedAds, permanentAds, againAds] = [await adverts(lapsed),
      await adverts(extended), await adverts(deleted), await adverts(permanent), await adverts(again)];
    await suspendFor(lapsed, 1000);
    await suspendFor(extended, 1000);
    await suspendFor(deleted, 1000);
    await suspendFor(again, 1000);
    await db.query(`UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1`, [permanent]);
    // Extended BEFORE it lapses, and deleted while suspended: both through the
    // columns the trigger watches.
    await db.query(`UPDATE accounts SET suspended_until = now() + interval '1 hour' WHERE id = $1`, [extended]);
    await db.query(`UPDATE accounts SET deleted_at = now() WHERE id = $1`, [deleted]);
    // CONTROL: the trigger hid all of them while suspended.
    for (const a of [lapsedAds, extendedAds, deletedAds, permanentAds, againAds]) {
      assert.deepEqual(await flags(a), [false, false, false], 'the suspension did not hide the adverts');
    }
    await sleep(1500);
  });

  test('THE BUG, before any sweep: the suspension has ended and the adverts are still hidden', async () => {
    assert.equal(await one('SELECT account_is_live(id) AS v FROM accounts WHERE id = $1', [lapsed]), true,
      'the suspension has not lapsed, so nothing below is about the clock');
    assert.deepEqual(await flags(lapsedAds), [false, false, false]);
  });

  test('the sweep recomputes them, on all three boards', async () => {
    const changed = await sweep();
    assert.deepEqual(await flags(lapsedAds), [true, true, true]);
    assert.deepEqual(await flags(againAds), [true, true, true]);
    assert.equal(changed, 6, 'two lapsed accounts, three adverts each');
  });

  test('and a second run changes nothing', async () => {
    assert.equal(await sweep(), 0);
  });

  test('A DELETED ACCOUNT WITH A LAPSED SUSPENSION STAYS HIDDEN — the whole predicate, not the date', async () => {
    // A sweep that set "visible because the date passed" would republish a deleted
    // person's adverts (`mokawlon-84`).
    assert.deepEqual(await flags(deletedAds), [false, false, false]);
  });

  test('a suspension extended before it lapsed stays hidden', async () => {
    assert.deepEqual(await flags(extendedAds), [false, false, false]);
  });

  test('a suspension with no end date is untouched', async () => {
    assert.deepEqual(await flags(permanentAds), [false, false, false]);
  });

  test('an account suspended again after its lapse is hidden by the trigger, and the sweep leaves it', async () => {
    await db.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 hour' WHERE id = $1`, [again]);
    assert.deepEqual(await flags(againAds), [false, false, false], 'the trigger did not hide the re-suspended account');
    assert.equal(await sweep(), 0);
    assert.deepEqual(await flags(againAds), [false, false, false]);
  });

  test('and the property is back on the live board, approved, as it was', async () => {
    await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(),
                      expires_at = now() + interval '60 days' WHERE id = $1`, [lapsedAds.property]);
    assert.equal(await one('SELECT count(*)::int AS v FROM properties_live WHERE id = $1', [lapsedAds.property]), 1);
    assert.equal(await one('SELECT status::text AS v FROM properties WHERE id = $1', [lapsedAds.property]), 'approved');
  });
});

describe('A MODERATOR WHO SUSPENDS AGAIN WHILE THE SWEEP RUNS IS NOT OVERWRITTEN (0206)', () => {
  // `mokawlon-84`'s race. 0205 read `visible` in the loop's cursor and wrote it
  // later, so a suspension committed in between was overwritten with `true` — and a
  // permanent one is never swept again. The interleaving here needs no artificial
  // lock: the moderator's transaction suspends the account (the trigger hides and
  // locks the adverts) and has not committed when the sweep starts. The sweep's
  // snapshot still sees the lapsed suspension, chooses the account, and waits.
  test('a permanent re-suspension, committed while the sweep waits, stays hidden — and stays hidden after the next sweep', async () => {
    const owner = await account();
    const ads = await adverts(owner);
    await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(),
                      expires_at = now() + interval '60 days' WHERE id = $1`, [ads.property]);
    await suspendFor(owner, 700);
    await sleep(1100);
    // CONTROL: stuck, which is what makes the account a candidate.
    assert.deepEqual(await flags(ads), [false, false, false]);
    assert.equal(await one('SELECT account_is_live(id) AS v FROM accounts WHERE id = $1', [owner]), true);

    const moderator = new pg.Client({ connectionString: databaseUrl() });
    await moderator.connect();
    try {
      await moderator.query('BEGIN');
      await moderator.query(
        `UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1`, [owner]);
      const running = worker.query('SELECT owner_visibility_sweep(10) AS v');
      await sleep(600);
      await moderator.query('COMMIT');
      await running;
    } finally { await moderator.end(); }

    const live = () => one('SELECT count(*)::int AS v FROM properties_live WHERE id = $1', [ads.property]);
    assert.equal(await one('SELECT account_is_live(id) AS v FROM accounts WHERE id = $1', [owner]), false,
      'the re-suspension did not land, so nothing below is about the race');
    assert.deepEqual(await flags(ads), [false, false, false],
      'the sweep overwrote a suspension committed while it ran');
    assert.equal(await live(), 0, "a suspended person's advert is on the board");
    await sweep();
    assert.equal(await live(), 0, 'and the next sweep did not repair it');
  });
});

describe('THE SWEEP ONLY PUTS ADVERTS BACK; hiding is the triggers\' (0206, decided)', () => {
  // `mokawlon-3e`: driven from the hidden adverts, the sweep never looks at a VISIBLE
  // advert. Both directions are written down so the narrower scope is a decision.
  //
  // TWO NOTES 0206's header cannot carry, being applied:
  //   - "never hides" is slightly too strong. If an account is suspended again
  //     between the choice and the locked re-read, the sweep writes the re-read value,
  //     `false` — the right state, and in practice already written by the trigger, so
  //     no row changes. It chooses only accounts to show; it writes what the lock says.
  //   - lock order (`mokawlon-84`, measured): a transaction that locks an owner's
  //     advert BEFORE suspending the owner can deadlock with the sweep, and the
  //     moderator may be the side rolled back. No such transaction exists today; when
  //     the moderation endpoints land, keep the order accounts → adverts, or retry on
  //     40P01.
  test('a hidden advert of a live owner after a lapse is put back (the one direction a lapse creates)', async () => {
    const owner = await account(); const ads = await adverts(owner);
    await suspendFor(owner, 600); await sleep(900);
    assert.deepEqual(await flags(ads), [false, false, false]);
    await sweep();
    assert.deepEqual(await flags(ads), [true, true, true]);
  });

  test('a VISIBLE advert of a deleted owner with a lapsed suspension is not the sweep\'s: it leaves it', async () => {
    // Not reachable through the triggers — deleting hides at once. Planted by hand to
    // pin the scope: the sweep does not look at visible adverts.
    const owner = await account(); const ads = await adverts(owner);
    await suspendFor(owner, 600);
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [owner]);
    await sleep(900);
    await db.query('UPDATE properties SET owner_visible = true WHERE id = $1', [ads.property]);
    assert.equal(await sweep(), 0);
    assert.equal(await one('SELECT owner_visible AS v FROM properties WHERE id = $1', [ads.property]), true);
  });
});

describe('the sweep is bounded, and answers to the worker', () => {
  test('a limit of one account makes progress one account at a time', async () => {
    const a = await account(); const b = await account();
    const aAds = await adverts(a); const bAds = await adverts(b);
    await suspendFor(a, 800); await suspendFor(b, 900);
    await sleep(1200);
    assert.equal(await sweep(1), 3, 'the first run did more than one account');
    assert.deepEqual([await flags(aAds), await flags(bAds)], [[true, true, true], [false, false, false]],
      'the oldest lapse was not taken first');
    assert.equal(await sweep(1), 3, 'the second run did not move on to the next account');
    assert.deepEqual(await flags(bAds), [true, true, true]);
  });

  test('the application role cannot run it', async () => {
    await assert.rejects(() => app.query('SELECT owner_visibility_sweep(10)'), (e) => e.code === '42501');
  });

  test('CONTROL: the worker connection is the worker', async () => {
    assert.equal((await worker.query('SELECT current_user AS v')).rows[0].v, 'mokawlon_worker');
  });
});
