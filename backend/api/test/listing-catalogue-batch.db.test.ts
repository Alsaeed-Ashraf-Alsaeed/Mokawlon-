// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS CATALOGUE C4: THE SEVEN QUESTIONS IT ADDS ARE KEPT BY THE DEPLOYED SEED (K14, F2). The server drops a question its catalogue does not list, and a choice
// that is not one of its options: an app that carried the questions before the seed was deployed lost them silently. So this is the proof that the seed carries them,
// written the way production writes a listing — POST and PUT through the routes, as a signed-in seller, with a photograph — and read back the way a person reads
// it: the stored row, the public page (H3) and the seller's own copy («عروضي»). The payloads are WHOLE valid ones (R17): a sale carries its unit and quantity, a
// hire carries its period and neither (`priceRefusal`).
//
// What is held, each through the door it names:
//   * a generator set, SOLD and HIRED, keeps «سنة الصنع» and «ساعات التشغيل» (the control: its «القدرة»);
//   * a demolition hammer keeps «طريقة التشغيل» «بطارية (شحن)», and DROPS the word the old «مصدر الطاقة» used («كهرباء») as a drive, which is no chip of it (the control:
//     its kind); a hammer of the OLD shape (kind «هوائية», power source «بنزين») is still accepted and still shown;
//   * a crusher plant keeps its kind and its output (150) and DROPS an output over 2000 (2001), a kind that is no chip, and keeps a written «أخرى: …»; with neither answer
//     it is accepted (the shape an old app sends); the control is its engine power;
//   * a batch plant keeps its output (60) and its mobility and DROPS an output over 500 (501) and a mobility that is no chip; the control is its engine power;
//   * the asphalt plant, whose «قابلية النقل» the batch plant now shares, keeps both of its own answers as it always did;
//   * an EDIT keeps the new answers as well.
//
// GOODS CATALOGUE C5b (the last describe): ELEVEN CHIPS THAT CARRIED AN ENGLISH WORD ARE ARABIC IN EIGHT QUESTIONS, AND THE DEPLOYED SEED KEEPS BOTH. The server drops a
// choice that is not one of the question's options, so a new chip an app sends before the seed is deployed is lost without a word; and an old chip must stay an option, or
// an old app and an old row would lose theirs. Per question, each through POST and PUT: every NEW chip is kept, every OLD chip is kept, a chip that is no option is
// dropped, and a control answer beside it is kept (the filter ran). Each type's payload is a whole valid one: a sale carries ITS first unit (read from the catalogue,
// `asSale`'s third argument), a hire carries its period and neither unit nor quantity. Every chip is written out here by hand, never read from the catalogue under test.
//
// GOODS B18 (the very last describe): «مصدر الطاقة» GAINS «غاز», «بطارية (شحن)» and «طاقة شمسية». Per type the app offers a new chip to, through POST (a sale, a hire) and PUT:
// the new chip is kept, the type's old chip is kept and an edit moves it, a near word («غاز (LPG)», «بطارية», «شمسية» …) is dropped, and a control answer beside it is kept.
//
// Every bound is written out as a number here on purpose (2000, 2001, 500, 501), never read from the catalogue under test.
import { test, describe, before, after, beforeEach } from 'node:test';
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
const SELLER = '+966552170078';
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
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'",
    [SELLER]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [SELLER]);
  await owner!.query('DELETE FROM accounts WHERE phone = $1', [SELLER]);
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
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع', true) RETURNING id`, [SELLER])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: SELLER }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: SELLER, code: sent.get(SELLER) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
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

/** A picture all the way through U1 and U2, which is the only thing a listing that is not `wanted` accepts. */
async function uploaded(app: Server): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}

/**
 * The two shapes of whole payload (R17), the type and the title the only things that change. A SALE says its unit and its quantity (a unit the type sells in) and has no price;
 * a HIRE says the period it is priced by and no unit, no quantity and no lowest order, which a rent refuses (`priceRefusal`, `rent_has_no_quantity`).
 */
