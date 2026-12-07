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
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { adCheck, falCheck, freshLicence, refusedAdCheck } from './rega-checks.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
// Imported directly as well as driven through the routes: `core-coverage.test.ts` asks that a
// module running SQL be reached by a test with a real schema behind it.
import { MAX_PENDING_PROPERTIES, PROPERTY_PENDING_CAP_SQL, createProperty, type PropertyDraft } from '../../core/src/property-write.ts';
import { withActor } from '../../core/src/actor.ts';
import { declaredSpecs, loadSpecCatalogue } from '../../core/src/property-detail.ts';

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
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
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
    // An ordinary city. A region's own entry is a city too (0334), but a board asked for its name reads the
    // whole region; regionEntryWithADistrict() below takes one on purpose.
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
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
// The create's cap of five waiting adverts (0388): each test here posts as the one owner, so what earlier tests left
// waiting is withdrawn before the next, as its owner would withdraw it — each test starts with none waiting. The cap's
// own test below makes its five itself.
beforeEach(async () => {
  if (owner && me) {
    await owner.query("UPDATE properties SET deleted_at = now() WHERE owner_id = $1 AND status = 'pending' AND deleted_at IS NULL", [me.id]);
  }
});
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

/**
 * A full, valid draft. Each test spoils exactly the one field it is about. Since 0484 a valid draft carries its own
 * licence number, checked at REGA for its type and city (`adLicenceCheckId`), unless the test names the licence itself.
 */
