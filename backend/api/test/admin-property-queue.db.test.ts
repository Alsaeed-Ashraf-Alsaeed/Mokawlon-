// منصة مقاولون — the approval queue for property adverts, narrowed and ordered (owner, 10 Nov 2026: "in the admin app
// when they approve proprties add. a lot of filters and related to proprties and filter. like the newest the oldest
// and with letters and so on like sorting too"). GET /api/v1/admin/properties, PENDING only, as the elevated moderator.
//
// What this holds, each by a fixture whose answer differs if the line under test is gone:
//  - every filter alone, and ANDed with another; a province (regionId) is every city in it, not its seat alone;
//  - `q` is letters: case, hamza forms of the alef, ى/ي, ة/ه and the short-vowel marks do not matter; the licence and
//    فال numbers are searched; `%` and `_` match themselves and widen nothing;
//  - `q` is digits too (owner, 4 Dec 2026, «add arabic numbers everywhere»): ٠-٩ and ۰-۹ are 0-9, in what is typed and
//    in the title, the owner's name and the two licence numbers, and in the two alphabetical sorts;
//  - every sort, the alphabetical ones by the search's own fold (أ إ ا are one letter, upper and lower case are one letter), prices with
//    the unpriced last, and a tie broken by id;
//  - `total` counts what matches, capped at a thousand with `totalCapped`;
//  - the parameters on a history tab are a 400 `pending_only`, never ignored; a bad value is a 400 that names what
//    to fix; an inverted range is `bad_range`; a lapsed elevation is still 403 with the parameters on.
// The fold in TypeScript (what was typed) and in SQL (the column) are held to each other at the end.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { searchKey, searchKeySql } from '../../core/src/search-key.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const TAG = 'q10-queue-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
let moderator = '', session = '', headers: Record<string, string> = {};
let app: ReturnType<typeof buildServer> | null = null;
let cityX = 0, cityY = 0, cityZ = 0, districtX = 0, regionX = 0, regionY = 0;

async function etl(work: () => Promise<void>): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await work(); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await etl(async () => { await owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]); });
}

type Row = { title: string; who: string; type: string; offer: string; price: number | null; area: number; role: string;
  city: number | null; district: number | null; expiry: string | null; disputes: boolean; ad: string; fal: string;
  photos: number; age: string };
// Six pending adverts, told apart by every filter. `age` is how long each has waited. r4 is 25 hours old, not 24, and
// r3 47 hours, so no boundary is ever exactly met.
const ROWS = (): Record<string, Row> => ({
  r1: { title: 'فيلا فاخرة شرق الرياض', who: 'A', type: 'villa', offer: 'sale', price: 2_000_000, area: 400, role: 'owner',
        city: cityX, district: districtX, expiry: '+1 year', disputes: false, ad: 'ADV-100', fal: '', photos: 3, age: '10 days' },
  r2: { title: 'شقة للإيجار قرب الجامعة', who: 'B', type: 'apartment', offer: 'yearlyRent', price: 40_000, area: 120, role: 'owner',
        city: cityY, district: null, expiry: '-1 month', disputes: true, ad: '', fal: '', photos: 3, age: '5 days' },
  r3: { title: 'أرض تجارية على الطريق', who: 'D', type: 'residentialLand', offer: 'sale', price: null, area: 900, role: 'broker',
        city: cityX, district: null, expiry: null, disputes: false, ad: '', fal: 'FAL-77', photos: 3, age: '47 hours' },
  // r4 is filed in ANOTHER city of cityX's province: in the province, not in cityX (the regionId filter's case).
  r4: { title: 'Abd مبنى سكني مؤجر 100% كامل', who: 'C', type: 'residentialBuilding', offer: 'sale', price: 5_000_000, area: 300, role: 'agent',
        city: cityZ, district: null, expiry: '+1 year', disputes: false, ad: '', fal: '', photos: 3, age: '25 hours' },
  r5: { title: 'مزرعة_خاصة للبيع', who: 'A', type: 'farm', offer: 'sale', price: 750_000, area: 5000, role: 'owner',
        city: cityX, district: null, expiry: '-1 month', disputes: false, ad: '', fal: '', photos: 3, age: '3 hours' },
  // r9's title starts with lower-case Latin and r4's with a capital: raw, in code-point order the capital sorts FIRST
  // («Abd» before «abc»); folded, case is no rank and «abc» comes first. That is what holds the fold in the sort.
  r9: { title: 'abc ابراج سكنية حديثة', who: 'A', type: 'residentialBuilding', offer: 'sale', price: 1_000_000, area: 250, role: 'owner',
        city: null, district: null, expiry: '+1 year', disputes: false, ad: '', fal: '', photos: 3, age: '1 minute' },
  // A WANTED advert: the one kind the photo floor lets have none, and a licence it never needs (valid, never lapsed).
  r10: { title: 'مطلوب شقة للشراء شمال الرياض', who: 'E', type: 'apartment', offer: 'wantedBuy', price: 900_000, area: 150, role: 'owner',
        city: null, district: null, expiry: null, disputes: false, ad: '', fal: '', photos: 0, age: '2 hours' },
});
const NAMES: Record<string, string> = { A: 'أحمد المطيري', B: 'إبراهيم الغامدي', C: 'Sara Ali', D: 'ميادة السبيعي', E: 'خالد العتيبي' };