const asSale = (categoryKey: string, title: string, unitKey = 'وحدة') => ({ title, categoryKey, offerType: 'sale', unitKey, quantity: 1 });
const asRent = (categoryKey: string, title: string) => ({ title, categoryKey, offerType: 'rent', priceUnit: 'perDay' });
type Base = ReturnType<typeof asSale> | ReturnType<typeof asRent>;

const post = (app: Server, payload: object) =>
  app.inject({ method: 'POST', url: '/api/v1/listings', payload, headers: me.headers });
const put = (app: Server, id: string, payload: object) =>
  app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload, headers: me.headers });
const approve = (id: string) => owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
const stored = async (id: string) => (await owner!.query('SELECT specs FROM listings WHERE id = $1', [id])).rows[0].specs;
const page = async (app: Server, id: string) => {
  const r = await app.inject({ method: 'GET', url: `/api/v1/listings/${id}`, headers: APP });
  assert.equal(r.statusCode, 200, `the public page was not served: ${r.statusCode} ${r.body}`);
  return r.json().specs as Record<string, unknown>;
};
const mine = async (app: Server, id: string) => {
  const r = await app.inject({ method: 'GET', url: `/api/v1/me/listings/${id}`, headers: me.headers });
  assert.equal(r.statusCode, 200, `the seller's own copy was not served: ${r.statusCode} ${r.body}`);
  return r.json().specs as Record<string, unknown>;
};

/** A listing written the way the app writes it, and put on the board so the page serves it (a create counts toward the seller's ten waiting listings, so each is approved at once). */
async function created(app: Server, base: Base, specs: Record<string, unknown>): Promise<{ id: string; uploadIds: string[] }> {
  const uploadIds = [await uploaded(app)];
  const made = await post(app, { ...base, cityId: city, uploadIds, specs });
  assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
  await approve(made.json().id);
  return { id: made.json().id as string, uploadIds };
}
async function edited(app: Server, base: Base, listing: { id: string; uploadIds: string[] }, specs: Record<string, unknown>): Promise<void> {
  const r = await put(app, listing.id, { ...base, cityId: city, uploadIds: listing.uploadIds, specs });
  assert.equal(r.statusCode, 200, `the edit was refused: ${r.body}`);
  await approve(listing.id); // an edit sends an approved listing back for review; the page serves it again once approved
}

/** What a good holds through all three readers: the row, the public page and the seller's copy: the three agree on `expected`, answer for answer. */
async function holds(app: Server, id: string, expected: Record<string, unknown>, why: string): Promise<void> {
  assert.deepEqual(await stored(id), expected, `${why}: the row`);
  assert.deepEqual(await page(app, id), expected, `${why}: the public page`);
  assert.deepEqual(await mine(app, id), expected, `${why}: «عروضي»`);
}

describe('a generator set keeps its year and its hours (D5)', () => {
  const sale = asSale('generatorSet', 'مولد كهرباء ديزل للبيع'), hire = asRent('generatorSet', 'مولد كهرباء ديزل للإيجار');
  const specs = { powerKva: 100, manufactureYear: 2018, operatingHours: 4500 };

  test('a SALE carries «سنة الصنع» and «ساعات التشغيل», read back on the row, the page and «عروضي»; the control is its «القدرة»', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const listing = await created(app, sale, specs);
      await holds(app, listing.id, specs, 'generator sale');
    } finally { await app.close(); }
  });

  test('a HIRE carries both too', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const listing = await created(app, hire, specs);
      await holds(app, listing.id, specs, 'generator hire');
    } finally { await app.close(); }
  });

  test('a year and hours outside their ranges are dropped, and the answers beside them are kept (the filter ran): 1949 and 2101, and 200001 hours', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const low = await created(app, sale, { powerKva: 100, manufactureYear: 1949, operatingHours: 200000 });
      await holds(app, low.id, { powerKva: 100, operatingHours: 200000 }, 'a year before 1950');
      const high = await created(app, sale, { powerKva: 100, manufactureYear: 2101, operatingHours: 200001 });
      await holds(app, high.id, { powerKva: 100 }, 'a year after 2100 and 200001 hours');
    } finally { await app.close(); }
  });

  test('an EDIT keeps them, and a generator saved with neither is accepted (the shape an old app sends)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const listing = await created(app, sale, { powerKva: 100 });
      await holds(app, listing.id, { powerKva: 100 }, 'an old-shape generator');
      await edited(app, sale, listing, specs);
      await holds(app, listing.id, specs, 'the edit that adds them');
    } finally { await app.close(); }
  });
});

