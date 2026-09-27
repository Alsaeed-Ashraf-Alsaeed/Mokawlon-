// منصة مقاولون — 0251: the pictures on a sponsored announcement, and the family they belong to.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { letGoWhileHeld } from './held-upload.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PUBLISHER = '+966552170098';
const STRANGER = '+966552180001';

let db, app, worker, me, other;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[PUBLISHER, STRANGER]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`,
    [phone, name])).rows[0].id;
  me = await mk(PUBLISHER, 'ناشر'); other = await mk(STRANGER, 'غريب');
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, other]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[PUBLISHER, STRANGER]]);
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
const picture = async (who) => {
  const s = (await asApp(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', 'https://files.mokawlon.com/' + row.public_key])).rows[0];
  assert.equal(done.outcome, 'done', 'the fixture never finished, so this would measure nothing');
  return { id: s.id, url: done.url };
};

let n = 0;
/** An announcement. NO photo floor on this table, so it needs no pictures to exist. */
async function ad(publisher) {
  const tag = `${++n}-${Date.now()}`;
  return (await db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, contact_phone)
     VALUES ($1, $2, 'مؤسسة الإنشاءات الحديثة', 'خدمات مقاولات عامة', 'offering', $3)
     RETURNING id`, [publisher, `اعلان-${tag}`, PUBLISHER])).rows[0].id;
}
const setPhotos = (who, id, ids) => asApp(who,
  'SELECT outcome, photos FROM ad_photos_set($1, $2::uuid[])', [id, ids]).then((r) => r.rows[0]);
const imagesOf = async (id) => (await db.query(
  'SELECT ordinal, url, upload_id FROM sponsored_ad_images WHERE ad_id = $1 ORDER BY ordinal',
  [id])).rows;
const detachedAt = async (id) => (await db.query(
  'SELECT detached_at FROM uploads WHERE id = $1', [id])).rows[0]?.detached_at ?? null;

