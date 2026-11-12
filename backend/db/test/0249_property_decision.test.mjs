// منصة مقاولون — 0249: a moderator decides, and the owner is told why, in the same transaction.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170096';
const MOD = '+966552170097';

let db, app, me, mod, modSession;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, MOD]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`,
    [phone, name])).rows[0].id;
  me = await mk(SELLER, 'مالك'); mod = await mk(MOD, 'مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  // The family comes back FROM the session row rather than being generated beside it:
  // `app_is_moderator()` joins the elevation to the session on `family_id`, so a fixture that
  // invents one tests a join that can never match.
  modSession = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days')
     RETURNING id`, [mod])).rows[0].id;
  // THE ELEVATION NAMES A SESSION, and the family is DERIVED: `moderator_elevations_family`
  // is a BEFORE trigger that overwrites `family_id` with the family of `session_id`. A fixture
  // that supplies the family and omits the session has it silently set to NULL.
  await db.query(
    `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
     VALUES ($1, $2, now() + interval '12 hours')`, [mod, modSession]);
  // THE FIXTURE IS ONLY A FIXTURE IF IT WORKS: assert the elevation is live before any test
  // leans on it, or a broken one reads as the feature refusing correctly.
  await app.query('BEGIN');
  await app.query("SELECT set_config('app.account_id', $1, true)", [mod]);
  await app.query("SELECT set_config('app.session_id', $1, true)", [modSession]);
  assert.equal((await app.query('SELECT app_is_moderator() AS v')).rows[0].v, true,
    'the elevation fixture is not live, so every refusal below would be the wrong refusal');
  await app.query('ROLLBACK');
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, MOD]]);
  await db?.end(); await app?.end();
});