describe('a demolition hammer keeps «طريقة التشغيل» and still takes the old shape (D3, R2)', () => {
  const sale = asSale('demolitionHammer', 'هلتي هدم للبيع', 'قطعة'), hire = asRent('demolitionHammer', 'هلتي هدم للإيجار');

  test('a SALE and a HIRE carry «بطارية (شحن)», read back on the row, the page and «عروضي»; the control is the kind', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const specs = { hammerKind: 'مطرقة هدم (شيبينج)', hammerDrive: 'بطارية (شحن)' };
      await holds(app, (await created(app, sale, specs)).id, specs, 'hammer sale');
      await holds(app, (await created(app, hire, specs)).id, specs, 'hammer hire');
    } finally { await app.close(); }
  });

  test('every one of the six chips is kept, and a written «أخرى: …» too', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      for (const drive of ['كهرباء (سلك)', 'بطارية (شحن)', 'بنزين', 'هوائي (كمبروسر)', 'هيدروليك', 'أخرى', 'أخرى: غاز مضغوط']) {
        const specs = { hammerKind: 'دريل دقاق', hammerDrive: drive };
        await holds(app, (await created(app, sale, specs)).id, specs, `drive «${drive}»`);
      }
    } finally { await app.close(); }
  });

  test('the old power source\'s word «كهرباء» is no chip of the drive: it is DROPPED as one, and the kind beside it is kept', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const listing = await created(app, sale, { hammerKind: 'دريل دقاق', hammerDrive: 'كهرباء' });
      await holds(app, listing.id, { hammerKind: 'دريل دقاق' }, 'a drive that is no chip');
      const other = await created(app, sale, { hammerKind: 'دريل دقاق', hammerDrive: 'ديزل' });
      await holds(app, other.id, { hammerKind: 'دريل دقاق' }, 'another word of the old power source');
    } finally { await app.close(); }
  });

  test('A HAMMER OF THE OLD SHAPE IS STILL ACCEPTED AND SHOWN: the kind «هوائية» (retired in the form, still an option) and the power source «بنزين», in a sale and a hire', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const old = { hammerKind: 'هوائية', powerSource: 'بنزين' };
      await holds(app, (await created(app, sale, old)).id, old, 'an old hammer sale');
      await holds(app, (await created(app, hire, { hammerKind: 'هيدروليكية', powerSource: 'ديزل' })).id, { hammerKind: 'هيدروليكية', powerSource: 'ديزل' }, 'an old hammer hire');
    } finally { await app.close(); }
  });

  test('an EDIT of an old hammer that adds the drive keeps all three answers (the app drops the power source on its own save, the server does not)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const listing = await created(app, sale, { hammerKind: 'هوائية', powerSource: 'بنزين' });
      const specs = { hammerKind: 'هوائية', powerSource: 'بنزين', hammerDrive: 'هوائي (كمبروسر)' };
      await edited(app, sale, listing, specs);
      await holds(app, listing.id, specs, 'the edit');
    } finally { await app.close(); }
  });
});

