// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PWR5-PQ, THE STRIP, OVER THE REAL ROUTES AND SCHEMA. The public property page carries no licence NUMBER for anybody (the owner, 13 and
// 18 Nov 2026), except the REGA ad licence's own (`adLicenseNumber`, on every ad) and, since the owner's 7 Dec 2026 «the broker licence
// number should be displayed», the broker's FAL (`falLicenseNumber`, a broker's or an agent's advert, never a «مطلوب» one: section E).
// The seven licence questions are `text` questions of
// the spec catalogue; `filterSpecs` kept their answers and the page published them to whoever called `GET /api/v1/properties/:id`, with
// no token (the Opus review of the plan, HIGH-1, measured it). Now each answer that holds a number is taken out of `specs` and the
// question is named in `specLicences`: the 0484 shape, the number blanked and the mark sent.
//
// A property created through POST (as the app creates it), approved through the decision route, then read the way each person reads it,
// with THEIR OWN door, searching the body for the VALUE (the way `no-contact-numbers-published.db.test.ts` does), never for a key name:
//   A. a guest, a signed-in stranger, the ad's own owner on the public door, an elevated moderator;
//   B. the TAKER of a closed ad, and its owner: a closed advert opens for its two parties on the same door, and neither reads a number;
//   C. the rule over answers written out by hand: «١٢٣٤», a stored 12345 and a Persian «۱۲۳» strip; «لا يوجد» stays;
//   D. the doors that MUST still carry the number: the owner's own copy (`/me/properties/:id`), which the edit form reads.
// The moderators' queue row carries them too, held in `property-queue-specs.db.test.ts`.
//
// Every expected value is written out here by hand, never read from the constant under test.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { adCheck, falCheck } from './rega-checks.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170092', TAKER = '+966552170094', STRANGER = '+966552170095', MODERATOR = '+966552170074';
const PHONES = [SELLER, TAKER, STRANGER, MODERATOR];
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let me: Who, taker: Who, stranger: Who, mod: Who;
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
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`, [PHONES]);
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
    me = await signIn(SELLER, 'بائع'); taker = await signIn(TAKER, 'مشتري'); stranger = await signIn(STRANGER, 'غريب'); mod = await signIn(MODERATOR, 'مشرف');
    // A moderator, and a step-up on THIS session: the decision route is behind the `elevated` guard.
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
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });

async function uploaded(app: Server): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}

// The licence NUMBERS this file plants. Each is searched for in whole bodies; none is a real licence.
const PERMIT = 'PERMIT-4455', EXTRA = 'EXTRA-7788';
/** A villa for sale: finishing is a choice, `facing` offers a written «أخرى», `utilities` is a multi-choice, `buildingPermit` is the licence. */
const SPECS = { finishing: 'لوكس', facing: 'أخرى: PROBE-OTHER', utilities: ['كهرباء', 'ماء'], buildingPermit: PERMIT };
/** What the page shows of `SPECS` once the licence is a badge. */
const SHOWN = { finishing: 'لوكس', facing: 'أخرى: PROBE-OTHER', utilities: ['كهرباء', 'ماء'] };

/** One villa created through POST as the seller, with an extra licence number and the answers above; returns its id, still pending. */
async function createVilla(app: Server, specs: Record<string, unknown> = SPECS, extra: Record<string, unknown> = {}): Promise<string> {
  const pics = [await uploaded(app), await uploaded(app), await uploaded(app)];
  const expiry = (await owner!.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'YYYY-MM-DD') AS d`)).rows[0].d as string;
  const draft: Record<string, unknown> = {
    title: 'فيلا للمراجعة', description: 'وصف', propertyType: 'villa', offerType: 'sale', advertiserRole: 'owner',
    cityId: city, area: 400, price: 1800000, adLicenseExpiry: expiry, uploadIds: pics, extraLicenseNumber: EXTRA, specs,
  };
  Object.assign(draft, await adCheck(owner!, me.id, { propertyType: 'villa', cityId: city }), extra);
  const made = await app.inject({ method: 'POST', url: '/api/v1/properties', payload: draft, headers: me.headers });
  assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
  return made.json().id as string;
}
const approveVia = async (app: Server, id: string) => {
  const r = await app.inject({ method: 'POST', url: `/api/v1/admin/properties/${id}/decision`, payload: { status: 'approved', runDays: 30 }, headers: mod.headers });
  assert.equal(r.statusCode, 200, `the decision was refused: ${r.body}`);
};
const read = (app: Server, id: string, headers: Record<string, string>) => app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers });
const storedSpecs = async (id: string) => (await owner!.query('SELECT specs FROM properties WHERE id = $1', [id])).rows[0].specs as Record<string, unknown>;

