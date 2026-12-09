// منصة مقاولون — 0347: a changed gallery goes back for review, as a changed word does (W-13c). On each board — the
// listing, the property advertisement, the sponsored announcement — an approved row whose photographs change through
// either door goes back to pending with its review cleared, and the moderators are told; a kept address removed, two
// kept addresses swapped, a keep and an upload swapped, a new upload, a new order — each a change; an unchanged save,
// a gallery numbered with gaps among them, moves nothing. The announcement's trades the same, through their door.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { seller: '+966500003470', moderator: '+966500003471' };
const MIGRATED = (n) => `https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fw13c-${n}`;
let db, app, cityId, regionId, trades;
const id = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع', true) RETURNING id", [phone])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id.moderator]);
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
  trades = (await db.query('SELECT id FROM trades ORDER BY id LIMIT 4')).rows.map((r) => r.id);
  assert.equal(trades.length, 4, 'the reference seed has fewer than four trades');
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** As the APP ROLE, signed in as the seller — the connection every door is reached from. */
const asApp = async (sql, params = [], who = id.seller) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows[0];
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const codeOf = async (run) => { try { await run(); return null; } catch (e) { return e.code; } };

/** A finished public upload of the seller's. */
const upload = async () => {
  const n = ++seq;
  return (await db.query(
    `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at, public_url, public_key)
     VALUES ($1, 'public_image', $2, 'image/webp', 64, now(), $3, $4) RETURNING id, public_url`,
    [id.seller, `incoming/${id.seller}/w13c-${process.pid}-${n}.webp`,
      `https://files.mokawlon.com/public/images/w13c-${process.pid}-${n}.webp`, `public/images/w13c-${process.pid}-${n}.webp`])).rows[0];
};

// `told`: the doorbell a changed gallery rings. 0507 tells a return to the queue on its own, under its own title; it was the
// quarter hour's digest («عروض/عقارات/إعلانات جديدة بانتظار المراجعة»).
const BOARD = {
  listing: { put: 'listing_photos_put', set: 'listing_photos_set', child: 'listing_images', fk: 'listing_id', parent: 'listings',
    told: 'عرض أُعيد إرساله للمراجعة' },
  property: { put: 'property_photos_put', set: 'property_photos_set', child: 'property_images', fk: 'property_id', parent: 'properties',
    told: 'عقار أُعيد إرساله للمراجعة' },
  ad: { put: 'ad_photos_put', set: 'ad_photos_set', child: 'sponsored_ad_images', fk: 'ad_id', parent: 'sponsored_ads',
    told: 'إعلان أُعيد إرساله للمراجعة' },
};
const make = {
  listing: () => db.query(
    `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, unit_key, quantity)
     VALUES ($1, $2, 'أسمنت للبيع هنا', 'cement', 'sale', 'sale', 'كيس', 10) RETURNING id`, [id.seller, `w13c-l-${process.pid}-${++seq}`]),
  property: () => db.query(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry)
     VALUES ($1, $2, 'فيلا للبيع في الحي', 'villa', 'sale', 'sale', '7200123', (now() + interval '1 year')::date) RETURNING id`,
    [id.seller, `w13c-p-${process.pid}-${++seq}`]),
  ad: () => db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
     VALUES ($1, $2, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4) RETURNING id`,
    [id.seller, `w13c-a-${process.pid}-${++seq}`, cityId, regionId]),
};

/**
 * A row of `board`, its gallery as given — 'M' a photograph the migration carried over by its address, 'U' an
 * upload — at the ordinals given (gaps allowed), then reviewed as `status` with a note, as a moderator leaves it.
 * Made as the seller on the owner connection, the state the doors and the review door would leave.
 */
const row = async (board, kinds, { status = 'approved', ordinals, fresh = false } = {}) => {
  const b = BOARD[board];
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [id.seller]);
    const parent = (await make[board]()).rows[0].id;
    const photos = [];
    for (const [i, k] of [...kinds].entries()) {
      const u = k === 'U' ? await upload() : null;
      const url = u ? u.public_url : MIGRATED(`${board}-${parent}-${i}`);
      await db.query(`INSERT INTO ${b.child} (${b.fk}, ordinal, url, upload_id) VALUES ($1, $2, $3, $4)`,
        [parent, ordinals ? ordinals[i] : i + 1, url, u?.id ?? null]);
      photos.push(u ? { upload: u.id } : { keep: url });
    }
    await db.query('COMMIT');
    if (!fresh) await review(board, parent, status);
    return { parent, photos };
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** The moderator's decision as the review doors store it: the status, a note, when and by whom. */
const review = (board, parent, status) => db.query(
  `UPDATE ${BOARD[board].parent} SET status = $2::moderation_status, review_note = 'راجعه المشرف',
          reviewed_at = CASE WHEN $2 = 'pending' THEN NULL ELSE now() END,
          reviewed_by = CASE WHEN $2 = 'pending' THEN NULL ELSE $3::uuid END
    WHERE id = $1`, [parent, status, id.moderator]);