async function draft(uploadIds: string[], over: Record<string, unknown> = {}) {
  const d: Record<string, unknown> = {
    title: 'فيلا واسعة في حي النرجس', description: 'أربع غرف ومجلس', propertyType: 'villa',
    offerType: 'sale', advertiserRole: 'owner', cityId: city, area: 400, price: 1800000,
    adLicenseExpiry: await expiryIn(365), contactPhone: '+966552170093', uploadIds, ...over,
  };
  if (!('adLicenseNumber' in over) && !('adLicenceCheckId' in over) && !String(d.offerType).startsWith('wanted')) {
    Object.assign(d, await adCheck(owner!, me.id, {
      propertyType: String(d.propertyType), cityId: (d.cityId as number | null | undefined) ?? null }));
  }
  return d;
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
    assert.match(row.ad_license_number, /^73\d{8}$/, 'the checked licence number (rega-checks.ts) was not recorded');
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

  test('the licence refusals are answers, each against its own field (0484: checked at REGA, FAL once per account)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const field = (code: string, f: string) => ({ status: 422, code, field: f });

    assert.deepEqual(refusal(await post(app, await draft(pics, { adLicenseNumber: '' }))),
      field('licence_required', 'adLicenseNumber'));
    // A number with no «تحقق الآن» behind it, a check of another number, one REGA refused, one over a day old, and one
    // made for another property type: each is `licence_unchecked`, against the number's box (A1–A4).
    const n = freshLicence();
    assert.deepEqual(refusal(await post(app, await draft(pics, { adLicenseNumber: n }))),
      field('licence_unchecked', 'adLicenseNumber'), 'no check');
    const other = await adCheck(owner!, me.id, { cityId: city });
    assert.deepEqual(refusal(await post(app, await draft(pics, { adLicenseNumber: n, adLicenceCheckId: other.adLicenceCheckId }))),
      field('licence_unchecked', 'adLicenseNumber'), 'another number\'s check');
    assert.deepEqual(refusal(await post(app, await draft(pics, { adLicenseNumber: n, adLicenceCheckId: await refusedAdCheck(owner!, me.id, 'expired', n) }))),
      field('licence_unchecked', 'adLicenseNumber'), 'REGA said expired');
    const old = await adCheck(owner!, me.id, { number: n, cityId: city });
    await owner!.query("UPDATE rega_checks SET checked_at = now() - interval '25 hours' WHERE id = $1", [old.adLicenceCheckId]);
    assert.deepEqual(refusal(await post(app, await draft(pics, old))), field('licence_unchecked', 'adLicenseNumber'), 'a day old');
    const flat = await adCheck(owner!, me.id, { number: n, cityId: city, propertyType: 'apartment' });
    assert.deepEqual(refusal(await post(app, await draft(pics, flat))), field('licence_unchecked', 'adLicenseNumber'), 'another type');
    // «مفوّض» is not offered on a new advertisement (S6).
    assert.deepEqual(refusal(await post(app, await draft(pics, { advertiserRole: 'agent', falLicenseNumber: '1100002222' }))),
      field('role_not_offered', 'advertiserRole'));
    // A broker advertises somebody else's property, and FAL — the account's, checked once — is what lets them. A number
    // typed into the draft is not a FAL.
    assert.deepEqual(refusal(await post(app, await draft(pics, { advertiserRole: 'broker', falLicenseNumber: '1100002222' }))),
      field('fal_licence_required', 'falLicenseNumber'));
    // CONTROL, adjacent: the same broker once the account's FAL is checked goes through, and the advertisement carries
    // the account's number, not the one typed.
    await falCheck(owner!, me.id, 365, '1100003333');
    const ok = await post(app, await draft(pics, { advertiserRole: 'broker', falLicenseNumber: '9999999999' }));
    assert.equal(ok.statusCode, 200, JSON.stringify(ok.json()));
    assert.equal((await owner!.query('SELECT fal_license_number FROM properties WHERE id = $1', [ok.json().id])).rows[0]
      .fal_license_number, '1100003333');
    // REGA's end date is the advertisement's, whatever date the draft carried.
    const ends = await expiryIn(365);
    assert.equal((await owner!.query("SELECT to_char(ad_license_expiry, 'YYYY-MM-DD') AS d FROM properties WHERE id = $1",
      [ok.json().id])).rows[0].d, ends);
    // One licence, one advertisement (A5): the same number again is in use, by name.
    const used = (await owner!.query('SELECT ad_license_number FROM properties WHERE id = $1', [ok.json().id])).rows[0].ad_license_number;
    const pics2 = await three(app);
    assert.deepEqual(refusal(await post(app, await draft(pics2, await adCheck(owner!, me.id, { number: used, cityId: city })))),
      field('licence_in_use', 'adLicenseNumber'));
    await owner!.query('UPDATE accounts SET fal_number = NULL, fal_verified_at = NULL, fal_expires_on = NULL WHERE id = $1', [me.id]);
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
    // A city the catalogue does not hold. (A region's own entry IS a city, the owner, 22 October 2026:
    // see "a region's own entry is a city" below.)
    assert.deepEqual(refusal(await post(app, await draft(pics, { cityId: 32000 }))),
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
  // LEGAL ISSUE 6 (the owner, 7 Dec 2026, first-hand: «tell the user that the add can't be edited after publsihg as an alert dialog and
  // editing is not allowed due to regulations», «but they can delete and make a new one»; REGA's advertising rules, Art. 8(9)).
  test('a PUBLISHED advertisement is not edited: 409 property_published, the row, its photographs and the board as they were, nobody told; a «مطلوب» one too, and a paused one', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const { id } = (await post(app, await draft(pics))).json();
    const wanted = (await post(app, await draft([], { offerType: 'wantedBuy', title: 'مطلوب فيلا في حي النرجس' }))).json().id as string;
    await owner!.query(
      `UPDATE properties SET status = 'approved', reviewed_at = now(), review_note = 'تم', expires_at = now() + interval '60 days'
        WHERE id = ANY($1::uuid[])`, [[id, wanted]]);
    const before = async () => (await owner!.query(
      `SELECT title, price::text AS price, status::text AS status, review_note, is_active,
              (SELECT array_agg(upload_id::text ORDER BY ordinal) FROM property_images WHERE property_id = p.id) AS photos
         FROM properties p WHERE id = $1`, [id])).rows[0];
    const notices = async () => Number((await owner!.query('SELECT count(*) FROM notifications WHERE account_id = $1', [me.id])).rows[0].count);
    const was = await before();
    assert.equal(was.status, 'approved', 'CONTROL: it really is published before the edit');
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers: APP })).statusCode, 200,
      'CONTROL: on the board');

    const next = await three(app);
    // Built BEFORE the count: the draft's own REGA check tells its owner «تم التحقق من ترخيص الإعلان» (the fixture's, not the edit's).
    const edit = await draft(next, { title: 'فيلا واسعة في حي الياسمين', price: 1750000 });
    const told = await notices();
    const tried = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers, payload: edit });
    assert.deepEqual(refusal(tried), { status: 409, code: 'conflict', reason: 'property_published' });
    assert.deepEqual(await before(), was, 'the title, the price, the status, the note and the photographs as they were');
    assert.equal(Number((await owner!.query('SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL', [pics])).rows[0].count), 0,
      'no photograph of the published advertisement was let go');
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers: APP })).statusCode, 200, 'still on the board');
    assert.equal(await notices(), told, 'nobody told: nothing changed');
    // The refusal comes BEFORE the draft is checked: an owner whose draft would be refused anyway (no ad licence here) is told the
    // one thing that matters, that this advertisement is not edited at all, not how to repair a draft nothing will accept.
    const unlicensed = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers,
      payload: await draft(next, { adLicenseNumber: '' }) });
    assert.deepEqual(refusal(unlicensed), { status: 409, code: 'conflict', reason: 'property_published' });
    // CONTROL: the same draft on an advertisement that is not published meets the draft's own refusal.
    const waiting = (await post(app, await draft(await three(app)))).json().id as string;
    assert.deepEqual(refusal(await app.inject({ method: 'PUT', url: `/api/v1/properties/${waiting}`, headers: me.headers,
      payload: await draft(next, { adLicenseNumber: '' }) })), { status: 422, code: 'licence_required', field: 'adLicenseNumber' });

    // Paused (the owner's own switch, which is no edit and keeps the approval): still published, still not edited.
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/properties/${id}/flags`, headers: me.headers,
      payload: { isActive: false } })).statusCode, 200, 'CONTROL: the pause is allowed on a published advertisement');
    const paused = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers, payload: await draft(pics) });
    assert.deepEqual(refusal(paused), { status: 409, code: 'conflict', reason: 'property_published' });

    // «مطلوب» carries no licence, and a published one is not edited either: one rule for every property advertisement.
    const wantedTried = await app.inject({ method: 'PUT', url: `/api/v1/properties/${wanted}`, headers: me.headers,
      payload: await draft([], { offerType: 'wantedBuy', title: 'مطلوب فيلا في حي الياسمين' }) });
    assert.deepEqual(refusal(wantedTried), { status: 409, code: 'conflict', reason: 'property_published' });
    assert.equal((await owner!.query('SELECT title FROM properties WHERE id = $1', [wanted])).rows[0].title, 'مطلوب فيلا في حي النرجس');

    // What the owner CAN do, as the dialog says: delete it.
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/properties/${id}`, headers: me.headers })).statusCode, 204,
      'a published advertisement is deleted');
    await app.close();
  });

  // THE RACE (legal issue 6, review): the edit reads the status with no lock, so an approval can commit between that read and the
  // write. Built, not assumed: the approval is held open on its own connection with the row locked, the edit is sent and SEEN to wait
  // on that lock (the null probe: a test where the edit never waited would prove nothing), the approval commits, and the edit answers
  // `property_published` with the published content untouched. Without the status in the UPDATE's own WHERE it answered 200 and wrote.
  test('an approval that commits while an edit is on its way: the edit is refused as published, and the published content stands', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const approver = new pg.Client({ connectionString: CONN });
    await approver.connect();
    try {
      const pics = await three(app);
      const { id } = (await post(app, await draft(pics))).json();
      const edit = await draft(pics, { title: 'فيلا بعد الاعتماد' });
      const title = async () => (await owner!.query('SELECT title, status::text AS status FROM properties WHERE id = $1', [id])).rows[0];
      const was = await title();
      assert.equal(was.status, 'pending', 'CONTROL: waiting, so the edit\'s first read lets it through');
      const approverPid = Number((await approver.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
      await approver.query('BEGIN');
      await approver.query("UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '60 days' WHERE id = $1", [id]);
      const put = app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers, payload: edit });
      // Seen by who it waits on, not by its query text: the edit runs as mokawlon_app, whose query pg_stat_activity hides from
      // this connection. Only a WRITE waits on the approval's row lock (a read sees the committed row and goes on), and the
      // edit's one write to the row is its UPDATE; the PUT still unanswered is the other half.
      let answered = false;
      void put.then(() => { answered = true; });
      let waited = false;
      for (let i = 0; i < 100 && !waited && !answered; i++) {
        waited = Number((await owner!.query(
          'SELECT count(*) FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [approverPid],
        )).rows[0].count) > 0;
        if (!waited) await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(waited && !answered, 'the edit never waited on the approval\'s lock, so this test would measure nothing');
      await approver.query('COMMIT');
      assert.deepEqual(refusal(await put), { status: 409, code: 'conflict', reason: 'property_published' });
      assert.deepEqual(await title(), { title: was.title, status: 'approved' }, 'the published advertisement\'s content was changed after it was published');
    } finally {
      await approver.query('ROLLBACK').catch(() => {});
      await approver.end();
      await app.close();
    }
  });

  test('an edit sends a REFUSED advertisement back for review, and replaces its pictures (a published one is not edited, above)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const { id } = (await post(app, await draft(pics))).json();
    await owner!.query(
      `UPDATE properties SET status = 'rejected', reviewed_at = now(), review_note = 'تم'
        WHERE id = $1`, [id]);
    // CONTROL: it really is refused before the edit.
    assert.equal((await owner!.query('SELECT status FROM properties WHERE id = $1', [id])).rows[0].status,
      'rejected');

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

  test('an edit keeps the answers the server does not declare for the type and offer, and only those (pfields 3a; owner, 17 Sep 2026: erase nothing)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = await post(app, await draft(await three(app), { specs: { rooms: 4, pool: true } }));
      assert.equal(made.statusCode, 200, made.body);
      const { id } = made.json();
      // Two answers a villa for sale does not declare, as a catalogue that took a question off a type, a switch from
      // rent to sale, or the loader keeping old-app data as is would leave them: an apartment's «عدد أدوار المبنى»,
      // and a rent's «مبلغ التأمين».
      await owner!.query(
        `UPDATE properties SET specs = specs || '{"buildingFloors": 3, "deposit": 5000}'::jsonb WHERE id = $1`, [id]);
      // CONTROL: the server declares neither for a villa for sale, and does declare the two the form sends.
      const declared = declaredSpecs(await loadSpecCatalogue(pool!), 'villa', 'sale')!;
      assert.deepEqual(['buildingFloors', 'deposit', 'rooms', 'pool'].map((k) => declared.has(k)), [false, false, true, true]);

      // The owner changes the rooms and clears the pool; the form never showed the other two.
      const saved = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers,
        payload: await draft(await three(app), { specs: { rooms: 5 } }) });
      assert.equal(saved.statusCode, 200, saved.body);
      assert.deepEqual((await owner!.query('SELECT specs FROM properties WHERE id = $1', [id])).rows[0].specs,
        { rooms: 5, buildingFloors: 3, deposit: 5000 },
        'the edit dropped an answer the form never showed, or kept the pool the owner cleared');

      // KEPT IS NOT PUBLISHED: the page reads through the same declaration.
      await approveInDb(id);
      const page = await app.inject({ method: 'GET', url: `/api/v1/properties/${id}` });
      assert.equal(page.statusCode, 200, page.body);
      const shown = page.json().specs as Record<string, unknown>;
      assert.equal(shown.rooms, 5, 'CONTROL: the page shows the declared answer, so the absences below are not of an empty map');
      assert.deepEqual(['buildingFloors', 'deposit'].filter((k) => k in shown), [], 'a kept answer was published');

      // THE CAP: a row already holding 40 answers, 38 of them undeclared, saves with three declared ones. The kept
      // answers fill only the room left, so the 40-key CHECK (0080) never refuses an edit for answers nobody can see.
      const legacy = Object.fromEntries(Array.from({ length: 38 }, (_, i) => [`legacyAnswer${String(i).padStart(2, '0')}`, i]));
      await owner!.query('UPDATE properties SET specs = $2::jsonb WHERE id = $1',
        [id, JSON.stringify({ rooms: 5, bathrooms: 3, ...legacy })]);
      assert.equal(Number((await owner!.query(
        'SELECT count(*) AS n FROM properties, jsonb_object_keys(specs) WHERE id = $1', [id])).rows[0].n), 40,
        'CONTROL: the row holds the most answers the CHECK allows');
      const full = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers,
        payload: await draft(await three(app), { specs: { rooms: 6, bathrooms: 4, pool: true } }) });
      assert.equal(full.statusCode, 200, full.body);
      const after = (await owner!.query('SELECT specs FROM properties WHERE id = $1', [id])).rows[0].specs;
      assert.equal(Object.keys(after).length, 40, 'the three declared answers and 37 of the 38 kept fill the cap exactly');
      assert.deepEqual([after.rooms, after.bathrooms, after.pool], [6, 4, true], 'a declared answer lost its place to a kept one');
    } finally { await app.close(); }
  });

  test('A CLOSED advertisement is not edited (pwJ review N2, the owner\'s «27-fix it»): the server refuses it with its own reason, the owner\'s row is looked up first; reopened or reserved it is published, and not edited either (legal issue 6)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! , store });
    try {
      const pics = await three(app);
      const body = await draft(pics);
      const { id } = (await post(app, body)).json();
      await approveInDb(id);
      const put = () => app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers, payload: body });
      const flag = (dealStatus: string) => app.inject({ method: 'PATCH', url: `/api/v1/properties/${id}/flags`, headers: me.headers, payload: { dealStatus } });
      // Published, open: not edited (legal issue 6, 7 Dec 2026), by its own reason.
      const published = { error: { code: 'conflict', reason: 'property_published' } };
      const open = await put();
      assert.deepEqual([open.statusCode, open.json()], [409, published], 'CONTROL: a published, open advertisement is refused for being published');
      assert.equal((await flag('closed')).statusCode, 200);
      const refused = await put();
      assert.deepEqual([refused.statusCode, refused.json()], [409, { error: { code: 'conflict', reason: 'property_closed' } }],
        'a sold advertisement was edited');
      assert.equal((await owner!.query('SELECT deal_status::text AS d, status::text AS s FROM properties WHERE id = $1', [id])).rows[0].s, 'approved',
        'the refused edit still sent a sold advertisement back to the moderators');
      // «تحديث حالة الصفقة» reopens it: published again, so the answer is the published one's, not the closed one's.
      assert.equal((await flag('available')).statusCode, 200);
      const reopened = await put();
      assert.deepEqual([reopened.statusCode, reopened.json()], [409, published], 'a reopened advertisement was answered as sold');
      // Only CLOSED says «closed»: a reserved advertisement is still on the board, and published.
      assert.equal((await flag('reserved')).statusCode, 200);
      const reserved = await put();
      assert.deepEqual([reserved.statusCode, reserved.json()], [409, published], 'a reserved advertisement was answered as sold');
      // THE OWNER\'S ROW IS FOUND BEFORE «CLOSED» IS ASKED (pwJ recheck Q1): a stranger\'s PUT on a closed advertisement is byte for byte the
      // 404 of an id that never existed. Asked the other way round it would be a 409 `property_closed`, which tells whoever sent it that the
      // advertisement exists and is sold. The taker, a moderator and a person who only wrote to it are the same branch: none of them is the
      // owner, so `WHERE owner_id = app_account_id()` finds nothing before any deal is looked at.
      assert.equal((await flag('closed')).statusCode, 200);
      const stranger = await (async () => {
        await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
        await owner!.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true)", [STRANGER]);
        await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: STRANGER }, headers: APP });
        const signed = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: STRANGER, code: sent.get(STRANGER) }, headers: APP })).json();
        assert.ok(signed.accessToken, 'the stranger never signed in, so the check below would measure nothing');
        return { ...APP, authorization: `Bearer ${signed.accessToken}` };
      })();
      const asStranger = (url: string) => app.inject({ method: 'PUT', url, headers: stranger, payload: body });
      const never = await asStranger('/api/v1/properties/01890a5d-ac96-774b-bcce-ffffffffff99');
      assert.equal(never.statusCode, 404, 'CONTROL: an advertisement that never existed is a 404');
      const closedOne = await asStranger(`/api/v1/properties/${id}`);
      assert.deepEqual([closedOne.statusCode, closedOne.body], [never.statusCode, never.body],
        'a stranger learnt from the answer that the advertisement exists and is sold');
      // And PUBLISHED is asked after the owner's row is found too (legal issue 6): a stranger's PUT on a published, open advertisement is
      // the same 404, never the 409 `property_published` that would tell them it exists and is live.
      assert.equal((await flag('available')).statusCode, 200);
      const openOne = await asStranger(`/api/v1/properties/${id}`);
      assert.deepEqual([openOne.statusCode, openOne.body], [never.statusCode, never.body],
        'a stranger learnt from the answer that the advertisement exists and is published');
      assert.equal((await owner!.query('SELECT title FROM properties WHERE id = $1', [id])).rows[0].title, body.title, 'and it was left alone');
    } finally { await app.close(); }
  });

  // On a REFUSED advertisement: a published one is not edited at all (legal issue 6, 7 Dec 2026; the first test of this group).
  test('a photograph alone is an edit: changed, a refused advertisement goes back for review, and the owner is told; saved as it is, it keeps its status (W-13c)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const { id } = (await post(app, await draft(pics))).json();
    const refuse = () => owner!.query(
      "UPDATE properties SET status = 'rejected', reviewed_at = now(), review_note = 'تم' WHERE id = $1", [id]);
    await refuse();
    // The same draft, its photographs in a new order: the first is the card's.
    const reordered = [pics[1], pics[0], pics[2]];
    const first = await draft(reordered);
    const edited = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers, payload: first });
    assert.equal(edited.statusCode, 200, edited.body);
    assert.equal(edited.json().status, 'pending', 'the owner was told an advertisement with a changed gallery is still refused');
    assert.deepEqual((await owner!.query('SELECT status, review_note FROM properties WHERE id = $1', [id])).rows[0],
      { status: 'pending', review_note: '' });
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers: APP })).statusCode, 404,
      'a gallery no moderator saw is on the board');
    await refuse();
    // The same licence, sent with no new check: the check the advertisement holds stands (0484).
    const same = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers,
      payload: { ...first, adLicenceCheckId: null } });
    assert.equal(same.statusCode, 200, same.body);
    assert.equal(same.json().status, 'rejected', 'an unchanged save changed its status');
    // A3: another number under the check the advertisement holds does not stand: it needs a check of its own.
    const renumbered = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers,
      payload: { ...first, adLicenseNumber: freshLicence(), adLicenceCheckId: null } });
    assert.deepEqual(refusal(renumbered), { status: 422, code: 'licence_unchecked', field: 'adLicenseNumber' });
    // A new check of the same number is the one taken, with REGA's new end date (a renewed licence).
    const renewed = await adCheck(owner!, me.id, { number: String(first.adLicenseNumber), cityId: city, days: 100 });
    const again = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, headers: me.headers,
      payload: { ...first, ...renewed } });
    assert.equal(again.statusCode, 200, again.body);
    assert.deepEqual((await owner!.query(
      "SELECT ad_licence_check_id::text AS c, to_char(ad_license_expiry, 'YYYY-MM-DD') AS d FROM properties WHERE id = $1",
      [id])).rows[0], { c: renewed.adLicenceCheckId, d: await expiryIn(100) });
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
    const d = await draft(pics) as unknown as PropertyDraft;
    const out = await withActor(pool!, { role: 'user', accountId: me.id, sessionId },
      (tx) => createProperty(tx, d));
    assert.equal(out.outcome, 'created');
    await app.close();
  });
});