// The page's keys, written out by hand and sorted: the 37 it has carried since 0484 and the one this batch adds.
const PAGE_KEYS = [
  'adLicenceChecked', 'adLicenseExpiry', 'adLicenseNumber', 'advertiserImageUrl', 'advertiserName', 'advertiserRatings', 'advertiserRole', 'area',
  'cityId', 'dealStatus', 'description', 'districtId', 'districtRaw', 'extraLicenseNumber', 'extraLicensed', 'falLicenseNumber', 'falVerified',
  'hasDisputes', 'id', 'images', 'lat', 'lng', 'locationUrl', 'nationalAddress', 'offerGroup', 'offerType', 'postedAt', 'price', 'priceNegotiable',
  'propertyType', 'regionId', 'rightsNotes', 'slug', 'specLicences', 'specs', 'takenByYou', 'title', 'views',
].sort();

describe('THE PAGE: no reader of the public door reads a licence number', () => {
  test('a guest, a signed-in stranger, the owner and an elevated moderator read the badge, and not the number, in the very body', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await createVilla(app);
      // THE PRECONDITION the whole test rests on: the create kept the licence answer, and its neighbours, so the strip below is what took it out.
      assert.deepEqual(await storedSpecs(id), SPECS, 'the create did not keep the answers: the strip below would judge nothing');
      await approveVia(app, id);
      for (const [who, headers] of [['a guest', APP], ['a signed-in stranger', stranger.headers], ['the owner', me.headers], ['an elevated moderator', mod.headers]] as const) {
        const res = await read(app, id, headers);
        assert.equal(res.statusCode, 200, `${who}: ${res.body}`);
        assert.ok(!res.body.includes(PERMIT), `${who} READ THE BUILDING PERMIT NUMBER on the public page`);
        assert.ok(!res.body.includes('4455'), `${who} read a piece of the number`);
        assert.ok(!res.body.includes(EXTRA), `${who} read the extra licence number (0484 blanked it already)`);
        const page = res.json();
        assert.deepEqual(page.specs, SHOWN, `${who}: the neighbouring answers must be what the page shows, the licence answer alone gone`);
        assert.deepEqual(page.specLicences, ['buildingPermit'], `${who}: the badge is not named`);
        assert.equal(page.extraLicensed, true, `${who}: the extra licence's mark`);
        assert.equal(page.extraLicenseNumber, '');
        assert.equal(page.falLicenseNumber, '');
        // The one number every viewer reads: the REGA ad licence's (owner, 18 Nov 2026).
        assert.match(page.adLicenseNumber, /^73\d{8}$/, `${who}: the ad licence's own number is every viewer's`);
      }
    } finally { await app.close(); }
  });

  test('THE PAGE\'S KEYS are a literal set of 38: the 37 it had and specLicences, nothing else', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await createVilla(app);
      await approveVia(app, id);
      assert.deepEqual(Object.keys((await read(app, id, APP)).json()).sort(), PAGE_KEYS);
    } finally { await app.close(); }
  });

  test('THE RULE over the stored answer: a numeral of any kind (Arabic-Indic and Persian digits, superscripts, circled, Roman) and a letters-and-digit answer leave, «لا يوجد» and «قيد الإصدار» stay (a number in a question that is no licence stays: the unit test)', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await createVilla(app);
      await approveVia(app, id);
      // [what is stored in the licence question, the number that must not appear, whether the badge is named]
      const CASES: [unknown, string | null, boolean][] = [
        ['١٢٣٤٥', '١٢٣٤٥', true], ['۱۲۳۴۵', '۱۲۳۴۵', true], [12345, '12345', true], ['PERMIT 9', 'PERMIT 9', true],
        // Any NUMERAL, not only a decimal digit (review LOW-1): each of these is what the create door stores and the page used to publish.
        ['رقم ¹²³⁴⁵', '¹²³⁴⁵', true], ['①②③④⑤', '①②③④⑤', true], ['ⅫⅣ', 'ⅫⅣ', true], ['１２３４５', '１２３４５', true],
        ['لا يوجد', null, false], ['قيد الإصدار', null, false],
      ];
      for (const [stored, number, badge] of CASES) {
        // The loader writes `specs` verbatim; an older writer's row is read the way the page reads it. The owner's connection stands for it.
        await inEtl('UPDATE properties SET specs = $2::jsonb WHERE id = $1', [id, JSON.stringify({ ...SHOWN, buildingPermit: stored })]);
        const res = await read(app, id, APP);
        assert.equal(res.statusCode, 200, `${JSON.stringify(stored)}: ${res.body}`);
        const page = res.json();
        if (number !== null) assert.ok(!res.body.includes(number), `${JSON.stringify(stored)} reached the page`);
        // A stored NUMBER is no `text` answer, so the page's own filter drops it before the strip: it is no answer and no badge.
        const filtered = typeof stored === 'number';
        assert.deepEqual(page.specLicences, badge && !filtered ? ['buildingPermit'] : [], `${JSON.stringify(stored)}: the badge`);
        assert.equal(page.specs.buildingPermit, badge || filtered ? undefined : stored, `${JSON.stringify(stored)}: what the page shows of the answer`);
        assert.deepEqual({ ...page.specs, buildingPermit: undefined }, { ...SHOWN, buildingPermit: undefined }, `${JSON.stringify(stored)}: the neighbours moved`);
      }
    } finally { await app.close(); }
  });
});