/** As a moderator: account AND session, because the elevation is per session. */
const asMod = async (sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [mod]);
    await app.query("SELECT set_config('app.session_id', $1, true)", [modSession]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const decide = (id, status, note = null, runDays = 60) =>
  asMod('SELECT property_review($1, $2::moderation_status, $3, $4) AS o', [id, status, note, runDays])
    .then((r) => r.rows[0].o);

let n = 0;
async function property(owner, title = 'فيلا للبيع في حي النرجس') {
  const tag = `${++n}-${Date.now()}`;
  await db.query('BEGIN');
  try {
    const id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               area, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'villa', 'sale', 'sale', 400, '7000012345',
               (now() AT TIME ZONE 'Asia/Riyadh')::date + 365) RETURNING id`,
      [owner, `فيلا-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const noticesFor = async (who) => (await db.query(
  `SELECT title, body, type::text AS type, target_type::text AS target_type, target_id,
          actor_id, by_system
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows;
// THE RUN WINDOW IS MEASURED AS AN INTERVAL, NOT AS A DIFFERENCE OF DATES, and the first
// version of it was red for three hours a day.
//
// It said `expires_at::date - (now() AT TIME ZONE 'Asia/Riyadh')::date`, which casts the two
// sides in DIFFERENT ZONES: the left in the session's (UTC in every dev container), the right
// in Riyadh. From 21:00 UTC — midnight in Riyadh — the right-hand side has rolled to the next
// day and the left has not, so the answer is 59 where the code stored 60. Reproduced without
// waiting for the window, by evaluating the same expression at four instants:
//
//     12:00 UTC -> 60     20:55 -> 60     21:05 -> 59     23:59 -> 59
//
// `backend/db` is in `pre-push`, so this made every push in that window fail a gate for a
// reason unrelated to the change — and the obvious escape is `--no-verify`, which is
// forbidden as a rule. A gate that is wrong at a predictable hour teaches people to reach for
// the one command they are told never to use. (`mokawlon-a0`, batch 26, running the suite at
// 21:05 UTC; I had run mine earlier and reported 1432/1432 as a fact about the code when it
// was a fact about the hour.)
//
// `property_review` stores `now() + make_interval(days => 60)` — an INSTANT, unambiguous in
// any zone. So the measurement drops dates entirely and reads the interval back. No zone
// appears on either side, which is why there is no longer a wrong hour to be right about.
const rowOf = async (id) => (await db.query(
  `SELECT status::text AS status, review_note, reviewed_by, expires_at,
          round(extract(epoch FROM (expires_at - now())) / 86400.0) AS run_days
     FROM properties WHERE id = $1`, [id])).rows[0];

describe('0249 the decision, and the notice', () => {
  test('approved: the advert runs, and the owner is told in Firebase\'s words', async () => {
    const id = await property(me);
    assert.equal(await decide(id, 'approved'), 'decided');
    const row = await rowOf(id);
    assert.equal(row.status, 'approved');
    assert.equal(row.reviewed_by, mod);
    // SIXTY days, the property board's window — not the marketplace's ninety.
    assert.equal(Number(row.run_days), 60, 'the run window is not the property board\'s sixty days');
    const [notice] = (await noticesFor(me)).slice(-1);
    assert.equal(notice.title, 'تم نشر إعلانك العقاري');
    assert.equal(notice.body, 'إعلانك "فيلا للبيع في حي النرجس" ظاهر الآن في قسم العقارات');
    assert.equal(notice.type, 'moderation');
    assert.equal(notice.target_type, 'property');
    assert.equal(notice.target_id, id);
    assert.equal(notice.actor_id, mod);
    // `by_system` is what `push_job` reads to skip the per-actor ceiling (0228): this row is
    // the product working, not somebody spraying an inbox.
    assert.equal(notice.by_system, true);
  });

  test('the DEFAULT run window is sixty days, and nothing had to ask for it', async () => {
    // FOUND BY A SURVIVING MUTANT: changing `DEFAULT 60` to `DEFAULT 90` left this file
    // green, because every other test passes `runDays` explicitly and so never exercises the
    // default at all. A default nothing calls is a value nothing pins — and this one is the
    // property board's window, deliberately different from the marketplace's ninety.
    const id = await property(me);
    // TWO ARGUMENTS. The third and fourth are the defaults, which is the whole point.
    assert.equal((await asMod(
      `SELECT property_review($1, 'approved'::moderation_status) AS o`, [id])).rows[0].o, 'decided');
    assert.equal(Number((await rowOf(id)).run_days), 60,
      'the default run window is not the property board\'s sixty days');
  });

  test('rejected with a note: the note is what the owner reads', async () => {
    const id = await property(me);
    assert.equal(await decide(id, 'rejected', 'رقم الترخيص لا يطابق الإعلان'), 'decided');
    const row = await rowOf(id);
    assert.equal(row.status, 'rejected');
    assert.equal(row.review_note, 'رقم الترخيص لا يطابق الإعلان');
    const [notice] = (await noticesFor(me)).slice(-1);
    assert.equal(notice.title, 'لم يتم نشر إعلانك العقاري');
    assert.equal(notice.body, 'إعلانك "فيلا للبيع في حي النرجس": رقم الترخيص لا يطابق الإعلان');
  });

  test('rejected with no note: the owner is still told, and told what to do', async () => {
    const id = await property(me);
    assert.equal(await decide(id, 'rejected'), 'decided');
    const [notice] = (await noticesFor(me)).slice(-1);
    assert.equal(notice.body, 'إعلانك "فيلا للبيع في حي النرجس" لم يُقبل. يمكنك تعديله وإعادة إرساله');
  });

  test('the truncations are Firebase\'s: forty, thirty with a note, and eighty', async () => {
    // Forty on approval. The title is eighty characters of ا, which is the column's own cap.
    const long = 'ا'.repeat(80);
    const a = await property(me, long);
    await decide(a, 'approved');
    assert.equal((await noticesFor(me)).slice(-1)[0].body,
      `إعلانك "${'ا'.repeat(40)}…" ظاهر الآن في قسم العقارات`);
    // THIRTY when a note follows it, and the note itself at eighty.
    const b = await property(me, long);
    await decide(b, 'rejected', 'ن'.repeat(120));
    assert.equal((await noticesFor(me)).slice(-1)[0].body,
      `إعلانك "${'ا'.repeat(30)}…": ${'ن'.repeat(80)}…`);
    // And a title UNDER the cap is not truncated at all — the boundary, not just past it.
    const c = await property(me, 'ا'.repeat(40));
    await decide(c, 'approved');
    assert.equal((await noticesFor(me)).slice(-1)[0].body,
      `إعلانك "${'ا'.repeat(40)}" ظاهر الآن في قسم العقارات`);
  });

  test('a moderator deciding on their OWN advertisement is told too, in an owner\'s words and with no actor (0420)', async () => {
    // The owner, 12 Nov 2026, first-hand: «send notifation». A notice never names its receiver as its actor
    // (notifications_check), so the moderator's own notice has none; anybody else's still names the moderator.
    const before = (await noticesFor(mod)).length;
    const id = await property(mod);
    assert.equal(await decide(id, 'approved'), 'decided');
    assert.equal((await rowOf(id)).status, 'approved', 'the decision itself must still happen');
    const mine = await noticesFor(mod);
    assert.equal(mine.length, before + 1, 'a moderator was not told about their own decision');
    const theirs = await property(me);
    assert.equal(await decide(theirs, 'approved'), 'decided');
    const own = mine.at(-1), owners = (await noticesFor(me)).at(-1);
    const words = ({ type, title, body, target_type, by_system }) => ({ type, title, body, target_type, by_system });
    assert.deepEqual(words(own), words(owners), 'the moderator\'s own notice is not in an owner\'s words');
    assert.deepEqual([own.target_id, own.actor_id, owners.actor_id], [id, null, mod]);
  });

  test('a WITHDRAWN advertisement is unknown — the door agrees with the queue', async () => {
    const id = await property(me);
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
    assert.equal((await app.query('SELECT property_withdraw($1) AS o', [id])).rows[0].o, 'withdrawn');
    await app.query('COMMIT');
    const before = (await noticesFor(me)).length;
    // The queue would never show this row; the door must refuse it for the same reason, or an
    // owner who took their advertisement down is told it has been published.
    assert.equal(await decide(id, 'approved'), 'unknown');
    assert.equal((await rowOf(id)).status, 'pending', 'a withdrawn advertisement was decided on');
    assert.equal((await noticesFor(me)).length, before,
      'the owner was told about a decision on an advertisement they withdrew');
    // CONTROL: the queue omits it too, so the two really do agree.
    assert.equal(Number((await db.query(
      `SELECT count(*) FROM properties WHERE id = $1 AND deleted_at IS NULL AND status = 'pending'`,
      [id])).rows[0].count), 0);
  });

  test('an id that is nobody answers the same as one that was withdrawn', async () => {
    assert.equal(await decide('01890a5d-ac96-774b-bcce-b30209a00999', 'approved'), 'unknown');
  });

  test('a caller who is not an elevated moderator is refused', async () => {
    const id = await property(me);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role', 'user', true)");
      await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
      await assert.rejects(
        () => app.query(`SELECT property_review($1, 'approved'::moderation_status)`, [id]),
        (e) => e.code === '42501' && /moderators only/.test(e.message),
        'an ordinary owner approved their own advertisement');
    } finally { await app.query('ROLLBACK'); }
    assert.equal((await rowOf(id)).status, 'pending');
  });

  test('NULL is named rather than compared, for the status and for the run length', async () => {
    const id = await property(me);
    // `IF p_status = 'approved'` is NULL when the status is NULL, so neither branch would be
    // taken and the caller would get a 23502 from a NOT NULL column instead of being told.
    await assert.rejects(() => decide(id, null), (e) => e.code === '22023');
    // A NULL run length made the approval PERMANENT: `now() + NULL` is NULL, and a NULL
    // `expires_at` means «never expires» — on this board that is the licence window.
    await assert.rejects(() => decide(id, 'approved', null, null), (e) => e.code === '22023');
    await assert.rejects(() => decide(id, 'approved', null, 0), (e) => e.code === '22023');
    assert.equal((await rowOf(id)).status, 'pending', 'a refused decision changed the row');
  });

  test('the door is the app\'s alone', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v',
          [role, 'property_review(uuid,moderation_status,text,integer)', 'EXECUTE'])).rows[0].v,
        may, `${role} EXECUTE on property_review`);
    }
  });
});
