// منصة مقاولون — 0247: a licence that has lapsed refuses the create, not only the reactivation.
//
// HALF OF THIS FILE IS REGRESSION. 0247 is a `CREATE OR REPLACE` of a forty-line function whose
// other two rules — an advertisement is born `pending`, and an edit sends it back for review —
// were restated rather than changed. Restated code is code that can be mistyped, so both are
// measured here beside the new arm.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170088';

let db, me;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  await db.query('DELETE FROM accounts WHERE phone = $1', [SELLER]);
  me = (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'معلن', true) RETURNING id`,
    [SELLER])).rows[0].id;
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = $1', [SELLER]);
  await db?.end();
});

let n = 0;
/**
 * One advertisement, with its three photographs, in one transaction. `expiryDays` is an OFFSET
 * from Riyadh's today and is applied in SQL — the comparison being measured is against
 * Riyadh's date, and a `Date` built here would be the wrong one either side of midnight.
 */
async function property(over = {}, role = 'user') {
  const tag = `${++n}-${Date.now()}`;
  const o = { expiryDays: 365, offerType: 'sale', offerGroup: 'sale', isActive: true,
    licence: '7000012345', ...over };
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', $1, true)", [role]);
    await db.query("SELECT set_config('app.account_id', $1, true)", [me]);
    const id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               area, ad_license_number, ad_license_expiry, is_active)
       VALUES ($1, $2, 'فيلا للبيع في حي النرجس', 'villa', $3, $4, 400, $5,
               CASE WHEN $6::int IS NULL THEN NULL
                    ELSE (now() AT TIME ZONE 'Asia/Riyadh')::date + $6::int END, $7)
       RETURNING id`,
      [me, `فيلا-${tag}`, o.offerType, o.offerGroup, o.licence, o.expiryDays, o.isActive]))
      .rows[0].id;
    for (const i of [1, 2, 3]) {
      await db.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [id, i, `https://files.mokawlon.com/public/images/${tag}-${i}.webp`]);
    }
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
// THE NAME IS THE DISCRIMINATOR, and the sentence is only the operator's text. 0250 gives
// both arms `CONSTRAINT = 'properties_licence_current'` so a caller can tell this 23514 from
// every other CHECK on the table without reading English — `setPropertyFlags` answers 422
// `licence_expired` on exactly this. Both are asserted: the name because code depends on it,
// the sentence because a person reads it.
const LICENCE_RULE = 'properties_licence_current';
// THE NAME ONLY. The message half was dropped in batch 32: a door that names its refusal
// is answered by the name, and a second check on the words it happens to use is a spelling
// dependency that reds when the Arabic or the English is reworded.
const lapsed = (e) => e.code === '23514' && e.constraint === LICENCE_RULE;