describe('A CLOSED ADVERT: its owner and its taker read the same stripped page', () => {
  test('the taker and the owner of a closed ad read the badge and no number', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await createVilla(app);
      await approveVia(app, id);
      // The deal, made the way the app makes it: the buyer opens the advert's chat, the owner proposes, the buyer accepts.
      const thread = (await app.inject({ method: 'POST', url: '/api/v1/chats', headers: taker.headers, payload: { propertyId: id } })).json().id as string;
      const proposed = await app.inject({ method: 'POST', url: `/api/v1/properties/${id}/deal`, headers: me.headers, payload: { threadId: thread } });
      assert.equal(proposed.statusCode, 200, `propose: ${proposed.body}`);
      const answered = await app.inject({ method: 'POST', url: `/api/v1/deals/${String(proposed.json().deal.id)}/answer`, headers: taker.headers, payload: { accept: true } });
      assert.equal(answered.statusCode, 200, `answer: ${answered.body}`);
      // CONTROL: it IS closed, and a stranger is told no more than an advert that never existed.
      assert.equal((await read(app, id, stranger.headers)).statusCode, 404);
      for (const [who, headers, takenByYou] of [['the taker', taker.headers, true], ['the owner', me.headers, false]] as const) {
        const res = await read(app, id, headers);
        assert.equal(res.statusCode, 200, `${who}: ${res.body}`);
        const page = res.json();
        assert.equal(page.dealStatus, 'closed', `${who}: the page is the closed one`);
        assert.equal(page.takenByYou, takenByYou);
        assert.ok(!res.body.includes(PERMIT) && !res.body.includes('4455'), `${who} read the licence number on the closed page`);
        assert.deepEqual(page.specs, SHOWN);
        assert.deepEqual(page.specLicences, ['buildingPermit']);
      }
    } finally { await app.close(); }
  });
});