// ---------------------------------------------------------------------------------------
// G9–G14 — the advertisement's life after it is published (batch 25)

const patchFlags = (app: ReturnType<typeof buildServer>, id: string, payload: object) =>
  app.inject({ method: 'PATCH', url: `/api/v1/properties/${id}/flags`, payload, headers: me.headers });
const approveInDb = (id: string) => owner!.query(
  `UPDATE properties SET status = 'approved', reviewed_at = now(),
     expires_at = now() + interval '60 days' WHERE id = $1`, [id]);

describe('pausing and withdrawing (G9, G10, G12)', () => {
  test('pausing and marking the deal do NOT cost the owner their approval', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, await draft(await three(app)))).json();
    await approveInDb(id);

    const paused = await patchFlags(app, id, { isActive: false, dealStatus: 'reserved' });
    assert.equal(paused.statusCode, 200, JSON.stringify(paused.json()));
    assert.deepEqual(paused.json(), { isActive: false, dealStatus: 'reserved' });
    // THE POINT OF THE ROUTE: `is_active` and `deal_status` are on the re-review trigger's
    // exemption list, so an owner marking a villa reserved keeps the approval they waited for.
    assert.equal((await owner!.query('SELECT status FROM properties WHERE id = $1', [id])).rows[0].status,
      'approved', 'marking a villa reserved sent it back for review');
    // `sold` is the MARKETPLACE's enum value and is not in `property_deal_status` — a property
    // is closed. The schema refuses it before it reaches the database.
    assert.equal((await patchFlags(app, id, { dealStatus: 'sold' })).statusCode, 400);
    // And an empty body says nothing, so it is refused rather than answered.
    assert.equal((await patchFlags(app, id, {})).statusCode, 400);
    await app.close();
  });

  test('an advertisement whose licence lapsed cannot be switched back on', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, await draft(await three(app)))).json();
    await approveInDb(id);
    // Paused first, while the licence is still live — so the refusal below is about the
    // licence and not about the pause.
    assert.equal((await patchFlags(app, id, { isActive: false })).statusCode, 200);
    // Then time passes. The licence is aged by hand because the clock cannot be moved; the
    // row is otherwise untouched.
    await owner!.query(`UPDATE properties SET ad_license_expiry = '2020-01-01' WHERE id = $1`, [id]);

    const back = await patchFlags(app, id, { isActive: true });
    assert.equal(back.statusCode, 422, JSON.stringify(back.json()));
    assert.deepEqual(back.json().error, { code: 'licence_expired', field: 'adLicenseExpiry' });
    // IT NEVER WENT LIVE. Firebase's `onPropertyReactivated` let it through and pulled it back
    // a moment later — «فور» meaning "a second or two". Here the write is refused outright.
    assert.equal((await owner!.query('SELECT is_active FROM properties WHERE id = $1', [id])).rows[0].is_active,
      false, 'the advertisement was switched on despite a lapsed licence');
    // CONTROL: renew the licence and the same call goes through, so the refusal was the date
    // and not the route being unable to reactivate anything at all.
    await owner!.query(
      `UPDATE properties SET ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date + 90
        WHERE id = $1`, [id]);
    assert.equal((await patchFlags(app, id, { isActive: true })).statusCode, 200);
    await app.close();
  });

  test('switching on an advertisement whose licence is INCOMPLETE names the missing term, as the create does (0322, PL3)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, await draft(await three(app)))).json();
    await approveInDb(id);
    assert.equal((await patchFlags(app, id, { isActive: false })).statusCode, 200);
    // Each shape is the one the migration moves over switched off (0322), written by hand onto
    // the paused advertisement from a complete licence; 0322's check allows any of them while
    // the advertisement is off. Before PL3 every one of them answered `licence_expired`.
    const complete = `ad_license_number = '7000012345', advertiser_role = 'owner', fal_license_number = '',
                      ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date + 365`;
    const shapes: [string, object][] = [
      [`ad_license_number = ''`, { code: 'licence_required', field: 'adLicenseNumber' }],
      ['ad_license_expiry = NULL', { code: 'licence_expiry_required', field: 'adLicenseExpiry' }],
      [`advertiser_role = 'broker'`, { code: 'fal_licence_required', field: 'falLicenseNumber' }],
      // And a lapsed one still says so: the answer is chosen, not renamed.
      [`ad_license_expiry = '2020-01-01'`, { code: 'licence_expired', field: 'adLicenseExpiry' }],
    ];
    for (const [shape, error] of shapes) {
      await owner!.query(`UPDATE properties SET ${complete} WHERE id = $1`, [id]);
      await owner!.query(`UPDATE properties SET ${shape} WHERE id = $1`, [id]);
      const back = await patchFlags(app, id, { isActive: true });
      assert.equal(back.statusCode, 422, `${shape}: ${JSON.stringify(back.json())}`);
      assert.deepEqual(back.json().error, error, shape);
      assert.equal((await owner!.query('SELECT is_active FROM properties WHERE id = $1', [id])).rows[0].is_active,
        false, `${shape}: switched on`);
    }
    // CONTROL: the licence made whole again, the same call goes through.
    await owner!.query(`UPDATE properties SET ${complete} WHERE id = $1`, [id]);
    assert.equal((await patchFlags(app, id, { isActive: true })).statusCode, 200);
    await app.close();
  });

  test('an advertisement whose run has ended cannot be switched back on, closed or not, whatever its licence says (rev22\'s N1)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, await draft(await three(app)))).json();
    await approveInDb(id);
    const row = async () => (await owner!.query('SELECT is_active, deal_status::text AS deal FROM properties WHERE id = $1', [id])).rows[0];
    // A state set as the loader sets it: an owner's session changing the licence would send the ad back for review.
    const asLoader = async (sql: string) => {
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role', 'etl', true)");
        await owner!.query(sql, [id]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      assert.equal((await owner!.query('SELECT status::text AS s FROM properties WHERE id = $1', [id])).rows[0].s, 'approved');
    };
    // THE CONTROL: on its run, switched off and on again.
    assert.equal((await patchFlags(app, id, { isActive: false })).statusCode, 200);
    assert.equal((await patchFlags(app, id, { isActive: true })).statusCode, 200);

    // Its run ends (aged by hand). No sweep switches a property off for that, so it is still on: off it may go.
    await owner!.query("UPDATE properties SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
    assert.deepEqual(await row(), { is_active: true, deal: 'available' });
    assert.equal((await patchFlags(app, id, { isActive: false })).statusCode, 200);
    // ON IT MAY NOT: it answered 200 and changed nothing anyone could see (properties_live asks the run).
    const on = await patchFlags(app, id, { isActive: true });
    assert.deepEqual([on.statusCode, on.json()], [422, { error: { code: 'run_ended' } }]);
    assert.deepEqual(await row(), { is_active: false, deal: 'available' });

    // BOTH a lapsed licence and an ended run: the run answers, the cause an edit sent for review cures.
    await asLoader("UPDATE properties SET ad_license_expiry = '2020-01-01' WHERE id = $1");
    assert.deepEqual((await patchFlags(app, id, { isActive: true })).json(), { error: { code: 'run_ended' } });
    // The licence alone, its run ahead again: the licence's own answer, unchanged.
    await asLoader("UPDATE properties SET expires_at = now() + interval '30 days' WHERE id = $1");
    assert.deepEqual((await patchFlags(app, id, { isActive: true })).json(), { error: { code: 'licence_expired', field: 'adLicenseExpiry' } });

    // Closed past its run, its licence live: the deal is free, the switch is not (rev22's F1: the switch was offered).
    await asLoader(`UPDATE properties SET ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date + 200,
                      expires_at = now() - interval '1 minute' WHERE id = $1`);
    assert.equal((await patchFlags(app, id, { dealStatus: 'closed' })).statusCode, 200);
    assert.deepEqual([(await patchFlags(app, id, { isActive: true })).statusCode, await row()], [422, { is_active: false, deal: 'closed' }]);

    // Somebody else's ended advertisement is a 404, the same as none.
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`, [STRANGER])).rows[0].id;
    await owner!.query('BEGIN');
    const theirs = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               area, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'فيلا الغريب في حي الورود', 'villa', 'sale', 'sale', 300, '7000099999',
               (now() AT TIME ZONE 'Asia/Riyadh')::date + 200) RETURNING id`,
      [them, `غريب-n1-${Date.now()}`])).rows[0].id;
    for (const i of [1, 2, 3]) {
      await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [theirs, i, `https://files.mokawlon.com/public/images/theirs-n1-${i}.webp`]);
    }
    await owner!.query('COMMIT');
    await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), is_active = false,
                          expires_at = now() - interval '1 minute' WHERE id = $1`, [theirs]);
    const notMine = await patchFlags(app, theirs, { isActive: true });
    assert.deepEqual([notMine.statusCode, notMine.json().error.code], [404, 'not_found']);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    await app.close();
  });

  test('withdrawing is final, takes it off the board, and lets the pictures go', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = await three(app);
    const { id } = (await post(app, await draft(pics))).json();
    await approveInDb(id);
    const gone = await app.inject({ method: 'DELETE', url: `/api/v1/properties/${id}`, headers: me.headers });
    assert.equal(gone.statusCode, 204);
    const row = (await owner!.query(
      'SELECT deleted_at, is_active FROM properties WHERE id = $1', [id])).rows[0];
    assert.ok(row.deleted_at);
    assert.equal(row.is_active, false);
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM properties_live WHERE id = $1', [id])).rows[0].count), 0);
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL', [pics])).rows[0].count),
      3, 'the withdrawn advertisement\'s photographs are stored for ever');
    // Twice over is not an error, and it is not a 204 either: there is nothing left to withdraw.
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/properties/${id}`, headers: me.headers })).statusCode, 404);
    // And a withdrawn advertisement is no longer editable or pausable.
    assert.equal((await patchFlags(app, id, { isActive: true })).statusCode, 404);
    await app.close();
  });

  test('/me/properties shows what no board shows, and ONLY the caller\'s', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, await draft(await three(app)))).json();
    await approveInDb(id);
    await owner!.query(`UPDATE properties SET ad_license_expiry = '2020-01-01' WHERE id = $1`, [id]);

    // SOMEBODY ELSE'S ADVERTISEMENT, approved, so the list has something to leak.
    // `properties_board` lets the app role SELECT every approved property, so RLS does NOT
    // scope this route — the WHERE in the query is the only layer, and a test with one
    // account's rows in it cannot tell. (The shape a0 found in the portfolio, 19d.)
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    await owner!.query('BEGIN');
    const theirs = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               area, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'فيلا الغريب في حي الورود', 'villa', 'sale', 'sale', 300, '7000099999',
               (now() AT TIME ZONE 'Asia/Riyadh')::date + 200) RETURNING id`,
      [them, `غريب-${Date.now()}`])).rows[0].id;
    for (const i of [1, 2, 3]) {
      await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [theirs, i, `https://files.mokawlon.com/public/images/theirs-${i}.webp`]);
    }
    await owner!.query('COMMIT');
    await approveInDb(theirs);

    const mine = (await app.inject({ method: 'GET', url: '/api/v1/me/properties', headers: me.headers })).json();
    const ids = mine.items.map((i: { id: string }) => i.id);
    assert.ok(ids.includes(id), 'the owner cannot see their own advertisement');
    assert.ok(!ids.includes(theirs), 'the list leaked another account\'s advertisement');
    const row = mine.items.find((i: { id: string }) => i.id === id);
    // THE LAPSED FLAG IS COMPUTED IN SQL against Riyadh's date — the same comparison the
    // board, the reactivation guard and the hourly sweep use. A client working it out from
    // `adLicenseExpiry` would be a fourth reader of that rule, in another timezone.
    assert.equal(row.licenceLapsed, true, 'the owner is not told their licence has lapsed');
    assert.equal(row.adLicenseExpiry, '2020-01-01', 'the expiry lost a day on the way out');
    assert.equal(row.photos, 3);
    await app.close();
  });
  test('one of mine, whole — for the edit form (H4e-1): every field the draft took, each photograph\'s upload beside its address, sent back unchanged it saves unchanged; a stranger\'s and a withdrawn one are 404', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const ids = await three(app);
      const { uploadIds: _sentIds, specs: _specs, adLicenceCheckId, ...sent } = (await draft(ids, {
        description: 'أربع غرف ومجلس وحوش', lat: 24.7136, lng: 46.6753, locationUrl: 'https://maps.example/x',
        nationalAddress: 'RRRD1234', priceNegotiable: true, hasDisputes: false, rightsNotes: 'لا نزاعات قائمة',
        specs: { rooms: 4 },
      })) as Record<string, unknown>;
      const created = await post(app, { ...sent, adLicenceCheckId, specs: { rooms: 4 }, uploadIds: ids });
      assert.equal(created.statusCode, 200, created.body);
      const { id } = created.json();
      const detail = () => app.inject({ method: 'GET', url: `/api/v1/me/properties/${id}`, headers: me.headers });
      const res = await detail();
      assert.equal(res.statusCode, 200, res.body);
      const d = res.json();
      // EVERY FIELD THE DRAFT TOOK, back as it went in — the form puts the advertisement back from this.
      const back = Object.fromEntries(Object.keys(sent).map((k) => [k, d[k]]));
      assert.deepEqual(back, sent);
      assert.equal(typeof d.specs, 'object');
      assert.deepEqual(d.photos.map((p: { uploadId: string | null }) => p.uploadId), ids, 'the uploads, in order');
      assert.ok(d.photos.every((p: { url: string }) => p.url.startsWith('https://files.mokawlon.com/public/images/')), 'a photo without its public address');
      assert.deepEqual([d.status, d.isActive, d.licenceLapsed, d.districtId, d.offerGroup], ['pending', true, false, null, 'sale']);
      // SENT BACK UNCHANGED, IT SAVES UNCHANGED: what the detail answers is what G8 takes.
      const put = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`,
        payload: { ...back, specs: d.specs, uploadIds: d.photos.map((p: { uploadId: string }) => p.uploadId) }, headers: me.headers });
      assert.equal(put.statusCode, 200, put.body);
      // A photograph the migration carried over as an address has no upload, and says so.
      await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, 4, $2)',
        [id, 'https://storage.googleapis.com/x/images/old.jpg']);
      assert.deepEqual((await detail()).json().photos.map((p: { uploadId: string | null }) => p.uploadId), [...ids, null]);
      // A STRANGER'S, APPROVED — the app role can read every approved row, so the query's own
      // owner_id is the only layer, and this is the control that it holds.
      await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
      const them = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`, [STRANGER])).rows[0].id;
      await owner!.query('BEGIN');
      const theirs = (await owner!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                                 area, ad_license_number, ad_license_expiry)
         VALUES ($1, $2, 'فيلا الغريب في حي الورود', 'villa', 'sale', 'sale', 300, '7000099999',
                 (now() AT TIME ZONE 'Asia/Riyadh')::date + 200) RETURNING id`,
        [them, `غريب-${Date.now()}`])).rows[0].id;
      for (const i of [1, 2, 3]) {
        await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
          [theirs, i, `https://files.mokawlon.com/public/images/theirs-${i}.webp`]);
      }
      await owner!.query('COMMIT');
      await approveInDb(theirs);
      // The control that the row IS readable by the app role: the public detail serves it.
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/properties/${theirs}` })).statusCode, 200,
        'the stranger\'s approved advertisement is not public, so a 404 below would prove nothing');
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/properties/${theirs}`, headers: me.headers })).statusCode, 404,
        'a stranger\'s advertisement was answered');
      // WITHDRAWN: off for good, and not an edit form either.
      const gone = await app.inject({ method: 'DELETE', url: `/api/v1/properties/${id}`, headers: me.headers });
      assert.ok(gone.statusCode === 200 || gone.statusCode === 204, gone.body);
      assert.equal((await detail()).statusCode, 404, 'a withdrawn advertisement still answers as an edit form');
    } finally { await app.close(); }
  });

});