describe('a crusher plant keeps its kind and its output (R11, R21a, R24)', () => {
  const sale = asSale('crusherScreen', 'كسارة فكية للبيع'), hire = asRent('crusherScreen', 'كسارة فكية للإيجار');

  test('a SALE and a HIRE carry the kind «كسارة فكية (جو)» and the output 150, with the engine power as the control', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const specs = { crusherKind: 'كسارة فكية (جو)', enginePowerHp: 300, plantOutputTph: 150 };
      await holds(app, (await created(app, sale, specs)).id, specs, 'crusher sale');
      await holds(app, (await created(app, hire, specs)).id, specs, 'crusher hire');
    } finally { await app.close(); }
  });

  test('each of the six chips is kept, a written «أخرى: …» too, and a kind that is no chip is DROPPED beside the engine power', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      for (const kind of ['كسارة فكية (جو)', 'كسارة مخروطية (كون)', 'كسارة صدمية (إمباكت)', 'غربال اهتزازي (سكرين)', 'محطة كسارة كاملة', 'أخرى', 'أخرى: كسارة هوائية']) {
        const specs = { crusherKind: kind, enginePowerHp: 300 };
        await holds(app, (await created(app, hire, specs)).id, specs, `kind «${kind}»`);
      }
      for (const wrong of ['كسارة وهمية', 'كسارة فكية', 'كسارة تصادمية (إمباكت)']) {
        const listing = await created(app, hire, { crusherKind: wrong, enginePowerHp: 300 });
        await holds(app, listing.id, { enginePowerHp: 300 }, `a kind that is no chip («${wrong}»: the words C4 first planned are not the chips either)`);
      }
    } finally { await app.close(); }
  });

  test('the output is 0 to 2000: 150 and the two ends are kept, 2001 and -1 are DROPPED, and the engine power beside it is kept', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      for (const ok of [0, 150, 2000]) {
        const specs = { enginePowerHp: 300, plantOutputTph: ok };
        await holds(app, (await created(app, sale, specs)).id, specs, `an output of ${ok}`);
      }
      for (const bad of [2001, -1]) {
        await holds(app, (await created(app, sale, { enginePowerHp: 300, plantOutputTph: bad })).id, { enginePowerHp: 300 }, `an output of ${bad}`);
      }
    } finally { await app.close(); }
  });

  test('a crusher with NEITHER new answer is accepted (the shape an old app sends), and an edit adds them', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const listing = await created(app, sale, { enginePowerHp: 300 });
      await holds(app, listing.id, { enginePowerHp: 300 }, 'an old-shape crusher');
      const specs = { crusherKind: 'غربال اهتزازي (سكرين)', enginePowerHp: 300, plantOutputTph: 90 };
      await edited(app, sale, listing, specs);
      await holds(app, listing.id, specs, 'the edit that adds them');
    } finally { await app.close(); }
  });
});

describe('a batch plant keeps its output and its mobility (R12, R16, R21b)', () => {
  const sale = asSale('batchPlant', 'محطة خلط خرسانة للبيع'), hire = asRent('batchPlant', 'محطة خلط خرسانة للإيجار');

  test('a SALE and a HIRE carry the output 60 and the mobility «متنقلة», with the engine power as the control', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const specs = { enginePowerHp: 120, plantOutputM3PerHour: 60, plantMobility: 'متنقلة' };
      await holds(app, (await created(app, sale, specs)).id, specs, 'batch plant sale');
      await holds(app, (await created(app, hire, specs)).id, specs, 'batch plant hire');
    } finally { await app.close(); }
  });

  test('the output is 0 to 500: 60 and the two ends are kept, 501 is DROPPED beside the engine power', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      for (const ok of [0, 60, 500]) {
        const specs = { enginePowerHp: 120, plantOutputM3PerHour: ok };
        await holds(app, (await created(app, sale, specs)).id, specs, `an output of ${ok}`);
      }
      await holds(app, (await created(app, sale, { enginePowerHp: 120, plantOutputM3PerHour: 501 })).id, { enginePowerHp: 120 }, 'an output of 501');
    } finally { await app.close(); }
  });

  test('each of the four mobility chips is kept, a written «أخرى: …» too; «شبه ثابتة» is no chip and is DROPPED', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      for (const mobility of ['ثابتة', 'متنقلة', 'شبه متنقلة', 'أخرى', 'أخرى: على مقطورة']) {
        const specs = { enginePowerHp: 120, plantMobility: mobility };
        await holds(app, (await created(app, sale, specs)).id, specs, `mobility «${mobility}»`);
      }
      await holds(app, (await created(app, sale, { enginePowerHp: 120, plantMobility: 'شبه ثابتة' })).id, { enginePowerHp: 120 }, 'a mobility that is no chip');
    } finally { await app.close(); }
  });

  test('the pump\'s «معدل الضخ» is another key: a batch plant given `outputM3PerHour` drops it', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await holds(app, (await created(app, sale, { enginePowerHp: 120, outputM3PerHour: 60 })).id, { enginePowerHp: 120 }, 'the pump\'s key on a plant');
    } finally { await app.close(); }
  });

  test('a batch plant with neither new answer is accepted (the shape an old app sends)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await holds(app, (await created(app, hire, { enginePowerHp: 120 })).id, { enginePowerHp: 120 }, 'an old-shape batch plant');
    } finally { await app.close(); }
  });
});

