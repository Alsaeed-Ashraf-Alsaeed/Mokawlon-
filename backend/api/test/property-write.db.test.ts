// منصة مقاولون — G7 and G8 over HTTP, against the database (batch 24).
//
// The advertisement and its three photographs go in one transaction, so a route that answered
// 200 and then failed the deferred photo floor at COMMIT would be an advertisement the owner
// believes in and nobody has. Every test here drives the real routes.
//
// The half that is not the listings tests again is THE LICENCE. Four refusals a person filling
// in the form has to be able to tell apart, and one — نفاذ — that no correction to the form
// can fix. Each is asserted on its own code and its own field, because that is the only thing
// a client can put next to the right box.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
// Imported directly as well as driven through the routes: `core-coverage.test.ts` asks that a
// module running SQL be reached by a test with a real schema behind it.
import { createProperty, type PropertyDraft } from '../../core/src/property-write.ts';
import { withActor } from '../../core/src/actor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const OWNER_PHONE = '+966552170092';
const STRANGER = '+966552170093';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let city = 0;

const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake',
  async delete(key) { objects.delete(key); },
  async move(from, to) { const o = objects.get(from); if (o) { objects.set(to, o); objects.delete(from); } },
  async signPut(key, contentType, bytes) {
    return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 };
  },
  async head(key) { return objects.get(key) ?? null; },
  publicUrl: (key) => `https://files.mokawlon.com/${key}`,
};

async function clean(): Promise<void> {
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'",
    [[OWNER_PHONE, STRANGER]]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[OWNER_PHONE, STRANGER]]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[OWNER_PHONE, STRANGER]]);
  // The نفاذ switch is global. Whatever a test did to it, it goes back off — which is where
  // the schema leaves it, with no row at all.
  await owner!.query("DELETE FROM app_config WHERE key = 'nafath'");
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    // A real city, NOT a region: `cities` holds the thirteen regions too.
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مالك', true) RETURNING id`, [OWNER_PHONE])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: OWNER_PHONE }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: OWNER_PHONE, code: sent.get(OWNER_PHONE) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    await first.close();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { if (owner && pool) await clean(); await pool?.end(); await owner?.end(); });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

/** A picture all the way through U1 and U2, which is the only thing G7 accepts. */
async function uploaded(app: ReturnType<typeof buildServer>): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}
const three = async (app: ReturnType<typeof buildServer>) =>
  [await uploaded(app), await uploaded(app), await uploaded(app)];
const post = (app: ReturnType<typeof buildServer>, payload: object) =>
  app.inject({ method: 'POST', url: '/api/v1/properties', payload, headers: me.headers });

/** A licence expiry relative to RIYADH's today, read from the database rather than built here. */
const expiryIn = async (days: number): Promise<string> => (await owner!.query(
  `SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int, 'YYYY-MM-DD') AS d`,
  [days])).rows[0].d as string;

/** A full, valid draft. Each test spoils exactly the one field it is about. */
async function draft(uploadIds: string[], over: Record<string, unknown> = {}) {
  return {
    title: 'فيلا واسعة في حي النرجس', description: 'أربع غرف ومجلس', propertyType: 'villa',
    offerType: 'sale', advertiserRole: 'owner', cityId: city, area: 400, price: 1800000,
    adLicenseNumber: '7000012345', adLicenseExpiry: await expiryIn(365),
    contactPhone: '+966552170093', uploadIds, ...over,
  };
}
const refusal = (res: { statusCode: number; json(): { error: { code: string; field?: string; reason?: string } } }) =>
  ({ status: res.statusCode, ...res.json().error });