const standing = async (board, parent) => (await db.query(
  `SELECT status::text AS status, review_note AS note, reviewed_at IS NOT NULL AS dated, reviewed_by IS NOT NULL AS signed
     FROM ${BOARD[board].parent} WHERE id = $1`, [parent])).rows[0];
const SENT_BACK = { status: 'pending', note: '', dated: false, signed: false };
const kept = (status) => ({ status, note: 'راجعه المشرف', dated: status !== 'pending', signed: status !== 'pending' });
const put = (board, parent, list) => asApp(`SELECT outcome FROM ${BOARD[board].put}($1, $2::jsonb)`, [parent, JSON.stringify(list)]);
const set = (board, parent, ids) => asApp(`SELECT outcome FROM ${BOARD[board].set}($1, $2::uuid[])`, [parent, ids]);
const told = async (board) => Number((await db.query(
  "SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND type = 'system' AND by_system AND title = $2",
  [id.moderator, BOARD[board].told])).rows[0].n);

for (const board of Object.keys(BOARD)) {
  describe(`0347 ${board}: a changed gallery goes back for review`, () => {
    test('a change sends an approved row back, and the moderators are told of it', async () => {
      const { parent, photos: [, m2, u1, u2] } = await row(board, 'MMUU');
      // The fixture was born pending, which rang already (0298), and one notice stands for its quarter hour:
      // that one goes, so a notice after this point is the change's.
      await db.query('DELETE FROM notifications WHERE account_id = $1', [id.moderator]);
      assert.equal(await told(board), 0);
      assert.equal((await put(board, parent, [m2, u1, u2])).outcome, 'set');
      assert.deepEqual(await standing(board, parent), SENT_BACK, 'a kept photograph removed left the row approved');
      assert.equal(await told(board), 1, 'the doorbell did not ring for a changed gallery');
    });

    test('an unchanged save moves nothing — the same kept addresses and uploads, in the same order', async () => {
      const { parent, photos } = await row(board, 'MMUU');
      assert.equal((await put(board, parent, photos)).outcome, 'set');
      assert.deepEqual(await standing(board, parent), kept('approved'));
    });

    test('an unchanged save of a gallery numbered with gaps moves nothing: the order is compared, not the ordinals', async () => {
      const { parent, photos } = await row(board, 'MUM', { ordinals: [1, 3, 4] });
      assert.equal((await put(board, parent, photos)).outcome, 'set');
      assert.deepEqual(await standing(board, parent), kept('approved'));
    });

    for (const [what, order] of [
      ['two kept addresses swapped', ([m1, m2, u1, u2]) => [m2, m1, u1, u2]],
      ['a kept address and an upload swapped', ([m1, m2, u1, u2]) => [u1, m2, m1, u2]],
      ['two uploads swapped', ([m1, m2, u1, u2]) => [m1, m2, u2, u1]],
      ['one kept address in another\'s place', ([m1, m2, u1, u2]) => [m2, u1, u2]],
    ]) {
      test(`${what} is a change`, async () => {
        const { parent, photos } = await row(board, 'MMUU');
        assert.equal((await put(board, parent, order(photos))).outcome, 'set');
        assert.deepEqual(await standing(board, parent), SENT_BACK, what);
      });
    }

    test('a new upload in the put door is a change', async () => {
      const { parent, photos: [m1, m2, u1] } = await row(board, 'MMUU');
      const fresh = await upload();
      assert.equal((await put(board, parent, [m1, m2, u1, { upload: fresh.id }])).outcome, 'set');
      assert.deepEqual(await standing(board, parent), SENT_BACK);
    });

    test('the set door: unchanged moves nothing; a new upload, and a new order, each send it back', async () => {
      const a = await row(board, 'UUU');
      const ids = a.photos.map((p) => p.upload);
      assert.equal((await set(board, a.parent, ids)).outcome, 'set');
      assert.deepEqual(await standing(board, a.parent), kept('approved'), 'an unchanged set moved the row');
      const b = await row(board, 'UUU');
      const fresh = await upload();
      assert.equal((await set(board, b.parent, [...b.photos.slice(0, 2).map((p) => p.upload), fresh.id])).outcome, 'set');
      assert.deepEqual(await standing(board, b.parent), SENT_BACK, 'a new upload left the row approved');
      const c = await row(board, 'UUU');
      const [x, y, z] = c.photos.map((p) => p.upload);
      assert.equal((await set(board, c.parent, [y, x, z])).outcome, 'set');
      assert.deepEqual(await standing(board, c.parent), SENT_BACK, 'a new order left the row approved');
    });

    test('a rejected row whose gallery changes is resubmitted; unchanged, it stays as the moderator left it', async () => {
      const a = await row(board, 'MMUU', { status: 'rejected' });
      assert.equal((await put(board, a.parent, a.photos)).outcome, 'set');
      assert.deepEqual(await standing(board, a.parent), kept('rejected'));
      const [m1, m2, u1, u2] = a.photos;
      assert.equal((await put(board, a.parent, [m2, m1, u1, u2])).outcome, 'set');
      assert.deepEqual(await standing(board, a.parent), SENT_BACK);
    });

    test('a pending row carrying a note has it cleared by a change, as a changed word clears it', async () => {
      const a = await row(board, 'MMUU', { status: 'pending' });
      assert.equal((await put(board, a.parent, a.photos)).outcome, 'set');
      assert.deepEqual(await standing(board, a.parent), kept('pending'), 'an unchanged save cleared the note');
      const [m1, m2, u1, u2] = a.photos;
      assert.equal((await put(board, a.parent, [m1, m2, u2, u1])).outcome, 'set');
      assert.deepEqual(await standing(board, a.parent), SENT_BACK);
    });

    test('a row born pending, with nothing to clear, is not written again: a create\'s gallery moves nothing more', async () => {
      const a = await row(board, 'MMUU', { fresh: true });
      const was = (await db.query(`SELECT updated_at FROM ${BOARD[board].parent} WHERE id = $1`, [a.parent])).rows[0].updated_at;
      const [m1, m2, u1, u2] = a.photos;
      assert.equal((await put(board, a.parent, [m2, m1, u1, u2])).outcome, 'set');
      const now = (await db.query(`SELECT status::text AS status, updated_at FROM ${BOARD[board].parent} WHERE id = $1`, [a.parent])).rows[0];
      assert.equal(now.status, 'pending');
      assert.equal(now.updated_at.getTime(), was.getTime(), 'a row with nothing to move was written again');
    });

    test('a refused save changes nothing: the row stays approved', async () => {
      const a = await row(board, 'MMUU');
      const [m1, m2, u1] = a.photos;
      assert.equal((await put(board, a.parent, [m1, m1, m2, u1])).outcome, 'duplicate_photo');
      assert.deepEqual(await standing(board, a.parent), kept('approved'));
    });
  });
}

