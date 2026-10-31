// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0080_properties.sql`.
//
// These advertisements are regulated, so the interesting assertions are the
// regulatory ones: a lapsed licence stops covering an advertisement, and it
// stops «فوراً» rather than within an hour. `backend/functions/index.js:4293` explains
// why that could not be so before — "the licence expiry is stored as a string
// wall-clock stamp, and the rules language has no way to compare one against
// the current time" — and an hourly sweeper had to stand in.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let db, cols, riyadh, riyadhRegion;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
  riyadh = (await db.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
  riyadhRegion = riyadh.region_id;
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const has = (t, c) => cols.get(t)?.has(c) ?? false;

let seq = 0;
async function owner() {
  return (await db.query(`INSERT INTO accounts (phone) VALUES ($1) RETURNING id`,
    [`+9665560${String(++seq).padStart(4, '0')}`])).rows[0].id;
}
/** A live licence, relative to RIYADH's today. A fixed date is a test that expires. */
const LIVE_LICENCE = async () => (await db.query(
  `SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'YYYY-MM-DD') AS v`)).rows[0].v;

/** A licensed, approved, live advertisement with its three photos. */
async function advert(over = {}) {
  const o = over.owner_id ?? await owner();
  const base = {
    owner_id: o, slug: `p-${++seq}`, title: 'فيلا للبيع بحي الملقا',
    property_type: 'villa', offer_type: 'sale', offer_group: 'sale',
    city_id: riyadh.id, region_id: riyadhRegion, price: 2500000, area: 400,
    ad_license_number: '7200012345',
    ad_license_expiry: await LIVE_LICENCE(),
    ...over,
  };
  // 0247 refuses an INSERT whose licence has ALREADY lapsed: an advertisement cannot be
  // created on a licence that is spent. A lapsed advertisement is still a real state — it is
  // the state the sweeper exists for — and the way one comes about is that TIME PASSES. So
  // where a test asks for a lapsed licence, this fixture does what time does: the row is
  // created on a live licence and the expiry is moved back afterwards. The row that results
  // is the same row, and the test below that reads the comparison out of all three callers
  // is what keeps this honest.
  const asked = base.ad_license_expiry;
  const lapsed = asked != null && (await db.query(
    `SELECT $1::date <= (now() AT TIME ZONE 'Asia/Riyadh')::date AS v`, [asked])).rows[0].v;
  if (lapsed) base.ad_license_expiry = await LIVE_LICENCE();
  // In ONE transaction. The photo floor is a DEFERRABLE constraint trigger, and
  // deferring means "to the end of the transaction" — under autocommit each
  // statement is its own, so the advert would be checked before its photos
  // exist. Committing them together is the point of the constraint, and is
  // what a publish endpoint will do.
  const k = Object.keys(base);
  await db.query('BEGIN');
  try {
    const id = (await db.query(
      `INSERT INTO properties (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
      Object.values(base))).rows[0].id;
    if (base.offer_group !== 'wanted') {
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
        ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    }
    // The licence ages. `is_active` does not move, so the reactivation arm (which asks for
    // `NEW.is_active AND NOT OLD.is_active`) is not what this trips; it resets `status` to
    // pending, which is where an insert leaves it anyway, and every caller approves after.
    if (lapsed) {
      await db.query('UPDATE properties SET ad_license_expiry = $2 WHERE id = $1', [id, asked]);
      // THE SUBSTITUTION IS ONLY SAFE IF IT CHANGES ONE THING. `mokawlon-a0` measured that
      // the ageing UPDATE is a content edit and so resets `status` to pending — which is
      // where an insert leaves it anyway, so an aged fixture and a fresh one are the same row
      // apart from the licence date. Asserted rather than reasoned: if `ad_license_expiry`
      // ever joins the re-review trigger's exemption list, or leaves it in the other
      // direction, every caller of this helper is relying on this and should find out here.
      const after = (await db.query(
        'SELECT status::text AS s, is_active FROM properties WHERE id = $1', [id])).rows[0];
      assert.equal(after.status ?? after.s, 'pending',
        'ageing the licence left a status the caller did not choose');
      assert.equal(after.is_active, true, 'ageing the licence switched the advertisement off');
    }
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const approve = (id, days = 60) => db.query(
  `UPDATE properties SET status='approved', reviewed_at=now(),
     expires_at = now() + make_interval(days => $2) WHERE id=$1`, [id, days]);

// ---------------------------------------------------------------------------

describe('a lapsed licence stops covering the advertisement, immediately', () => {
  test('the sweeper it replaces still exists, and still runs hourly', () => {
    assert.match(read('backend/functions/index.js'), /retireExpiredListings/);
    // The sentence is wrapped across lines in the source, so match the half
    // that carries the meaning rather than the whole of it.
    assert.match(read('backend/functions/index.js'), /no way to compare/);
  });

  test('a live advertisement is on the board', async () => {
    const id = await advert();
    await approve(id);
    assert.equal(await one('SELECT count(*)::int AS v FROM properties_live WHERE id=$1', [id]), 1);
  });

  test('an expired licence takes it off, with no sweeper having run', async () => {
    const id = await advert({ ad_license_expiry: '2020-01-01' });
    await approve(id);
    assert.equal(await one('SELECT is_active AS v FROM properties WHERE id=$1', [id]), true,
      'nothing has swept it');
    assert.equal(await one('SELECT count(*)::int AS v FROM properties_live WHERE id=$1', [id]), 0,
      'and it is still not live');
  });

  // THE DAY ITSELF, WHICH NOTHING HELD. 0080's view says why a licence dated
  // today has already run out — «Strictly after today, not on it» — but 0204
  // replaced the view, the newest definition is the one an editor copies, and the
  // reasoning stayed behind in 0080. `>=` reads like an off-by-one fix, and every
  // other test here passes with it: their lapsed licences are dated 2019 and 2020.
  // (`mokawlon-e6`, who found the reasoning 124 migrations from the code it guards.)
  //
  // So both sides of the day are asserted, for the board and for the refusal to
  // switch an advertisement back on, which makes the same comparison the other way
  // round. "Today" is Riyadh's calendar day read by Intl, not by the view's own
  // `AT TIME ZONE`, from the transaction's clock — so the day cannot turn between
  // setting the date and asking the board.
  const riyadhDay = (instant, plusDays) => {
    const part = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Riyadh', year: 'numeric', month: 'numeric', day: 'numeric',
    }).formatToParts(instant).map((p) => [p.type, p.value]));
    return new Date(Date.UTC(+part.year, +part.month - 1, +part.day + plusDays)).toISOString().slice(0, 10);
  };
  /** Moves the licence to Riyadh's today + `plusDays` as the loader would (the
   *  publish trigger would read a new date as the owner's edit and send the advert
   *  back for review), runs `body` in the same transaction, and rolls it all back. */
  async function withLicenceDated(id, plusDays, body) {
    await db.query('BEGIN');
    try {
      const { t, role } = (await db.query(
        "SELECT now() AS t, current_setting('app.role', true) AS role")).rows[0];
      await db.query("SELECT set_config('app.role', 'etl', true)");
      await db.query('UPDATE properties SET ad_license_expiry = $2 WHERE id = $1', [id, riyadhDay(t, plusDays)]);
      await db.query("SELECT set_config('app.role', $1, true)", [role ?? '']);
      // CONTROL: the date landed, and the approval is still there to be judged.
      assert.deepEqual((await db.query(
        'SELECT ad_license_expiry::text AS d, status FROM properties WHERE id = $1', [id])).rows[0],
        { d: riyadhDay(t, plusDays), status: 'approved' });
      return await body();
    } finally { await db.query('ROLLBACK'); }
  }

  test('a licence dated today has already run out: the advertisement is not on the board', async () => {
    const id = await advert();
    await approve(id);
    const live = (plusDays) => withLicenceDated(id, plusDays,
      () => one('SELECT count(*)::int AS v FROM properties_live WHERE id=$1', [id]));
    assert.equal(await live(0), 0,
      'a licence dated today is on the board: the comparison is `>` — see «Strictly after today» in 0080');
    // CONTROL, the same advertisement a day later: so the zero above was the date.
    assert.equal(await live(1), 1);
  });

  test('and switching it back on that day is refused, where the day after is not', async () => {
    const id = await advert();
    await approve(id);
    await db.query('UPDATE properties SET is_active=false WHERE id=$1', [id]);
    const reactivate = (plusDays) => withLicenceDated(id, plusDays, async () => {
      try {
        await db.query('UPDATE properties SET is_active=true WHERE id=$1', [id]);
        return 'reactivated';
      } catch (e) {
        if (e.code === '23514' && e.constraint === 'properties_licence_current') return 'refused';
        throw e;
      }
    });
    assert.equal(await reactivate(0), 'refused', 'a licence dated today switched an advertisement back on');
    assert.equal(await reactivate(1), 'reactivated');
  });

  test('and in all three places that ask, "today" is Riyadh\'s day — which no single run can check', async () => {
    // A UTC day would keep a licence dated today on the board for the first three
    // hours of every Riyadh day. The two tests above cannot see that outside
    // 21:00–24:00 UTC, when both zones share a date: measured, a view reading
    // `now()::date` passed them at 18:04 UTC. So the comparison is read from the
    // catalogue, operator and zone together — which also covers the hourly sweep,
    // the third place that asks and the one no test above drives to the boundary.
    const cmp = /ad_license_expiry\s*(>|<=)\s*\(*\s*now\(\)\s+AT TIME ZONE\s+'Asia\/Riyadh'(?:::text)?\s*\)*\s*::\s*date/g;
    const found = async (sql) => [...(await one(sql)).matchAll(cmp)].map((m) => m[1]);
    assert.deepEqual(await found("SELECT pg_get_viewdef('properties_live'::regclass) AS v"), ['>'],
      'properties_live');
    // TWO in this one since 0247, and the count is the point: the trigger refuses a lapsed
    // licence on the path that CREATES an advertisement as well as the one that switches it
    // back on. Both must be `<=` and both must be Riyadh's day, so a third arm added later
    // has to come here and say so rather than quietly inherit a passing assertion.
    assert.deepEqual(await found("SELECT prosrc AS v FROM pg_proc WHERE proname = 'trg_properties_publish'"),
      ['<=', '<='], 'the refusals to advertise on, and to switch back on, a lapsed licence');
    assert.deepEqual(await found("SELECT prosrc AS v FROM pg_proc WHERE proname = 'retire_expired_properties'"), ['<='],
      'the hourly sweep');
  });

  test('reactivating on a lapsed licence is refused rather than corrected after', async () => {
    // `onPropertyReactivated` catches this afterwards; the listing is live for
    // as long as the trigger takes.
    const id = await advert({ ad_license_expiry: '2020-01-01' });
    await approve(id);
    await db.query('UPDATE properties SET is_active=false WHERE id=$1', [id]);
    await assert.rejects(() => db.query('UPDATE properties SET is_active=true WHERE id=$1', [id]),
      (e) => e.code === '23514' && e.constraint === 'properties_licence_current');
  });

  test('but a «مطلوب» advertisement needs no licence at all', async () => {
    const id = await advert({ offer_group: 'wanted', offer_type: 'wantedBuy',
                              ad_license_number: '', ad_license_expiry: null });
    await approve(id);
    assert.equal(await one('SELECT count(*)::int AS v FROM properties_live WHERE id=$1', [id]), 1);
  });

  test('and everything else is refused without one', async () => {
    await assert.rejects(() => advert({ ad_license_number: '', ad_license_expiry: null }),
      (e) => e.code === '23514');
  });

  test('a broker needs a FAL number where an owner does not', async () => {
    await assert.rejects(() => advert({ advertiser_role: 'broker' }), (e) => e.code === '23514');
    const id = await advert({ advertiser_role: 'broker', fal_license_number: '1100999' });
    assert.ok(id);
  });

  test('the sweeper still works, and reports what it retired', async () => {
    const id = await advert({ ad_license_expiry: '2019-06-01' });
    await approve(id);
    const rows = (await db.query('SELECT * FROM retire_expired_properties(200)')).rows;
    assert.ok(rows.some((r) => r.id === id));
    const row = (await db.query(
      'SELECT is_active, licence_retired_at, licence_retired_expiry FROM properties WHERE id=$1',
      [id])).rows[0];
    assert.equal(row.is_active, false);
    assert.ok(row.licence_retired_at);
    assert.ok(row.licence_retired_expiry);
  });
});

describe('isLive is five predicates, and all five are in the view', () => {
  test('the five in the model', () => {
    const model = read('webapp/src/lib/models/property.ts');
    const body = /export function isLive[\s\S]*?\n\}/.exec(model)[0];
    for (const p of ['status !== "approved"', '!p.isActive', 'dealStatus === "closed"',
                     'isRunEnded(', 'isLicenceExpired']) {
      assert.ok(body.includes(p), `isLive should test ${p}`);
    }
    // The run's end is a predicate of its own since PROP-RUN-END, so «عقاراتي»'s label reads the
    // board's definition rather than a copy of it: isLive asks it, and it asks the end. The field,
    // not the word: its local is named `expires`, which a check for that word would find anyway.
    const run = /export function isRunEnded[\s\S]*?\n\}/.exec(model)[0];
    assert.ok(run.includes('p.expiresAt'), 'isRunEnded should test p.expiresAt');
  });

  for (const [what, patch] of [
    ['not approved',   "status='pending', reviewed_at=NULL"],
    ['paused',         'is_active=false'],
    ['closed',         "deal_status='closed'"],
    ['run window over', "expires_at = now() - interval '1 day'"],
  ]) {
    test(`${what} is not live`, async () => {
      const id = await advert();
      await approve(id);
      await db.query(`UPDATE properties SET ${patch} WHERE id=$1`, [id]);
      assert.equal(await one('SELECT count(*)::int AS v FROM properties_live WHERE id=$1', [id]), 0);
    });
  }

  test('and a deleted one is not live either', async () => {
    const id = await advert();
    await approve(id);
    await db.query('UPDATE properties SET deleted_at=now() WHERE id=$1', [id]);
    assert.equal(await one('SELECT count(*)::int AS v FROM properties_live WHERE id=$1', [id]), 0);
  });
});

describe('the type and the offer cannot disagree', () => {
  test('propertyOfferPairOk is a foreign key', async () => {
    // Thirteen lines of rules asserting a type and a group agree.
    await assert.rejects(() => advert({ offer_type: 'sale', offer_group: 'rent' }),
      (e) => e.code === '23503');
  });

  // THE REFUSAL MOVED, AND THE FOREIGN KEY DID NOT. Until 0245 these two rows were refused by
  // the foreign keys on `offer_type` and `property_type`, and the assertion was the code
  // 23503. `trg_property_offer_fits_type` is a BEFORE trigger, so it now answers first, with
  // 23514 and a sentence naming the pair — which is a better answer and a different one.
  //
  // So the code assertion is replaced by two: the row is still REFUSED, and the foreign keys
  // are still THERE. Left as it was, this test would have gone green again the day somebody
  // dropped a foreign key, because the trigger in front of it would keep refusing — and that
  // is the shape of the mistake, not the code that changed.
  test('an offer type nobody defined is refused, and the key behind it is still there', async () => {
    await assert.rejects(() => advert({ offer_type: 'barter', offer_group: 'sale' }),
      // THE NAME, PLUS THE TWO VALUES THIS TEST SENT — not the prose between them. The
      // message is `format('%s is not advertised as %s', type, offer)`, so a trigger that
      // interpolated the wrong columns would still raise the right constraint; that is the
      // property worth keeping. `villa` and `barter` are DATA this test chose, not wording
      // the schema may reword, so asserting them is not a spelling dependency (batch 32).
      (e) => e.code === '23514' && e.constraint === 'property_offer_fits_type'
        && e.message.includes('villa') && e.message.includes('barter'));
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM pg_constraint
        WHERE conrelid = 'properties'::regclass AND contype = 'f'
          AND conname = 'properties_offer_type_offer_group_fkey'`), 1,
      'the composite key to property_offer_types is gone and only a trigger refuses now');
  });

  test('so is a property type nobody defined', async () => {
    await assert.rejects(() => advert({ property_type: 'spaceship' }),
      (e) => e.code === '23514' && e.constraint === 'property_offer_fits_type'
        && e.message.includes('spaceship') && e.message.includes('sale'));
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM pg_constraint
        WHERE conrelid = 'properties'::regclass AND contype = 'f'
          AND conname = 'properties_property_type_fkey'`), 1,
      'the key to property_types is gone and only a trigger refuses now');
  });

  test('a city and its region must agree', async () => {
    const jeddah = await one("SELECT id AS v FROM cities WHERE name_ar='جدة'");
    await assert.rejects(() => advert({ city_id: jeddah, region_id: riyadhRegion }),
      (e) => e.code === '23503');
  });

  test('a pin outside the Kingdom is refused', async () => {
    const o = await owner();
    await assert.rejects(() => db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               ad_license_number, ad_license_expiry, location)
       VALUES ($1,'p-paris','فيلا للبيع','villa','sale','sale','7200077','2027-01-01',
               point(2.35, 48.85))`,
      [o]), (e) => e.code === '23514');   // Paris
  });
});