describe('the asphalt plant, which shares its mobility with the batch plant, keeps both of its own answers', () => {
  test('«الإنتاجية» (tons an hour) and «قابلية النقل» are kept as they always were, and its output is not the batch plant\'s key', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const sale = asSale('asphaltPlant', 'محطة خلط أسفلت للبيع');
      const specs = { plantOutputTph: 120, plantMobility: 'شبه متنقلة', enginePowerHp: 200 };
      await holds(app, (await created(app, sale, specs)).id, specs, 'asphalt plant');
      await holds(app, (await created(app, sale, { enginePowerHp: 200, plantOutputM3PerHour: 60 })).id, { enginePowerHp: 200 }, 'the batch plant\'s key on an asphalt plant');
    } finally { await app.close(); }
  });
});

/**
 * C5b (and B16's rebar grade): one row per renamed question, written out by hand. `unit` is the type's FIRST unit as the catalogue declares it (the sale's payload says it); `hired` is whether the
 * type is also hired (a tyre, a curtain wall and a lift are only sold); `control` is an answer to another question of the same type that must survive beside the chip.
 */
type Renamed = {
  type: string; key: string; unit: string; hired: boolean; news: string[]; olds: string[]; wrong: string[]; control: Record<string, unknown>;
};
const RENAMED: Renamed[] = [
  { type: 'excavator', key: 'excavatorClass', unit: 'وحدة', hired: true,
    news: ['ذراع طويل (لونج ريتش)', 'هدم عالي (هاي ريتش)'], olds: ['ذراع طويل (Long Reach)', 'هدم عالي (High Reach)'],
    wrong: ['ذراع طويل (لوج ريتش)', 'ذراع طويل (Long Reach 2)'], control: { digDepthM: 6.5 } },
  { type: 'towerCrane', key: 'craneKind', unit: 'وحدة', hired: true,
    news: ['أفقي الذراع (هامرهيد)', 'مائل الذراع (لافينج)'], olds: ['أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)'],
    wrong: ['أفقي الذراع (هامر هيد)', 'مائل الذراع (Luffing 2)'], control: { jibLengthM: 50 } },
  { type: 'demolitionHammer', key: 'hammerKind', unit: 'قطعة', hired: true,
    news: ['مطرقة كبيرة (بريكر)'], olds: ['مطرقة كبيرة (Breaker)'],
    wrong: ['مطرقة كبيرة (بريكير)'], control: { hammerDrive: 'بطارية (شحن)' } },
  { type: 'scaffoldFrame', key: 'systemType', unit: 'قطعة', hired: true,
    news: ['كابلوك'], olds: ['كابلوك (Cuplock)'],
    wrong: ['كابلوك (كب لوك)', 'Cuplock'], control: { maxHeightM: 12 } },
  { type: 'tyresWheels', key: 'tyreKind', unit: 'قطعة', hired: false,
    news: ['مصمت (سوليد)'], olds: ['مصمت (Solid)'],
    wrong: ['مصمت (سولد)'], control: { treadRemaining: 60 } },
  { type: 'curtainWall', key: 'facadeSystem', unit: 'متر مربع', hired: false,
    news: ['ستيك'], olds: ['ستيك (Stick)'],
    wrong: ['ستيك (ستيك)', 'Stick'], control: { thicknessMm: 24 } },
  { type: 'elevator', key: 'driveSystem', unit: 'وحدة', hired: false,
    news: ['جر بالحبال (تراكشن)'], olds: ['جر بتروس (Traction)'],
    wrong: ['جر بتروس (تراكشن)', 'جر بالحبال (Traction)'], control: { speedMps: 1 } },
  { type: 'weldingMachine', key: 'weldingMachineKind', unit: 'وحدة', hired: true,
    news: ['لحام سلك (ميج)', 'لحام أرجون (تيج)'], olds: ['MIG', 'TIG'],
    wrong: ['ميج', 'MIG ', 'لحام سلك (MIG)'], control: { manufactureYear: 2018 } },
  // B16: «Grade» says «درجة»; the mill's code (ASTM A615, the S of 60S) stays. «B500B» was never renamed.
  { type: 'rebar', key: 'rebarGrade', unit: 'طن', hired: false,
    news: ['درجة 40', 'درجة 60 (ASTM A615)', 'درجة 75', 'مقاوم للزلازل (درجة 60S)'], olds: ['Grade 40', 'Grade 60 (ASTM A615)', 'Grade 75', 'مقاوم للزلازل (Grade 60S)'],
    wrong: ['درجة 60', 'Grade 60', 'درجة 60 (ASTM)'], control: { rebarDiameter: '12 مم' } },
];

