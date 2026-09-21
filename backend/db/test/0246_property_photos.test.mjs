// منصة مقاولون — 0246: an advertisement's photographs are pictures its owner uploaded.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170090';
const STRANGER = '+966552170091';

let db, app, worker, me, other;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, STRANGER]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`,
    [phone, name])).rows[0].id;
  me = await mk(SELLER, 'معلن'); other = await mk(STRANGER, 'غريب');
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, other]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, STRANGER]]);
  await db?.end(); await app?.end(); await worker?.end();
});

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** A real picture: signed, then completed against what the store reported (0233/0234). */
const picture = async (who) => {
  const s = (await asApp(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', 'https://files.mokawlon.com/' + row.public_key])).rows[0];
  assert.equal(done.outcome, 'done', 'the fixture never finished, so this would measure nothing');
  return { id: s.id, url: done.url };
};

let n = 0;
/** An advertisement with the three photographs the deferred floor demands, in one transaction. */
async function property(owner, pics) {
  const tag = `${++n}-${Date.now()}`;
  await db.query('BEGIN');
  try {
    const id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               area, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'فيلا للبيع في حي النرجس', 'villa', 'sale', 'sale', 400,
               '7000012345', (now() AT TIME ZONE 'Asia/Riyadh')::date + 365) RETURNING id`,
      [owner, `فيلا-${tag}`])).rows[0].id;
    for (const [i, p] of pics.entries()) {
      await db.query(
        'INSERT INTO property_images (property_id, ordinal, url, upload_id) VALUES ($1, $2, $3, $4)',
        [id, i + 1, p.url, p.id]);
    }
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const setPhotos = (who, id, ids) => asApp(who,
  'SELECT outcome, photos FROM property_photos_set($1, $2::uuid[])', [id, ids]).then((r) => r.rows[0]);
const imagesOf = async (id) => (await db.query(
  'SELECT ordinal, url, upload_id FROM property_images WHERE property_id = $1 ORDER BY ordinal',
  [id])).rows;
const detachedAt = async (id) => (await db.query(
  'SELECT detached_at FROM uploads WHERE id = $1', [id])).rows[0]?.detached_at ?? null;
const threePictures = async (who) => [await picture(who), await picture(who), await picture(who)];