describe('three photos, unless it is a «مطلوب»', () => {
  test('an advertisement with two photos cannot commit', async () => {
    // propertyPhotosOk(). Deferred, so the advert and its images commit
    // together rather than the row having to exist first.
    const o = await owner();
    await assert.rejects(async () => {
      await db.query('BEGIN');
      const id = (await db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                                 ad_license_number, ad_license_expiry)
         VALUES ($1,'p-twophotos','فيلا للبيع','villa','sale','sale','7200099','2027-01-01')
         RETURNING id`, [o])).rows[0].id;
      await db.query(`INSERT INTO property_images (property_id, ordinal, url)
        VALUES ($1,1,'https://x/a.webp'), ($1,2,'https://x/b.webp')`, [id]);
      await db.query('COMMIT');
    }, (e) => e.code === '23514');
    await db.query('ROLLBACK').catch(() => {});
  });

  test('removing a photo below three is refused too', async () => {
    const id = await advert();
    await assert.rejects(() => db.query(
      'DELETE FROM property_images WHERE property_id=$1 AND ordinal=3', [id]),
      (e) => e.code === '23514');
  });

  test('at most ten', async () => {
    const id = await advert();
    await assert.rejects(() => db.query(
      `INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,11,'https://x/z.webp')`,
      [id]), (e) => e.code === '23514');
  });
});

describe('editing sends it back for review, pausing does not', () => {
  test('an edit to the content clears the approval', async () => {
    const id = await advert();
    await approve(id);
    await db.query("UPDATE properties SET price = 2400000 WHERE id=$1", [id]);
    const row = (await db.query(
      'SELECT status, reviewed_at, review_note FROM properties WHERE id=$1', [id])).rows[0];
    assert.equal(row.status, 'pending');
    assert.equal(row.reviewed_at, null);
  });

  test('pausing, reserving and the view counter do not', async () => {
    const id = await advert();
    await approve(id);
    await db.query("UPDATE properties SET is_active=false WHERE id=$1", [id]);
    await db.query("UPDATE properties SET deal_status='reserved' WHERE id=$1", [id]);
    // A view no longer touches this row at all — it lands in `content_views`.
    await db.query("SELECT content_view('property', $1, 'test-viewer-0080b')", [id]);
    assert.equal(await one('SELECT status AS v FROM properties WHERE id=$1', [id]), 'approved');
  });

  test('an advertisement is born pending', async () => {
    await assert.rejects(() => advert({ status: 'approved', reviewed_at: new Date() }),
      (e) => e.code === '23514');
  });

  test('a moderator sets the run window when approving', async () => {
    const id = await advert();
    const mod = await owner();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    await db.query('BEGIN');
    const s = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day')
       RETURNING id`, [mod])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1,$2, now()+interval '1 hour')`, [mod, s]);
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                   [mod, s]);
    await db.query('SELECT property_review($1, $2, NULL, 30)', [id, 'approved']);
    await db.query('COMMIT');
    const row = (await db.query(
      'SELECT status, reviewed_by, expires_at FROM properties WHERE id=$1', [id])).rows[0];
    assert.equal(row.status, 'approved');
    assert.equal(row.reviewed_by, mod);
    assert.ok(row.expires_at);
  });

  test('and an approval with no run length is refused, not made permanent', async () => {
    // `expires_at = CASE WHEN approved THEN now() + make_interval(days =>
    // p_run_days) END`, and `make_interval(days => NULL)` is NULL, so
    // `now() + NULL` is NULL — and a NULL `expires_at` means NEVER EXPIRES.
    // A moderator approving a property with a missing run length made it
    // permanent on a board where that same column is the licence window, so
    // the row would outlive the licence behind it. `listing_review` and
    // `ad_review` carried the same line.
    //
    // The DEFAULT covers a caller who says nothing. This covers a caller who
    // says NULL, and they are different acts — which is the distinction
    // `mokawlon-90` drew about the probe's filter, and this is what it found
    // once the probe started asking whether passing NULL writes the same thing
    // as omitting the argument. Both variants update exactly one row, so
    // counting rows could not tell them apart; comparing the written values
    // could.
    const id = await advert();
    const mod = await owner();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    await db.query('BEGIN');
    try {
      const sess = (await db.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day')
         RETURNING id`, [mod])).rows[0].id;
      await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                      VALUES ($1,$2, now()+interval '1 hour')`, [mod, sess]);
      await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                     [mod, sess]);
      // A savepoint between them: the first RAISE aborts the transaction, and
      // without this the second call fails with 25P02 rather than 22023 — a
      // refusal by the connection instead of by the function, which is a
      // different claim.
      for (const [days, what] of [['NULL', 'a NULL run length'], ['0', 'a zero-day run']]) {
        await db.query('SAVEPOINT s');
        await assert.rejects(
          () => db.query(`SELECT property_review($1,$2,NULL,${days})`, [id, 'approved']),
          (e) => e.code === '22023', `an approval with ${what} was accepted`);
        await db.query('ROLLBACK TO s');
      }
    } finally { await db.query('ROLLBACK'); }
    assert.equal((await db.query('SELECT status::text AS v FROM properties WHERE id=$1',
                                 [id])).rows[0].v, 'pending',
      'a refused approval still moved the property');
  });

  test('and a non-moderator cannot', async () => {
    const id = await advert();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                   [await owner()]);
    await assert.rejects(() => db.query('SELECT property_review($1,$2)', [id, 'approved']),
      (e) => e.code === '42501');
    await db.query('ROLLBACK');
  });
});