describe('the moderator\'s queue and decision (G13, G14)', () => {
  test('a signed-in owner is 403 not_elevated; an elevated moderator works the queue', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const first = (await post(app, await draft(await three(app), { title: 'فيلا أولى للبيع' }))).json().id;

    // THE OWNER, signed in and not a moderator at all.
    const seen = await app.inject({ method: 'GET', url: '/api/v1/admin/properties', headers: me.headers });
    assert.deepEqual([seen.statusCode, seen.json().error.reason], [403, 'not_elevated']);
    const tried = await app.inject({
      method: 'POST', url: `/api/v1/admin/properties/${first}/decision`,
      payload: { status: 'approved' }, headers: me.headers });
    assert.equal(tried.statusCode, 403);
    assert.equal((await owner!.query('SELECT status FROM properties WHERE id = $1', [first])).rows[0].status,
      'pending');

    // NOW A MODERATOR — in `moderators`, with a live elevation bound to THIS session. The
    // elevation names the session and the family is derived by a trigger.
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
    const session = (await owner!.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      [me.id])).rows[0].id;
    await owner!.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '12 hours')`, [me.id, session]);
    try {
      // A QUEUE NEEDS MORE THAN ONE ROW TO BE A QUEUE. With a single pending advertisement its
      // ordering, its status filter and its exclusions are all unmeasurable — three mutants
      // survived on the listings side until these existed. So: a second pending one that is
      // NEWER, one already approved, and one withdrawn.
      // W-12e: the second states what an approval vouches for beyond the licence — counts, a district, a dispute —
      // so each is read back as it was stated; the first states none of them, the other arm.
      const place = await regionEntryWithADistrict();
      const second = (await post(app, await draft(await three(app), {
        title: 'فيلا ثانية للبيع', cityId: place.id, districtId: place.district,
        specs: { rooms: 5, bathrooms: 4, floors: 2 },
        hasDisputes: true, rightsNotes: 'نزاع على حد الأرض مع الجار',
      }))).json().id;
      assert.ok(second, 'the second advertisement was refused, so nothing below is measured'); // CONTROL
      // A count the TYPE does not declare, written as the migration may have carried one (G7's filterSpecs strips it):
      // the queue shows what the advertisement will publish, never the raw column.
      await owner!.query(`UPDATE properties SET specs = specs || '{"bedrooms": 3}'::jsonb WHERE id = $1`, [second]);
      assert.equal((await owner!.query('SELECT bedrooms FROM properties WHERE id = $1', [second])).rows[0].bedrooms, 3,
        'the raw column does not hold the undeclared count, so its absence below proves nothing'); // CONTROL
      const done = (await post(app, await draft(await three(app), { title: 'فيلا ثالثة للبيع' }))).json().id;
      await approveInDb(done);
      const gone = (await post(app, await draft(await three(app), { title: 'فيلا رابعة للبيع' }))).json().id;
      await app.inject({ method: 'DELETE', url: `/api/v1/properties/${gone}`, headers: me.headers });

      const queue = (await app.inject({ method: 'GET', url: '/api/v1/admin/properties', headers: me.headers })).json();
      const ids = queue.items.map((i: { id: string }) => i.id);
      assert.ok(ids.includes(first) && ids.includes(second), 'a pending advertisement is missing');
      assert.ok(!ids.includes(done), 'an already-approved advertisement is in the pending queue');
      assert.ok(!ids.includes(gone), 'a WITHDRAWN advertisement is in the queue');
      // OLDEST FIRST: a queue is worked through, not browsed. Newest-first would leave the
      // first advertisement somebody posted at the bottom for ever.
      assert.ok(ids.indexOf(first) < ids.indexOf(second), 'the queue is not oldest-first');
      // The licence is IN the queue, because that is what the moderator is checking.
      const row = queue.items.find((i: { id: string }) => i.id === first);
      assert.match(row.adLicenseNumber, /^73\d{8}$/, 'the moderator does not read the checked licence number');
      assert.equal(row.licenceLapsed, false);
      assert.equal(row.advertiserRole, 'owner');
      assert.equal(row.photos.length, 3);
      // What else an approval vouches for (W-12e), as each was stated: none on the first, all on the second. A villa
      // declares rooms, bathrooms and floors and no bedrooms, so the bedrooms written above are not a count it publishes.
      assert.deepEqual(
        [row.offerGroup, row.contactPhone, row.districtId, row.hasDisputes, row.rightsNotes,
         row.rooms, row.bedrooms, row.bathrooms, row.floors],
        ['sale', '+966552170093', null, false, '', null, null, null, null]);
      const stated = queue.items.find((i: { id: string }) => i.id === second);
      assert.deepEqual(
        [stated.offerGroup, stated.contactPhone, stated.districtId, stated.hasDisputes, stated.rightsNotes,
         stated.rooms, stated.bedrooms, stated.bathrooms, stated.floors],
        ['sale', '+966552170093', place.district, true, 'نزاع على حد الأرض مع الجار', 5, null, 4, 2]);
      // PENDING ONLY in this order (0327): oldest first and unpaged. A decision's status is no tab; the history's tabs
      // («المنشورة», «المرفوضة», «الكل», G5) are admin-history.db.test.ts's.
      for (const s of ['approved', 'pending,approved'])
        assert.equal((await app.inject({ method: 'GET', url: `/api/v1/admin/properties?status=${s}`, headers: me.headers })).statusCode,
          400, `the queue accepted the status ${s}, not a tab`);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/properties?status=pending', headers: me.headers })).statusCode,
        200, 'pending, asked by name, is refused');

      // THE DECISION, on somebody else's advertisement so the owner is actually told. `me` is
      // the moderator now, so a decision on their own row is exempt by design (Firebase too).
      await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
      const them = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
        [STRANGER])).rows[0].id;
      await owner!.query('UPDATE properties SET owner_id = $2 WHERE id = $1', [second, them]);

      const decided = await app.inject({
        method: 'POST', url: `/api/v1/admin/properties/${second}/decision`,
        payload: { status: 'rejected', note: 'رقم الترخيص لا يطابق الإعلان' }, headers: me.headers });
      assert.equal(decided.statusCode, 200, JSON.stringify(decided.json()));
      const after = (await owner!.query(
        'SELECT status, review_note, reviewed_by FROM properties WHERE id = $1', [second])).rows[0];
      assert.equal(after.status, 'rejected');
      assert.equal(after.review_note, 'رقم الترخيص لا يطابق الإعلان');
      assert.equal(after.reviewed_by, me.id);
      // AND THE OWNER IS TOLD, in the same transaction, in Firebase's own words.
      const notice = (await owner!.query(
        `SELECT title, body, type::text AS type FROM notifications
          WHERE account_id = $1 ORDER BY created_at DESC LIMIT 1`, [them])).rows[0];
      assert.equal(notice.title, 'لم يتم نشر إعلانك العقاري');
      assert.equal(notice.body, 'إعلانك "فيلا ثانية للبيع": رقم الترخيص لا يطابق الإعلان');
      assert.equal(notice.type, 'moderation');

      // A WITHDRAWN advertisement is a 404: the door agrees with the queue that showed nothing.
      const late = await app.inject({
        method: 'POST', url: `/api/v1/admin/properties/${gone}/decision`,
        payload: { status: 'approved' }, headers: me.headers });
      assert.equal(late.statusCode, 404);
      assert.equal((await owner!.query('SELECT status FROM properties WHERE id = $1', [gone])).rows[0].status,
        'pending', 'a withdrawn advertisement was approved');
      // `pending` is not a decision a route may make — it is where an edit puts a row.
      assert.equal((await app.inject({
        method: 'POST', url: `/api/v1/admin/properties/${first}/decision`,
        payload: { status: 'pending' }, headers: me.headers })).statusCode, 400);
    } finally {
      await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [me.id]);
      await owner!.query('DELETE FROM moderators WHERE account_id = $1', [me.id]);
    }
    await app.close();
  });
});

describe('the lapsed-licence rule is ONE rule on three surfaces (rev, H4e-1 A1)', () => {
  test('a licence expiring TODAY in Riyadh is lapsed on the owner list, the owner detail and the moderator queue alike; tomorrow it is live on all three', async (t) => {
    if (needDb(t)) return;
    // LICENCE_LAPSED_SQL is spliced into three reads (property-write.ts). Pinned on one of them,
    // and never at its edge, three mutants survived: either unpinned splice replaced by `false`,
    // and `<=` turned into `<` — a licence expiring today reading live. So the fixture sits ON
    // the boundary and is read through all three, then moved one day and read again.
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const made = await post(app, await draft(await three(app), { title: 'فيلا على حد الترخيص' }));
    assert.equal(made.statusCode, 200, made.body);
    const id = made.json().id as string;
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
    const session = (await owner!.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      [me.id])).rows[0].id;
    await owner!.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '12 hours')`, [me.id, session]);
    try {
      const lapsedOnEach = async () => {
        const list = (await app.inject({ method: 'GET', url: '/api/v1/me/properties', headers: me.headers })).json();
        const detail = await app.inject({ method: 'GET', url: `/api/v1/me/properties/${id}`, headers: me.headers });
        const queue = (await app.inject({ method: 'GET', url: '/api/v1/admin/properties', headers: me.headers })).json();
        assert.equal(detail.statusCode, 200, detail.body);
        return {
          ownerList: list.items.find((i: { id: string }) => i.id === id)?.licenceLapsed,
          ownerDetail: detail.json().licenceLapsed,
          moderatorQueue: queue.items.find((i: { id: string }) => i.id === id)?.licenceLapsed,
        };
      };
      // TODAY, computed in SQL in the rule's own zone, so the runner's clock and zone cannot move
      // the boundary under the test.
      await owner!.query(
        "UPDATE properties SET ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date WHERE id = $1", [id]);
      assert.deepEqual(await lapsedOnEach(), { ownerList: true, ownerDetail: true, moderatorQueue: true },
        'a licence expiring today reads live somewhere — the three surfaces disagree, or the edge moved');
      await owner!.query(
        "UPDATE properties SET ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date + 1 WHERE id = $1", [id]);
      assert.deepEqual(await lapsedOnEach(), { ownerList: false, ownerDetail: false, moderatorQueue: false },
        'a licence expiring tomorrow reads lapsed somewhere');
    } finally {
      await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [me.id]);
      await owner!.query('DELETE FROM moderators WHERE account_id = $1', [me.id]);
      await app.close();
    }
  });
});