async function fixture(): Promise<void> {
  cityX = (await owner!.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  cityY = (await owner!.query('SELECT id FROM cities WHERE id <> $1 ORDER BY id LIMIT 1', [cityX])).rows[0].id;
  districtX = (await owner!.query('SELECT id FROM districts WHERE city_id = $1 ORDER BY id LIMIT 1', [cityX])).rows[0].id;
  regionX = (await owner!.query('SELECT region_id FROM cities WHERE id = $1', [cityX])).rows[0].region_id;
  regionY = (await owner!.query('SELECT region_id FROM cities WHERE id = $1', [cityY])).rows[0].region_id;
  cityZ = (await owner!.query('SELECT id FROM cities WHERE region_id = $1 AND id <> $2 ORDER BY id LIMIT 1', [regionX, cityX])).rows[0].id;
  assert.notEqual(regionX, regionY, 'CONTROL: the two cities are in two provinces');
  await etl(async () => {
    const acc = async (tag: string, name: string): Promise<string> => (await owner!.query(
      'INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + tag, name])).rows[0].id;
    moderator = await acc('moderator', 'مشرف الاختبار');
    const who: Record<string, string> = {};
    for (const [k, name] of Object.entries(NAMES)) who[k] = await acc(k, name);
    for (const [k, r] of Object.entries(ROWS())) {
      const id = (await owner!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, price, area, advertiser_role,
                                 city_id, region_id, district_id, ad_license_expiry, has_disputes, ad_license_number, fal_license_number,
                                 is_active, posted_at, updated_at, location)
         VALUES ($1, $2, $3, $4, $5, (SELECT group_key FROM property_offer_types WHERE key = $5), $6, $7, $8::advertiser_role, $9, (SELECT region_id FROM cities WHERE id = $9), $10,
                 CASE WHEN $11::text IS NULL THEN NULL ELSE (now() AT TIME ZONE 'Asia/Riyadh')::date + $11::text::interval END,
                 $12, $13, $14, false, now() - $15::interval, now() - $15::interval, $16::point) RETURNING id`,
        // r1 is pinned in الملقا; a point is (lng, lat).
        [who[r.who], `${TAG}${k}`, r.title, r.type, r.offer, r.price, r.area, r.role, r.city, r.district, r.expiry,
         r.disputes, r.ad, r.fal, r.age, k === 'r1' ? '(46.6355,24.8075)' : null])).rows[0].id as string;
      for (let i = 0; i < r.photos; i++) {
        await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)', [id, i + 1, `https://files.test/${TAG}${k}-${i}.jpg`]);
      }
    }
    // Never in the queue: a decided one of each kind, and a pending one that was deleted.
    const decided = (slug: string, status: string, extra = '') => owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, posted_at, updated_at, reviewed_at ${extra ? ', deleted_at' : ''})
       VALUES ($1, $2, 'عقار مطلوب للاختبار', 'apartment', 'wantedBuy', 'wanted', $3::moderation_status, now(), now(),
               CASE WHEN $3 = 'pending' THEN NULL ELSE now() END ${extra ? ', now()' : ''})`, [who.A, TAG + slug, status]);
    await decided('r6', 'approved'); await decided('r7', 'rejected'); await decided('r8', 'pending', 'deleted');
    session = (await owner!.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`,
      [moderator, Buffer.from(`${TAG}session`)])).rows[0].id;
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
    await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [moderator, session]);
  });
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null, sender: { name: 'capture', send: async () => {} }, siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    await fixture();
    const { token } = await auth.signer.sign({ accountId: moderator, sessionId: session });
    headers = { ...APP, authorization: `Bearer ${token}` };
    app = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool });
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await app?.close(); await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Item = { slug: string; id: string; title: string; ownerName: string };
type Page = { items: Item[]; nextCursor: string | null; total?: number; totalCapped?: boolean };
const get = async (qs: string) => {
  const res = await app!.inject({ method: 'GET', url: `/api/v1/admin/properties${qs ? `?${qs}` : ''}`, headers });
  return { status: res.statusCode, body: res.json() as Page & { error?: { code: string; issues?: string[] } } };
};
/** The fixture's slugs, in the order the route answered: a stray pending row from another file is none of this one's. */
const ask = async (qs: string): Promise<string[]> => {
  const { status, body } = await get(`${qs}${qs ? '&' : ''}limit=50`);
  assert.equal(status, 200, `${qs} → ${status} ${JSON.stringify(body)}`);
  return body.items.map((i) => i.slug).filter((s) => s.startsWith(TAG)).map((s) => s.slice(TAG.length));
};
const q = (s: string) => `q=${encodeURIComponent(s)}`;
const same = (got: string[], want: string[], what: string) => assert.deepEqual([...got].sort(), [...want].sort(), what);

