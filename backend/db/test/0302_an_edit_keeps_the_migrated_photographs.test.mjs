// منصة مقاولون — 0302: an edit keeps the photographs the migration carried over (H4i). One ordered
// list of uploads and kept addresses; a keep only for THIS row's address-only photographs; an
// uploaded photograph's address refused by its own name with its upload untouched; duplicates
// refused; the uploads that go let go by NOT EXISTS; the three board doors one body; the project's
// kinds kept apart; and the upload rules proved the same in the create door and the edit door.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { seller: '+966500000311', stranger: '+966550003546' };
const MIGRATED = (n) => `https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fmigrated-${n}`;
let db, app, cityId, regionId;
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
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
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

/** As the owner connection, acting for `who` — how a fixture row is made in the state a door would leave. */
const as = async (who, fn) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const out = await fn(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** As the APP ROLE acting for `who` — the connection a door is reached from. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows[0];
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => {
  try { await run(); return null; } catch (e) { return e.code; }
};

/** A finished public upload of `who`'s, or one broken in the named way — the differential's rows. */
const upload = async (who, how = 'ok') => {
  const n = ++seq;
  const done = how !== 'unfinished';
  const kind = how === 'wrong_kind' ? 'stage_evidence' : 'public_image';
  const pub = done && kind === 'public_image';
  return (await db.query(
    `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at, public_url, public_key, detached_at)
     VALUES ($1, $2::upload_kind, $3, 'image/webp', 64, CASE WHEN $4 THEN now() END,
             CASE WHEN $5 THEN $6 END, CASE WHEN $5 THEN $7 END, CASE WHEN $8 THEN now() END) RETURNING id`,
    [who, kind, `incoming/${who}/k-${n}.webp`, done, pub, `https://files.mokawlon.com/public/images/u-${n}.webp`,
      `public/images/u-${n}.webp`, how === 'let_go'])).rows[0].id;
};
const publicUrl = async (u) => (await db.query('SELECT public_url FROM uploads WHERE id = $1', [u])).rows[0].public_url;

// The three boards and the project, each with a gallery of [one migrated address, one upload].
const BOARD = {
  listing: { door: 'listing_photos_put', set: 'listing_photos_set', child: 'listing_images', fk: 'listing_id', ceiling: 10 },
  property: { door: 'property_photos_put', set: 'property_photos_set', child: 'property_images', fk: 'property_id', ceiling: 10 },
  ad: { door: 'ad_photos_put', set: 'ad_photos_set', child: 'sponsored_ad_images', fk: 'ad_id', ceiling: 4 },
};
const make = {
  listing: (who) => db.query(
    `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, unit_key, quantity)
     VALUES ($1, $2, 'أسمنت للبيع هنا', 'cement', 'sale', 'sale', 'كيس', 10) RETURNING id`, [who, `keep-l-${process.pid}-${++seq}`]),
  property: (who) => db.query(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry)
     VALUES ($1, $2, 'فيلا للبيع في الحي', 'villa', 'sale', 'sale', '7200123', (now() + interval '1 year')::date) RETURNING id`,
    [who, `keep-p-${process.pid}-${++seq}`]),
  ad: (who) => db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
     VALUES ($1, $2, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4) RETURNING id`,
    [who, `keep-a-${process.pid}-${++seq}`, cityId, regionId]),
};
/** A row of `board` owned by `who`, its gallery [migrated address(es)…, upload(s)…] in that order. */
const row = async (board, who, { migrated = 1, uploads = 1, extraMigrated = [] } = {}) => as(who, async () => {
  const b = BOARD[board];
  const parent = (await make[board](who)).rows[0].id;
  let ordinal = 0;
  const addresses = [];
  for (let i = 0; i < migrated; i++) {
    const url = MIGRATED(`${board}-${parent}-${i}`);
    addresses.push(url);
    await db.query(`INSERT INTO ${b.child} (${b.fk}, ordinal, url, upload_id) VALUES ($1, $2, $3, NULL)`, [parent, ++ordinal, url]);
  }
  for (const url of extraMigrated) {
    await db.query(`INSERT INTO ${b.child} (${b.fk}, ordinal, url, upload_id) VALUES ($1, $2, $3, NULL)`, [parent, ++ordinal, url]);
  }
  const ups = [];
  for (let i = 0; i < uploads; i++) {
    const u = await upload(who);
    ups.push(u);
    await db.query(`INSERT INTO ${b.child} (${b.fk}, ordinal, url, upload_id) VALUES ($1, $2, $3, $4)`, [parent, ++ordinal, await publicUrl(u), u]);
  }
  // A property's floor is three photographs, deferred to commit.
  if (board === 'property') {
    while (ordinal < 3) await db.query(`INSERT INTO ${b.child} (${b.fk}, ordinal, url, upload_id) VALUES ($1, $2, $3, NULL)`, [parent, ++ordinal, MIGRATED(`pad-${parent}-${ordinal}`)]);
  }
  return { parent, addresses, ups };
});
const put = (board, who, parent, list) => asApp(who, `SELECT outcome, photos FROM ${BOARD[board].door}($1, $2::jsonb)`, [parent, JSON.stringify(list)]);
const gallery = async (board, parent) => (await db.query(
  `SELECT ordinal, url, upload_id FROM ${BOARD[board].child} WHERE ${BOARD[board].fk} = $1 ORDER BY ordinal`, [parent])).rows;