describe('0347 the announcement\'s trades: a changed list goes back for review, through their door', () => {
  const withTrades = async (list, status = 'approved') => {
    const { parent } = await row('ad', '');
    for (const [i, t] of list.entries()) {
      await db.query('INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1, $2, $3)', [parent, t, i + 1]);
    }
    await review('ad', parent, status);
    return parent;
  };
  const tradesSet = (parent, list, who) => asApp('SELECT ad_trades_set($1, $2::smallint[]) AS outcome', [parent, list], who);
  const stored = async (parent) => (await db.query(
    'SELECT array_agg(trade_id ORDER BY ordinal) AS t FROM sponsored_ad_trades WHERE ad_id = $1', [parent])).rows[0].t ?? [];

  test('unchanged moves nothing; a new order, one added and one removed each send it back', async () => {
    const [t1, t2, t3] = trades;
    const a = await withTrades([t1, t2]);
    assert.equal((await tradesSet(a, [t1, t2])).outcome, 'set');
    assert.deepEqual(await standing('ad', a), kept('approved'));
    for (const [what, next] of [['a new order', [t2, t1]], ['one added', [t1, t2, t3]], ['one removed', [t1]], ['all removed', []]]) {
      const p = await withTrades([t1, t2]);
      assert.equal((await tradesSet(p, next)).outcome, 'set');
      assert.deepEqual(await stored(p), next, `${what}: the list was not written as sent`);
      assert.deepEqual(await standing('ad', p), SENT_BACK, `${what} left the announcement approved`);
    }
  });

  test('the door refuses by core\'s names, writes nothing when it does, and answers one word for another\'s row', async () => {
    const [t1, t2, t3, t4] = trades;
    const a = await withTrades([t1, t2]);
    for (const [list, word] of [[[t1, t1], 'duplicate_trade'], [[t1, t2, t3, t4], 'too_many_trades'], [[t1, 32000], 'unknown_trade']]) {
      assert.equal((await tradesSet(a, list)).outcome, word, JSON.stringify(list));
      assert.deepEqual(await stored(a), [t1, t2], `${word} wrote the list`);
      assert.deepEqual(await standing('ad', a), kept('approved'), `${word} moved the announcement`);
    }
    assert.equal((await tradesSet(a, [t3], id.moderator)).outcome, 'unknown', 'another account\'s announcement was not one answer');
    assert.deepEqual(await stored(a), [t1, t2]);
    assert.equal(await codeOf(() => tradesSet(a, [t1, null])), '22023', 'a missing trade is not refused as malformed');
    assert.equal(await codeOf(() => asApp('SELECT ad_trades_set($1, $2::smallint[]) AS outcome', [a, [t1]], null)), '42501',
      'a caller with no account was let in');
  });
});