describe('0247 a lapsed licence refuses the create', () => {
  test('six years ago is refused, and a year from now is not', async () => {
    await assert.rejects(() => property({ expiryDays: -2000 }), lapsed,
      'an advertisement was created on a licence that expired years ago');
    // CONTROL, adjacent: the identical statement with a live licence goes through, so the
    // rejection above is the licence and not the fixture being unable to insert at all.
    assert.ok(await property({ expiryDays: 365 }));
  });

  test('today counts as spent, and tomorrow does not', async () => {
    // The predicate is `<=`, copied character for character from the reactivation arm. A
    // licence whose last day is today has no day left to advertise on.
    await assert.rejects(() => property({ expiryDays: 0 }), lapsed,
      'a licence expiring today was treated as live');
    assert.ok(await property({ expiryDays: 1 }), 'a licence with a day left was refused');
  });

  test('a missing expiry is named rather than compared', async () => {
    // NULL is spelled out because it passes every inequality silently: `NULL <= today` is NULL,
    // not true, so without the first disjunct an advertisement with no expiry at all would
    // walk past a rule written only as a comparison.
    //
    // ON THIS PATH IT IS THE SECOND LAYER, not the only one — `properties_check1` already
    // demands `ad_license_expiry IS NOT NULL` for anything that is not `wanted`. The BEFORE
    // trigger simply gets there first, which is why the answer is the licence message and not
    // a constraint name. Said plainly because a reader who assumed this was the only refusal
    // would delete the CHECK and keep the green.
    await assert.rejects(() => property({ expiryDays: null }), lapsed,
      'an advertisement with no licence expiry at all reached the board');
    // The CHECK's own arm, proved by asking it directly rather than inferred: the same row
    // with the trigger's ETL exemption taken is still refused, by `properties_check1`.
    await assert.rejects(() => property({ expiryDays: null }, 'etl'),
      (e) => e.code === '23514' && /properties_check1/.test(e.message),
      'nothing but the trigger stands between a NULL expiry and the board');
  });

  test('somebody LOOKING for a property advertises no licence', async () => {
    // `wanted` is the exemption the CHECK and both arms share: a person asking to buy is not
    // advertising a property and has no REGA licence to show.
    assert.ok(await property({ expiryDays: null, licence: '',
      offerType: 'wantedBuy', offerGroup: 'wanted' }),
      'somebody looking for a villa was asked for an advertising licence');
  });

  test('BOTH arms name the rule, and it is a name rather than a real constraint', async () => {
    // The create arm, reached above; the reactivation arm, reached in the next test. Asserted
    // here together because the point is that they agree: one rule, one name, two paths.
    const { rows: [r] } = await db.query(
      `SELECT count(*) FILTER (WHERE line ~ 'properties_licence_current') AS named,
              count(*) FILTER (WHERE line ~ 'licence is incomplete or has lapsed') AS raises
         FROM regexp_split_to_table(
                regexp_replace((SELECT prosrc FROM pg_proc WHERE proname = 'trg_properties_publish'),
                               '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line`);
    // The wording since 0322, which asks for a COMPLETE licence on both arms as well as a current one.
    assert.equal(Number(r.raises), 2, 'the licence refusal no longer has exactly two arms');
    assert.equal(Number(r.named), 2, 'an arm raises the licence refusal without naming the rule');
    // AND IT IS NOT A CONSTRAINT. `RAISE … USING CONSTRAINT` names a rule the trigger
    // enforces; there is no such row in `pg_constraint`, and a reader who goes looking for
    // one should find this sentence instead of concluding the catalogue is broken.
    //
    // DO NOT DELETE THIS AS A TAUTOLOGY. It is a COLLISION DETECTOR: the day somebody adds a
    // real `properties_licence_current` CHECK, two different refusals start arriving under
    // one name and `setPropertyFlags` answers 422 for both. This reds at that migration
    // rather than in a handler months later. (`mokawlon-a0` pointed out that the assertion
    // does this, which I had not noticed I was building.)
    assert.equal(Number((await db.query(
      `SELECT count(*) FROM pg_constraint WHERE conname = 'properties_licence_current'`)).rows[0].count),
      0, 'something created a real constraint by this name; the raise and it would now collide');

    // THE THIRD RAISE IN THIS TRIGGER HAS NO NAME, and that is recorded rather than left to
    // read as deliberate. «an advertisement is published for review, not approved» is the
    // INSERT-status arm: unreachable through the door — core never inserts a non-pending
    // status, and the ETL leaves by the `app_is_etl()` exit above it — so nothing needs to
    // tell it apart from another 23514 and it was not worth a migration of its own. If a
    // caller ever has to distinguish it, name it the way 0250 named these two.
    const { rows: [u] } = await db.query(
      `SELECT count(*) FILTER (WHERE line ~ 'RAISE EXCEPTION') AS raises,
              count(*) FILTER (WHERE line ~ 'CONSTRAINT =') AS named
         FROM regexp_split_to_table(
                regexp_replace((SELECT prosrc FROM pg_proc WHERE proname = 'trg_properties_publish'),
                               '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line`);
    // 0484 added three, each NAMED `properties_fal_hidden`: a broker whose FAL has lapsed advertising, an advertisement
    // born hidden, and one hidden for FAL switched on.
    assert.equal(Number(u.raises), 6, 'the trigger no longer raises exactly six times');
    assert.equal(Number(u.named), 5,
      'the count of NAMED raises moved: name the third one here, or say why it stays unnamed');
  });

  test('created switched off is not on the board — and switching it on is still refused', async () => {
    // The two arms meet here. An advertisement created inactive on a lapsed licence is
    // allowed, because nothing shows it; the day somebody switches it on, the arm that has
    // been there since 0080 asks the same question and says no.
    const id = await property({ expiryDays: -2000, isActive: false });
    await assert.rejects(
      () => db.query('UPDATE properties SET is_active = true WHERE id = $1', [id]),
      // Both arms of `trg_properties_publish` raise `properties_licence_current` on purpose
      // (0250). WHICH arm this is comes from the statement the test just issued — an UPDATE
      // setting is_active — not from the wording, so the message match added nothing.
      (e) => e.code === '23514' && e.constraint === 'properties_licence_current',
      'a lapsed advertisement was switched back on');
    assert.equal((await db.query('SELECT is_active FROM properties WHERE id = $1', [id])).rows[0].is_active,
      false);
  });

  test('the ETL loads what the old app stored', async () => {
    assert.ok(await property({ expiryDays: -2000 }, 'etl'),
      'a backfill would stop on the first advertisement with an expired licence');
  });
});

describe('0247 the rules it restated without changing', () => {
  test('an advertisement is still born pending, and cannot claim otherwise', async () => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role', 'user', true)");
      await db.query("SELECT set_config('app.account_id', $1, true)", [me]);
      await assert.rejects(() => db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                                 area, ad_license_number, ad_license_expiry, status)
         VALUES ($1, 'claims-approved-247', 'فيلا للبيع في حي النرجس', 'villa', 'sale', 'sale',
                 400, '7000012345', (now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'approved')`,
        [me]), (e) => e.code === '23514' && /published for review/.test(e.message),
        'an advertisement published itself approved');
    } finally { await db.query('ROLLBACK'); }
    const id = await property();
    assert.equal((await db.query('SELECT status FROM properties WHERE id = $1', [id])).rows[0].status,
      'pending');
  });

  test('an edit still sends an approved advertisement back for review', async () => {
    const id = await property();
    await db.query(
      `UPDATE properties SET status = 'approved', reviewed_at = now(), review_note = 'تم'
        WHERE id = $1`, [id]);
    // CONTROL: it really is approved before the edit, or the assertion after it means nothing.
    assert.equal((await db.query('SELECT status FROM properties WHERE id = $1', [id])).rows[0].status,
      'approved');
    await db.query(`UPDATE properties SET title = 'فيلا واسعة في حي الياسمين' WHERE id = $1`, [id]);
    const { rows: [r] } = await db.query(
      'SELECT status, review_note, reviewed_at, reviewed_by FROM properties WHERE id = $1', [id]);
    assert.equal(r.status, 'pending', 'an edited advertisement kept an approval it was not reviewed under');
    assert.equal(r.review_note, '');
    assert.equal(r.reviewed_at, null);
    assert.equal(r.reviewed_by, null);
  });

  test('and pausing is still not an edit', async () => {
    const id = await property();
    await db.query(
      `UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [id]);
    await db.query(`UPDATE properties SET is_active = false, deal_status = 'reserved' WHERE id = $1`, [id]);
    assert.equal((await db.query('SELECT status FROM properties WHERE id = $1', [id])).rows[0].status,
      'approved', 'marking a villa reserved cost its owner their approval');
  });
});