describe('placeTags is gone, and the map gets its viewport query', () => {
  test('the array is not a column', async () => {
    // It holds "the listing's city plus its region" plus a d:city:district tag,
    // and exists because a region filter expands to a whereIn over its cities
    // while the board also sends a type `in` — together they "would blow
    // Firestore's 30-combination ceiling".
    assert.match(read('webapp/src/lib/data/properties.ts'), /placeTags/);
    assert.ok(!has('properties', 'place_tags'));
    assert.ok(has('properties', 'city_id') && has('properties', 'region_id')
              && has('properties', 'district_id'));
  });

  test('a region filter is a column, not a disjunction', async () => {
    const id = await advert();
    await approve(id);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM properties_live WHERE region_id=$1 AND id=$2',
      [riyadhRegion, id]), 1);
  });

  test('the map can ask for a viewport, which it has never been able to', async () => {
    // propertyPins.ts:6 — "PIN_LIMIT = 500 … at five hundred the section will
    // have outgrown one-shot loading and need a viewport query".
    const id = await advert({ location: '(46.6753,24.7136)' });
    await approve(id);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM properties_live
        WHERE location <@ box(point(46.0,24.0), point(47.0,25.0))`), 1);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM properties_live
        WHERE location <@ box(point(39.0,21.0), point(40.0,22.0))`), 0);
    assert.equal(await one(`SELECT count(*)::int AS v FROM pg_indexes
      WHERE tablename='properties' AND indexdef LIKE '%gist%'`), 1);
  });

  test('a price sort no longer forces dropping the date filter', async () => {
    // "Firestore allows one range field per query and the ordered one owns it."
    const rows = (await db.query(
      `SELECT id FROM properties_live
        WHERE offer_group='sale' AND posted_at > now() - interval '30 days'
        ORDER BY price ASC, id LIMIT 5`)).rows;
    assert.ok(Array.isArray(rows));
  });
});