describe('0251 the pictures on a sponsored announcement', () => {
  test('they come from the caller\'s own uploads, in the order they were sent', async () => {
    const id = await ad(me);
    const pics = [await picture(me), await picture(me), await picture(me)];
    const wanted = [pics[2], pics[0], pics[1]];
    assert.deepEqual(await setPhotos(me, id, wanted.map((p) => p.id)), { outcome: 'set', photos: 3 });
    const rows = await imagesOf(id);
    assert.deepEqual(rows.map((r) => r.ordinal), [1, 2, 3]);
    assert.deepEqual(rows.map((r) => r.upload_id), wanted.map((p) => p.id));
    // The URL is the STORE's, taken from the upload row — never anything a caller said.
    assert.deepEqual(rows.map((r) => r.url), wanted.map((p) => p.url));
  });

  test('FOUR is this table\'s ceiling, where the other two doors allow ten', async () => {
    // `ordinal BETWEEN 1 AND 4` (0100). This is the one line that differs from the listings
    // and properties doors, and the family pin below is what stops it drifting silently.
    const id = await ad(me);
    const four = [];
    for (let i = 0; i < 4; i++) four.push((await picture(me)).id);
    assert.deepEqual(await setPhotos(me, id, four), { outcome: 'set', photos: 4 });
    const five = [...four, (await picture(me)).id];
    assert.deepEqual(await setPhotos(me, id, five), { outcome: 'too_many_photos', photos: 0 });
    assert.equal((await imagesOf(id)).length, 4, 'a refused save changed the announcement');
  });

  test('none at all is allowed: this table has no photo floor', async () => {
    // `sponsored_ads` carries no photo-floor constraint trigger — unlike `listings` (one
    // unless `wanted`) and `properties` (three). Asserted rather than assumed, by asking the
    // catalogue, because "there is no floor" is the kind of claim that rots.
    assert.equal(Number((await db.query(
      `SELECT count(*) FROM pg_trigger WHERE tgrelid = 'sponsored_ads'::regclass
         AND NOT tgisinternal AND tgname ~ 'photo'`)).rows[0].count), 0,
      'a photo floor appeared on sponsored_ads; this door and its callers need to know');
    const id = await ad(me);
    assert.deepEqual(await setPhotos(me, id, []), { outcome: 'set', photos: 0 });
    assert.equal((await imagesOf(id)).length, 0);
  });

  test('somebody else\'s announcement, and somebody else\'s picture', async () => {
    const mine = await ad(me);
    const theirs = await ad(other);
    const ofMine = [await picture(me), await picture(me)];
    assert.equal((await setPhotos(me, theirs, ofMine.map((p) => p.id))).outcome, 'unknown');
    assert.equal((await setPhotos(me, '01890a5d-ac96-774b-bcce-b30209a00999', [])).outcome, 'unknown');
    const notMine = await picture(other);
    await setPhotos(me, mine, ofMine.map((p) => p.id));
    assert.equal((await setPhotos(me, mine, [ofMine[0].id, notMine.id])).outcome, 'unknown_photo');
    // NOTHING WAS WRITTEN: the check runs before the first delete.
    assert.equal((await imagesOf(mine)).length, 2);
    assert.equal(await detachedAt(ofMine[1].id), null);
  });

  test('the sweep holds an object a live announcement points at, and takes it once it lets go', async () => {
    const id = await ad(me);
    const pic = await picture(me);
    await setPhotos(me, id, [pic.id]);
    // Built past 0304's invariant (`letGoWhileHeld`): the guard is the defence behind the counter.
    await letGoWhileHeld(db, pic.id);
    const sweep = async () => (await worker.query('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id);
    assert.ok(!(await sweep()).includes(pic.id),
      'the sweep would delete an object a published announcement still shows');
    // CONTROL: the row is the only thing holding it.
    await db.query('UPDATE sponsored_ad_images SET upload_id = NULL WHERE upload_id = $1', [pic.id]);
    assert.ok((await sweep()).includes(pic.id), 'an unreferenced photograph is paid for for ever');
  });

  test('the door is the app\'s alone, and the app cannot write upload_id itself', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v',
          [role, 'ad_photos_set(uuid,uuid[])', 'EXECUTE'])).rows[0].v, may,
        `${role} EXECUTE on ad_photos_set`);
    }
    for (const priv of ['INSERT', 'UPDATE']) {
      assert.equal(
        (await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS v',
          ['mokawlon_app', 'sponsored_ad_images', 'upload_id', priv])).rows[0].v,
        false, `the app can write sponsored_ad_images.upload_id directly (${priv})`);
    }
  });
});