const heldBy = async (u) => (await db.query('SELECT held_by, detached_at FROM uploads WHERE id = $1', [u])).rows[0];

describe('0302 a kept address is one this row holds with no upload behind it', () => {
  for (const board of Object.keys(BOARD)) {
    test(`${board}: a migrated address kept beside a new upload, IN THE LIST'S ORDER — the cover is whatever comes first`, async () => {
      const r = await row(board, id.seller, { uploads: 0 });
      const fresh = await upload(id.seller);
      const before = await gallery(board, r.parent);
      const out = await put(board, id.seller, r.parent, [{ upload: fresh }, { keep: r.addresses[0] }, ...before.slice(1).map((g) => ({ keep: g.url }))]);
      assert.equal(out.outcome, 'set');
      const after = await gallery(board, r.parent);
      assert.deepEqual([after[0].upload_id, after[0].url], [fresh, await publicUrl(fresh)], 'the new upload is not the cover');
      assert.deepEqual([after[1].upload_id, after[1].url], [null, r.addresses[0]], 'the migrated address did not survive, or gained an upload');
    });
  }

  test('another row\'s migrated address is refused — the caller\'s OTHER listing\'s and a stranger\'s alike — and nothing moves', async () => {
    const mine = await row('listing', id.seller);
    const myOther = await row('listing', id.seller);
    const theirs = await row('listing', id.stranger);
    for (const [label, url] of [['my other listing', myOther.addresses[0]], ['a stranger', theirs.addresses[0]]]) {
      const before = await gallery('listing', mine.parent);
      assert.equal((await put('listing', id.seller, mine.parent, [{ keep: url }])).outcome, 'photo_gone', label);
      assert.deepEqual(await gallery('listing', mine.parent), before, `${label}: a refused keep changed the gallery`);
    }
  });

  test('AN UPLOADED PHOTOGRAPH SENT AS AN ADDRESS is refused by its own name, and its upload stays attached with held_by unchanged (rev, H4i note 1)', async () => {
    for (const board of Object.keys(BOARD)) {
      const r = await row(board, id.seller);
      const u = r.ups[0];
      const held = await heldBy(u);
      assert.ok(held.held_by >= 1, `${board}: the fixture's upload is not held, so this measures nothing`);
      const out = await put(board, id.seller, r.parent, [{ keep: r.addresses[0] }, { keep: await publicUrl(u) }]);
      assert.equal(out.outcome, 'photo_has_upload', board);
      assert.deepEqual(await heldBy(u), held, `${board}: the upload's hold or detachment moved on a refused keep`);
      assert.ok((await gallery(board, r.parent)).some((g) => g.upload_id === u), `${board}: the uploaded photograph lost its upload`);
    }
  });

  test('the same photograph twice is refused: a kept address twice, and one upload twice however it is spelt', async () => {
    const r = await row('listing', id.seller);
    assert.equal((await put('listing', id.seller, r.parent, [{ keep: r.addresses[0] }, { keep: r.addresses[0] }])).outcome, 'duplicate_photo');
    const u = r.ups[0];
    assert.equal((await put('listing', id.seller, r.parent, [{ upload: u }, { upload: u.toUpperCase() }])).outcome, 'duplicate_photo',
      'an upload spelt in capitals passed as a second photograph');
  });

  test('THE LET-GO IS NOT EXISTS: an edit that keeps a migrated photograph and drops an uploaded one lets the dropped upload go in the same call (rev, H4i e)', async () => {
    for (const board of Object.keys(BOARD)) {
      // A property keeps its floor of three after the drop: two migrated photographs and one upload.
      const r = await row(board, id.seller, { uploads: 2, migrated: board === 'property' ? 2 : 1 });
      const [kept, dropped] = r.ups;
      const rest = (await gallery(board, r.parent)).filter((g) => g.upload_id === null && g.url !== r.addresses[0]).map((g) => ({ keep: g.url }));
      const out = await put(board, id.seller, r.parent, [{ keep: r.addresses[0] }, { upload: kept }, ...rest]);
      assert.equal(out.outcome, 'set', board);
      assert.ok((await heldBy(dropped)).detached_at, `${board}: the dropped upload was not let go — the NOT IN NULL trap`);
      assert.equal((await heldBy(kept)).detached_at, null, `${board}: the kept upload was let go`);
    }
  });

  test('the ceiling counts kept and new together; a malformed entry is refused outright; not yours is one answer', async () => {
    const l = await row('listing', id.seller, { migrated: 1, uploads: 0 });
    const tooMany = [{ keep: l.addresses[0] }];
    for (let i = 0; i < 10; i++) tooMany.push({ upload: await upload(id.seller) });
    assert.equal((await put('listing', id.seller, l.parent, tooMany)).outcome, 'too_many_photos');
    const a = await row('ad', id.seller, { migrated: 1, uploads: 0 });
    const five = [{ keep: a.addresses[0] }];
    for (let i = 0; i < 4; i++) five.push({ upload: await upload(id.seller) });
    assert.equal((await put('ad', id.seller, a.parent, five)).outcome, 'too_many_photos', 'the announcement ceiling is four');
    for (const bad of [[{}], [{ upload: 'not-a-uuid' }], [{ upload: l.addresses[0], keep: l.addresses[0] }], [{ keep: '' }], ['x']]) {
      assert.equal(await refusalOf(() => put('listing', id.seller, l.parent, bad)), '22023', JSON.stringify(bad));
    }
    assert.equal((await put('listing', id.stranger, l.parent, [{ keep: l.addresses[0] }])).outcome, 'unknown');
  });
});

