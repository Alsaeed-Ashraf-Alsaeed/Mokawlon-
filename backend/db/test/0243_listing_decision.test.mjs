// منصة مقاولون — 0243: the moderator decides, and the seller is told why.
//
// The words are Firebase's own (`functions/index.js:2226`), ported with their truncations and
// their one exemption. A person who used the old app must not be told this differently by the
// new one, so these assertions are on the STRINGS, not on "a notification exists".
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170086';
const MODERATOR = '+966552170087';

let db, app, seller, mod, modSession;
let n = 0;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, MODERATOR]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id;
  seller = await mk(SELLER, 'بائع'); mod = await mk(MODERATOR, 'مشرف');
  // A LIVE ELEVATION, built the way A7 leaves one: a live session, an elevation on its
  // family, and a live `moderators` row. `app_is_moderator()` reads all three, so a fixture
  // that skips any of them tests nothing.
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  // The family comes back FROM the session row rather than being generated beside it:
  // `app_is_moderator()` joins the elevation to the session on `family_id`, so a fixture that
  // invents one tests a join that can never match.
  modSession = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days')
     RETURNING id`, [mod])).rows[0].id;
  // THE ELEVATION NAMES A SESSION, and the family is DERIVED: `moderator_elevations_family`
  // is a BEFORE trigger that overwrites `family_id` with the family of `session_id`. A
  // fixture that supplies the family and omits the session has it silently set to NULL —
  // which is how this fixture failed three times before I read the trigger.
  await db.query(
    `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
     VALUES ($1, $2, now() + interval '12 hours')`, [mod, modSession]);
  // THE FIXTURE IS ONLY A FIXTURE IF IT WORKS: assert the elevation is live before any test
  // leans on it, or a broken one reads as the feature refusing correctly.
  await app.query('BEGIN');
  await app.query("SELECT set_config('app.account_id', $1, true)", [mod]);
  await app.query("SELECT set_config('app.session_id', $1, true)", [modSession]);
  assert.equal((await app.query('SELECT app_is_moderator() AS v')).rows[0].v, true,
    'the moderator fixture is not elevated, so every refusal below would pass for the wrong reason');
  await app.query('ROLLBACK');
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, MODERATOR]]);
  await db?.end(); await app?.end();
});

/** As the app role, acting for `who` — with a session, because elevation is per session. */
const asApp = async (who, session, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    await app.query("SELECT set_config('app.session_id', $1, true)", [session]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
async function listing(owner, title = 'أسمنت مقاوم للكبريتات') {
  const tag = `${++n}-${Date.now()}`;
  await db.query('BEGIN');
  try {
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22) RETURNING id`,
      [owner, `اسمنت-${tag}`, title])).rows[0].id;
    await db.query(
      `INSERT INTO listing_images (listing_id, ordinal, url)
       VALUES ($1, 1, 'https://files.mokawlon.com/public/images/s-' || $2 || '.webp')`, [id, n]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const decide = (who, session, id, status, note = null, days = 90) =>
  asApp(who, session, 'SELECT listing_review($1, $2::moderation_status, $3, $4) AS o', [id, status, note, days])
    .then((r) => r.rows[0].o);
const noticeFor = async (account) => (await db.query(
  `SELECT type::text AS type, title, body, target_type::text AS target_type, target_id, by_system, actor_id
     FROM notifications WHERE account_id = $1 ORDER BY created_at DESC LIMIT 1`, [account])).rows[0];

describe('0243 the decision, and the notice', () => {
  test('approving puts it on the board and tells the seller, in Firebase\'s words', async () => {
    const id = await listing(seller);
    assert.equal(await decide(mod, modSession, id, 'approved', null, 30), 'decided');
    const row = (await db.query(
      'SELECT status, reviewed_by, expires_at, review_note FROM listings WHERE id = $1', [id])).rows[0];
    assert.equal(row.status, 'approved');
    assert.equal(row.reviewed_by, mod);
    assert.ok(row.expires_at, 'an approved advert has no run window');
    // Thirty days, not the default ninety: the caller's number is the one used.
    const days = Number((await db.query(
      'SELECT round(extract(epoch FROM (expires_at - now())) / 86400) AS d FROM listings WHERE id = $1', [id])).rows[0].d);
    assert.equal(days, 30);
    // And it is on the board.
    assert.equal(Number((await db.query('SELECT count(*) FROM listings_live WHERE id = $1', [id])).rows[0].count), 1);

    const notice = await noticeFor(seller);
    assert.equal(notice.type, 'moderation');
    assert.equal(notice.title, 'تم نشر عرضك في السوق');
    assert.equal(notice.body, 'عرضك "أسمنت مقاوم للكبريتات" ظاهر الآن في سوق المواد والمعدات');
    assert.deepEqual([notice.target_type, notice.target_id], ['listing', id]);
    // `by_system` is what `push_job` reads to skip the per-actor ceiling (0228).
    assert.equal(notice.by_system, true);
    assert.equal(notice.actor_id, mod);
  });

  test('rejecting carries the moderator\'s note, which is the only place a seller learns why', async () => {
    const id = await listing(seller);
    assert.equal(await decide(mod, modSession, id, 'rejected', 'الصور غير واضحة'), 'decided');
    assert.equal((await db.query('SELECT status FROM listings WHERE id = $1', [id])).rows[0].status, 'rejected');
    const notice = await noticeFor(seller);
    assert.equal(notice.title, 'لم يتم نشر عرضك');
    assert.equal(notice.body, 'عرضك "أسمنت مقاوم للكبريتات": الصور غير واضحة');
    // With NO note, the seller is told what to do instead of being left with nothing.
    const bare = await listing(seller);
    await decide(mod, modSession, bare, 'rejected');
    assert.equal((await noticeFor(seller)).body,
      'عرضك "أسمنت مقاوم للكبريتات" لم يُقبل. يمكنك تعديله وإعادة إرساله');
  });

  test('the truncations are Firebase\'s: forty, or thirty when a note follows, and eighty', async () => {
    const long = 'ا'.repeat(60);
    const approved = await listing(seller, long);
    await decide(mod, modSession, approved, 'approved');
    assert.equal((await noticeFor(seller)).body,
      'عرضك "' + 'ا'.repeat(40) + '…" ظاهر الآن في سوق المواد والمعدات');
    // A note pushes the title down to thirty, and the note itself is cut at eighty.
    const rejected = await listing(seller, long);
    await decide(mod, modSession, rejected, 'rejected', 'ب'.repeat(100));
    assert.equal((await noticeFor(seller)).body,
      'عرضك "' + 'ا'.repeat(30) + '…": ' + 'ب'.repeat(80) + '…');
  });

  test('a moderator deciding on their OWN listing is told too, in a seller\'s words and with no actor (0420), and `pending` is not a decision', async () => {
    // The owner, 12 Nov 2026, first-hand: «send notifation». A notice never names its receiver as its actor
    // (notifications_check), so the moderator's own notice has none; anybody else's still names the moderator.
    const mine = await listing(mod);
    const before = Number((await db.query('SELECT count(*) FROM notifications WHERE account_id = $1', [mod])).rows[0].count);
    assert.equal(await decide(mod, modSession, mine, 'approved'), 'decided');
    assert.equal(
      Number((await db.query('SELECT count(*) FROM notifications WHERE account_id = $1', [mod])).rows[0].count),
      before + 1, 'a moderator was not told about their own decision');
    const own = await noticeFor(mod);
    const theirs = await listing(seller);
    assert.equal(await decide(mod, modSession, theirs, 'approved'), 'decided');
    const sellers = await noticeFor(seller);
    const words = ({ type, title, body, target_type, by_system }) => ({ type, title, body, target_type, by_system });
    assert.deepEqual(words(own), words(sellers), 'the moderator\'s own notice is not in a seller\'s words');
    assert.deepEqual([own.target_id, own.actor_id, sellers.actor_id], [mine, null, mod]);
    // `pending` is where an edit puts a listing; sending a notice for it would tell a seller
    // their advert was "decided" every time they saved it.
    const other = await listing(seller);
    const sellerBefore = Number((await db.query('SELECT count(*) FROM notifications WHERE account_id = $1', [seller])).rows[0].count);
    assert.equal(await decide(mod, modSession, other, 'pending'), 'decided');
    assert.equal(
      Number((await db.query('SELECT count(*) FROM notifications WHERE account_id = $1', [seller])).rows[0].count),
      sellerBefore);
  });

  test('0244: a WITHDRAWN listing cannot be decided, so the queue and the door agree', async () => {
    // a0's scenario, end to end: before this, a withdrawn advert could be approved and its
    // seller told «تم نشر عرضك في السوق» about a row no view returns.
    const id = await listing(seller);
    await asApp(seller, null, 'SELECT listing_withdraw($1)', [id]);
    const before = Number((await db.query(
      'SELECT count(*) FROM notifications WHERE account_id = $1', [seller])).rows[0].count);
    assert.equal(await decide(mod, modSession, id, 'approved'), 'unknown',
      'a withdrawn listing was decided on');
    const row = (await db.query('SELECT status, deleted_at FROM listings WHERE id = $1', [id])).rows[0];
    assert.equal(row.status, 'pending', 'the withdrawn row was moved to a state nobody can reach');
    assert.ok(row.deleted_at, 'it is still withdrawn');
    assert.equal(
      Number((await db.query('SELECT count(*) FROM notifications WHERE account_id = $1', [seller])).rows[0].count),
      before, 'the seller was told their withdrawn advert had been published');
    // Rejecting one is refused the same way: `unknown` covers both, because to a moderator a
    // withdrawn listing is exactly as absent as one that never existed.
    assert.equal(await decide(mod, modSession, id, 'rejected', 'لا يهم'), 'unknown');
  });

  test('a listing that does not exist is `unknown`, so the route can answer 404', async () => {
    assert.equal(await decide(mod, modSession, '01890a5d-ac96-774b-bcce-b30209a00999', 'approved'), 'unknown');
    // And a run window under a day is refused rather than defaulted.
    const id = await listing(seller);
    await assert.rejects(() => decide(mod, modSession, id, 'approved', null, 0), (e) => e.code === '22023');
    await assert.rejects(() => decide(mod, modSession, id, 'approved', null, null), (e) => e.code === '22023');
    // AND A NULL STATUS, which the schema audit caught me leaving as a bare comparison: every
    // parameter is nullable, `IF p_status = 'approved'` is NULL for a caller who omits it, so
    // neither branch would run and the UPDATE would set a NOT NULL column to NULL — a 23502
    // about a column instead of an answer about what was left out.
    await assert.rejects(() => decide(mod, modSession, id, null), (e) => e.code === '22023');
    assert.equal((await db.query('SELECT status FROM listings WHERE id = $1', [id])).rows[0].status, 'pending');
  });

  test('a signed-in person who is not elevated decides nothing', async () => {
    const id = await listing(seller);
    // The SELLER, signed in with no elevation at all.
    await assert.rejects(
      () => decide(seller, modSession, id, 'approved'),
      (e) => e.code === '42501' && /moderators only/.test(e.message),
      'a seller approved their own listing');
    // And the moderator WITHOUT a live elevation: same account, a session that never was
    // elevated. This is the arm that separates "is a moderator" from "is elevated now".
    const plain = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days')
       RETURNING id`, [mod])).rows[0].id;
    await assert.rejects(
      () => decide(mod, plain, id, 'approved'), (e) => e.code === '42501',
      'a moderator whose session holds no elevation still decided');
    assert.equal((await db.query('SELECT status FROM listings WHERE id = $1', [id])).rows[0].status, 'pending');
  });
});