describe('C5b and B16: the fifteen Arabic chips are kept by the deployed seed, and so are the old ones (R24, F1)', () => {
  // This describe writes about a hundred listings, each with its own picture, and the upload meter (100 an hour) would refuse the tail of them: the seller's meters start empty for each test, the way `clean` leaves them. Nothing below is about a meter.
  beforeEach(async () => {
    if (owner) await owner.query('DELETE FROM rate_limits WHERE key = $1', [me.id]);
  });

  test('CONTROL: nine questions of nine types, fifteen new chips and fifteen old ones, none the same twice', () => {
    assert.equal(RENAMED.length, 9);
    assert.equal(new Set(RENAMED.map((c) => c.type)).size, 9);
    assert.equal(RENAMED.flatMap((c) => c.news).length, 15);
    assert.equal(RENAMED.flatMap((c) => c.olds).length, 15);
    assert.equal(new Set(RENAMED.flatMap((c) => [...c.news, ...c.olds])).size, 30);
    for (const c of RENAMED) {
      for (const bad of c.wrong) assert.ok(![...c.news, ...c.olds].includes(bad), `«${bad}» is meant to be no chip of ${c.key}`);
    }
  });

  for (const c of RENAMED) {
    const sale = asSale(c.type, `${c.type} للبيع`, c.unit), hire = asRent(c.type, `${c.type} للإيجار`);

    describe(`${c.type} / ${c.key}`, () => {
      test(`every NEW chip is KEPT through POST${c.hired ? ', in a sale and in a hire' : ''}, read back on the row, the page and «عروضي», with the control answer beside it`, async (t) => {
        if (needDb(t)) return;
        const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
        try {
          for (const chip of c.news) {
            const specs = { [c.key]: chip, ...c.control };
            await holds(app, (await created(app, sale, specs)).id, specs, `${c.type} sale, «${chip}»`);
            if (c.hired) await holds(app, (await created(app, hire, specs)).id, specs, `${c.type} hire, «${chip}»`);
          }
        } finally { await app.close(); }
      });

      test('every NEW chip is KEPT through PUT: an edit adds it to a good saved without it, and an edit moves a good from its OLD chip to the new one', async (t) => {
        if (needDb(t)) return;
        const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
        try {
          const bare = await created(app, sale, { ...c.control });
          await holds(app, bare.id, { ...c.control }, `${c.type}: a good saved with no chip`);
          for (const chip of c.news) {
            const specs = { [c.key]: chip, ...c.control };
            await edited(app, sale, bare, specs);
            await holds(app, bare.id, specs, `${c.type}: the edit that adds «${chip}»`);
          }
          // The fold's save: the app opens an old row holding the old chip and sends the new one.
          for (let i = 0; i < c.olds.length; i++) {
            const old = { [c.key]: c.olds[i], ...c.control };
            const listing = await created(app, sale, old);
            await holds(app, listing.id, old, `${c.type}: a good saved with the old «${c.olds[i]}»`);
            const moved = { [c.key]: c.news[i] ?? c.news[0], ...c.control };
            await edited(app, sale, listing, moved);
            await holds(app, listing.id, moved, `${c.type}: the edit from «${c.olds[i]}» to the new chip`);
          }
        } finally { await app.close(); }
      });

      test('every OLD chip is KEPT through POST and PUT (an old app, an old row): they are still options of the deployed catalogue', async (t) => {
        if (needDb(t)) return;
        const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
        try {
          const bare = await created(app, sale, { ...c.control });
          for (const chip of c.olds) {
            const specs = { [c.key]: chip, ...c.control };
            await holds(app, (await created(app, sale, specs)).id, specs, `${c.type} sale, old «${chip}»`);
            if (c.hired) await holds(app, (await created(app, hire, specs)).id, specs, `${c.type} hire, old «${chip}»`);
            await edited(app, sale, bare, specs);
            await holds(app, bare.id, specs, `${c.type}: the edit that sets the old «${chip}»`);
          }
        } finally { await app.close(); }
      });

      test('a chip that is NO option is DROPPED (the control beside it is kept), on a create and on an edit; a written «أخرى: …» is kept', async (t) => {
        if (needDb(t)) return;
        const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
        try {
          for (const bad of [...c.wrong, 'غير موجود']) {
            await holds(app, (await created(app, sale, { [c.key]: bad, ...c.control })).id, { ...c.control }, `${c.type}: «${bad}» is no chip`);
          }
          const listing = await created(app, sale, { [c.key]: c.news[0], ...c.control });
          await edited(app, sale, listing, { [c.key]: c.wrong[0], ...c.control });
          await holds(app, listing.id, { ...c.control }, `${c.type}: an edit to «${c.wrong[0]}» drops it`);
          const written = { [c.key]: 'أخرى: نوع آخر', ...c.control };
          await holds(app, (await created(app, sale, written)).id, written, `${c.type}: a written «أخرى: …»`);
        } finally { await app.close(); }
      });
    });
  }
});