describe('0251 the photograph doors are ONE door in three places', () => {
  // THIS REPLACES THE TWO-WAY PIN that lived in `0246_property_photos.test.mjs`. A three-way
  // pin subsumes it, and two pins over the same family are two normalisers that can disagree.
  //
  // `mokawlon-a0` set the question at the close of batch 25: not "are three copies too many"
  // but what would a shared body be parameterised over, and is that list shorter than the
  // bodies? Measured below. The answer is that the bodies are nearly identical AND factoring
  // still loses, because PL/pgSQL cannot take a table name as a parameter — the only route is
  // `EXECUTE format('%I')`, which is dynamic SQL inside a SECURITY DEFINER function. 0251's
  // header carries that measurement.
  // THE OWNERSHIP COLUMN IS DELIBERATELY NOT MAPPED. It was — `owner_id`/`publisher_id` folded
  // into the name list like any other — and `mokawlon-a0` pointed out the consequence: a
  // normaliser that maps the ownership column CANNOT SEE the line that decides whose rows you
  // may touch. That is the single most security-relevant statement in the function, and the
  // one an unfaithful copy would get wrong. Left unmapped, it shows as a difference every
  // time and a reader sees the predicate itself in the diff.
  const NAMES = [
    ['listing_photos_set', 'listing_images', 'p_listing_id', 'listing_id', 'listings', 'listing'],
    ['property_photos_set', 'property_images', 'p_property_id', 'property_id', 'properties', 'property'],
    ['ad_photos_set', 'sponsored_ad_images', 'p_ad_id', 'ad_id', 'sponsored_ads', 'ad'],
  ];
  const TOKENS = ['FN', 'CHILD', 'P_ID', 'PARENT_ID', 'PARENT', 'PARENT'];
  /** The ownership predicate each door must carry, read rather than normalised away. */
  const OWNER_LINE = [/owner_id = me/, /owner_id = me/, /publisher_id = me/];

  /**
   * WORD-BOUNDARY substitution, longest first.
   *
   * The bare `String.replaceAll` version of this turned `p_upload_ids` into
   * `p_uploPARENT_IDs`, because "ad" sits inside "upload" — and reported FOURTEEN differing
   * lines that were all the instrument. That is the third time in three batches that a
   * normaliser has failed where the subject was fine, so it carries two controls below.
   */
  const normalise = (src, row) => {
    let s = src.replace(/--[^\n]*/g, '');
    for (const [i, name] of row.entries()) {
      s = s.replace(new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`, 'g'), TOKENS[i]);
    }
    // The article is grammar, not logic: "a PARENT id" against "an PARENT id".
    return s.replace(/\s+/g, ' ').replaceAll("'an PARENT id", "'a PARENT id")
      .replaceAll(';', ';\n').split('\n').map((l) => l.trim()).filter(Boolean);
  };

  test('all three bodies are the same body, but for ONE literal', async () => {
    const bodies = [];
    for (const row of NAMES) {
      const { rows: [r] } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [row[0]]);
      assert.ok(r, `${row[0]} is missing, so this comparison would pass over nothing`);
      bodies.push(normalise(String(r.prosrc), row));
    }
    // CONTROL 1 — the substitution FIRED.
    // CONTROL 2 — and did not MANGLE. `uploads` and `p_upload_ids` must survive intact; the
    // broken version ate them, and two strings damaged the same way still compare equal.
    for (const [i, b] of bodies.entries()) {
      const t = b.join(' ');
      assert.ok(t.includes('PARENT') && t.includes('CHILD'),
        `${NAMES[i][0]}: the normalisation did not fire`);
      // AND IT LEFT THE OWNERSHIP COLUMN ALONE — the amendment's whole point. If a future
      // edit folds it back into the map this reds, rather than the divergence quietly
      // disappearing from the diff.
      assert.ok(!t.includes('OWNER'),
        `${NAMES[i][0]}: the ownership column was normalised away, so the diff can no longer `
        + 'show the line that decides whose rows a caller may touch');
      assert.ok(t.includes('p_upload_ids') && t.includes('uploads') && !t.includes('uploPARENT'),
        `${NAMES[i][0]}: the normalisation MANGLED a token, so any agreement below is worthless`);
      assert.ok(t.length > 800, `${NAMES[i][0]}: normalised to ${t.length} characters`);
    }

    // THE MEASUREMENT. `listings` and `properties` are identical; the ad door differs by the
    // photo ceiling and nothing else. The function's own name is normalised to FN, so it is
    // not counted — no factoring would remove it anyway.
    const diff = (a, b) => a.filter((l, i) => b[i] !== l).concat(b.filter((l, i) => a[i] !== l));
    assert.equal(bodies[0].length, bodies[1].length);
    assert.deepEqual(diff(bodies[0], bodies[1]), [],
      'the listings and properties photograph doors have drifted apart');
    const adDiff = diff(bodies[1], bodies[2]);
    // TWO permitted divergences now, not one: the photo ceiling, and the OWNERSHIP COLUMN,
    // which is unmapped on purpose so it appears here instead of being absorbed.
    assert.equal(adDiff.length, 4, `the ad door diverges on ${adDiff.length / 2} lines, not 2:\n`
      + adDiff.join('\n'));
    for (const line of adDiff) {
      assert.match(line, /IF want > (10|4) THEN|(owner_id|publisher_id) = me/,
        `the ad door's permitted divergences are the photo ceiling and the owner column, not: ${line}`);
    }
    // AND EACH DOOR CARRIES ITS OWN OWNERSHIP PREDICATE, read directly. The diff above proves
    // the three differ there; this proves each differs CORRECTLY, which a diff cannot.
    for (const [i, re] of OWNER_LINE.entries()) {
      assert.ok(bodies[i].some((l) => re.test(l)),
        `${NAMES[i][0]} does not scope its lock by ${re.source}`);
    }
  });
});
