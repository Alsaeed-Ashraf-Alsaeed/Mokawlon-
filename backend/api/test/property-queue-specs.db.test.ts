// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PWR5-PQ, THE PROPERTY QUEUE: A MODERATOR READS EVERYTHING A WAITING ADVERT WILL PUBLISH, BEFORE HE APPROVES IT. The goods queue's B5 in
// its property shape. A waiting property has only ONE door a moderator may read it through, the queue row: the public page reads
// `properties_live` and the owner's copy is the owner's, and both answer 404 for an advert that is not live and not his. Until this
// change the row lacked seven values the page publishes the moment he approves: `specs` (the written «أخرى: …», the 18 free-text
// questions, the seven licence-number answers), `nationalAddress`, `locationUrl` (the seller's maps link: the app opened a link built
// from the pin instead), `priceNegotiable`, `extraLicenseNumber`, `districtRaw` and `regionId`.
//
// Written the way production writes it (POST through the route, as a signed-in seller with three photographs) and read the way each
// person reads it, with THEIR OWN door:
//   P0  the only door: the advert is pending and the two other doors answer the moderator 404.
//   P1  a property created with EVERY one set: each value read back equals what was sent, on the pending list and on «الكل»; the row's
//       keys are a literal set; the private `location_raw` is in no body, and the grant says so.
//   P2  the page held against the row: the keys the page has that the row does not are a literal set with the renames written out,
//       the shared keys carry the same value but for the declared differences, and `specs` is the page's minus the licence numbers.
//   P3  the offer reaches the filter and the counts are the page's: a yearly rent, a wish, a hotel, and a row an older writer left dirty.
//   P4  «المكتملة»: a closed deal's row carries the same keys, and the public door answers the moderator 404 (the closed gate).
//   P5  who gets it, on EVERY tab: an elevated moderator; not a listed one who has not stepped up; not the seller; not a guest; not a
//       moderator taken off the list. No refusal carries a marker or a new key.
//   P6  read cost: the same number of statements for one row as for twenty-five.
//
// Every expected value is written out here by hand, never read from the select, the core types or the route's schema.
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { adCheck } from './rega-checks.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { resetSpecCatalogue } from '../../core/src/property-detail.ts';
import { propertyQueue, propertyHistory } from '../../core/src/property-write.ts';
import type { Queryer } from '../../core/src/properties.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170092', MODERATOR = '+966552170074', LISTED = '+966552170076', REMOVED = '+966552170077';
const PHONES = [SELLER, MODERATOR, LISTED, REMOVED];
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let me: Who, mod: Who, listed: Who, removed: Who;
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

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  const mine = 'SELECT id FROM accounts WHERE phone = ANY($1)';
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      return { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    };
    me = await signIn(SELLER, 'بائع'); mod = await signIn(MODERATOR, 'مشرف'); listed = await signIn(LISTED, 'مشرف لم يؤكد'); removed = await signIn(REMOVED, 'مشرف أُزيل');
    // Three moderators. Only the first holds a step-up on its session (the queue is behind the `elevated` guard); the second is listed and has
    // not stepped up; the third did and is then taken off the list.
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1), ($2), ($3)', [mod.id, listed.id, removed.id]);
    for (const who of [mod, removed]) {
      const session = (await owner.query(
        'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id;
      await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [who.id, session]);
    }
    await first.close();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
// The create's cap of five waiting adverts (0388): each test posts as the one seller, so what an earlier test left waiting is withdrawn
// before the next, as its owner would withdraw it. Each test starts with none waiting, and makes the ones it reads itself.
beforeEach(async () => {
  if (owner && me) await owner.query("UPDATE properties SET deleted_at = now() WHERE owner_id = $1 AND status = 'pending' AND deleted_at IS NULL", [me.id]);
});
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });

async function uploaded(app: Server): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}
const expiryIn = async (days: number): Promise<string> => (await owner!.query(
  `SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int, 'YYYY-MM-DD') AS d`, [days])).rows[0].d as string;