describe('PQ-NIT3: THE MODERATOR\'S ONE-ROW DOOR reads the advert as it is NOW, numbers and all', () => {
  // The numbers this case changes to. None contains the other's text, so a body that carries the old one is caught by a search.
  const PERMIT_NEW = 'PERMIT-6622', EXTRA_NEW = 'EXTRA-9911';
  test('GET /admin/properties/:id: pending, approved and refused alike; after a takedown, the seller\'s change of both numbers and a second approval, the NEW ones (the public door has neither); the list\'s row, key for key; 404 for none or deleted; 403 to anyone not a stepped-up moderator; 400 malformed', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await createVilla(app);
      const door = (who: Who = mod, of = id) => app.inject({ method: 'GET', url: `/api/v1/admin/properties/${of}`, headers: who.headers });
      const numbers = async () => { const r = await door(); assert.equal(r.statusCode, 200, r.body); const b = r.json(); return [b.status, b.extraLicenseNumber, b.specs.buildingPermit]; };
      assert.deepEqual(await numbers(), ['pending', EXTRA, PERMIT], 'a waiting advert, as the pending tab reads it');
      await approveVia(app, id);
      assert.deepEqual(await numbers(), ['approved', EXTRA, PERMIT]);
      // The row is the tabs' row: the same keys as «المنشورة»'s item for this advert, and the same values.
      const listed = ((await app.inject({ method: 'GET', url: '/api/v1/admin/properties?status=published&limit=50', headers: mod.headers })).json().items as { id: string }[])
        .find((x) => x.id === id);
      assert.ok(listed, 'CONTROL: the advert is on «المنشورة»');
      assert.deepEqual((await door()).json(), listed, 'the one-row door is not the list\'s row');

      // A published advert is not edited (legal issue 6, 7 Dec 2026), so the way its numbers change under an open page is: a moderator takes it
      // down, the seller changes both numbers (an edit of a refused advert sends it back for review), and a moderator approves it again.
      const down = await app.inject({ method: 'POST', url: `/api/v1/admin/properties/${id}/decision`, payload: { status: 'rejected', note: 'راجع رقم الترخيص' }, headers: mod.headers });
      assert.equal(down.statusCode, 200, `the takedown was refused: ${down.body}`);
      assert.deepEqual(await numbers(), ['rejected', EXTRA, PERMIT], 'a refused advert, as «المرفوضة» reads it');
      const pics = [await uploaded(app), await uploaded(app), await uploaded(app)];
      const expiry = (await owner!.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'YYYY-MM-DD') AS d`)).rows[0].d as string;
      const draft: Record<string, unknown> = {
        title: 'فيلا للمراجعة', description: 'وصف', propertyType: 'villa', offerType: 'sale', advertiserRole: 'owner',
        cityId: city, area: 400, price: 1800000, adLicenseExpiry: expiry, uploadIds: pics, extraLicenseNumber: EXTRA_NEW,
        specs: { ...SPECS, buildingPermit: PERMIT_NEW },
      };
      Object.assign(draft, await adCheck(owner!, me.id, { propertyType: 'villa', cityId: city }));
      const edited = await app.inject({ method: 'PUT', url: `/api/v1/properties/${id}`, payload: draft, headers: me.headers });
      assert.equal(edited.statusCode, 200, `the edit was refused: ${edited.body}`);
      assert.deepEqual(await numbers(), ['pending', EXTRA_NEW, PERMIT_NEW], 'the edit is back for review with its new numbers');
      await approveVia(app, id);
      const now = await door();
      assert.deepEqual([now.json().status, now.json().extraLicenseNumber, now.json().specs.buildingPermit], ['approved', EXTRA_NEW, PERMIT_NEW]);
      for (const old of [EXTRA, PERMIT]) assert.ok(!now.body.includes(old), `the door still says the old ${old}`);
      // CONTROL: the public door, which the review page read again until this batch, carries neither, so the page could only put back the old one.
      const pub = await read(app, id, mod.headers);
      assert.equal(pub.statusCode, 200);
      for (const n of [EXTRA_NEW, PERMIT_NEW, EXTRA, PERMIT]) assert.ok(!pub.body.includes(n), `the public door carries ${n}`);

      // Refusals. Not a moderator, or a moderator who has not stepped up on this session: 403 not_elevated, the body says no number.
      for (const who of [me, stranger, taker]) {
        const r = await door(who);
        assert.deepEqual([r.statusCode, r.json().error?.code, r.json().error?.reason], [403, 'forbidden', 'not_elevated']);
        assert.ok(!r.body.includes(EXTRA_NEW) && !r.body.includes(PERMIT_NEW));
      }
      assert.deepEqual([(await door(mod, '01890a5d-ac96-774b-bcce-b30209a00999')).statusCode, (await door(mod, '01890a5d-ac96-774b-bcce-b30209a00999')).json().error?.code], [404, 'not_found']);
      assert.equal((await door(mod, 'not-a-uuid')).statusCode, 400);
      // A deleted advert is none.
      await inEtl('UPDATE properties SET deleted_at = now() WHERE id = $1', [id]);
      assert.deepEqual([(await door()).statusCode, (await door()).json().error?.code], [404, 'not_found']);
    } finally { await app.close(); }
  });
});

describe('THE DOORS THAT STAY: the owner\'s own copy carries the number the edit form puts back', () => {
  test('GET /me/properties/:id, as the owner, still has the building permit and the extra licence; the owner\'s edit form reads this door and not the public one', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const id = await createVilla(app);
      await approveVia(app, id);
      const mine = await app.inject({ method: 'GET', url: `/api/v1/me/properties/${id}`, headers: me.headers });
      assert.equal(mine.statusCode, 200, mine.body);
      assert.equal(mine.json().specs.buildingPermit, PERMIT, 'the owner lost his own licence number: the edit form would save over it');
      assert.equal(mine.json().extraLicenseNumber, EXTRA);
      // And the door is the owner's alone.
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/properties/${id}`, headers: stranger.headers })).statusCode, 404);
    } finally { await app.close(); }
  });
});