describe('the pending queue, narrowed (owner, 10 Nov 2026)', () => {
  test('THE ROW CARRIES THE ADVERT\'S PIN, so the moderator who approves it sees where it is (pathwalk, 23 Nov 2026)', async (t) => {
    if (needDb(t)) return;
    // A point is (lng, lat): the fixture pins r1 in الملقا, so lat 24.8075 and lng 46.6355 are not interchangeable.
    const { status, body } = await get('limit=50');
    assert.equal(status, 200);
    const row = (slug: string) => body.items.find((i) => i.slug === TAG + slug) as unknown as Record<string, unknown>;
    assert.equal(row('r1').lat, 24.8075);
    assert.equal(row('r1').lng, 46.6355);
    assert.equal(row('r2').lat, null, 'an advert with no pin: null, null');
    assert.equal(row('r2').lng, null);
    assert.equal(row('r1').location, undefined, 'the raw point column was published');
  });

  test('CONTROL: with nothing asked, the queue is the seven pending adverts oldest first, and none that is decided or deleted', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await ask(''), ['r1', 'r2', 'r3', 'r4', 'r5', 'r10', 'r9']);
    const { body } = await get('');
    assert.equal(body.nextCursor, null);
    assert.equal(typeof body.total, 'number', 'the total rides on the default read');
    assert.equal(body.totalCapped, false);
    assert.ok(body.total! >= 7);
    assert.equal(body.items.length, Math.min(25, body.total!), 'the page is the count or the page size');
  });

  test('each filter alone keeps exactly the adverts it names', async (t) => {
    if (needDb(t)) return;
    const cases: Array<[string, string[]]> = [
      ['propertyType=villa', ['r1']], ['propertyType=residentialBuilding', ['r4', 'r9']], ['propertyType=apartment', ['r2', 'r10']], ['offerType=yearlyRent', ['r2']], ['offerType=sale', ['r1', 'r3', 'r4', 'r5', 'r9']],
      ['advertiserRole=broker', ['r3']], ['advertiserRole=agent', ['r4']],
      [`cityId=${cityX}`, ['r1', 'r3', 'r5']], [`districtId=${districtX}`, ['r1']], [`cityId=${cityZ}`, ['r4']],
      // A province is every city in it, its seat (cityX) and another (cityZ's r4): not the seat's rows alone.
      [`regionId=${regionX}`, ['r1', 'r3', 'r4', 'r5']], [`regionId=${regionY}`, ['r2']],
      ['licence=lapsed', ['r2', 'r3', 'r5']], ['licence=valid', ['r1', 'r4', 'r9', 'r10']],
      ['hasDisputes=true', ['r2']], ['hasDisputes=false', ['r1', 'r3', 'r4', 'r5', 'r9', 'r10']],
      ['hasPhotos=true', ['r1', 'r2', 'r3', 'r4', 'r5', 'r9']], ['hasPhotos=false', ['r10']],
      ['priceMin=1000000', ['r1', 'r4', 'r9']], ['priceMax=100000', ['r2']], ['priceMin=700000&priceMax=2000000', ['r1', 'r5', 'r9', 'r10']],
      ['areaMin=500', ['r3', 'r5']], ['areaMax=130', ['r2']], ['areaMin=250&areaMax=300', ['r4', 'r9']],
      ['waitingOverDays=4', ['r1', 'r2']], ['waitingOverDays=0', ['r1', 'r2', 'r3', 'r4', 'r5', 'r9', 'r10']],
      ['waitingUnderDays=1', ['r5', 'r9', 'r10']], ['waitingUnderDays=3', ['r3', 'r4', 'r5', 'r9', 'r10']],
      ['waitingOverDays=1&waitingUnderDays=3', ['r3', 'r4']],
    ];
    for (const [qs, want] of cases) assert.deepEqual([...(await ask(qs))].sort(), [...want].sort(), qs);
  });

  test('a priced filter leaves out the advert with no price, and an unknown value is no rows, not an error', async (t) => {
    if (needDb(t)) return;
    assert.ok(!(await ask('priceMin=0')).includes('r3'), 'r3 has no price');
    assert.ok(!(await ask('priceMax=999999999')).includes('r3'));
    assert.deepEqual(await ask('propertyType=castle'), []);
    assert.deepEqual(await ask('cityId=32767'), [], 'the largest city number the column holds');
    assert.deepEqual(await ask('regionId=32767'), [], 'and the largest region number');
    assert.deepEqual(await ask('districtId=2147483647'), []);
    same(await ask('priceMax=1e30'), ['r1', 'r2', 'r4', 'r5', 'r9', 'r10'], 'a huge ceiling keeps every priced advert and not r3, which has none');
    same(await ask('priceMax=Infinity'), ['r1', 'r2', 'r4', 'r5', 'r9', 'r10'], 'Infinity (which the schema lets through) is no ceiling, not an error');
    assert.deepEqual(await ask('areaMin=1e30'), [], 'a number past every real area is no rows, not an error');
  });

  test('filters are ANDed', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await ask(`${q('أحمد')}&licence=lapsed`), ['r5']);
    assert.deepEqual(await ask(`${q('أحمد')}&licence=valid`), ['r1', 'r9']);
    assert.deepEqual(await ask(`${q('أحمد')}&licence=lapsed&propertyType=farm`), ['r5']);
    assert.deepEqual(await ask(`${q('أحمد')}&licence=lapsed&propertyType=villa`), []);
    assert.deepEqual(await ask(`cityId=${cityX}&licence=lapsed&priceMin=1`), ['r5']);
    assert.deepEqual(await ask(`regionId=${regionX}&cityId=${cityZ}`), ['r4'], 'a city inside the province');
    assert.deepEqual(await ask(`regionId=${regionX}&cityId=${cityY}`), [], 'a city outside it: nothing, not an error');
  });

  test('q is letters: case, hamza forms, ى/ي, ة/ه and the short-vowel marks do not matter', async (t) => {
    if (needDb(t)) return;
    // an owner's name
    assert.deepEqual(await ask(q('احمد')), ['r1', 'r5', 'r9'].sort(), 'bare alef finds أحمد');
    assert.deepEqual(await ask(q('أحمد')), ['r1', 'r5', 'r9'].sort());
    assert.deepEqual(await ask(q('إحمد')), ['r1', 'r5', 'r9'].sort(), 'a different hamza form');
    assert.deepEqual(await ask(q('أَحْمَد')), ['r1', 'r5', 'r9'].sort(), 'with the short-vowel marks');
    assert.deepEqual(await ask(q('ابراهيم')), ['r2'], 'bare alef finds إبراهيم');
    assert.deepEqual(await ask(q('ميادة')), ['r3']);
    assert.deepEqual(await ask(q('ميادَه')), ['r3'], 'ه finds ة');
    assert.deepEqual(await ask(q('SARA ALI')), ['r4'], 'case');
    assert.deepEqual(await ask(q('sara')), ['r4']);
    // a title
    assert.deepEqual(await ask(q('الجامعه')), ['r2'], 'ه finds ة in a title');
    assert.deepEqual(await ask(q('شقه للايجار')), ['r2'], 'alef, ه and ة together');
    assert.deepEqual(await ask(q('مزرعـــة')), ['r5'], 'the tatweel is no letter');
    assert.deepEqual(await ask(q('أرض')), ['r3'], 'a title that starts with a hamza alef');
    // the licence and the فال numbers
    assert.deepEqual(await ask(q('adv-100')), ['r1']);
    assert.deepEqual(await ask(q('fal-77')), ['r3']);
    assert.deepEqual(await ask(q('zzz-no-such')), []);
  });

  // The digits of a script, written out from code points: the fixture's numbers are ASCII and the typing is not.
  const written = (str: string, zero: number) => str.replace(/[0-9]/g, (d) => String.fromCharCode(zero + Number(d)));
  const arabicIndic = (str: string) => written(str, 0x0660);
  const persian = (str: string) => written(str, 0x06F0);

  test('q is digits too: ٠-٩ and ۰-۹ find a licence stored in 0-9 (owner, 4 Dec 2026, «add arabic numbers everywhere»)', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await ask(q('adv-100')), ['r1'], 'CONTROL: the number as it is stored');
    // the advert licence, r1 «ADV-100»: Arabic-Indic, Persian, and both with ASCII in one needle
    assert.deepEqual(await ask(q(`adv-${arabicIndic('100')}`)), ['r1'], 'Arabic-Indic digits');
    assert.deepEqual(await ask(q(`adv-${persian('100')}`)), ['r1'], 'Persian digits');
    assert.deepEqual(await ask(q(`ADV-${arabicIndic('1')}0${persian('0')}`)), ['r1'], 'two scripts and ASCII in one needle, and upper case');
    assert.deepEqual(await ask(q(arabicIndic('100'))), ['r1', 'r4'].sort(), 'the digits alone: the licence and the «100%» title');
    // the فال licence, r3 «FAL-77»
    assert.deepEqual(await ask(q(`fal-${arabicIndic('77')}`)), ['r3'], 'Arabic-Indic, in the فال number');
    assert.deepEqual(await ask(q(`FAL-${persian('77')}`)), ['r3'], 'Persian, in the فال number');
    // a digit that is not there finds nothing, in any script
    assert.deepEqual(await ask(q(`adv-${arabicIndic('101')}`)), []);
    assert.deepEqual(await ask(q(`adv-${persian('101')}`)), []);
    // a percent sign typed after the number is still a literal percent: no column holds «adv-100%»
    assert.deepEqual(await ask(q(`adv-${arabicIndic('100')}%`)), [], 'a percent sign after the number is still a literal percent');
  });

  test('a title or an owner\'s name that HOLDS Arabic-Indic or Persian digits is found by 0-9, and the sorts fold them', async (t) => {
    if (needDb(t)) return;
    // The cases are inserted for this test and removed after it, as the cap test does: the fixture's six rows are the
    // other tests' to count. dg-1 and dg-2 hold digits in a title; dg-3 and dg-4 are told apart by a digit at the start of
    // the title, and dg-5 and dg-6 by one at the start of the owner's name.
    await etl(async () => {
      const acc = async (tag: string, name: string) => (await owner!.query(
        'INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + tag, name])).rows[0].id as string;
      const low = await acc('dg-owner-low', `${arabicIndic('2')} zzowner`);
      const high = await acc('dg-owner-high', '3 zzowner');
      const base = (await owner!.query('SELECT id FROM accounts WHERE legacy_phone = $1', [`${TAG}A`])).rows[0].id as string;
      const rows: Array<[string, string, string]> = [
        ['dg-1', `عمارة ${arabicIndic('739')} الشمالية`, base],
        ['dg-2', `برج ${persian('846')} الغربي`, base],
        ['dg-3', `${arabicIndic('2')} zzsort`, base],
        ['dg-4', '3 zzsort', base],
        ['dg-5', 'عقار الأرقام الأول', low],
        ['dg-6', 'عقار الأرقام الثاني', high],
      ];
      for (const [slug, title, who] of rows) {
        await owner!.query(
          `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, posted_at, updated_at)
           VALUES ($1, $2, $3, 'apartment', 'wantedBuy', 'wanted', 'pending', now(), now())`, [who, TAG + slug, title]);
      }
    });
    try {
      // the title, stored in Arabic-Indic and in Persian digits, found by ASCII, by its own script, and by the other one
      assert.deepEqual(await ask(q('739')), ['dg-1'], 'ASCII finds Arabic-Indic digits in a title');
      assert.deepEqual(await ask(q(arabicIndic('739'))), ['dg-1'], 'its own script');
      assert.deepEqual(await ask(q(persian('739'))), ['dg-1'], 'the other script');
      assert.deepEqual(await ask(q('846')), ['dg-2'], 'ASCII finds Persian digits in a title');
      assert.deepEqual(await ask(q(persian('846'))), ['dg-2'], 'its own script');
      assert.deepEqual(await ask(q(arabicIndic('846'))), ['dg-2'], 'the other script');
      assert.deepEqual(await ask(q(`${arabicIndic('7')}3${persian('9')}`)), ['dg-1'], 'two scripts and ASCII in one needle');
      assert.deepEqual(await ask(q('740')), [], 'a number that is in no title finds nothing');
      // the owner's name
      assert.deepEqual(await ask(q('2 zzowner')), ['dg-5'], 'ASCII finds an owner whose name holds an Arabic-Indic digit');
      assert.deepEqual(await ask(q(persian('2 zzowner'))), ['dg-5'], 'Persian finds it too');
      // the sorts: the digit's VALUE orders it, not its code point. Raw in the "C" collation «3» (U+0033) comes before
      // «٢» (U+0662), the other way round from the fold.
      assert.deepEqual(await ask(`${q('zzsort')}&sort=titleAsc`), ['dg-3', 'dg-4'], 'titleAsc: ٢ before 3');
      assert.deepEqual(await ask(`${q('zzsort')}&sort=titleDesc`), ['dg-4', 'dg-3'], 'titleDesc: 3 before ٢');
      assert.deepEqual(await ask(`${q('zzowner')}&sort=ownerAsc`), ['dg-5', 'dg-6'], 'ownerAsc: ٢ before 3');
    } finally {
      await etl(async () => {
        await owner!.query('DELETE FROM properties WHERE slug LIKE $1', [`${TAG}dg-%`]);
        await owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}dg-owner-%`]);
      });
    }
  });

  test('LIKE\'s own characters in q match themselves and widen nothing', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await ask(q('%')), ['r4'], 'only the title with a percent sign in it');
    assert.deepEqual(await ask(q('_')), ['r5'], 'only the title with an underscore in it');
    assert.deepEqual(await ask(q('\\')), []);
    assert.deepEqual(await ask(q('100%')), ['r4']);
    assert.deepEqual(await ask(q('%%')), [], 'two percent signs in a row appear in no title');
  });

  test('every sort, ties by id', async (t) => {
    if (needDb(t)) return;
    const order: Array<[string, string[]]> = [
      ['oldest', ['r1', 'r2', 'r3', 'r4', 'r5', 'r10', 'r9']],
      ['newest', ['r9', 'r10', 'r5', 'r4', 'r3', 'r2', 'r1']],
      // Folded: «abc» before «Abd» (case is no rank), Latin before Arabic, then the Arabic alphabet. Raw, «Abd»
      // would come first.
      ['titleAsc', ['r9', 'r4', 'r3', 'r2', 'r1', 'r5', 'r10']],
      ['titleDesc', ['r10', 'r5', 'r1', 'r2', 'r3', 'r4', 'r9']],
      ['priceAsc', ['r2', 'r5', 'r10', 'r9', 'r1', 'r4', 'r3']],
      ['priceDesc', ['r4', 'r1', 'r9', 'r10', 'r5', 'r2', 'r3']],
      ['areaAsc', ['r2', 'r10', 'r9', 'r4', 'r1', 'r3', 'r5']],
      ['areaDesc', ['r5', 'r3', 'r1', 'r4', 'r9', 'r10', 'r2']],
    ];
    for (const [sort, want] of order) assert.deepEqual(await ask(`sort=${sort}`), want, sort);
    // ownerAsc: «Sara» (Latin) first, then إبراهيم before أحمد (ب before ح), A's three together, then خالد, then ميادة.
    const { body } = await get('sort=ownerAsc&limit=50');
    const mine = body.items.filter((i) => i.slug.startsWith(TAG));
    assert.deepEqual(mine.map((i) => i.ownerName), [NAMES.C, NAMES.B, NAMES.A, NAMES.A, NAMES.A, NAMES.E, NAMES.D]);
    const aIds = mine.filter((i) => i.ownerName === NAMES.A).map((i) => i.id);
    assert.deepEqual(aIds, [...aIds].sort(), 'a tie falls to the id, so a page is stable');
  });

  test('a sort and a filter together: the filtered rows, in the order asked', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await ask('hasPhotos=true&sort=areaDesc'), ['r5', 'r3', 'r1', 'r4', 'r9', 'r2']);
    assert.deepEqual(await ask('licence=valid&sort=priceAsc'), ['r10', 'r9', 'r1', 'r4']);
  });

  test('total is the count of what matches, and the page never claims more', async (t) => {
    if (needDb(t)) return;
    const { body } = await get(`${q('أحمد')}&limit=1`);
    assert.equal(body.items.length, 1);
    assert.ok(body.total! >= 3, 'three of the fixture\'s adverts are أحمد\'s');
    assert.equal(body.totalCapped, false);
    const none = await get(q('zzz-no-such'));
    assert.deepEqual([none.body.items.length, none.body.total, none.body.totalCapped], [0, 0, false]);
  });

  test('past a thousand, total stops at a thousand and says so', async (t) => {
    if (needDb(t)) return;
    await etl(async () => {
      await owner!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, posted_at, updated_at)
         SELECT a.id, '${TAG}cap-' || g, 'عقار اختبار q10cap ' || g, 'apartment', 'wantedBuy', 'wanted', 'pending', now(), now()
           FROM generate_series(1, 1100) g, accounts a WHERE a.legacy_phone = $1`, [`${TAG}A`]);
    });
    try {
      const wide = await get(`${q('q10cap')}&limit=50`);
      assert.equal(wide.status, 200);
      assert.equal(wide.body.total, 1000, 'a count over a LIMIT, not the whole set');
      assert.equal(wide.body.totalCapped, true);
      assert.equal(wide.body.items.length, 50, 'the page is still at most fifty');
      const one = await get(q('q10cap 1099'));
      assert.deepEqual([one.body.total, one.body.totalCapped], [1, false]);
    } finally {
      await etl(async () => { await owner!.query("DELETE FROM properties WHERE slug LIKE $1", [`${TAG}cap-%`]); });
    }
  });
});