describe('0302 the project door keeps each gallery to its kind', () => {
  const project = (who) => as(who, async () => {
    const p = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, city_id)
       VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'pending', $3) RETURNING id`,
      [who, `keep-r-${process.pid}-${++seq}`, cityId])).rows[0].id;
    const site = MIGRATED(`site-${p}`), insp = MIGRATED(`insp-${p}`);
    await db.query("INSERT INTO request_photos (request_id, kind, ordinal, url, upload_id) VALUES ($1, 'site', 1, $2, NULL), ($1, 'inspiration', 1, $3, NULL)", [p, site, insp]);
    const u = await upload(who);
    await db.query("INSERT INTO request_photos (request_id, kind, ordinal, url, upload_id) VALUES ($1, 'site', 2, $2, $3)", [p, await publicUrl(u), u]);
    return { p, site, insp, u };
  });
  const putR = (who, p, site, insp) => asApp(who, 'SELECT outcome, photos FROM request_photos_put($1, $2::jsonb, $3::jsonb)', [p, JSON.stringify(site), JSON.stringify(insp)]);

  test('each kept address in its own gallery is kept; one moved to the other gallery is refused; one in both is a duplicate; an uploaded one sent as an address is refused by name', async () => {
    const r = await project(id.seller);
    assert.equal((await putR(id.seller, r.p, [{ keep: r.insp }], [])).outcome, 'photo_gone', 'an inspiration photograph moved into the site gallery');
    assert.equal((await putR(id.seller, r.p, [{ keep: r.site }], [{ keep: r.site }])).outcome, 'duplicate_photo');
    assert.equal((await putR(id.seller, r.p, [{ keep: await publicUrl(r.u) }], [])).outcome, 'photo_has_upload');
    assert.equal((await putR(id.seller, r.p, [{ keep: r.site }, { upload: r.u }], [{ keep: r.insp }])).outcome, 'set');
    const rows = (await db.query('SELECT kind::text, ordinal, url, upload_id FROM request_photos WHERE request_id = $1 ORDER BY kind, ordinal', [r.p])).rows;
    assert.deepEqual(rows.map((x) => [x.kind, x.ordinal, x.url === r.site || x.url === r.insp ? 'kept' : 'upload', x.upload_id]),
      [['inspiration', 1, 'kept', null], ['site', 1, 'kept', null], ['site', 2, 'upload', r.u]]);
  });
});

describe('0302 the doors themselves', () => {
  test('the upload rules are ONE rule in two doors: every bad upload is refused alike by the create door and the edit door (rev, H4i note 2)', async () => {
    const rows = [];
    for (const board of Object.keys(BOARD)) {
      const r = await row(board, id.seller);
      for (const how of ['unknown', 'unfinished', 'let_go', 'another_account', 'wrong_kind']) {
        const u = how === 'unknown' ? '01890a5d-ac96-774b-bcce-b30209a00999'
          : await upload(how === 'another_account' ? id.stranger : id.seller, how === 'another_account' ? 'ok' : how);
        const viaSet = (await asApp(id.seller, `SELECT outcome FROM ${BOARD[board].set}($1, $2::uuid[])`, [r.parent, [u]])).outcome;
        const viaPut = (await put(board, id.seller, r.parent, [{ upload: u }])).outcome;
        rows.push([board, how, viaSet, viaPut]);
      }
    }
    const disagree = rows.filter(([, , s, p]) => s !== p || s !== 'unknown_photo');
    assert.deepEqual(disagree, [], 'the create door and the edit door disagree about a bad upload');
    assert.equal(rows.length, 15, 'the differential ran over fewer rows than it names');
  });

  test('the three board doors are ONE body — but for the photo ceiling and the ownership column', async () => {
    const NAMES = [
      ['listing_photos_put', 'listing_images', 'p_listing_id', 'listing_id', 'listings', 'listing'],
      ['property_photos_put', 'property_images', 'p_property_id', 'property_id', 'properties', 'property'],
      ['ad_photos_put', 'sponsored_ad_images', 'p_ad_id', 'ad_id', 'sponsored_ads', 'ad'],
    ];
    const TOKENS = ['FN', 'CHILD', 'P_ID', 'PARENT_ID', 'PARENT', 'PARENT'];
    const normalise = (src, row) => {
      let s = src.replace(/--[^\n]*/g, '');
      for (const [i, name] of row.entries()) s = s.replace(new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`, 'g'), TOKENS[i]);
      return s.replace(/\s+/g, ' ').replaceAll(';', ';\n').split('\n').map((l) => l.trim()).filter(Boolean);
    };
    const bodies = [];
    for (const row of NAMES) {
      const { rows: [r] } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [row[0]]);
      assert.ok(r, `${row[0]} is missing`);
      const b = normalise(String(r.prosrc), row);
      const t = b.join(' ');
      assert.ok(t.includes('PARENT') && t.includes('CHILD') && t.includes('p_photos') && t.includes('uploads') && !t.includes('uploPARENT'),
        `${row[0]}: the normalisation did not fire, or mangled a token`);
      bodies.push(b);
    }
    const diff = (a, b) => a.filter((l, i) => b[i] !== l).concat(b.filter((l, i) => a[i] !== l));
    assert.deepEqual(diff(bodies[0], bodies[1]), [], 'the listings and properties edit doors have drifted apart');
    const adDiff = diff(bodies[1], bodies[2]);
    for (const line of adDiff) assert.match(line, /IF want > (10|4) THEN|(owner_id|publisher_id) = me/, `a divergence nobody permitted: ${line}`);
    assert.equal(adDiff.length, 4, adDiff.join('\n'));
    assert.match(bodies[0].join(' '), /owner_id = me/); assert.match(bodies[2].join(' '), /publisher_id = me/);
  });

  test('each door is a definer with its path pinned, and the app\'s alone', async () => {
    for (const sig of ['listing_photos_put(uuid,jsonb)', 'property_photos_put(uuid,jsonb)', 'ad_photos_put(uuid,jsonb)', 'request_photos_put(uuid,jsonb,jsonb)']) {
      const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app,
        has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro`, [sig])).rows[0];
      assert.deepEqual(g, { app: true, worker: false, ro: false }, sig);
      const { rows: [{ prosecdef, config }] } = await db.query('SELECT prosecdef, proconfig::text AS config FROM pg_proc WHERE oid = $1::regprocedure', [sig]);
      assert.deepEqual([prosecdef, config], [true, '{search_path=public}'], sig);
    }
  });
});