// What «names a licence» means to the guard below, as SQL over a column called `label`: «رخصة» and «الرخصة» hold «رخص»; «ترخيص» and «الترخيص» hold
// «رخيص»; «تصريح» (a permit) holds itself (review NIT 3: a future «رقم تصريح …» question would have passed the guard unnoticed). The app's own
// guard reads `RegExp('رخص|ترخيص|تصريح')` (property_deal_outcome_test.dart), the same three.
const NAMES_A_LICENCE = `(label LIKE '%رخص%' OR label LIKE '%رخيص%' OR label LIKE '%تصريح%')`;

describe('THE SET against the catalogue the page is filtered by', () => {
  test('the guard\'s own words: a label with «رخص», «رخيص» or «تصريح» names a licence, and a plain number question does not', async (t) => {
    if (needDb(t)) return;
    const labels = ['رقم رخصة البناء', 'رخصة بئر', 'الترخيص السياحي', 'ترخيص صحي', 'رقم تصريح البناء', 'تصريح الأمانة', 'رقم القطعة', 'رقم المخطط', 'خطة الدفع'];
    const rows = (await owner!.query(
      `SELECT label FROM unnest($1::text[]) AS t(label) WHERE ${NAMES_A_LICENCE}`, [labels])).rows as { label: string }[];
    // Compared sorted by JavaScript: the database's collation of Arabic is not the test's business.
    assert.deepEqual(rows.map((r) => r.label).sort(), ['تصريح الأمانة', 'ترخيص صحي', 'رخصة بئر', 'رقم تصريح البناء', 'رقم رخصة البناء', 'الترخيص السياحي'].sort(),
      'the guard\'s words name a licence it should not, or miss one it should');
  });

  test('every TEXT question of the property catalogue whose label names a licence is one of the seven the strip knows, and each of the seven is asked of some type', async (t) => {
    if (needDb(t)) return;
    // Written out by hand, in the app's order, then sorted: never read from `LICENCE_SPEC_KEYS`.
    const SEVEN = ['buildingPermit', 'industrialLicense', 'tourismLicense', 'wellLicense', 'municipalLicense', 'healthLicense', 'educationLicense'].sort();
    // «رخصة» and «الرخصة» hold «رخص»; «ترخيص» and «الترخيص» hold «رخيص». A licence question added to the catalogue that the strip does not know
    // would publish its number to anybody: this is where it is found (the seed is what the page is filtered by, `spec_fields`).
    const rows = (await owner!.query(
      `SELECT DISTINCT key FROM spec_fields WHERE catalogue = 'property' AND kind = 'text' AND ${NAMES_A_LICENCE} ORDER BY key`)).rows as { key: string }[];
    assert.deepEqual(rows.map((r) => r.key), SEVEN,
      'a text question of the catalogue names a licence and the strip does not know it (or the strip names one the catalogue no longer asks): add it to LICENCE_SPEC_KEYS, kLicenceSpecBadges and the site\'s LICENCE_SPEC_BADGES together');
  });
});