describe('the property document is fully covered', () => {
  const LANDS = {
    id: ['properties', 'legacy_key'], title: ['properties', 'title'],
    description: ['properties', 'description'], ownerPhone: ['properties', 'owner_id'],
    contactPhone: ['properties', 'contact_phone'],
    advertiserRole: ['properties', 'advertiser_role'],
    propertyType: ['properties', 'property_type'], offerType: ['properties', 'offer_type'],
    offerGroup: ['properties', 'offer_group'], region: ['properties', 'region_id'],
    city: ['properties', 'city_id'], district: ['properties', 'district_id'],
    lat: ['properties', 'location'], lng: ['properties', 'location'],
    locationUrl: ['properties', 'location_url'],
    nationalAddress: ['properties', 'national_address'],
    area: ['properties', 'area'], price: ['properties', 'price'],
    priceNegotiable: ['properties', 'price_negotiable'],
    images: ['property_images', 'url'], specs: ['properties', 'specs'],
    adLicenseNumber: ['properties', 'ad_license_number'],
    adLicenseExpiry: ['properties', 'ad_license_expiry'],
    falLicenseNumber: ['properties', 'fal_license_number'],
    extraLicenseNumber: ['properties', 'extra_license_number'],
    hasDisputes: ['properties', 'has_disputes'],
    rightsNotes: ['properties', 'rights_notes'], date: ['properties', 'posted_at'],
    expiresAt: ['properties', 'expires_at'], status: ['properties', 'status'],
    dealStatus: ['properties', 'deal_status'], reviewNote: ['properties', 'review_note'],
    reviewedAt: ['properties', 'reviewed_at'], reviewedBy: ['properties', 'reviewed_by'],
    isActive: ['properties', 'is_active'], views: ['content_view_counts', 'views'],
  };
  const DROPPED = {
    ownerName:     'a snapshot of accounts.name — JOIN',
    ownerImageUrl: 'a snapshot of accounts.image_url — JOIN',
  };

  test('every field lands or is dropped with a reason', () => {
    const block = /export interface Property \{([\s\S]*?)\n\}/.exec(read('webapp/src/lib/models/property.ts'));
    const fields = [...block[1].matchAll(/^\s{2}(\w+)\s*[?:]/gm)].map((m) => m[1]);
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
    for (const [f, [t, c]] of Object.entries(LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
  });

  test('the two the sweeper writes and no model carries land too', () => {
    assert.match(read('backend/functions/index.js'), /licenceRetiredAt/);
    assert.ok(has('properties', 'licence_retired_at'));
    assert.ok(has('properties', 'licence_retired_expiry'));
  });

  test('the caps are the ones the rules enforce', () => {
    const rules = read('firestore.rules');
    assert.match(rules, /isString\('rightsNotes', 500\)|rightsNotes/);
    const sql = read('backend/db/migrations/0080_properties.sql');
    assert.match(sql, /length\(title\) BETWEEN 5 AND 80/);
    assert.match(sql, /length\(description\) <= 2000/);
    assert.match(sql, /jsonb_key_count\(specs\) <= 40/);
    assert.match(sql, /ordinal BETWEEN 1 AND 10/);
  });
});

// ---------------------------------------------------------------------------

describe('a column the app may read is confined to the views that were reviewed', () => {
  // WHY THIS EXISTS: PROPERTIES HAS NO BELT AND LISTINGS DOES.
  //
  // `f0a8b4f` closed a real leak by REVOKING `legacy_slug`, `legacy_key` and
  // `legacy_contact_phone` from `mokawlon_app`. That revoke is a mechanism: a
  // careless `SELECT l.*` view over `listings` afterwards fails closed with
  // "permission denied for table listings", loudly, at CREATE VIEW time.
  //
  // The columns G1 keeps out of its response have no such belt, and cannot have
  // one. `contact_phone`, `national_address`, `location` and `specs` are what
  // G5 — the detail page — exists to serve, so revoking them from the app role
  // would break the endpoint they are for. `properties_live` names its columns,
  // so the wildcard-in-a-VIEW mechanism cannot recur; what is left is a NEW view
  // written over `properties` somewhere else, which nothing would catch.
  //
  // So the mitigation has to be a catalogue guard rather than a grant. The
  // declaration below says which views may carry each of these, and a view that
  // is not on the list reds here rather than shipping. That is the shape
  // `mokawlon-3a` proposed after observing that "we assume no future route
  // wildcards this view" is a hope where listings has a mechanism — and a hope
  // is what `f0a8b4f` was about.
  //
  // NOT A REVOKE, AND THE DIFFERENCE IS WORTH KNOWING: this catches the column
  // reaching a new VIEW. It does not catch a handler selecting the column
  // directly, which is visible in the route's own diff beside the response
  // schema that would also have to name it.
  const CONFINED = {
    'properties.contact_phone':    ['properties_live'],
    'properties.national_address': ['properties_live'],
    'properties.location':         ['properties_live'],
    'properties.specs':            ['properties_live'],
    'listings.contact_phone':      ['listings_live', 'listings_awaiting_category'],
    'listings.location':           ['listings_live', 'listings_awaiting_category'],
    'listings.specs':              ['listings_live', 'listings_awaiting_category'],
    'sponsored_ads.contact_phone': ['sponsored_ads_live'],
  };

  test('each of them appears in the views named here and in no other', async () => {
    // `pg_depend` -> `pg_rewrite`, which ties a view to the COLUMN it selects.
    // A catalogue scan for `*` cannot do this: Postgres expands the wildcard at
    // CREATE VIEW, so the stored definition never contains one.
    const { rows } = await db.query(`
      SELECT t.relname || '.' || a.attname AS col, v.relname AS view
        FROM pg_depend d
        JOIN pg_rewrite r ON r.oid = d.objid
        JOIN pg_class v ON v.oid = r.ev_class AND v.relkind = 'v'
        JOIN pg_class t ON t.oid = d.refobjid
        JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = 'public'
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
       WHERE d.classid = 'pg_rewrite'::regclass
         AND d.refclassid = 'pg_class'::regclass
         AND v.relname <> t.relname
       ORDER BY 1, 2`);

    const found = new Map();
    for (const r of rows) {
      if (!(r.col in CONFINED)) continue;
      if (!found.has(r.col)) found.set(r.col, new Set());
      found.get(r.col).add(r.view);
    }

    // POSITIVE CONTROL FIRST. Every assertion below is "no view outside the
    // list", and a query returning nothing satisfies all of them — the scan
    // joining wrongly, a renamed catalogue, `refobjsubid` meaning something
    // else. So require that the instrument SAW each column somewhere.
    for (const col of Object.keys(CONFINED)) {
      assert.ok(found.has(col),
        `the dependency scan found no view carrying ${col}, so it checked nothing — `
        + 'either the column left the schema or the query is wrong');
    }

    const stray = [];
    for (const [col, views] of found) {
      for (const v of views) {
        if (!CONFINED[col].includes(v)) stray.push(`${v} carries ${col}`);
      }
    }
    assert.deepEqual(stray, [],
      `a view outside the reviewed set carries a column the app role can read and a `
      + `public surface must not publish:\n  ${stray.join('\n  ')}\n`
      + 'Name the columns in that view, or add it above with the reason it may.');
  });

  test('and the list has no entry for a view or column that is gone', async () => {
    // The other direction, so the declaration cannot rot into a region that
    // means nothing — the same failure the `P2` allow-list has a check for.
    const { rows } = await db.query(
      `SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'v'`);
    const views = new Set(rows.map((r) => r.relname));
    const dead = [];
    for (const [col, allowed] of Object.entries(CONFINED)) {
      for (const v of allowed) if (!views.has(v)) dead.push(`${col} -> ${v}`);
    }
    assert.deepEqual(dead, [], `named as permitted, but the view is gone: ${dead.join(', ')}`);
  });
});

// ---------------------------------------------------------------------------

describe('the nullable price reaches a database that already exists', () => {
  // FOURTH TIME IN THIS SERIES, AND THE FIRST WHERE THE HALVES SHIP APART.
  //
  // `7d0b9f3` made `price` nullable by editing the CREATE TABLE in
  // `0080_properties.sql`. `node-pg-migrate` matches by NAME, so that reaches a
  // fresh database and no other — the same forward-only shape as `bootstrap.sql`,
  // the `0180` revoke and the dated remedy string.
  //
  // The difference is that the route is CODE. `backend/api` deploys at once and
  // starts reading `price` as nullable, while an existing database still stores
  // absence as zero. `mokawlon-2f` measured it and I reproduced it: the unpriced
  // advert leads the cheapest-first board and reaches the client as `0.00` —
  // the original G1 defect, verbatim, reintroduced by the commit that removed
  // it. A half-applied fix is worse than an unapplied one, and no test build can
  // see it, because every one takes schema and code from the same commit.
  //
  // `0196` carries it, and it is the first in the series carrying DATA rather
  // than only grants: every existing zero must become NULL, because until
  // `7d0b9f3` the sentinel occupied the value and there was no other way to
  // write "no price stated".
  test('an old column and its zeros are brought to parity with a fresh build', async () => {
    const shape = async () => ({
      notnull: (await db.query(
        `SELECT a.attnotnull AS v FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
          WHERE c.relname = 'properties' AND a.attname = 'price'`)).rows[0].v,
      dflt: (await db.query(
        `SELECT pg_get_expr(d.adbin, d.adrelid) AS v
           FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
           LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
          WHERE c.relname = 'properties' AND a.attname = 'price'`)).rows[0].v,
      indexes: (await db.query(
        `SELECT indexname, indexdef FROM pg_indexes
          WHERE indexname LIKE 'properties_board_price%' ORDER BY 1`)).rows,
    });

    const fresh = await shape();
    assert.equal(fresh.notnull, false, 'the settled column is not nullable');
    assert.equal(fresh.dflt, null, 'the settled column still has a default');

    await db.query('BEGIN');
    try {
      // 1. Put it back the way a pre-7d0b9f3 database is, rows and all — including the
      //    CHECK that admitted a zero, which 0216 later tightened to `price > 0`.
      await db.query('ALTER TABLE properties DROP CONSTRAINT properties_price_check');
      await db.query(`ALTER TABLE properties ADD CONSTRAINT properties_price_check
        CHECK (price IS NULL OR price BETWEEN 0 AND 100000000000)`);
      await db.query('ALTER TABLE properties ALTER COLUMN price SET DEFAULT 0');
      await db.query('UPDATE properties SET price = 0 WHERE price IS NULL');
      await db.query('ALTER TABLE properties ALTER COLUMN price SET NOT NULL');
      await db.query('DROP INDEX properties_board_price, properties_board_price_desc');
      await db.query(`CREATE INDEX properties_board_price
        ON properties (offer_group, nullif(price, 0), id)
        WHERE status='approved' AND is_active AND owner_visible AND deleted_at IS NULL`);
      await db.query(`CREATE INDEX properties_board_price_desc
        ON properties (offer_group, nullif(price, 0) DESC NULLS LAST, id)
        WHERE status='approved' AND is_active AND owner_visible AND deleted_at IS NULL`);

      const { rows: [own] } = await db.query(
        `INSERT INTO accounts (phone, name, slug)
         VALUES ('+966559000742','مالك','pr-old') RETURNING id`);
      await db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type,
                                 offer_group, expires_at)
         VALUES ($1,'pr-old-unpriced','فيلا للبيع بحي الملقا','villa','wantedBuy',
                 'wanted', now() + interval '60 days')`, [own.id]);
      await db.query('SET CONSTRAINTS ALL IMMEDIATE');

      // POSITIVE CONTROL: the old state was really reproduced. Without it the
      // migration below could be repairing nothing and every assertion passes.
      const before = await shape();
      assert.equal(before.notnull, true, 'the pre-fix column was not reproduced');
      assert.equal((await db.query(
        "SELECT price FROM properties WHERE slug = 'pr-old-unpriced'")).rows[0].price,
        '0.00', 'the loader\'s absent price did not land as the sentinel');

      // 2. Exactly what `0196` applies, and nothing else.
      await db.query('ALTER TABLE properties ALTER COLUMN price DROP DEFAULT');
      await db.query('ALTER TABLE properties ALTER COLUMN price DROP NOT NULL');
      await db.query('UPDATE properties SET price = NULL WHERE price = 0');
      await db.query('DROP INDEX IF EXISTS properties_board_price');
      await db.query('DROP INDEX IF EXISTS properties_board_price_desc');
      await db.query(`CREATE INDEX properties_board_price ON properties (offer_group, price, id)
        WHERE status='approved' AND is_active AND owner_visible AND deleted_at IS NULL`);
      await db.query(`CREATE INDEX properties_board_price_desc
        ON properties (offer_group, price DESC NULLS LAST, id)
        WHERE status='approved' AND is_active AND owner_visible AND deleted_at IS NULL`);
      // 3. And what `0321` later does to the same two, as an old database runs it after 0196:
      //    the tiebreak turns to the id DESCENDING, the order G1 reads.
      await db.query('DROP INDEX properties_board_price, properties_board_price_desc');
      await db.query(`CREATE INDEX properties_board_price ON properties (offer_group, price, id DESC)
        WHERE status='approved' AND is_active AND owner_visible AND deleted_at IS NULL`);
      await db.query(`CREATE INDEX properties_board_price_desc
        ON properties (offer_group, price DESC NULLS LAST, id DESC)
        WHERE status='approved' AND is_active AND owner_visible AND deleted_at IS NULL`);

      // AGREEMENT WITH A FRESH BUILD, not a number moving the right way — the
      // acceptance criterion `mokawlon-fa` set for `0195` and the one that
      // caught a bit reading `true` for the wrong reason.
      assert.deepEqual(await shape(), fresh,
        'the upgraded database does not match a fresh one');
      assert.equal((await db.query(
        "SELECT price FROM properties WHERE slug = 'pr-old-unpriced'")).rows[0].price,
        null, 'the DATA half did not run: the zeros are still sentinels');
    } finally {
      await db.query('ROLLBACK');
    }

    assert.deepEqual(await shape(), fresh, 'the transaction did not roll back cleanly');
  });

  test('and the migration that carries it is a NEW file, not an edit to 0080', () => {
    // The behavioural test above issues the statements itself, so it proves they
    // work and says nothing about the schema shipping them. This says where they
    // live — and the file has to be one nothing has applied, because an edit to
    // `0080_properties.sql` is exactly what could not reach an existing database.
    const sql = read('backend/db/migrations/0196_properties_price_nullable.sql');
    assert.match(sql, /ALTER COLUMN price DROP NOT NULL/);
    assert.match(sql, /UPDATE properties SET price = NULL WHERE price = 0/,
      'the data half is missing: the column would be nullable and every old row '
      + 'would still hold the sentinel');
    assert.match(sql, /CREATE INDEX properties_board_price_desc/,
      'the indexes are not reissued, so an old database keeps them on nullif(price, 0) '
      + 'and the route no longer emits that expression');
  });
});