/** A region's own entry that has districts, with one of them: «الرياض» and its 112 are the first in the seeds. */
async function regionEntryWithADistrict(): Promise<{ id: number; region: number; district: number }> {
  const { rows: [r] } = await owner!.query(
    `SELECT c.id, c.region_id, (SELECT d.id FROM districts d WHERE d.city_id = c.id ORDER BY d.id LIMIT 1) AS district
       FROM cities c WHERE c.is_region AND EXISTS (SELECT 1 FROM districts d WHERE d.city_id = c.id) ORDER BY c.id LIMIT 1`);
  assert.ok(r?.district, 'the seeds hold no region entry with districts, so this measures nothing'); // CONTROL
  return { id: Number(r.id), region: Number(r.region_id), district: Number(r.district) };
}

describe("a region's own entry is a city (the owner, 22 October 2026)", () => {
  // Both apps' pickers offer each region's entry as its seat city, the old data holds it, and districts hang
  // off it (254 of 612). Every write refused it until 0334; now it is a place like any other city.
  test('posted in one, with one of its districts, the place is that entry, its region and the district', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const seat = await regionEntryWithADistrict();
    const made = await post(app, await draft([await uploaded(app), await uploaded(app), await uploaded(app)], { cityId: seat.id, districtId: seat.district }));
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    const row = (await owner!.query('SELECT city_id, region_id, district_id FROM properties WHERE id = $1', [made.json().id])).rows[0];
    assert.deepEqual([Number(row.city_id), Number(row.region_id), Number(row.district_id)], [seat.id, seat.region, seat.district]);
    await app.close();
  });
});