// E. THE BROKER'S FAL NUMBER (the owner, 7 Dec 2026, the legal audit's issue 4: «the broker licence number should be displayed»,
// Brokerage Law م١٠/٧). Every reader of the public door reads a broker's advert's FAL number, the one the advert was posted under (the
// account's checked FAL); an agent's too («مفوّض», kept by old adverts). An owner's advert, and a «مطلوب» advert, publish none, whatever
// number the row happens to hold: both are planted here by hand to show the page's own rule is what keeps them out.
describe('THE BROKER\'S FAL NUMBER: a broker\'s advert shows it to every reader; an owner\'s or a «مطلوب» advert never does', () => {
  const FAL = '1100004444';
  const READERS = () => [['a guest', APP], ['a signed-in stranger', stranger.headers], ['the owner', me.headers],
    ['an elevated moderator', mod.headers]] as const;

  test('a broker\'s advert, created through POST: every reader reads the account\'s FAL number, the «فال» mark beside it', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      await falCheck(owner!, me.id, 365, FAL);
      // The draft names another number: the advert carries the account's checked one (property-write's licenceOf).
      const id = await createVilla(app, SPECS, { advertiserRole: 'broker', falLicenseNumber: '1100009999' });
      assert.equal((await owner!.query('SELECT fal_license_number FROM properties WHERE id = $1', [id])).rows[0].fal_license_number, FAL,
        'PRECONDITION: the advert was posted under the account\'s FAL');
      await approveVia(app, id);
      for (const [who, headers] of READERS()) {
        const res = await read(app, id, headers);
        assert.equal(res.statusCode, 200, `${who}: ${res.body}`);
        const page = res.json();
        assert.equal(page.falLicenseNumber, '1100004444', `${who}: the broker's FAL number`);
        assert.equal(page.falVerified, true, `${who}: the «فال» mark`);
        assert.equal(page.advertiserRole, 'broker');
        assert.ok(!res.body.includes('1100009999'), `${who}: the number typed into the draft is no FAL`);
        assert.ok(!res.body.includes(EXTRA), `${who}: the extra licence number stays a badge`);
        assert.equal(page.extraLicenseNumber, '');
      }
    } finally {
      await owner!.query('UPDATE accounts SET fal_number = NULL, fal_verified_at = NULL, fal_expires_on = NULL WHERE id = $1', [me.id]);
      await app.close();
    }
  });

  test('an agent\'s advert reads its FAL number; an OWNER\'s advert holding one by hand reads none', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      // Two owner's adverts through POST, still pending; one is turned into an old «مفوّض» advert by hand, and both are given a number.
      const agentId = await createVilla(app);
      const ownerId = await createVilla(app);
      await owner!.query("UPDATE properties SET advertiser_role = 'agent', fal_license_number = 'FAL-AGENT-31' WHERE id = $1", [agentId]);
      await owner!.query("UPDATE properties SET fal_license_number = 'FAL-OWNER-32' WHERE id = $1", [ownerId]);
      assert.equal((await owner!.query('SELECT fal_license_number FROM properties WHERE id = $1', [ownerId])).rows[0].fal_license_number,
        'FAL-OWNER-32', 'PRECONDITION: the owner\'s row holds the number, so an empty page is the page\'s own rule');
      await approveVia(app, agentId);
      await approveVia(app, ownerId);
      // Read back AFTER the approval, so an approval that emptied the column could not make the owner's '' below pass by itself.
      assert.deepEqual((await owner!.query('SELECT id::text, fal_license_number, advertiser_role::text AS role FROM properties WHERE id = ANY($1::uuid[]) ORDER BY fal_license_number',
        [[agentId, ownerId]])).rows.map((r) => [r.fal_license_number, r.role]),
        [['FAL-AGENT-31', 'agent'], ['FAL-OWNER-32', 'owner']], 'PRECONDITION: both rows still hold their numbers, approved');
      for (const [who, headers] of READERS()) {
        const agent = await read(app, agentId, headers);
        assert.equal(agent.statusCode, 200, `${who}: ${agent.body}`);
        assert.equal(agent.json().falLicenseNumber, 'FAL-AGENT-31', `${who}: the agent's FAL number`);
        const mine = await read(app, ownerId, headers);
        assert.equal(mine.statusCode, 200, `${who}: ${mine.body}`);
        assert.equal(mine.json().falLicenseNumber, '', `${who}: an owner's advert publishes no FAL number`);
        assert.ok(!mine.body.includes('FAL-OWNER-32'), `${who} READ THE NUMBER an owner's advert holds`);
      }
    } finally { await app.close(); }
  });

  test('a broker\'s «مطلوب» advert holding a number by hand reads none: a «مطلوب» advert carries no licence', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const made = await app.inject({ method: 'POST', url: '/api/v1/properties', headers: me.headers, payload: {
        title: 'مطلوب فيلا', description: 'وصف', propertyType: 'villa', offerType: 'wantedBuy', advertiserRole: 'broker',
        cityId: city, uploadIds: [] } });
      assert.equal(made.statusCode, 200, `the wanted advert was refused: ${made.body}`);
      const id = made.json().id as string;
      await owner!.query("UPDATE properties SET fal_license_number = 'FAL-WANTED-33' WHERE id = $1", [id]);
      await approveVia(app, id);
      assert.equal((await owner!.query('SELECT fal_license_number FROM properties WHERE id = $1', [id])).rows[0].fal_license_number,
        'FAL-WANTED-33', 'PRECONDITION: the approved «مطلوب» row still holds the number, so an empty page is the page\'s own rule');
      for (const [who, headers] of READERS()) {
        const res = await read(app, id, headers);
        assert.equal(res.statusCode, 200, `${who}: ${res.body}`);
        assert.equal(res.json().offerGroup, 'wanted', 'PRECONDITION: a «مطلوب» advert');
        assert.equal(res.json().falLicenseNumber, '', `${who}: a «مطلوب» advert publishes no FAL number`);
        assert.ok(!res.body.includes('FAL-WANTED-33'), `${who} READ THE NUMBER a «مطلوب» advert holds`);
      }
    } finally { await app.close(); }
  });
});