describe('advertising a property (G7)', () => {
  test('it is born pending, with its three photographs, and the licence recorded', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const made = await post(app, await draft(pics, {
      specs: { bedrooms: 4, notAKeyAnybodyDeclared: 'x' },
      lat: 24.77, lng: 46.72,
    }));
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    const { id, slug, status } = made.json();
    assert.equal(status, 'pending');
    assert.match(slug, /-[0-9a-z]{6}$/, 'the address is minted from the title with a random tail');

    const row = (await owner!.query(
      `SELECT status, offer_group, owner_id, specs, price, ad_license_number, advertiser_role,
              location[0] AS lng, location[1] AS lat
         FROM properties WHERE id = $1`, [id])).rows[0];
    assert.equal(row.status, 'pending');
    // The GROUP is derived from the offer, never taken from the client.
    assert.equal(row.offer_group, 'sale');
    assert.equal(row.owner_id, me.id);
    assert.equal(Number(row.price), 1800000);
    assert.equal(row.ad_license_number, '7000012345');
    assert.equal(row.advertiser_role, 'owner');
    // The pin is stored as `point(longitude, latitude)`, which is the order the column's own
    // CHECK is written in — the one place this is easy to get backwards.
    assert.equal(Number(row.lng), 46.72);
    assert.equal(Number(row.lat), 24.77);
    // The specs went through the READ side's own filter, so a key no page would show is not
    // stored at all.
    assert.ok(!('notAKeyAnybodyDeclared' in row.specs), 'an undeclared spec key was stored');

    const photos = (await owner!.query(
      'SELECT ordinal, upload_id FROM property_images WHERE property_id = $1 ORDER BY ordinal', [id])).rows;
    assert.deepEqual(photos.map((p) => p.upload_id), pics, 'the pictures, in the order they were sent');
    await app.close();
  });

  test('the four licence refusals are four different answers', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);

    assert.deepEqual(refusal(await post(app, await draft(pics, { adLicenseNumber: '' }))),
      { status: 422, code: 'licence_required', field: 'adLicenseNumber' });
    assert.deepEqual(refusal(await post(app, await draft(pics, { adLicenseExpiry: null }))),
      { status: 422, code: 'licence_required', field: 'adLicenseNumber' });
    // Yesterday, and today — `<=`, because a licence whose last day is today has no day left
    // to advertise on. Both are computed against RIYADH's date, in SQL.
    assert.deepEqual(refusal(await post(app, await draft(pics, { adLicenseExpiry: await expiryIn(-1) }))),
      { status: 422, code: 'licence_expired', field: 'adLicenseExpiry' });
    assert.deepEqual(refusal(await post(app, await draft(pics, { adLicenseExpiry: await expiryIn(0) }))),
      { status: 422, code: 'licence_expired', field: 'adLicenseExpiry' });
    // A broker advertises somebody else's property, and فال is what lets them.
    assert.deepEqual(refusal(await post(app, await draft(pics, { advertiserRole: 'broker' }))),
      { status: 422, code: 'fal_licence_required', field: 'falLicenseNumber' });
    // CONTROL, adjacent: the same broker WITH a فال number goes through, so the refusals above
    // are the licence rules and not a draft that could never be accepted.
    const ok = await post(app, await draft(pics, { advertiserRole: 'broker', falLicenseNumber: '1100002222' }));
    assert.equal(ok.statusCode, 200, JSON.stringify(ok.json()));
    // And tomorrow is still a live licence.
    const pics2 = await three(app);
    assert.equal((await post(app, await draft(pics2, { adLicenseExpiry: await expiryIn(1) }))).statusCode, 200);
    await app.close();
  });

  test('three photographs, unless nobody is being sold anything', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const two = [await uploaded(app), await uploaded(app)];
    assert.deepEqual(refusal(await post(app, await draft(two))),
      { status: 422, code: 'needs_photos', field: 'uploadIds' });
    assert.deepEqual(refusal(await post(app, await draft([]))),
      { status: 422, code: 'needs_photos', field: 'uploadIds' });
    // `wanted` is somebody LOOKING for a villa: no photographs, and no licence either, because
    // they are not advertising a property.
    const wanted = await post(app, await draft([], {
      offerType: 'wantedBuy', adLicenseNumber: '', adLicenseExpiry: null,
      title: 'مطلوب فيلا في شمال الرياض',
    }));
    assert.equal(wanted.statusCode, 200, JSON.stringify(wanted.json()));
    assert.equal((await owner!.query('SELECT offer_group FROM properties WHERE id = $1',
      [wanted.json().id])).rows[0].offer_group, 'wanted');
    await app.close();
  });

  test('a type and an offer that disagree, and a place that is not one', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    // A plot of land is not let by the night. Before 0245 nothing said so.
    assert.deepEqual(refusal(await post(app, await draft(pics,
      { propertyType: 'residentialLand', offerType: 'dailyRent' }))),
      { status: 409, code: 'conflict', reason: 'offer_not_for_type', field: 'offerType' });
    assert.deepEqual(refusal(await post(app, await draft(pics, { propertyType: 'notAType' }))),
      { status: 409, code: 'conflict', reason: 'unknown_type', field: 'propertyType' });
    assert.deepEqual(refusal(await post(app, await draft(pics, { offerType: 'notAnOffer' }))),
      { status: 409, code: 'conflict', reason: 'unknown_offer', field: 'offerType' });
    // A region is in `cities` and is not a city.
    const region = Number((await owner!.query('SELECT id FROM cities WHERE is_region ORDER BY id LIMIT 1')).rows[0].id);
    assert.deepEqual(refusal(await post(app, await draft(pics, { cityId: region }))),
      { status: 409, code: 'conflict', reason: 'unknown_city', field: 'cityId' });
    await app.close();
  });

  test('نفاذ is about WHO is asking, so it is a 403 — and it leaves nothing behind', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const before = Number((await owner!.query(
      'SELECT count(*) FROM properties WHERE owner_id = $1', [me.id])).rows[0].count);
    await owner!.query(
      `INSERT INTO app_config (key, value) VALUES ('nafath', '{"requiredForPublishers": true}')
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`);
    try {
      assert.deepEqual(refusal(await post(app, await draft(pics))),
        { status: 403, code: 'forbidden', reason: 'nafath_required' });
      // NOTHING WAS WRITTEN. The refusal comes before the insert, and the savepoint is what
      // makes that true even for the refusals that come after one.
      assert.equal(Number((await owner!.query(
        'SELECT count(*) FROM properties WHERE owner_id = $1', [me.id])).rows[0].count), before,
        'a refused advertisement was left half made');
      // The same owner, once the state has identified them.
      await owner!.query('UPDATE accounts SET nafath_verified_at = now() WHERE id = $1', [me.id]);
      assert.equal((await post(app, await draft(pics))).statusCode, 200,
        'a verified advertiser was refused');
    } finally {
      await owner!.query("DELETE FROM app_config WHERE key = 'nafath'");
      await owner!.query('UPDATE accounts SET nafath_verified_at = NULL WHERE id = $1', [me.id]);
    }
    await app.close();
  });

  test('a refused create leaves NO advertisement, even when the row went in first', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const before = Number((await owner!.query(
      'SELECT count(*) FROM properties WHERE owner_id = $1', [me.id])).rows[0].count);
    // A picture that is not the caller's is refused by the photographs door — which runs AFTER
    // the row has been inserted. Without the savepoint this is an advertisement with no
    // photographs, and the deferred floor then raises at COMMIT: a 500 and half a row.
    await owner!.query("DELETE FROM accounts WHERE phone = $1", [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO uploads (account_id, kind, object_key, public_key, content_type, bytes,
                            completed_at, public_url)
       VALUES ($1, 'public_image', 'incoming/x/theirs.webp', 'public/images/theirs.webp',
               'image/webp', 64, now(), 'https://files.mokawlon.com/public/images/theirs.webp')
       RETURNING id`, [them])).rows[0].id;
    assert.deepEqual(refusal(await post(app, await draft([pics[0], pics[1], theirs]))),
      { status: 409, code: 'conflict', reason: 'unknown_photo', field: 'uploadIds' });
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM properties WHERE owner_id = $1', [me.id])).rows[0].count), before,
      'a refused advertisement was left in the table with no photographs');
    await app.close();
  });
});

describe('editing an advertisement (G8)', () => {
  test('an edit sends an approved advertisement back for review, and replaces its pictures', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const { id } = (await post(app, await draft(pics))).json();
    await owner!.query(
      `UPDATE properties SET status = 'approved', reviewed_at = now(), review_note = 'تم'
        WHERE id = $1`, [id]);
    // CONTROL: it really is approved before the edit.
    assert.equal((await owner!.query('SELECT status FROM properties WHERE id = $1', [id])).rows[0].status,
      'approved');

    const next = await three(app);
    const saved = await app.inject({
      method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers,
      payload: await draft(next, { title: 'فيلا واسعة في حي الياسمين', price: 1750000 }),
    });
    assert.equal(saved.statusCode, 200, JSON.stringify(saved.json()));
    // THE NEW STATUS, said out loud, or an owner thinks their advertisement is still showing.
    assert.equal(saved.json().status, 'pending');
    const row = (await owner!.query(
      'SELECT title, price, status, review_note FROM properties WHERE id = $1', [id])).rows[0];
    assert.equal(row.title, 'فيلا واسعة في حي الياسمين');
    assert.equal(Number(row.price), 1750000);
    assert.equal(row.review_note, '', 'the old moderator note survived an edit');
    const photos = (await owner!.query(
      'SELECT upload_id FROM property_images WHERE property_id = $1 ORDER BY ordinal', [id])).rows;
    assert.deepEqual(photos.map((p) => p.upload_id), next);
    // The three that fell out are let go, so the worker takes their objects.
    const gone = (await owner!.query(
      'SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL', [pics])).rows[0];
    assert.equal(Number(gone.count), 3, 'the replaced photographs are stored for ever');
    await app.close();
  });

  test('somebody else\'s advertisement is a 404, and is left alone', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    // Theirs, made through core as them, so it is a real advertisement with real photographs.
    await owner!.query('BEGIN');
    const theirs = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               area, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'فيلا الغريب في حي الورود', 'villa', 'sale', 'sale', 300, '7000099999',
               (now() AT TIME ZONE 'Asia/Riyadh')::date + 200) RETURNING id`,
      [them, `غريب-${Date.now()}`])).rows[0].id;
    for (const i of [1, 2, 3]) {
      await owner!.query(
        'INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [theirs, i, `https://files.mokawlon.com/public/images/theirs-${i}.webp`]);
    }
    await owner!.query('COMMIT');

    const pics = await three(app);
    const res = await app.inject({
      method: 'PUT', url: `/api/v1/properties/${theirs}`, headers: me.headers,
      payload: await draft(pics, { title: 'استوليت على هذا الإعلان' }),
    });
    assert.equal(res.statusCode, 404);
    const row = (await owner!.query('SELECT title, owner_id FROM properties WHERE id = $1', [theirs])).rows[0];
    assert.equal(row.title, 'فيلا الغريب في حي الورود', 'a stranger edited somebody else\'s advertisement');
    assert.equal(row.owner_id, them);
    // And their photographs were not replaced either — the refusal came before the door.
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM property_images WHERE property_id = $1', [theirs])).rows[0].count), 3);
    await app.close();
  });

  test('core is reached directly too, with the real grants behind it', async (t) => {
    if (needDb(t)) return;
    // `core-coverage.test.ts` asks that a module running SQL be reached by a test with a real
    // schema behind it; through HTTP alone it is the ROUTE that is covered.
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    // A LIVE SESSION, not an invented one: `withActor` asks the database whether this session
    // is still signed in (0221), so an actor assembled out of thin air is refused — which is
    // the behaviour, and is why the id is read rather than made up.
    const sessionId = (await owner!.query(
      `SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL
        ORDER BY created_at DESC LIMIT 1`, [me.id])).rows[0].id as string;
    const d = await draft(pics) as PropertyDraft;
    const out = await withActor(pool!, { role: 'user', accountId: me.id, sessionId },
      (tx) => createProperty(tx, d));
    assert.equal(out.outcome, 'created');
    await app.close();
  });
});