describe("a publisher's sixth waiting advert waits (the app's cap of five, 0388)", () => {
  /** A «مطلوب» advert: no photographs and no licence, so the cap is the only thing a create can meet. */
  const wanted = async (n: number) => draft([], {
    offerType: 'wantedBuy', adLicenseNumber: '', adLicenseExpiry: null, title: `مطلوب فيلا رقم ${n} في شمال الرياض`,
  });
  const waiting = async () => Number((await owner!.query(
    "SELECT count(*) FROM properties WHERE owner_id = $1 AND status = 'pending' AND deleted_at IS NULL", [me.id])).rows[0].count);

  test('five wait; the sixth is refused by its own reason and leaves nothing; a withdrawal or a decision frees a place; an edit is not counted', async (t) => {
    if (needDb(t)) return;
    assert.equal(MAX_PENDING_PROPERTIES, 5, "the app's PropertiesCubit.maxPendingPerUser");
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      assert.equal(await waiting(), 0, 'the fixture does not start empty');
      const live = async () => Number((await owner!.query(
        'SELECT count(*) FROM properties WHERE owner_id = $1 AND deleted_at IS NULL', [me.id])).rows[0].count);
      const before = await live();
      const ids: string[] = [];
      for (let i = 1; i <= MAX_PENDING_PROPERTIES; i++) {
        const r = await post(app, await wanted(i));
        assert.equal(r.statusCode, 200, r.body);
        ids.push(r.json().id);
      }
      const sixth = await post(app, await wanted(6));
      assert.deepEqual([sixth.statusCode, sixth.json()], [409, { error: { code: 'conflict', reason: 'too_many_pending_properties' } }]);
      assert.equal(await live(), before + MAX_PENDING_PROPERTIES, 'a refused create left a row behind');
      assert.equal(await waiting(), MAX_PENDING_PROPERTIES);
      // The cap is said FIRST (G9, 18 Nov 2026): a sale advert whose own checks would fail (no photographs, a licence
      // nobody checked at REGA) is refused for the cap, not sent to fix what the cap would refuse after.
      const unchecked = await post(app, await draft([], { title: 'شقة للبيع رقم 9 في شمال الرياض' }));
      assert.deepEqual([unchecked.statusCode, unchecked.json()],
        [409, { error: { code: 'conflict', reason: 'too_many_pending_properties' } }], 'a licence or photo refusal came before the cap');
      // A WITHDRAWN one frees its place: off for good is not waiting.
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/properties/${ids[4]}`, headers: me.headers })).statusCode, 204);
      assert.equal((await post(app, await wanted(6))).statusCode, 200, 'a withdrawn advert still counted as waiting');
      assert.equal((await post(app, await wanted(7))).statusCode, 409, 'five waiting again, and the next was taken');
      // So does a decision. A refusal: the edit below needs an advert that is not published (legal issue 6, 7 Dec 2026).
      await owner!.query("UPDATE properties SET status = 'rejected', reviewed_at = now(), review_note = 'تم' WHERE id = $1", [ids[0]]);
      assert.equal((await post(app, await wanted(7))).statusCode, 200, 'a decided advert still counted as waiting');
      // Five waiting again — and editing the refused one sends it back to wait as the sixth, which is allowed: an
      // edit puts back an advert the publisher already had (the app's `!_isEditing`).
      const edited = await app.inject({ method: 'PUT', url: `/api/v1/properties/${ids[0]}`, headers: me.headers,
        payload: await wanted(8) });
      assert.equal(edited.statusCode, 200, edited.body);
      assert.equal(edited.json().status, 'pending');
      assert.equal(await waiting(), MAX_PENDING_PROPERTIES + 1);
    } finally {
      await app.close();
    }
  });

  test('the cap examines the publisher\'s waiting rows and nothing else — measured as the app role, on a table big enough to have a choice (0388)', async (t) => {
    if (needDb(t)) return;
    // 0297's measurement on listings, for properties: the role is the app role (the create runs there, under row
    // security), and the table holds a second publisher with three thousand rows, a third waiting, so the planner has
    // a choice — the positive control below asserts that shape before any plan is read.
    const BIG = '+966552183743';  // declared in backend/etl/fixtures/known-numbers.txt
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [BIG]);
    const big = (await owner!.query(
      "INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'معلن كبير للقياس', true) RETURNING id", [BIG])).rows[0].id as string;
    const seed = async (who: string, n: number, tag: string) => {
      await owner!.query("SELECT set_config('app.account_id', $1, false)", [who]);
      await owner!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group)
         SELECT $1, $2 || g, 'مطلوب فيلا للقياس', 'villa', 'wantedBuy', 'wanted' FROM generate_series(1, $3::int) g`,
        [who, `pcap-${tag}-${process.pid}-`, n]);
      await owner!.query("SELECT set_config('app.account_id', '', false)");
    };
    try {
      await seed(me.id, 300, 'me');
      await owner!.query("UPDATE properties SET status = 'approved', reviewed_at = now() WHERE owner_id = $1 AND status = 'pending'", [me.id]);
      await seed(big, 3000, 'big');
      await owner!.query(
        "UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id IN (SELECT id FROM properties WHERE owner_id = $1 ORDER BY slug LIMIT 1900)", [big]);
      await owner!.query('VACUUM ANALYZE properties');
      // POSITIVE CONTROL: the shape the plans below are only meaningful over.
      const shape = (await owner!.query(
        `SELECT (SELECT count(*)::int FROM properties) AS total,
                (SELECT count(*)::int FROM properties WHERE owner_id = $1 AND status = 'approved' AND deleted_at IS NULL) AS mine_approved,
                (SELECT count(*)::int FROM properties WHERE owner_id = $1 AND status = 'pending' AND deleted_at IS NULL) AS mine_pending,
                (SELECT count(*)::int FROM properties WHERE owner_id = $2 AND status = 'pending') AS big_pending`, [me.id, big])).rows[0];
      assert.ok(shape.total >= 3300 && shape.mine_approved >= 300 && shape.mine_pending === 0 && shape.big_pending >= 1000,
        `the fixture is not the shape the measurement needs: ${JSON.stringify(shape)}`);

      const session = (await owner!.query(
        'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [me.id])).rows[0].id as string;
      const asMe = { role: 'user' as const, accountId: me.id, sessionId: session };
      const probe = () => withActor(pool!, asMe, async (tx) => {
        const idx = (await tx.query("SELECT indexdef FROM pg_indexes WHERE indexname = 'properties_owner_pending'")).rows;
        assert.equal(idx.length, 1, 'properties_owner_pending is not in the catalogue as the app role sees it');
        assert.match(String(idx[0].indexdef), /\(owner_id\) WHERE \(\(status = 'pending'::moderation_status\) AND \(deleted_at IS NULL\)\)/);
        const { rows } = await tx.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${PROPERTY_PENDING_CAP_SQL}`, [MAX_PENDING_PROPERTIES]);
        const nodes: Array<Record<string, unknown>> = [];
        (function walk(x: Record<string, unknown>) { nodes.push(x); ((x.Plans as Array<Record<string, unknown>>) ?? []).forEach(walk); })(
          (rows[0]['QUERY PLAN'] as Array<{ Plan: Record<string, unknown> }>)[0].Plan);
        const scan = nodes.find((n) => n['Relation Name'] === 'properties');
        assert.ok(scan, 'no scan of properties in the plan');
        return scan;
      });

      // NONE WAITING: the answer is zero and it costs zero rows — not the catalogue.
      let scan = await probe();
      assert.equal(scan['Index Name'], 'properties_owner_pending',
        `the app role's probe read properties by ${scan['Node Type']} on ${scan['Index Name'] ?? 'no index'}, not the index of its waiting rows`);
      assert.equal(scan['Actual Rows'], 0);
      assert.equal(scan['Rows Removed by Filter'] ?? 0, 0, 'the probe examined rows that were not waiting');

      // SEVEN WAITING: five examined, because the LIMIT bounds what is examined too.
      await owner!.query(
        "UPDATE properties SET status = 'pending', reviewed_at = NULL WHERE id IN (SELECT id FROM properties WHERE owner_id = $1 AND slug LIKE 'pcap-%' ORDER BY slug LIMIT 7)", [me.id]);
      await owner!.query('VACUUM ANALYZE properties');
      scan = await probe();
      assert.equal(scan['Index Name'], 'properties_owner_pending');
      assert.equal(scan['Actual Rows'], MAX_PENDING_PROPERTIES, 'seven waiting and the probe examined more than the five it needs');
      assert.equal(scan['Rows Removed by Filter'] ?? 0, 0);
    } finally {
      await owner!.query("SELECT set_config('app.account_id', '', false)");
      await owner!.query("DELETE FROM properties WHERE slug LIKE $1", [`pcap-%-${process.pid}-%`]);
      await owner!.query('DELETE FROM accounts WHERE id = $1', [big]);
      await owner!.query('DELETE FROM rate_limits WHERE key = $1', [big]);
    }
  });
});

// ---------------------------------------------------------------------------------------
// pwR5-PROPNUM (server) — a fraction in a whole-number question of a property is refused by name, and a price below a halala is a 400.
//
// Goods landed `FilterOptions.wholeIntegers` for its own two doors (listing-spec-whole.db.test.ts, request-spec-whole.db.test.ts); this is the
// property's. What is held, each through the door it names, written the way production writes it (POST and PUT through the routes as a signed-in
// owner with three photographs) and read the way each person reads it:
//   * CREATE and EDIT answer `400 {error:{code:'spec_not_whole', field:<the question's key>}}` for a fraction in an `integer` question
//     (`bathrooms`, `kitchens`, `rooms`), as a JSON number or a numeric string, name the FIRST such key in the sender's order, and leave NO row
//     (a create) or the row byte for byte as it was (an edit) and NO notice behind;
//   * THE NOTICE PROOF IS NOT VACUOUS. A moderator is told of a property by a digest deduped per moderator by title, 15 minutes and UNREAD
//     (0509), and of an edit that sends an approved one back by a notice that is never deduped (0507, `v_back`). Each refused arm CLEARS the
//     moderator's inbox, asserts it empty, refuses, and asserts it still empty; after the refusals a valid write of the same body shows the very
//     notice the refusal would have caused (exactly one digest on a create; exactly one «عقار أُعيد إرساله للمراجعة» on an edit of an approved
//     property), so «told nobody» is not green because the trigger was asleep. Read from the moderator's `notifications`, never in ETL mode;
//   * a whole number is kept, a `decimal` question keeps its fraction, an out-of-range fraction is the silent drop it always was;
//   * EVERY READER still answers a fraction already stored (a refused reader would answer a read of a stored row with `400 spec_not_whole`):
//     the public page, the owner's own copy and the moderator's queue. A COUNT question (`bathrooms`, `rooms`, `floors`, `bedrooms`) is the
//     exception on what is SHOWN, not on what is answered: `withPublishedCounts` publishes the generated column, which is NULL for a fraction
//     («a fraction is no count», room-count-cases.json), so the page and the queue leave the key out and the owner's copy, which reads the raw
//     `specs`, shows 2.5. A question that is no count (`kitchens`) is shown with its fraction on all three;
//   * the price: `0.004` rounds to `0.00` in `numeric(15,2)` and failed `properties_price_check` as a 500; the schema's floor is now the smallest
//     price the column keeps, `0.01` (`minimum`, not `multipleOf`: that refuses 0.07 and 19.99 over doubles).
//
// Every value, key and title is written out here by hand, never read from the constant under test.

const MODERATOR = '+966552170074';   // declared in backend/etl/fixtures/known-numbers.txt
const DIGEST = 'عقارات جديدة بانتظار المراجعة';
const BACK = 'عقار أُعيد إرساله للمراجعة';
let mod: { id: string; headers: Record<string, string> } | null = null;

async function cleanModerator(): Promise<void> {
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'", [MODERATOR]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [MODERATOR]);
  // A moderator's row is the loader's to delete (the guard on `moderators`); the account goes with it.
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = $1)', [MODERATOR]);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [MODERATOR]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

const wire = (field: string) => ({ error: { code: 'spec_not_whole', field } });
/** The photograph limit is 100 a Riyadh day per account (0295:76, `p_per_day`) and the file above has spent most of it: these tests start from an unspent day (as `clean()` does). */
const freshHour = () => owner!.query('DELETE FROM rate_limits WHERE key = $1', [me.id]);
const put = (app: ReturnType<typeof buildServer>, id: string, payload: object) =>
  app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, payload, headers: me.headers });
