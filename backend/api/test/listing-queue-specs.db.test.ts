// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B5, FIXES F1 AND F4 — written the way production writes it (POST and PUT through the routes, as a signed-in seller with a
// photograph) and read the way each person reads it, with THEIR OWN door.
//
// F1. A MODERATOR READS A PENDING GOOD'S ANSWERS BEFORE HE APPROVES IT. The page publishes a written «أخرى: …» and every text answer
//     the moment he approves, and until this change the queue row carried no `specs`: the two doors an elevated moderator could read a
//     good through (the public page, the seller's own copy) both answer 404 for a good that is not live and not his, so the review page
//     fell back to the queue row, which had nothing to show («"The moderator opens the page" is not "the moderator sees it"»,
//     docs/LESSONS.md). Held here through BOTH routes that serve the row (the queue, and the history tabs), by the moderator, and
//     held for the person who must not read the queue at all: the seller gets 403.
// F4. THE SERVER REFUSES «أخرى: …» ON THE TWO QUESTIONS THE BOARD FOLDS (`condition`, `deliveryScope`; the app's `kListingFoldedKeys`).
//     Dropped on the way in (create and edit) and on the way out (the page and the queue), only the answer it was written into: the
//     neighbouring answers of the same save are kept, which is what shows the write ran and the filter judged it.
//
// Every value is written out here by hand, never read from the constant under test.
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

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170076';
const MODERATOR = '+966552170074';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let mod: { id: string; headers: Record<string, string> };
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
  for (const phone of [SELLER, MODERATOR]) {
    await owner!.query(
      "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'", [phone]);
    await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [phone]);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [phone]);
  }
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
    const signIn = async (phone: string, name: string) => {
      const id = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      return { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    };
    me = await signIn(SELLER, 'بائع');
    mod = await signIn(MODERATOR, 'مشرف');
    // A moderator, and a step-up on THIS session: the queue is behind the `elevated` guard.
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod.id]);
    const session = (await owner.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [mod.id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [mod.id, session]);
    await first.close();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

type Server = ReturnType<typeof buildServer>;

async function uploaded(app: Server): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}

// An excavator, for sale: `maintenanceStatus` is a choice that offers «أخرى» (the machine block), `serialNumber` is a TEXT answer.
const EXCAVATOR = { title: 'حفار للمراجعة', categoryKey: 'excavator', offerType: 'sale' };
// The same excavator for sale in its mode (goods B12a): its unit and a quantity, and its price per that unit.
const EXCAVATOR_SALE = { ...EXCAVATOR, unitKey: 'وحدة', quantity: 1, priceUnit: 'perUnit' };
// A tile, for sale: its own `tileBody` is the CONTROL (a declared option, kept by the same save), and it carries `condition`
// and `deliveryScope`, the two questions the board folds.
const TILE = { title: 'بلاط سيراميك للأرضيات', categoryKey: 'ceramicPorcelain', offerType: 'sale', unitKey: 'متر مربع', quantity: 100 };
const CONTROL = { tileBody: 'سيراميك' };

const post = (app: Server, payload: object) => app.inject({ method: 'POST', url: '/api/v1/listings', payload, headers: me.headers });
const put = (app: Server, id: string, payload: object) => app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload, headers: me.headers });
const approve = (id: string) => owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
const stored = async (id: string) => (await owner!.query('SELECT specs FROM listings WHERE id = $1', [id])).rows[0].specs;

/** The row as the moderator's QUEUE serves it (the pending list), by id. */
async function queueRow(app: Server, id: string, status?: string): Promise<Record<string, any> | undefined> {
  const r = await app.inject({ method: 'GET', url: `/api/v1/admin/listings${status ? `?status=${status}` : ''}`, headers: mod.headers });
  assert.equal(r.statusCode, 200, `the moderator's queue was refused: ${r.statusCode} ${r.body}`);
  return (r.json().items as Record<string, any>[]).find((x) => x.id === id);
}
async function publicPage(app: Server, id: string): Promise<Record<string, unknown>> {
  const r = await app.inject({ method: 'GET', url: `/api/v1/listings/${id}`, headers: APP });
  assert.equal(r.statusCode, 200, `the public page was not served: ${r.statusCode} ${r.body}`);
  return r.json().specs as Record<string, unknown>;
}