describe('0246 the photographs on an advertisement', () => {
  test('they come from the caller\'s own uploads, in the order they were sent', async () => {
    const first = await threePictures(me);
    const id = await property(me, first);
    const next = await threePictures(me);
    // Sent back to front, so the assertion is about the ORDER SENT and not about the ids
    // happening to sort the same way.
    const wanted = [next[2], next[1], next[0]];
    assert.deepEqual(await setPhotos(me, id, wanted.map((p) => p.id)), { outcome: 'set', photos: 3 });
    const rows = await imagesOf(id);
    assert.deepEqual(rows.map((r) => r.ordinal), [1, 2, 3]);
    assert.deepEqual(rows.map((r) => r.upload_id), wanted.map((p) => p.id));
    // The URL is the STORE's, taken from the upload row — never anything a caller said.
    assert.deepEqual(rows.map((r) => r.url), wanted.map((p) => p.url));
    // The three that fell out are let go; the three that came in are not.
    for (const p of first) assert.ok(await detachedAt(p.id), 'a replaced photograph is stored for ever');
    for (const p of next) assert.equal(await detachedAt(p.id), null, 'a live photograph was let go');
  });

  test('a picture that stays through a save keeps its object', async () => {
    const pics = await threePictures(me);
    const id = await property(me, pics);
    const fourth = await picture(me);
    // Two of the three kept, one dropped, one added.
    assert.deepEqual(await setPhotos(me, id, [pics[0].id, pics[1].id, fourth.id]),
      { outcome: 'set', photos: 3 });
    assert.equal(await detachedAt(pics[0].id), null, 'a kept picture was let go by the save');
    assert.equal(await detachedAt(pics[1].id), null, 'a kept picture was let go by the save');
    assert.ok(await detachedAt(pics[2].id), 'the dropped picture is stored for ever');
  });

  test('somebody else\'s advertisement, and somebody else\'s picture', async () => {
    const mine = await property(me, await threePictures(me));
    const theirs = await property(other, await threePictures(other));
    const ofMine = await threePictures(me);
    // A stranger's advertisement answers the same as one that does not exist, so this cannot
    // be asked whose an advertisement is.
    assert.equal((await setPhotos(me, theirs, ofMine.map((p) => p.id))).outcome, 'unknown');
    assert.equal((await setPhotos(me, '01890a5d-ac96-774b-bcce-b30209a00999', [])).outcome, 'unknown');
    // And the stranger's advertisement still has its own pictures.
    assert.equal((await imagesOf(theirs)).length, 3);
    // A picture that is not the caller's is refused even on their own advertisement.
    const notMine = await picture(other);
    assert.equal((await setPhotos(me, mine, [ofMine[0].id, ofMine[1].id, notMine.id])).outcome,
      'unknown_photo');
    // NOTHING WAS WRITTEN: the check runs before the first delete, so a save that takes two of
    // three photographs never shows an advertisement nobody sent.
    assert.equal((await imagesOf(mine)).length, 3);
    assert.equal(await detachedAt(ofMine[0].id), null);
  });

  test('ten is the table\'s own ceiling, and an unfinished upload is not a picture', async () => {
    const id = await property(me, await threePictures(me));
    const many = [];
    for (let i = 0; i < 11; i++) many.push((await picture(me)).id);
    assert.deepEqual(await setPhotos(me, id, many), { outcome: 'too_many_photos', photos: 0 });
    assert.equal((await imagesOf(id)).length, 3, 'a refused save changed the advertisement');
    // Signed and never completed: the store never reported it, so there is no object to show.
    const unfinished = (await asApp(me, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
    assert.equal((await setPhotos(me, id, [unfinished.id])).outcome, 'unknown_photo');
  });

  test('the floor of three is the deferred trigger\'s, and it still holds', async () => {
    const pics = await threePictures(me);
    const id = await property(me, pics);
    // The door itself does not count to three — `property_photo_floor` does, at COMMIT, and it
    // is the one that knows a `wanted` advertisement needs none. Two photographs is refused by
    // the transaction, not by the function, which is why the caller must be able to roll back.
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role', 'user', true)");
      await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
      const r = await app.query('SELECT outcome FROM property_photos_set($1, $2::uuid[])',
        [id, [pics[0].id, pics[1].id]]);
      assert.equal(r.rows[0].outcome, 'set', 'the door refused it, so COMMIT is not what refuses');
      await assert.rejects(() => app.query('COMMIT'),
        (e) => e.code === '23514' && /ثلاث|three/.test(e.message),
        'an advertisement was published with two photographs');
    } finally { await app.query('ROLLBACK').catch(() => {}); }
    assert.equal((await imagesOf(id)).length, 3, 'the refused save left the advertisement changed');
  });
});

describe('0246 the sweep\'s guard gains its fourth member', () => {
  test('an object a live advertisement points at is not swept, and is once it lets go', async () => {
    const pics = await threePictures(me);
    const id = await property(me, pics);
    // Detached by hand and aged past the hour of grace: everything the sweep asks for EXCEPT
    // the one thing the guard adds — the advertisement still names it.
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1",
      [pics[0].id]);
    const sweep = async () => (await worker.query('SELECT id FROM uploads_detached(200)')).rows
      .map((r) => r.id);
    assert.ok(!(await sweep()).includes(pics[0].id),
      'the sweep would delete an object a published advertisement still shows');
    // CONTROL: the row is the only thing holding it. Release the claim and the sweep takes it,
    // which proves the assertion above measured the guard and not an unrelated filter.
    await db.query('UPDATE property_images SET upload_id = NULL WHERE upload_id = $1', [pics[0].id]);
    assert.ok((await sweep()).includes(pics[0].id),
      'an unreferenced photograph is paid for for ever');
  });

  test('the door is the app\'s alone', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v',
          [role, 'property_photos_set(uuid,uuid[])', 'EXECUTE'])).rows[0].v,
        may, `${role} EXECUTE on property_photos_set`);
    }
    // And the sweep stays the worker's, restated in 0246 because a replace can come back
    // without its grants (batch 5e).
    for (const [role, may] of [['mokawlon_worker', true], ['mokawlon_app', false], ['mokawlon_ro', false]]) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v',
          [role, 'uploads_detached(int)', 'EXECUTE'])).rows[0].v, may,
        `${role} EXECUTE on uploads_detached`);
    }
    // THE LOCK IS WHY THE DOOR EXISTS: the app cannot name `upload_id` itself, so a handler
    // bug cannot attach a picture that was never checked.
    for (const priv of ['INSERT', 'UPDATE']) {
      assert.equal(
        (await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS v',
          ['mokawlon_app', 'property_images', 'upload_id', priv])).rows[0].v,
        false, `the app can write property_images.upload_id directly (${priv})`);
    }
  });

  test('this door and the listings door are the SAME door, and stay that way', async () => {
    // `property_photos_set` is a near-copy of `listing_photos_set` and was not factored
    // together with it. `mokawlon-a0` normalised both and measured that the only differences
    // are the table names and line wrapping — so it inherits the listings door exactly,
    // including its audit history, which is the good half.
    //
    // The bad half is the one this pins: a fix to one that forgets the other. Rather than
    // merge them — which would mean a generated door, and batch 20 already recorded what a
    // loop-made object costs when it is wrong — the COPY is pinned. Normalise the names away
    // and the two bodies must be identical; the day somebody fixes one, this fails and names
    // the other.
    // The substitutions are EXPLICIT and longest-first. A stem («propert») does not work —
    // `properties` and `property` do not share one cleanly — and getting that wrong makes
    // this test fail on its own normalisation rather than on the doors, which is what it did
    // the first time it ran.
    const NAMES = [
      ['property_images', 'listing_images', 'PARENT_IMAGES'],
      ['property_id', 'listing_id', 'PARENT_ID'],
      ['properties', 'listings', 'PARENT'],
      ['property', 'listing', 'PARENT'],
    ];
    const body = async (name, side) => {
      const { rows: [r] } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [name]);
      assert.ok(r, `${name} is missing, so this comparison would pass over nothing`);
      let src = String(r.prosrc).replace(/--[^\n]*/g, '');   // comments differ on purpose
      for (const row of NAMES) src = src.replaceAll(row[side], row[2]);
      return src.replace(/\s+/g, ' ').trim();                // wrapping is not a difference
    };
    const [mine, theirs] = [await body('property_photos_set', 0), await body('listing_photos_set', 1)];
    // CONTROL: the normalisation actually fired. Two empty strings compare equal, and so do
    // two bodies that were reduced to nothing by a substitution that matched everything.
    assert.ok(mine.includes('PARENT_IMAGES') && mine.length > 400,
      'the normalisation did not do what it claims, so the comparison below means nothing');
    assert.equal(mine, theirs,
      'the two photograph doors have drifted apart: whatever was fixed in one is owed to the other');
  });

  test('EVERY column that references uploads is named by a real clause, not by a comment', async () => {
    // `backend/db/README.md` states the rule — a new column referencing `uploads` joins this
    // guard — and printed a query to check it. `mokawlon-a0` attacked that query and it PASSED
    // ON A COMMENT: with the `property_images` clause deleted and the words left behind in
    // `-- property_images upload_id is handled elsewhere`, the guard had three clauses and the
    // check still reported four members. Reproduced here before fixing it, both arms.
    //
    // So the predicate is not "do these words appear". Comments are stripped, and the pair
    // must appear on a line that JOINS to the upload — `= u.id` — which is what a clause is
    // and what a comment is not. Same correction as batch 21: a rule that matches a spelling
    // is a denylist over spellings.
    //
    // A clause wrapped across two lines would read as MISSING, which is the safe direction:
    // it fails loudly and whoever wrapped it puts it back on one line or widens this.
    const { rows } = await db.query(
      `WITH g AS (SELECT regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g') AS src
                    FROM pg_proc WHERE proname = 'uploads_detached')
       SELECT c.relname, a.attname, EXISTS (
                SELECT 1 FROM regexp_split_to_table((SELECT src FROM g), chr(10)) AS line
                 WHERE line ~ ('\\m' || c.relname || '\\M')
                   AND line ~ ('\\m' || a.attname || '\\M')
                   AND line ~ '=\\s*u\\.id') AS in_the_guard
         FROM pg_constraint k
         JOIN pg_class c ON c.oid = k.conrelid
         JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
        WHERE k.contype = 'f' AND k.confrelid = 'uploads'::regclass
        ORDER BY c.relname`);
    // CONTROL FIRST: the population is not empty. ∀ over nothing is the way this check would
    // pass while saying nothing at all — and it would, the day somebody renames `uploads`.
    assert.ok(rows.length >= 4,
      `only ${rows.length} columns reference uploads; this assertion is passing over an empty set`);
    assert.deepEqual(rows.filter((r) => !r.in_the_guard).map((r) => `${r.relname}.${r.attname}`), [],
      'these reference `uploads` and the sweep does not hold their objects alive — add a '
      + '`NOT EXISTS` clause to uploads_detached, or say in the migration why this column '
      + 'deliberately does not keep its object');
  });
});