describe('what the route refuses', () => {
  test('a filter or a sort on a history tab is a 400 pending_only, never ignored; the tab alone still answers', async (t) => {
    if (needDb(t)) return;
    for (const tab of ['published', 'rejected', 'all']) {
      assert.equal((await get(`status=${tab}`)).status, 200, `${tab} alone`);
      for (const extra of ['q=abc', 'sort=newest', 'hasPhotos=false', 'cityId=1', 'regionId=1', 'licence=lapsed', 'priceMin=1', 'waitingOverDays=1']) {
        const r = await get(`status=${tab}&${extra}`);
        assert.deepEqual([r.status, r.body.error?.code], [400, 'pending_only'], `${tab} + ${extra}`);
      }
    }
    // «قيد المراجعة» named outright takes them, as it does unnamed.
    assert.equal((await get('status=pending&sort=newest')).status, 200);
  });

  test('a bad value is a 400 that names the field and withholds the value', async (t) => {
    if (needDb(t)) return;
    const bad: Array<[string, RegExp]> = [
      [`q=${'x'.repeat(61)}`, /\/q/], ['sort=bogus', /\/sort/], ['priceMin=-1', /\/priceMin/], ['areaMax=-5', /\/areaMax/],
      ['cityId=0', /\/cityId/], ['cityId=32768', /\/cityId/], ['regionId=0', /\/regionId/], ['regionId=32768', /\/regionId/], ['districtId=2147483648', /\/districtId/], ['licence=maybe', /\/licence/], ['hasPhotos=perhaps', /\/hasPhotos/],
      ['waitingOverDays=-1', /\/waitingOverDays/], ['colour=red', /colour|additional/i],
    ];
    for (const [qs, field] of bad) {
      const r = await get(qs);
      assert.deepEqual([r.status, r.body.error?.code], [400, 'validation_failed'], qs);
      assert.match((r.body.error?.issues ?? []).join(' '), field, qs);
    }
  });

  test('a q with no letter in it would match every row, so it is refused, not widened', async (t) => {
    if (needDb(t)) return;
    for (const blank of [' ', '   ', 'ـــ', 'َُِ']) {
      const r = await get(q(blank));
      assert.deepEqual([r.status, r.body.error?.code], [400, 'validation_failed'], JSON.stringify(blank));
    }
  });

  test('an inverted range is bad_range', async (t) => {
    if (needDb(t)) return;
    for (const qs of ['priceMin=10&priceMax=5', 'areaMin=500&areaMax=100']) {
      const r = await get(qs);
      assert.deepEqual([r.status, r.body.error?.code], [400, 'bad_range'], qs);
    }
    assert.equal((await get('priceMin=5&priceMax=5')).status, 200, 'a single value is a range');
  });

  test('the parameters bypass nothing: a lapsed elevation is still 403', async (t) => {
    if (needDb(t)) return;
    await owner!.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL', [moderator]);
    try {
      for (const qs of ['', 'q=abc', 'sort=newest', 'status=published', 'status=published&q=abc']) {
        assert.equal((await get(qs)).status, 403, qs);
      }
    } finally {
      await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [moderator, session]);
    }
  });
});