/**
 * GOODS B18: «مصدر الطاقة» has three chips more, «غاز», «بطارية (شحن)» and «طاقة شمسية», in every declaration of the question (the machine block's, the generator set's, a hammer's).
 * The app offers each only where it is sold; the server keeps every option of the type's declaration. One row per type the app offers a new chip to, written out by hand:
 * `unit` is the type's FIRST unit as the catalogue declares it, `hired` whether the type is also hired (a water pump is only sold), `control` an answer to another question
 * of the same type that must survive beside the chip, `old` a chip the type offered before B18 (an old app's answer, still kept).
 */
type Powered = { type: string; unit: string; hired: boolean; news: string[]; old: string; control: Record<string, unknown> };
const POWERED: Powered[] = [
  { type: 'forklift', unit: 'وحدة', hired: true, news: ['غاز'], old: 'كهرباء', control: { manufactureYear: 2018 } },
  { type: 'generatorSet', unit: 'وحدة', hired: true, news: ['غاز'], old: 'ديزل', control: { powerKva: 100 } },
  { type: 'powerTool', unit: 'قطعة', hired: true, news: ['بطارية (شحن)'], old: 'كهرباء', control: { powerToolKind: 'شنيور / دريل' } },
  { type: 'lightingTower', unit: 'وحدة', hired: true, news: ['طاقة شمسية'], old: 'ديزل', control: { manufactureYear: 2018 } },
  { type: 'waterPump', unit: 'قطعة', hired: false, news: ['طاقة شمسية'], old: 'بنزين', control: { enginePowerHp: 5 } },
  { type: 'otherSiteEquipment', unit: 'وحدة', hired: true, news: ['غاز', 'بطارية (شحن)', 'طاقة شمسية'], old: 'هجين', control: { manufactureYear: 2018 } },
];
/** Near words that are NO chip: the Latin the plan refused, and the short forms a seller might type. */
const NOT_POWER = ['غاز (LPG)', 'LPG', 'بطارية', 'شحن', 'شمسية', 'طاقة شمسيه'];