const ownRows = async () => Number((await owner!.query('SELECT count(*) AS n FROM properties WHERE owner_id = $1', [me.id])).rows[0].n);
/** The moderator's whole inbox, every type, by title. A clean count: the moderator's notices are deleted first and asserted empty. */
const told = async () => (await owner!.query(
  'SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [mod!.id])).rows.map((r) => r.title as string);
const clearMod = async () => {
  await owner!.query('DELETE FROM notifications WHERE account_id = $1', [mod!.id]);
  assert.deepEqual(await told(), [], 'the moderator\'s inbox was not emptied');
};
/** The whole row as JSON, and its photographs in order: a refused edit leaves both exactly as they were. */
const snapshot = async (id: string) => ({
  row: (await owner!.query('SELECT to_jsonb(p.*) AS row FROM properties p WHERE p.id = $1', [id])).rows[0].row,
  photos: (await owner!.query('SELECT ordinal, upload_id FROM property_images WHERE property_id = $1 ORDER BY ordinal', [id])).rows,
});
const storedSpecs = async (id: string) => (await owner!.query('SELECT specs FROM properties WHERE id = $1', [id])).rows[0].specs;
const storedPrice = async (id: string) => (await owner!.query('SELECT price::text AS price FROM properties WHERE id = $1', [id])).rows[0].price as string | null;

/** A villa for sale written the way the app writes it, and approved at once (a create counts toward the owner's five waiting adverts). */
async function madeProperty(
  app: ReturnType<typeof buildServer>, specs: Record<string, unknown>, over: Record<string, unknown> = {},
): Promise<{ id: string; pics: string[] }> {
  const pics = await three(app);
  const r = await post(app, await draft(pics, { specs, ...over }));
  assert.equal(r.statusCode, 200, `the create was refused: ${r.body}`);
  await approveInDb(r.json().id);
  return { id: r.json().id as string, pics };
}

describe('a fraction in a whole-number question of a property (pwR5-PROPNUM, server)', () => {
  before(async () => {
    if (!pool || !owner) return;
    await cleanModerator();
    const first = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool, store });
    try {
      const id = (await owner.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مشرف', true) RETURNING id`, [MODERATOR])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: MODERATOR }, headers: APP });
      const signed = (await first.inject({
        method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: MODERATOR, code: sent.get(MODERATOR) }, headers: APP })).json();
      mod = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
      // A moderator, and a step-up on THIS session: the queue is behind the `elevated` guard.
      await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
      const session = (await owner.query(
        'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [id])).rows[0].id;
      await owner.query(
        "INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id, session]);
    } finally { await first.close(); }
  });
  after(async () => { if (owner && pool) await cleanModerator(); mod = null; });
  beforeEach(async () => { if (owner && me) await freshHour(); });

  test('CREATE: refused by name, no row and no notice; then the same body with a whole number writes, and the moderator is told once', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const pics = await three(app);
      await clearMod();
      const before = await ownRows();
      for (const [specs, field] of [
        [{ bathrooms: 2.5 }, 'bathrooms'],
        [{ bathrooms: '2.5' }, 'bathrooms'],
        [{ rooms: 4, bathrooms: 2.5 }, 'bathrooms'],
        [{ kitchens: 1.5 }, 'kitchens'],
        [{ rooms: 3.5 }, 'rooms'],
        [{ kitchens: 1.5, bathrooms: 2.5 }, 'kitchens'],
        [{ bathrooms: 2.5, kitchens: 1.5 }, 'bathrooms'],
      ] as [Record<string, unknown>, string][]) {
        const res = await post(app, await draft(pics, { specs }));
        assert.equal(res.statusCode, 400, `${JSON.stringify(specs)}: ${res.body}`);
        assert.deepEqual(res.json(), wire(field), `${JSON.stringify(specs)}: the wire body`);
      }
      assert.equal(await ownRows(), before, 'a refused create left a row');
      assert.deepEqual(await told(), [], 'a refused create told the moderator');
      // THE POSITIVE CONTROL, on the same trigger and the same body but whole: one digest, so the silence above was the refusal's.
      const ok = await post(app, await draft(pics, { specs: { rooms: 4, bathrooms: 2 } }));
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal(await ownRows(), before + 1);
      assert.deepEqual(await told(), [DIGEST], 'CONTROL: a created property must tell the moderator exactly once, or «told nobody» above proves nothing');
      assert.deepEqual(await storedSpecs(ok.json().id), { rooms: 4, bathrooms: 2 });
    } finally { await app.close(); }
  });

  // A REFUSED property: a published one is not edited at all (legal issue 6, 7 Dec 2026), so the edit this holds is a refused one's.
  test('EDIT of a refused property: refused by name, the row byte for byte as it was, nobody told; then a whole-number edit writes and sends it back for review, told once', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const prop = await madeProperty(app, { rooms: 4, bathrooms: 2 });
      await owner!.query("UPDATE properties SET status = 'rejected', review_note = 'الصور لا تطابق العقار' WHERE id = $1", [prop.id]);
      await clearMod();
      const was = await snapshot(prop.id);
      assert.equal(was.row.status, 'rejected');
      assert.equal(was.photos.length, 3, 'the fixture has no photographs, so the byte-for-byte comparison would leave them out');
      for (const [specs, field] of [
        [{ rooms: 4, bathrooms: 2.5 }, 'bathrooms'],
        [{ rooms: 4, bathrooms: '2.5' }, 'bathrooms'],
        [{ kitchens: 1.5 }, 'kitchens'],
        [{ kitchens: 1.5, bathrooms: 2.5 }, 'kitchens'],
      ] as [Record<string, unknown>, string][]) {
        const res = await put(app, prop.id, await draft(prop.pics, { title: 'فيلا واسعة بعد التعديل', price: 1750000, specs }));
        assert.equal(res.statusCode, 400, `${JSON.stringify(specs)}: ${res.body}`);
        assert.deepEqual(res.json(), wire(field), `${JSON.stringify(specs)}: the wire body`);
      }
      assert.deepEqual(await snapshot(prop.id), was, 'a refused edit changed the row or its photographs');
      assert.deepEqual(await told(), [], 'a refused edit told the moderator');
      // THE POSITIVE CONTROL: the same edit, whole. A refused property that changes goes back to the queue and says so, never deduped.
      const ok = await put(app, prop.id, await draft(prop.pics, { title: 'فيلا واسعة بعد التعديل', price: 1750000, specs: { rooms: 4, bathrooms: 3 } }));
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal(ok.json().status, 'pending');
      const now = await snapshot(prop.id);
      assert.deepEqual([now.row.title, now.row.status, now.row.specs], ['فيلا واسعة بعد التعديل', 'pending', { rooms: 4, bathrooms: 3 }]);
      assert.deepEqual(await told(), [BACK], 'CONTROL: an edit that sends a refused property back must tell the moderator exactly once, or «told nobody» above proves nothing');
    } finally { await app.close(); }
  });

  test('a whole number is kept however it is written; a `decimal` question keeps its fraction; an out-of-range fraction is dropped, not refused', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // The controls are the catalogue's own words, read from the database and not assumed.
      const kinds = (await owner!.query(
        `SELECT key, kind, min_value, max_value FROM spec_fields WHERE catalogue = 'property' AND owner_key = 'villa'
          AND key IN ('bathrooms', 'kitchens', 'builtArea') ORDER BY key`)).rows;
      assert.deepEqual(kinds.map((k) => [k.key, k.kind, Number(k.min_value), Number(k.max_value)]), [
        ['bathrooms', 'integer', 0, 100], ['builtArea', 'decimal', 1, 10000000], ['kitchens', 'integer', 0, 20]]);
      const whole = await madeProperty(app, { bathrooms: 2, kitchens: '3.0' });
      assert.deepEqual(await storedSpecs(whole.id), { bathrooms: 2, kitchens: 3 }, '2 and \'3.0\' are whole numbers');
      const decimal = await madeProperty(app, { builtArea: 320.5 });
      assert.deepEqual(await storedSpecs(decimal.id), { builtArea: 320.5 }, 'a decimal question lost its fraction');
      // Range first: 20.5 and -0.5 are outside 0..20, so they are the silent drop they always were (200, the key gone).
      for (const out of [20.5, -0.5]) {
        const dropped = await madeProperty(app, { bathrooms: 2, kitchens: out });
        assert.deepEqual(await storedSpecs(dropped.id), { bathrooms: 2 }, `${out} was kept, or refused, or took the neighbouring answer with it`);
      }
      // And the edge inside the range IS refused: 19.5.
      const edge = await post(app, await draft(await three(app), { specs: { kitchens: 19.5 } }));
      assert.deepEqual([edge.statusCode, edge.json()], [400, wire('kitchens')]);
    } finally { await app.close(); }
  });

  test('EVERY READER answers a fraction already stored: the public page, the owner\'s own copy and the moderator\'s queue (never a 400 spec_not_whole)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // What an older writer stored: put straight in by the owner role, as the loader writes `specs` verbatim. `bathrooms` is a COUNT question
      // (the page publishes the generated column, NULL for a fraction) and `kitchens` is not, so one stored fraction is left out of the page and
      // the queue and the other is shown, and the owner's copy shows both.
      const fraction = { rooms: 4, bathrooms: 2.5, kitchens: 1.5 };
      const live = await madeProperty(app, { rooms: 4, bathrooms: 2, kitchens: 1 });
      await owner!.query('UPDATE properties SET specs = $2::jsonb WHERE id = $1', [live.id, JSON.stringify(fraction)]);
      await approveInDb(live.id); // a change to an approved property sends it back to the queue, even by the owner role
      assert.deepEqual(await storedSpecs(live.id), fraction, 'the fixture did not store the fraction, so the readers below judge nothing');
      const page = await app.inject({ method: 'GET', url: `/api/v1/properties/${live.id}`, headers: APP });
      assert.equal(page.statusCode, 200, page.body);
      assert.deepEqual(page.json().specs, { rooms: 4, kitchens: 1.5 },
        'the public page refused or rewrote a stored fraction (the count question `bathrooms` is left out: a fraction is no count)');
      const mine = await app.inject({ method: 'GET', url: `/api/v1/me/properties/${live.id}`, headers: me.headers });
      assert.equal(mine.statusCode, 200, mine.body);
      assert.deepEqual(mine.json().specs, fraction, 'the owner\'s own copy refused or rewrote a stored fraction');
      // The queue, for a property still waiting: made by the route (so it is pending), then the fraction put in.
      const waiting = await post(app, await draft(await three(app), { specs: { rooms: 4, bathrooms: 2, kitchens: 1 } }));
      assert.equal(waiting.statusCode, 200, waiting.body);
      const id = waiting.json().id as string;
      await owner!.query('UPDATE properties SET specs = $2::jsonb WHERE id = $1', [id, JSON.stringify(fraction)]);
      for (const tab of ['', '?status=all&limit=50']) {
        const q = await app.inject({ method: 'GET', url: `/api/v1/admin/properties${tab}`, headers: mod!.headers });
        assert.equal(q.statusCode, 200, `the queue${tab}: ${q.body}`);
        const row = (q.json().items as { id: string; specs: unknown }[]).find((x) => x.id === id);
        assert.ok(row, `the queue${tab} does not list the waiting property`);
        assert.deepEqual(row.specs, { rooms: 4, kitchens: 1.5 }, `the queue${tab} refused or rewrote a stored fraction`);
      }
    } finally { await app.close(); }
  });

  test('THE POSITION, documented: the check runs after the catalogue\'s own refusals, so a body that is also an unknown city answers that 409', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const res = await post(app, await draft(await three(app), { cityId: 32000, specs: { bathrooms: 2.5 } }));
      assert.deepEqual([res.statusCode, res.json().error], [409, { code: 'conflict', reason: 'unknown_city', field: 'cityId' }]);
    } finally { await app.close(); }
  });
});