describe('the fold', () => {
  test('TypeScript (what was typed) and SQL (the column) fold alike, or a column would match nothing it should', async (t) => {
    if (needDb(t)) return;
    // The digits of both scripts (owner, 4 Dec 2026, «add arabic numbers everywhere»), alone, among letters and marks, and
    // in the one licence number typed three ways. The two are compared on what the column and the needle each produce.
    const arabicIndicDigits = String.fromCharCode(...Array.from({ length: 10 }, (_, i) => 0x0660 + i));
    const persianDigits = String.fromCharCode(...Array.from({ length: 10 }, (_, i) => 0x06F0 + i));
    const samples = ['أَحْمَد', 'إبراهيم', 'آمنة', 'مدرسة', 'على', 'عـــلي', 'SARA ali', 'ميّادة', 'ABC-100', 'شقّة', 'ابراج',
      arabicIndicDigits, persianDigits, `${arabicIndicDigits}${persianDigits}0123456789`, '7200012345',
      'ADV-١٠٠', 'FAL-۷۷', 'عمارة ٧٣٩ الشمالية', 'برج ۸۴۶ الغربي', 'شقّة ٣ غُرف ۴ و 5', 'ٱلْمِلْقَى ١٢', '٪٫٬', 'x۰٠0y'];
    for (const s of samples) {
      const sql = (await owner!.query(`SELECT ${searchKeySql('$1::text')} AS k`, [s])).rows[0].k as string;
      assert.equal(sql, searchKey(s), JSON.stringify(s));
    }
    assert.equal(searchKey('  أَحمَد  '), 'احمد');
    assert.equal(searchKey(arabicIndicDigits), '0123456789');
    assert.equal(searchKey(persianDigits), '0123456789');
    // read from the database itself, not only compared with the needle: the column's fold of each script is 0-9
    for (const d of [arabicIndicDigits, persianDigits]) {
      assert.equal((await owner!.query(`SELECT ${searchKeySql('$1::text')} AS k`, [d])).rows[0].k, '0123456789');
    }
  });
});

describe('what a row of results cannot show', () => {
  // A count over the whole set and one over a LIMIT answer the same until the set is large, so no row of results can
  // tell them apart; the cost is the claim, and the claim is pinned at its source (README: a comment made falsifiable).
  test('the count runs over a LIMIT of the cap plus one, never over the whole set', () => {
    const src = readFileSync(new URL('../../core/src/property-write.ts', import.meta.url), 'utf8');
    assert.match(src, /SELECT 1 FROM properties p JOIN accounts a ON a\.id = p\.owner_id\s+WHERE \$\{where\} LIMIT \$\{QUEUE_COUNT_CAP \+ 1\}\) c/);
    assert.match(src, /export const QUEUE_COUNT_CAP = 1000;/);
  });
});