/** A draft, with its own REGA check unless it is a wish (which needs no licence). Created the way the app creates it. */
async function create(app: Server, over: Record<string, unknown>): Promise<string> {
  const wanted = String(over.offerType ?? 'sale').startsWith('wanted');
  const d: Record<string, unknown> = {
    title: 'فيلا للمراجعة', description: 'وصف', propertyType: 'villa', offerType: 'sale', advertiserRole: 'owner',
    cityId: city, uploadIds: [await uploaded(app), await uploaded(app), await uploaded(app)], ...over,
  };
  if (!wanted) {
    d.adLicenseExpiry = await expiryIn(365);
    Object.assign(d, await adCheck(owner!, me.id, { propertyType: String(d.propertyType), cityId: (d.cityId as number | null) ?? null }));
  }
  const made = await app.inject({ method: 'POST', url: '/api/v1/properties', payload: d, headers: me.headers });
  assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
  return made.json().id as string;
}
const decide = (app: Server, id: string, payload: object) =>
  app.inject({ method: 'POST', url: `/api/v1/admin/properties/${id}/decision`, payload, headers: mod.headers });
const stored = async (id: string) => (await owner!.query('SELECT specs, offer_group::text AS g FROM properties WHERE id = $1', [id])).rows[0] as { specs: Record<string, unknown>; g: string };

/** The row as the moderator's routes serve it, by id: the pending list when `status` is undefined, else that tab. */
async function queueRow(app: Server, id: string, status?: string): Promise<Record<string, any> | undefined> {
  const r = await app.inject({ method: 'GET', url: `/api/v1/admin/properties${status ? `?status=${status}&limit=50` : '?limit=50'}`, headers: mod.headers });
  assert.equal(r.statusCode, 200, `the moderator's queue was refused: ${r.statusCode} ${r.body}`);
  return (r.json().items as Record<string, any>[]).find((x) => x.id === id);
}
async function publicPage(app: Server, id: string): Promise<Record<string, any>> {
  const r = await app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers: APP });
  assert.equal(r.statusCode, 200, `the public page was not served: ${r.statusCode} ${r.body}`);
  return r.json();
}

// The keys of one queue row, written out by hand and sorted: the 36 that were (with A4's publisherVerified) and the seven this batch adds.
const ROW_KEYS = [
  'adLicenseExpiry', 'adLicenseNumber', 'advertiserRole', 'area', 'bathrooms', 'bedrooms', 'checks', 'cityId', 'contactPhone', 'dealStatus',
  'description', 'districtId', 'districtRaw', 'extraLicenseNumber', 'falLicenseNumber', 'floors', 'hasDisputes', 'id', 'lat', 'licenceLapsed',
  'lng', 'locationUrl', 'nationalAddress', 'offerGroup', 'offerType', 'ownerId', 'ownerImageUrl', 'ownerName', 'photos', 'postedAt', 'price',
  'priceNegotiable', 'propertyType', 'publisherVerified', 'regionId', 'reviewNote', 'rightsNotes', 'rooms', 'slug', 'specs', 'status', 'title',
  'updatedAt',
].sort();
// The 38 keys of the public page (property-licence-strip.db.test.ts holds them too).
const PAGE_KEYS = [
  'adLicenceChecked', 'adLicenseExpiry', 'adLicenseNumber', 'advertiserImageUrl', 'advertiserName', 'advertiserRatings', 'advertiserRole', 'area',
  'cityId', 'dealStatus', 'description', 'districtId', 'districtRaw', 'extraLicenseNumber', 'extraLicensed', 'falLicenseNumber', 'falVerified',
  'hasDisputes', 'id', 'images', 'lat', 'lng', 'locationUrl', 'nationalAddress', 'offerGroup', 'offerType', 'postedAt', 'price', 'priceNegotiable',
  'propertyType', 'regionId', 'rightsNotes', 'slug', 'specLicences', 'specs', 'takenByYou', 'title', 'views',
].sort();
const PERMIT = 'PERMIT-4455', EXTRA = 'EXTRA-7788', MAPS = 'https://maps.app.goo.gl/PQMARKER', LEGACY_RAW = 'LEGACY-PRIVATE-RAW-PQ';

/** The villa every arm below creates: a choice, a written «أخرى», a multi-choice and the licence-number text answer. */
const VILLA_SPECS = { finishing: 'لوكس', facing: 'أخرى: واجهة جنوبية غربية', utilities: ['كهرباء', 'ماء'], buildingPermit: PERMIT };