describe('the price floor of a property is a halala (pwR5-PROPNUM, server)', () => {
  beforeEach(async () => { if (owner && me) await freshHour(); });
  test('a price below 0.01 is `400 validation_failed` naming `/price`, on a create and on an edit; the prices a halala-keeping column can hold pass', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const pics = await three(app);
      const before = await ownRows();
      for (const price of [0.004, 0.0099, 0.005, 0, -1]) {
        const res = await post(app, await draft(pics, { price }));
        assert.equal(res.statusCode, 400, `${price}: ${res.body}`);
        assert.equal(res.json().error.code, 'validation_failed');
        assert.ok((res.json().error.issues as string[]).some((i) => i.startsWith('/price ')), `${price}: the 400 does not name /price: ${res.body}`);
      }
      assert.equal(await ownRows(), before, 'a refused create left a row');
      // The floor's own words, and nothing more than the floor: a smaller number is refused, 0.01 is not.
      assert.deepEqual((await post(app, await draft(pics, { price: 0.004 }))).json(), { error: { code: 'validation_failed', issues: ['/price must be >= 0.01'] } });
      const prop = await madeProperty(app, { rooms: 4 }, { price: 1800000 });
      // Refused: a published property is not edited (legal issue 6, 7 Dec 2026), so the edits below are a refused one's.
      await owner!.query("UPDATE properties SET status = 'rejected', review_note = 'السعر غير صحيح' WHERE id = $1", [prop.id]);
      const was = await snapshot(prop.id);
      const edit = await put(app, prop.id, await draft(prop.pics, { title: 'فيلا واسعة بعد التعديل', price: 0.004 }));
      assert.equal(edit.statusCode, 400, edit.body);
      assert.deepEqual(edit.json(), { error: { code: 'validation_failed', issues: ['/price must be >= 0.01'] } });
      assert.deepEqual(await snapshot(prop.id), was, 'a refused edit changed the row');
      // What passes, stored as the column keeps it: a halala, the prices a `multipleOf: 0.01` refuses over doubles (0.07, 19.99), a third decimal
      // the column rounds (4500.456 is 4500.46: never a 500), the ceiling, and no price at all (null is unpriced: not a price, and not a refusal).
      for (const [price, stored] of [
        [0.01, '0.01'], [0.07, '0.07'], [19.99, '19.99'], [4500.46, '4500.46'], [4500.456, '4500.46'], [100000000000, '100000000000.00'], [null, null],
      ] as [number | null, string | null][]) {
        const ok = await madeProperty(app, { rooms: 4 }, { price });
        assert.equal(await storedPrice(ok.id), stored, `${price}`);
      }
      // The same floor on an edit that is valid: the price changes and the property goes back for review.
      const dearer = await put(app, prop.id, await draft(prop.pics, { title: 'فيلا واسعة بعد التعديل', price: 0.07 }));
      assert.equal(dearer.statusCode, 200, dearer.body);
      assert.equal(await storedPrice(prop.id), '0.07');
    } finally { await app.close(); }
  });
});