describe('B18: «غاز», «بطارية (شحن)» and «طاقة شمسية» are kept by the deployed seed, the old chips too, and near words are dropped', () => {
  beforeEach(async () => {
    if (owner) await owner.query('DELETE FROM rate_limits WHERE key = $1', [me.id]);
  });

  test('CONTROL: six types, eight new chips over three words, and no near word is a chip', () => {
    assert.equal(POWERED.length, 6);
    assert.equal(new Set(POWERED.map((c) => c.type)).size, 6);
    assert.equal(POWERED.flatMap((c) => c.news).length, 8);
    assert.deepEqual([...new Set(POWERED.flatMap((c) => c.news))].sort(), ['بطارية (شحن)', 'طاقة شمسية', 'غاز'].sort());
    for (const bad of NOT_POWER) assert.ok(!POWERED.some((c) => c.news.includes(bad) || c.old === bad), `«${bad}» is meant to be no chip`);
  });

  for (const c of POWERED) {
    const sale = asSale(c.type, `${c.type} للبيع`, c.unit), hire = asRent(c.type, `${c.type} للإيجار`);

    describe(c.type, () => {
      test(`every NEW chip is KEPT through POST${c.hired ? ', in a sale and in a hire' : ''} and through PUT, read back on the row, the page and «عروضي», with the control beside it`, async (t) => {
        if (needDb(t)) return;
        const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
        try {
          const bare = await created(app, sale, { ...c.control });
          for (const chip of c.news) {
            const specs = { powerSource: chip, ...c.control };
            await holds(app, (await created(app, sale, specs)).id, specs, `${c.type} sale, «${chip}»`);
            if (c.hired) await holds(app, (await created(app, hire, specs)).id, specs, `${c.type} hire, «${chip}»`);
            await edited(app, sale, bare, specs);
            await holds(app, bare.id, specs, `${c.type}: the edit that sets «${chip}»`);
          }
        } finally { await app.close(); }
      });

      test(`the OLD chip «${c.old}» is still KEPT (an old app, an old row), and an edit moves it to a new chip`, async (t) => {
        if (needDb(t)) return;
        const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
        try {
          const old = { powerSource: c.old, ...c.control };
          const listing = await created(app, sale, old);
          await holds(app, listing.id, old, `${c.type}: «${c.old}»`);
          const moved = { powerSource: c.news[0], ...c.control };
          await edited(app, sale, listing, moved);
          await holds(app, listing.id, moved, `${c.type}: the edit from «${c.old}» to «${c.news[0]}»`);
        } finally { await app.close(); }
      });

      test('a near word that is NO chip is DROPPED on a create and on an edit (the control beside it is kept)', async (t) => {
        if (needDb(t)) return;
        const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
        try {
          for (const bad of NOT_POWER) {
            await holds(app, (await created(app, sale, { powerSource: bad, ...c.control })).id, { ...c.control }, `${c.type}: «${bad}» is no chip`);
          }
          const listing = await created(app, sale, { powerSource: c.news[0], ...c.control });
          await edited(app, sale, listing, { powerSource: NOT_POWER[0], ...c.control });
          await holds(app, listing.id, { ...c.control }, `${c.type}: an edit to «${NOT_POWER[0]}» drops it`);
        } finally { await app.close(); }
      });
    });
  }
});