describe('P0 and P1: a waiting property\'s row carries everything the page will publish, and it is the ONLY door', () => {
  test('P0 + P1: created through POST with every value set, the pending list and «الكل» carry each as sent, in exactly the keys written out', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      // A city that has a district of the catalogue; its region is read by the door from the city, never sent.
      const place = (await owner!.query(
        `SELECT d.id::int AS district, d.city_id::int AS city, c.region_id::int AS region
           FROM districts d JOIN cities c ON c.id = d.city_id WHERE NOT c.is_region ORDER BY d.id LIMIT 1`)).rows[0] as { district: number; city: number; region: number };
      const id = await create(app, {
        title: 'فيلا كاملة البيانات للمراجعة', description: 'وصف البائع كاملًا', propertyType: 'villa', offerType: 'sale',
        cityId: place.city, districtId: place.district, lat: 24.77, lng: 46.72, locationUrl: MAPS, nationalAddress: 'RRRD2929',
        area: 400, price: 1800000, priceNegotiable: true, extraLicenseNumber: EXTRA, hasDisputes: true, rightsNotes: 'رهن عقاري قائم',
        contactPhone: '+966552170093', specs: VILLA_SPECS,
      });
      // The one column no door writes (a legacy row's), set beside the district the way an older writer left it.
      await inEtl('UPDATE properties SET district_raw = $2 WHERE id = $1', [id, 'حي-PQ-قديم']);

      // P0, THE PRECONDITION the whole review rests on: the advert is pending, the create kept every answer, and no door a moderator may
      // use but the queue serves it.
      const row0 = (await owner!.query(`SELECT status::text AS status, region_id::int AS region FROM properties WHERE id = $1`, [id])).rows[0];
      assert.deepEqual(row0, { status: 'pending', region: place.region });
      assert.deepEqual((await stored(id)).specs, VILLA_SPECS, 'the create did not keep the answers, so the equality below would judge nothing');
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers: mod.headers })).statusCode, 404, 'the public page serves a pending advert');
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/properties/${id}`, headers: mod.headers })).statusCode, 404, 'the owner\'s copy serves another account');

      const expected = {
        id, title: 'فيلا كاملة البيانات للمراجعة', description: 'وصف البائع كاملًا', propertyType: 'villa', offerType: 'sale', offerGroup: 'sale',
        advertiserRole: 'owner', cityId: place.city, regionId: place.region, districtId: place.district, districtRaw: 'حي-PQ-قديم',
        lat: 24.77, lng: 46.72, locationUrl: MAPS, nationalAddress: 'RRRD2929', area: 400, price: 1800000, priceNegotiable: true,
        extraLicenseNumber: EXTRA, hasDisputes: true, rightsNotes: 'رهن عقاري قائم', contactPhone: '+966552170093', status: 'pending',
        dealStatus: 'available', specs: VILLA_SPECS,
      };
      for (const [where, status] of [['the pending list', undefined], ['«الكل»', 'all']] as const) {
        const res = await app.inject({ method: 'GET', url: `/api/v1/admin/properties${status ? `?status=${status}&limit=50` : ''}`, headers: mod.headers });
        assert.equal(res.statusCode, 200, res.body);
        const row = (res.json().items as Record<string, any>[]).find((x) => x.id === id);
        assert.ok(row, `${where} does not list the advert`);
        for (const [key, value] of Object.entries(expected)) assert.deepEqual(row[key], value, `${where}: «${key}» is not what the seller sent`);
        assert.deepEqual(Object.keys(row).sort(), ROW_KEYS, `${where}: the keys of a queue row are not the set written out above`);
        // The moderators read the licence numbers HERE, and the page serves badges only.
        assert.equal(row.specs.buildingPermit, PERMIT);
        assert.equal(row.extraLicenseNumber, EXTRA);
      }
    } finally { await app.close(); }
  });

  test('THE GRANT: the app role reads the seven new columns and never location_raw, so a select that named it would be a 500 and a body search finds nothing', async (t) => {
    if (needDb(t)) return;
    const priv = async (col: string) => (await owner!.query(
      "SELECT has_column_privilege('mokawlon_app', 'properties', $1, 'SELECT') AS ok", [col])).rows[0].ok as boolean;
    for (const col of ['specs', 'national_address', 'location_url', 'price_negotiable', 'extra_license_number', 'district_raw', 'region_id']) {
      assert.equal(await priv(col), true, `${col}: the app role cannot read what the queue selects`);
    }
    assert.equal(await priv('location_raw'), false, 'the app role can read the private legacy location_raw');
  });
});

describe('P2: the keys the page has that the row does not are a literal set, with the renames written out', () => {
  test('after approval: the page\'s own keys, the page-only keys, the row-only keys, each rename, and every shared value', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await create(app, {
        title: 'فيلا للمقارنة بالصفحة', description: 'وصف', propertyType: 'villa', offerType: 'sale', area: 380, price: 2100000,
        priceNegotiable: true, locationUrl: MAPS, nationalAddress: 'RRRD1111', extraLicenseNumber: EXTRA, lat: 24.7, lng: 46.7,
        hasDisputes: true, rightsNotes: 'ملاحظة', contactPhone: '+966552170093', specs: VILLA_SPECS,
      });
      const decided = await decide(app, id, { status: 'approved', runDays: 30 });
      assert.equal(decided.statusCode, 200, decided.body);
      const row = await queueRow(app, id, 'published');
      assert.ok(row, 'the «المنشورة» tab does not list the approved advert');
      const page = await publicPage(app, id);

      assert.deepEqual(Object.keys(page).sort(), PAGE_KEYS, 'the public page\'s keys are not the 38 written out');
      // The page's keys the row leaves out: counters and a viewer flag (the seller's words are not in them), the renames, the marks and
      // the badge list. Written out, with the reason beside each.
      const PAGE_ONLY = [
        'adLicenceChecked',   // row.checks.adLicenceChecked
        'advertiserImageUrl', // row.ownerImageUrl
        'advertiserName',     // row.ownerName
        'advertiserRatings',  // a counter, not the seller's words
        'extraLicensed',      // true exactly when row.extraLicenseNumber is not empty
        'falVerified',        // row.checks.falVerified
        'images',             // row.photos
        'specLicences',       // the badges the page makes of the licence numbers the row carries in `specs`
        'takenByYou',         // a viewer flag, false for a stranger
        'views',              // the public counter
      ];
      assert.deepEqual(Object.keys(page).filter((k) => !(k in row)).sort(), PAGE_ONLY, 'the page publishes a key the row does not carry: a moderator approves it unread');
      // The row's keys the page leaves out, and why: the moderator's own business.
      const ROW_ONLY = [
        'bathrooms', 'bedrooms', 'floors', 'rooms', // the four counts: the page merges them into its `specs` (and a hotel's under roomsCount)
        'checks', 'contactPhone', 'licenceLapsed', 'ownerId', 'ownerImageUrl', 'ownerName', 'photos', 'publisherVerified', 'reviewNote', 'status', 'updatedAt',
      ].sort();
      assert.deepEqual(Object.keys(row).filter((k) => !(k in page)).sort(), ROW_ONLY);

      // THE RENAMES, written out and their values compared.
      assert.deepEqual(page.images, row.photos, 'images = photos');
      assert.equal(page.advertiserName, row.ownerName, 'advertiserName = ownerName');
      assert.equal(page.advertiserImageUrl, row.ownerImageUrl, 'advertiserImageUrl = ownerImageUrl');
      assert.equal(page.adLicenceChecked, row.checks.adLicenceChecked, 'adLicenceChecked = checks.adLicenceChecked');
      assert.equal(page.falVerified, row.checks.falVerified, 'falVerified = checks.falVerified');
      assert.equal(page.extraLicensed, row.extraLicenseNumber !== '', 'extraLicensed is true exactly when the number is not empty');
      assert.equal(page.extraLicensed, true, 'the arm is not vacuous: the advert holds an extra licence');

      // EVERY OTHER SHARED KEY HAS THE SAME VALUE, but for the declared differences: the page serves '' for the extra number (0484) and
      // for this owner's advert's FAL (a broker's or an agent's is served since 7 Dec 2026: property-licence-strip.db.test.ts, E), and
      // `specs` is the row's minus the licence numbers, which the page names as badges.
      const DECLARED = new Set(['falLicenseNumber', 'extraLicenseNumber', 'specs']);
      for (const key of Object.keys(page).filter((k) => k in row && !DECLARED.has(k))) assert.deepEqual(page[key], row[key], `«${key}» differs between the page and the row`);
      assert.equal(page.extraLicenseNumber, '');
      assert.equal(page.falLicenseNumber, '');
      assert.deepEqual(page.specs, { finishing: 'لوكس', facing: 'أخرى: واجهة جنوبية غربية', utilities: ['كهرباء', 'ماء'] });
      assert.deepEqual(page.specLicences, ['buildingPermit']);
      assert.deepEqual({ ...row.specs, buildingPermit: undefined }, { ...page.specs, buildingPermit: undefined }, 'the row\'s specs are not the page\'s plus the licence number');
      assert.equal(row.specs.buildingPermit, PERMIT);
    } finally { await app.close(); }
  });
});

describe('P3: the offer reaches the filter, and the counts are the page\'s', () => {
  test('a YEARLY RENT keeps the rent-only answers, and a WISH TO BUY keeps its own: each row\'s specs equal the stored specs', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      // `deposit` and `billsIncluded` are questions of the RENT group only: a queue that filtered a rent as «no offer» dropped them
      // from the row while the page published them (the goods lesson Q-F1).
      const rentSpecs = { deposit: 5000, billsIncluded: true, furnished: 'مفروشة بالكامل', rooms: 3 };
      const rent = await create(app, { title: 'شقة للإيجار السنوي', propertyType: 'apartment', offerType: 'yearlyRent', price: 40000, area: 120, specs: rentSpecs });
      const wishSpecs = { rooms: 4 };
      const wish = await create(app, { title: 'مطلوب شقة للشراء', propertyType: 'apartment', offerType: 'wantedBuy', specs: wishSpecs });
      // THE PRECONDITION: the offers are of the groups that own the questions, and the create kept every answer written (so that the
      // equality below is the offer's reaching the filter, not two sides empty).
      assert.deepEqual(await stored(rent), { g: 'rent', specs: rentSpecs }, 'the create did not keep the rent\'s answers');
      assert.deepEqual(await stored(wish), { g: 'wanted', specs: wishSpecs }, 'the create did not keep the wish\'s answers');
      for (const status of [undefined, 'all']) {
        assert.deepEqual((await queueRow(app, rent, status))?.specs, rentSpecs, `${status ?? 'the pending list'}: the rent row lost answers (the offer did not reach the filter)`);
        assert.deepEqual((await queueRow(app, wish, status))?.specs, wishSpecs, `${status ?? 'the pending list'}: the wish row lost answers`);
      }
    } finally { await app.close(); }
  });

  test('a HOTEL\'s rooms come back under roomsCount, with no stray rooms', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const specs = { roomsCount: 40, starRating: '4 نجوم', floors: 6 };
      const id = await create(app, { title: 'فندق للمراجعة', propertyType: 'hotel', offerType: 'sale', price: 90000000, area: 5000, specs });
      assert.deepEqual((await stored(id)).specs, specs, 'the create did not keep the hotel\'s answers');
      const row = (await queueRow(app, id, 'all'))!;
      assert.equal(row.specs.roomsCount, 40);
      assert.ok(!('rooms' in row.specs), 'a hotel row carries a stray rooms');
      assert.equal(row.rooms, 40, 'the row\'s own count is the hotel\'s rooms');
    } finally { await app.close(); }
  });

  test('A ROW AN OLDER WRITER LEFT DIRTY shows exactly what the page shows after approval: a count written as a string of digits is the count, the rest of the dirt is gone', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      // The loader writes `specs` verbatim. `rooms` is the string «٣» (the column's `spec_count` reads it as 3, so the page publishes
      // rooms 3 while `filterSpecs` alone drops a string for an integer question: the only fixture that tells `withPublishedCounts`
      // from nothing); `bathrooms` is a number; `mystery` is a key no type declares; `finishing` is the wrong kind (a number); `facing` is an
      // empty «أخرى: »; `bedrooms` is a count a villa does not declare; `pool` is a declared yes/no beside the dirt.
      const dirty = { rooms: '٣', bathrooms: 2, mystery: 'x', finishing: 3, facing: 'أخرى: ', bedrooms: 5, pool: true };
      const slug = `pq-dirty-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
      // ONE transaction, with its three photographs (a deferred constraint trigger asks for them at commit). An older writer's row has
      // no city and a written place instead (`location_raw`, which a CHECK keeps off a row with a city): the private column the page
      // never publishes and a moderator never reads.
      await owner!.query('BEGIN');
      let id: string;
      try {
        await owner!.query("SELECT set_config('app.role', 'etl', true)");
        id = (await owner!.query(
          `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, price, specs, location_raw, ad_license_number, ad_license_expiry)
           VALUES ($1, $2, 'فيلا قديمة الكتابة', 'villa', 'sale', 'sale', 900000, $3, $4, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
          [me.id, slug, JSON.stringify(dirty), LEGACY_RAW])).rows[0].id as string;
        await owner!.query("INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')", [id]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      assert.deepEqual((await stored(id)).specs, dirty, 'the fixture is not the older writer\'s row');
      const raw = await app.inject({ method: 'GET', url: '/api/v1/admin/properties?status=all&limit=50', headers: mod.headers });
      assert.equal(raw.statusCode, 200, raw.body);
      assert.ok(!raw.body.includes(LEGACY_RAW), 'the private location_raw reached a moderator');
      const before = (raw.json().items as Record<string, any>[]).find((x) => x.id === id)!;
      assert.deepEqual(Object.keys(before).sort(), ROW_KEYS, 'a legacy row\'s keys are the same set');
      assert.equal(before.cityId, null, 'the fixture is a row with no city');
      // What the page shows of it: the villa's own declared answers, and the two counts it publishes (rooms 3 from the string, bathrooms 2).
      const SHOWN = { rooms: 3, bathrooms: 2, pool: true };
      assert.deepEqual(before.specs, SHOWN, 'the queue row is not what the page will show');
      await inEtl("UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1", [id]);
      assert.deepEqual((await publicPage(app, id)).specs, SHOWN, 'CONTROL: the page shows what the row showed before the approval');
    } finally { await app.close(); }
  });
});

describe('P4: «المكتملة» carries the same keys, and the public door is shut to the moderator', () => {
  test('an approved advert whose deal is closed: the completed tab\'s row is the full row, and the page answers the moderator 404', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await create(app, { title: 'فيلا لصفقة مغلقة', propertyType: 'villa', offerType: 'sale', area: 300, price: 1500000, nationalAddress: 'RRRD3333', locationUrl: MAPS, specs: VILLA_SPECS });
      assert.equal((await decide(app, id, { status: 'approved', runDays: 30 })).statusCode, 200);
      const closed = await app.inject({ method: 'PATCH', url: `/api/v1/properties/${id}/flags`, payload: { dealStatus: 'closed' }, headers: me.headers });
      assert.equal(closed.statusCode, 200, closed.body);
      const row = await queueRow(app, id, 'completed');
      assert.ok(row, 'the «المكتملة» tab does not list the closed advert');
      assert.equal(row.dealStatus, 'closed');
      assert.deepEqual(Object.keys(row).sort(), ROW_KEYS);
      assert.equal(row.nationalAddress, 'RRRD3333');
      assert.equal(row.locationUrl, MAPS);
      assert.deepEqual(row.specs, VILLA_SPECS, 'the closed advert\'s row lost an answer');
      // The only reading: a closed advert opens for its owner and its taker alone (CLOSED_PARTY_GATE).
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers: mod.headers })).statusCode, 404, 'the page opens a closed advert for a moderator');
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers: me.headers })).statusCode, 200, 'CONTROL: it opens for its owner');
    } finally { await app.close(); }
  });

  test('a REJECTED advert is read through «المرفوضة» and «الكل» with the same keys', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await create(app, { title: 'فيلا مرفوضة', propertyType: 'villa', offerType: 'sale', nationalAddress: 'RRRD4444', specs: VILLA_SPECS });
      const out = await decide(app, id, { status: 'rejected', note: 'الصور غير واضحة أو لا تخص العقار' });
      assert.equal(out.statusCode, 200, out.body);
      for (const status of ['rejected', 'all']) {
        const row = await queueRow(app, id, status);
        assert.ok(row, `${status}: the rejected advert is not listed`);
        assert.deepEqual(Object.keys(row).sort(), ROW_KEYS, status);
        assert.equal(row.nationalAddress, 'RRRD4444');
        assert.deepEqual(row.specs, VILLA_SPECS);
      }
    } finally { await app.close(); }
  });
});

describe('P5: who gets the row — on every tab', () => {
  const TABS = ['pending', 'published', 'completed', 'rejected', 'all'];
  // Strings that a refusal must never carry: the ad's own markers, and the new keys' names.
  const NEVER = [PERMIT, EXTRA, MAPS, 'nationalAddress', 'locationUrl', 'extraLicenseNumber', 'districtRaw', 'priceNegotiable', '"specs"'];

  test('an elevated moderator is answered on all five tabs; everyone else is refused by name, with nothing of the advert in the refusal', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await create(app, { title: 'فيلا لمن يقرأ الصف', propertyType: 'villa', offerType: 'sale', nationalAddress: 'RRRD5555', locationUrl: MAPS, extraLicenseNumber: EXTRA, specs: VILLA_SPECS });
      // The moderator taken off the list AFTER he stepped up: his session holds a live elevation row, and the guard asks `moderators` too.
      await owner!.query('DELETE FROM moderators WHERE account_id = $1', [removed.id]);
      for (const tab of TABS) {
        const url = `/api/v1/admin/properties?status=${tab}`;
        const ok = await app.inject({ method: 'GET', url, headers: mod.headers });
        assert.equal(ok.statusCode, 200, `${tab}: the elevated moderator was refused: ${ok.body}`);
        const refused: [string, Record<string, string>, number, string][] = [
          ['a listed moderator who has not stepped up', listed.headers, 403, 'not_elevated'],
          ['the seller', me.headers, 403, 'forbidden'],
          ['a moderator taken off the list', removed.headers, 403, 'forbidden'],
          ['nobody signed in', APP, 401, 'unauthenticated'],
        ];
        for (const [who, headers, status, code] of refused) {
          const res = await app.inject({ method: 'GET', url, headers });
          assert.equal(res.statusCode, status, `${tab}, ${who}: ${res.body}`);
          assert.ok(res.body.includes(code), `${tab}, ${who}: the refusal does not say ${code}: ${res.body}`);
          for (const never of NEVER) assert.ok(!res.body.includes(never), `${tab}, ${who}: the refusal carries «${never}»: ${res.body}`);
        }
      }
      // CONTROL: the pending tab lists the advert for the one who is let in, so the refusals above were of a door with something behind it.
      assert.ok(await queueRow(app, id), 'the pending list does not carry the advert');
    } finally { await app.close(); }
  });
});

describe('P6: the read cost is the same for one row and for twenty-five', () => {
  test('the pending read and the history read issue the same number of statements for 1 row as for 25 (the catalogue is read once per process)', async (t) => {
    if (needDb(t)) return;
    // Twenty-five rows of wishes (no licence, no photographs needed), written as the loader writes them.
    await inEtl(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, specs)
       SELECT $1, 'pq-cost-' || g || '-' || $2, 'مطلوب ' || g, 'apartment', 'wantedBuy', 'wanted', '{"rooms": 3}'::jsonb FROM generate_series(1, 25) g`,
      [me.id, `${process.pid}`]);
    const counted = (): { db: Queryer; n: () => number } => {
      let n = 0;
      return { db: { query: (sql: string, params?: readonly unknown[]) => { n++; return owner!.query(sql, params as unknown[]); } } as Queryer, n: () => n };
    };
    const measure = async (read: (db: Queryer, limit: number) => Promise<unknown[]>, limit: number): Promise<{ statements: number; rows: number }> => {
      resetSpecCatalogue(); // the catalogue's one read belongs to each measurement alike
      const c = counted();
      const rows = await read(c.db, limit);
      return { statements: c.n(), rows: rows.length };
    };
    const pending = (db: Queryer, limit: number) => propertyQueue(db, { limit });
    const history = async (db: Queryer, limit: number) => (await propertyHistory(db, 'all', { limit })).items;
    const [one, many] = [await measure(pending, 1), await measure(pending, 25)];
    assert.equal(one.rows, 1);
    assert.equal(many.rows, 25, 'the 25 rows were not read, so the equality below measures nothing');
    assert.equal(many.statements, one.statements, `pending: ${one.statements} statements for 1 row and ${many.statements} for 25: a per-row read`);
    const [h1, h25] = [await measure(history, 1), await measure(history, 25)];
    assert.equal(h1.rows, 1);
    assert.equal(h25.rows, 25);
    assert.equal(h25.statements, h1.statements, `history: ${h1.statements} statements for 1 row and ${h25.statements} for 25: a per-row read`);
  });
});