describe('F1: a moderator reads a pending good\'s answers in the queue, before he approves it', () => {
  test('THE QUEUE and THE «الكل» TAB carry a written «أخرى: …» and a text answer, the neighbouring declared answer too', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const specs = { maintenanceStatus: 'أخرى: صيانة كل 250 ساعة', serialNumber: 'SN-QUEUE-1', availability: 'متوفر الآن' };
      const made = await post(app, { ...EXCAVATOR_SALE, cityId: city, price: 100, specs, uploadIds: [await uploaded(app)] });
      assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
      const id = made.json().id as string;
      // THE PRECONDITION the whole review rests on: the good is pending, holds all three, and no door a moderator may use but the queue serves it.
      assert.deepEqual(await stored(id), specs, 'the create did not keep what the seller wrote');
      assert.equal((await owner!.query('SELECT status::text AS s FROM listings WHERE id = $1', [id])).rows[0].s, 'pending');
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/listings/${id}`, headers: mod.headers })).statusCode, 404, 'the public page serves a pending good');
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/listings/${id}`, headers: mod.headers })).statusCode, 404, 'the seller\'s copy serves another account');

      const pending = await queueRow(app, id);
      assert.ok(pending, 'the pending queue does not list the good');
      assert.deepEqual(pending.specs, specs, 'THE QUEUE ROW DOES NOT CARRY THE ANSWERS: a written «أخرى» and a text answer would go public unread');
      const all = await queueRow(app, id, 'all');
      assert.ok(all, 'the «الكل» tab does not list the pending good');
      assert.deepEqual(all.specs, specs, 'the history route\'s row does not carry the answers');
    } finally { await app.close(); }
  });

  test('THE HISTORY TABS «المنشورة» and «المرفوضة» carry them too, after the decision', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const specs = { maintenanceStatus: 'أخرى: صيانة دورية', serialNumber: 'SN-QUEUE-2' };
      const body = { ...EXCAVATOR_SALE, cityId: city, price: 100, specs };
      const a = (await post(app, { ...body, uploadIds: [await uploaded(app)] })).json().id as string;
      const b = (await post(app, { ...body, uploadIds: [await uploaded(app)] })).json().id as string;
      const decide = (id: string, payload: object) => app.inject({ method: 'POST', url: `/api/v1/admin/listings/${id}/decision`, payload, headers: mod.headers });
      assert.equal((await decide(a, { status: 'approved', runDays: 30 })).statusCode, 200);
      assert.equal((await decide(b, { status: 'rejected', note: 'الصور غير واضحة أو لا تخص المعروض' })).statusCode, 200);
      assert.deepEqual((await queueRow(app, a, 'published'))?.specs, specs, '«المنشورة»');
      assert.deepEqual((await queueRow(app, b, 'rejected'))?.specs, specs, '«المرفوضة»');
    } finally { await app.close(); }
  });

  test('THE ROW IS FILTERED as the page filters it: an answer no declared option and no well-formed «أخرى» is dropped, a key the type does not declare is dropped, the declared answer beside them stays', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // The loader writes `specs` verbatim, so what is stored is not what the doors would have kept.
      await owner!.query('BEGIN');
      const lid = (await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, specs)
         VALUES ($1, $2, 'حفار محفوظ', 'excavator', 'sale', 'sale', 30, $3) RETURNING id`,
        [me.id, `queue-${process.pid}-${Math.random().toString(36).slice(2, 8)}`,
          JSON.stringify({ maintenanceStatus: 'أخرى: ', serialNumber: 'SN-OLD-1', availability: 'متوفر الآن', notAKeyOfThisType: 'x', hercRegistered: 'maybe' })])).rows[0].id as string;
      await owner!.query('INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)', [lid, 'https://files.mokawlon.com/public/images/old.webp']);
      await owner!.query('COMMIT');
      const row = await queueRow(app, lid, 'all');
      assert.ok(row, 'the row is not in the queue');
      assert.deepEqual(row.specs, { serialNumber: 'SN-OLD-1', availability: 'متوفر الآن' });
    } finally { await app.close(); }
  });

  test('A NON-MODERATOR still gets the queue refused: the seller reads neither tab, and the row never reaches them', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      for (const url of ['/api/v1/admin/listings', '/api/v1/admin/listings?status=all', '/api/v1/admin/listings?status=published']) {
        const r = await app.inject({ method: 'GET', url, headers: me.headers });
        assert.equal(r.statusCode, 403, `${url}: ${r.body}`);
        assert.ok(!r.body.includes('SN-'), `${url} leaked an answer`);
      }
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/listings', headers: APP })).statusCode, 401);
    } finally { await app.close(); }
  });
});

// G1 (fix round 2, Q1). EVERYTHING THE SELLER WROTE THAT THE PUBLIC PAGE PUBLISHES IS ON THE QUEUE ROW, so a moderator reads it before he
// approves it. Until this change the row lacked «الماركة» and «الموديل» (a phone number written into the brand passed the app's word filter,
// which catches only obscene words, and went public unread), the maps link, the written district, the delivery, the lowest order and the
// price's two flags. Held three ways: each value read back EQUALS what was sent (as the elevated moderator, on the pending list and on
// «الكل»); the keys a row carries are a LITERAL set written out here, never read from the select under test; and the keys the page has
// and the row does not are a literal set too, with the reason beside each.
describe('G1: the queue row carries everything the page publishes', () => {
  // The keys of one queue row, written out by hand and sorted. Never derived from `LISTING_QUEUE_SELECT`, `queuedListing` or `QUEUED`.
  const ROW_KEYS = [
    'brand', 'categoryKey', 'cityId', 'condition', 'deliveryAvailable', 'deliveryScope', 'dealStatus', 'description', 'districtId', 'districtRaw',
    'id', 'locationUrl', 'minOrder', 'model', 'offerGroup', 'offerType', 'photos', 'postedAt', 'price', 'priceNegotiable', 'priceText', 'priceUnit',
    'publisherVerified', 'quantity', 'regionId', 'reviewNote', 'sellerId', 'sellerImageUrl', 'sellerName', 'sellerNafathVerified', 'slug', 'specs', 'status', 'title',
    'unitKey', 'unitRaw', 'updatedAt', 'vatIncluded',
  ].sort();
  // The page's keys the row leaves out, and why: `images` is the row's `photos`; `views` and `sellerRatings` are the page's counters (the
  // public view count, the seller's stars), not what the seller wrote; `takenByYou` is the READER's own standing (whether the one reading
  // took this good in a confirmed deal: goods P1b, the owner's «4-a» of 9 December), computed per reader and never written by the seller.
  const PAGE_ONLY = ['images', 'sellerRatings', 'takenByYou', 'views'];

  test('A GOOD CREATED THROUGH POST WITH EVERY ONE SET: the pending list and «الكل», read as the elevated moderator, carry each value as sent', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // A city that has a district of the catalogue; its region is read by the door from the city, never sent.
      const place = (await owner!.query(
        `SELECT d.id::int AS district, d.city_id::int AS city, c.region_id::int AS region
           FROM districts d JOIN cities c ON c.id = d.city_id WHERE NOT c.is_region ORDER BY d.id LIMIT 1`)).rows[0] as { district: number; city: number; region: number };
      const sent = {
        title: 'بلاط سيراميك للمراجعة الكاملة', description: 'وصف البائع كاملًا للمراجعة', categoryKey: 'ceramicPorcelain', offerType: 'sale',
        brand: 'ماركة-G1-اتصل بي', model: 'موديل-G1-0555', condition: 'used', quantity: 100, minOrder: 5, unitKey: 'متر مربع',
        price: 250.5, priceUnit: 'perUnit', priceNegotiable: true, priceText: 'حسب الكمية والمقاس', vatIncluded: true,
        cityId: place.city, districtId: place.district, locationUrl: 'https://maps.google.com/?q=24.7,46.6', deliveryScope: 'city',
        specs: { tileBody: 'سيراميك' },
      };
      const made = await post(app, { ...sent, uploadIds: [await uploaded(app)] });
      assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
      const id = made.json().id as string;
      // The one column no door writes (a legacy row's), set beside the district the way an older writer left it.
      await owner!.query("UPDATE listings SET district_raw = 'حي-G1-قديم' WHERE id = $1", [id]);
      const stored = (await owner!.query(
        `SELECT status::text AS status, delivery_available, region_id::int AS region FROM listings WHERE id = $1`, [id])).rows[0];
      assert.deepEqual(stored, { status: 'pending', delivery_available: true, region: place.region }, 'the precondition: pending, delivery derived from the scope, region read from the city');

      const expected = {
        id, title: sent.title, description: sent.description, categoryKey: 'ceramicPorcelain', offerType: 'sale', offerGroup: 'sale',
        brand: 'ماركة-G1-اتصل بي', model: 'موديل-G1-0555', condition: 'used', quantity: 100, minOrder: 5, unitKey: 'متر مربع', unitRaw: null,
        price: 250.5, priceUnit: 'perUnit', priceNegotiable: true, priceText: 'حسب الكمية والمقاس', vatIncluded: true,
        cityId: place.city, regionId: place.region, districtId: place.district, districtRaw: 'حي-G1-قديم',
        locationUrl: 'https://maps.google.com/?q=24.7,46.6', deliveryScope: 'city', deliveryAvailable: true,
        status: 'pending', dealStatus: 'available', specs: { tileBody: 'سيراميك' },
      };
      for (const [where, row] of [['the pending list', await queueRow(app, id)], ['«الكل»', await queueRow(app, id, 'all')]] as const) {
        assert.ok(row, `${where} does not list the good`);
        for (const [key, value] of Object.entries(expected)) assert.deepEqual(row[key], value, `${where}: «${key}» is not what the seller sent`);
        assert.deepEqual(Object.keys(row).sort(), ROW_KEYS, `${where}: the keys of a queue row are not the set written out above`);
      }
    } finally { await app.close(); }
  });

  test('THE KEYS THE PAGE HAS THAT THE ROW DOES NOT are exactly images, views, sellerRatings and takenByYou: nothing the seller wrote is left for the page to publish unread', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = await post(app, { ...TILE, cityId: city, price: 90, priceUnit: 'perUnit', brand: 'ماركة-G1-ب', model: 'موديل-G1-ب', uploadIds: [await uploaded(app)] });
      assert.equal(made.statusCode, 200, made.body);
      const id = made.json().id as string;
      const row = await queueRow(app, id, 'all');
      assert.ok(row, 'the «الكل» tab does not list the good');
      const decided = await app.inject({ method: 'POST', url: `/api/v1/admin/listings/${id}/decision`, payload: { status: 'approved', runDays: 30 }, headers: mod.headers });
      assert.equal(decided.statusCode, 200, decided.body);
      const page = await app.inject({ method: 'GET', url: `/api/v1/listings/${id}`, headers: APP });
      assert.equal(page.statusCode, 200, page.body);
      const published = page.json() as Record<string, unknown>;
      assert.equal(published.brand, row.brand, 'what the page publishes as the brand is not what the row showed');
      assert.equal(published.model, row.model);
      assert.deepEqual(Object.keys(published).filter((k) => !(k in row)).sort(), PAGE_ONLY, 'the page publishes a key the queue row does not carry: a moderator approves it unread');
    } finally { await app.close(); }
  });
});

// G2 (fix round 2, Q2). THE ROW'S SPECS ARE FILTERED BY THE GOOD'S OFFER, not only by its type: a hire's `withOperator` and `minRentalPeriod` and a
// wish's `requestScope` and `neededDuration` are questions of the offer's group. A queue that filtered a hire as «no offer» dropped them
// from the row while the page published them. Every neighbouring answer is checked against what is STORED (the create's own filter), the
// written «أخرى: …» ones included.
describe('G2: a hire and a wish to rent carry what is stored, in the queue', () => {
  test('A HIRE and A WISH TO RENT: each row\'s specs equal the stored specs, with the written «أخرى: …» answers', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const hireSpecs = { withOperator: 'أخرى: مع سائق خاص', minRentalPeriod: 'يوم', maintenanceStatus: 'أخرى: صيانة كل 250 ساعة', serialNumber: 'SN-HIRE-1' };
      const hire = await post(app, { ...EXCAVATOR, title: 'حفارة للإيجار للمراجعة', offerType: 'rent', priceUnit: 'perDay', price: 900, cityId: city, uploadIds: [await uploaded(app)], specs: hireSpecs });
      assert.equal(hire.statusCode, 200, hire.body);
      const wishSpecs = { neededDuration: 'أسبوع', requestScope: 'أخرى: مع مشغل يتكلم العربية', neededByDate: '2027-01-15', manufactureYear: 2015 };
      const wish = await post(app, { ...EXCAVATOR, title: 'مطلوب حفارة للإيجار', offerType: 'wantedRent', priceUnit: 'perDay', cityId: city, uploadIds: [], specs: wishSpecs });
      assert.equal(wish.statusCode, 200, wish.body);
      const [hid, wid] = [hire.json().id as string, wish.json().id as string];
      const storedSpecs = async (id: string) => (await owner!.query('SELECT offer_group::text AS g, specs FROM listings WHERE id = $1', [id])).rows[0];
      // THE PRECONDITION: the two offers are of the groups that own the questions, and the create kept every answer written (so that the row's
      // equality below is the offer's reaching the filter, and not both sides being empty).
      assert.deepEqual(await storedSpecs(hid), { g: 'rent', specs: hireSpecs }, 'the create did not keep the hire\'s answers');
      assert.deepEqual(await storedSpecs(wid), { g: 'wanted', specs: wishSpecs }, 'the create did not keep the wish\'s answers');
      for (const status of [undefined, 'all']) {
        assert.deepEqual((await queueRow(app, hid, status))?.specs, hireSpecs, `${status ?? 'the pending list'}: the hire row lost answers (the offer did not reach the filter)`);
        assert.deepEqual((await queueRow(app, wid, status))?.specs, wishSpecs, `${status ?? 'the pending list'}: the wish row lost answers (the offer did not reach the filter)`);
      }
    } finally { await app.close(); }
  });
});

describe('F4: «أخرى: …» is refused on «الحالة» and «نطاق التوصيل», in both directions', () => {
  const WRITTEN = { condition: 'أخرى: مستعمل نظيف', deliveryScope: 'أخرى: الرياض والخرج' };
  const DECLARED = { condition: 'جديد', deliveryScope: 'داخل المدينة' };

  test('ON THE WAY IN: a create and an edit drop both written answers and keep the neighbouring declared answer; the declared answers of the same two questions are kept (the control)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const uploadIds = [await uploaded(app)];
      // CONTROL: the same save with the two DECLARED answers keeps them, so the drop below is the filter's own judgment.
      const control = await post(app, { ...TILE, cityId: city, uploadIds, specs: { ...CONTROL, ...DECLARED, surfaceFinish: 'أخرى: عزل خاص' } });
      assert.equal(control.statusCode, 200, control.body);
      assert.deepEqual(await stored(control.json().id), { ...CONTROL, ...DECLARED, surfaceFinish: 'أخرى: عزل خاص' },
        'the control did not keep the declared answers (or the written one on an ordinary choice), so the drop below judges nothing');

      const born = await post(app, { ...TILE, cityId: city, uploadIds: [await uploaded(app)], specs: { ...CONTROL, ...WRITTEN, surfaceFinish: 'أخرى: عزل خاص' } });
      assert.equal(born.statusCode, 200, born.body);
      assert.deepEqual(await stored(born.json().id), { ...CONTROL, surfaceFinish: 'أخرى: عزل خاص' },
        'create: a written «أخرى» was kept on «الحالة» or «نطاق التوصيل», or it took the neighbouring answers with it');

      const id = control.json().id as string;
      const edit = await put(app, id, { ...TILE, cityId: city, uploadIds, specs: { ...CONTROL, ...WRITTEN, surfaceFinish: 'أخرى: ملمس خشن' } });
      assert.equal(edit.statusCode, 200, edit.body);
      assert.deepEqual(await stored(id), { ...CONTROL, surfaceFinish: 'أخرى: ملمس خشن' }, 'edit: a written «أخرى» was kept, or it took the neighbouring answers with it');
    } finally { await app.close(); }
  });

  test('ON THE WAY OUT: a good an older writer stored with both written answers shows neither on the page nor in the queue; its declared answers and the ordinary written «أخرى» show', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const old = { ...CONTROL, ...WRITTEN, surfaceFinish: 'أخرى: عزل خاص' };
      await owner!.query('BEGIN');
      const lid = (await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, specs)
         VALUES ($1, $2, 'بلاط سيراميك محفوظ', 'ceramicPorcelain', 'sale', 'sale', 30, $3) RETURNING id`,
        [me.id, `folded-${process.pid}-${Math.random().toString(36).slice(2, 8)}`, JSON.stringify(old)])).rows[0].id as string;
      await owner!.query('INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)', [lid, 'https://files.mokawlon.com/public/images/old.webp']);
      await owner!.query('COMMIT');
      assert.deepEqual(await stored(lid), old, 'the fixture is not the older writer\'s row');
      assert.deepEqual((await queueRow(app, lid, 'all'))?.specs, { ...CONTROL, surfaceFinish: 'أخرى: عزل خاص' }, 'the queue shows a written «أخرى» on a folded question');
      await approve(lid);
      assert.deepEqual(await publicPage(app, lid), { ...CONTROL, surfaceFinish: 'أخرى: عزل خاص' }, 'the page publishes a written «أخرى» on a folded question');
      await owner!.query('UPDATE listings SET specs = $2 WHERE id = $1', [lid, JSON.stringify({ ...CONTROL, ...DECLARED })]);
      await approve(lid); // a changed row goes back to review (batch 22): the page serves it once it is approved again
      assert.deepEqual(await publicPage(app, lid), { ...CONTROL, ...DECLARED }, 'the control: the declared answers of the two questions are published');
    } finally { await app.close(); }
  });
});
