// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ADVERTISER'S DISPLAY NAME IS PUBLISHED, AND ONLY IT (the owner, 25 Nov 2026, first-hand, pathwalk item 37 «1-a»: «the advertiser's real
// display name everywhere»), read through the real routes over a real database, by VALUE.
//
//   - a LIVE advert's strip card (I1) and page (I2), read as a guest and as a signed-in stranger, carry `publisherName` — the account's name,
//     trimmed — and EXACTLY the keys they carried before it. A publisher whose account carries a login number, an email, a picture and an
//     «about me» text has none of them on the wire, and neither has the account id: searched for in the body, as strings, not by key.
//   - the name is read live: renamed, the next read says the new one. An account with no name answers '' (the app says «أحد المستخدمين»).
//   - a paused advert names nobody, because it answers nothing (I2 is 404); the control is the same advert while live.
//   - the publisher's own list (I8) and read (I9) carry the publisher's own name, so «إعلاناتي» draws it on the card.
//
// The login number is declared in `backend/etl/fixtures/known-numbers.txt`, never assembled at run time.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const TAG = 'q518-ad-name-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };

const LOGIN = '+966590012006';
const EMAIL = 'q518-publisher@example.invalid';
const PICTURE = 'https://files.mokawlon.com/public/images/q518-avatar.webp';
const ABOUT = 'نبذة خاصة بصاحب الحساب q518';
const NAME = 'مؤسسة النور للمقاولات';

let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who = {} as Record<'P' | 'S' | 'N', Who>;
const ID: Record<string, string> = {};

async function inEtl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  const mine = 'SELECT id FROM accounts WHERE legacy_phone LIKE $1';
  await inEtl(`DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`, [`${TAG}%`]);
  await inEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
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
    await pool.query('SELECT 1');
    await clean();
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role','etl',true)");
    const account = async (k: 'P' | 'S' | 'N', phone: string | null, name: string, extra: Record<string, string> = {}): Promise<void> => {
      const id = (await owner!.query(
        'INSERT INTO accounts (phone, legacy_phone, name, image_url, email, about_me, is_canary) VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id',
        [phone, TAG + k, name, extra.image ?? '', extra.email ?? null, extra.about ?? ''])).rows[0].id as string;
      const sid = (await owner!.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(TAG + k)])).rows[0].id as string;
      const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
      who[k] = { id, headers: { ...APP, authorization: `Bearer ${token}` } };
    };
    // THE PUBLISHER carries everything an account can: a login number, an email, a picture, a text about themselves.
    await account('P', LOGIN, `  ${NAME}  `, { image: PICTURE, email: EMAIL, about: ABOUT });
    await account('S', null, 'زائر غريب');
    await account('N', null, '');
    const mkAd = async (publisher: string, slug: string): Promise<string> => (await owner!.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, price_text, status, reviewed_at, is_active, owner_visible, expires_at)
       VALUES ($1, $2, 'إعلان ممول يحمل اسم ناشره', 'تفاصيل', 'offering', '25', 'approved', now(), true, true, now() + interval '30 days') RETURNING id`,
      [publisher, slug])).rows[0].id as string;
    ID.ad = await mkAd(who.P.id, `q518-ad-${process.pid}`);
    ID.nameless = await mkAd(who.N.id, `q518-nameless-${process.pid}`);
    await owner.query('COMMIT');
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
const CARD_KEYS = ['id', 'slug', 'title', 'details', 'kind', 'cityId', 'regionId', 'districtId', 'districtRaw', 'price', 'priceText',
  'postedAt', 'expiresAt', 'coverImage', 'tradeIds', 'publisherName'].sort();
const DETAIL_KEYS = [...CARD_KEYS, 'locationUrl', 'images'].sort();

/** What must be nowhere in a public body, by value: the login number (every spelling holds its nine national digits), the email, the
 *  picture, the «about me» text and the publisher's ACCOUNT id. */
function assertNothingElse(body: string, what: string): void {
  for (const [label, needle] of [['login number', LOGIN.slice(-9)], ['email', EMAIL], ['picture', 'q518-avatar'], ['about text', ABOUT],
                                 ['account id', who.P.id]] as const) {
    assert.ok(!body.includes(needle), `${what} published the publisher's ${label}`);
  }
}

test('THE STRIP (I1) carries the publisher\'s name, as a guest and as a stranger, with the card\'s own keys and nothing of the account', async (t) => {
  if (needDb(t)) return;
  const app = serve(); await app.ready();
  try {
    for (const [as, headers] of [['a guest', APP], ['a signed-in stranger', who.S.headers]] as const) {
      const res = await app.inject({ method: 'GET', url: '/api/v1/ads/strip?limit=12', headers });
      assert.equal(res.statusCode, 200, as);
      const items = res.json() as Record<string, unknown>[];
      const card = items.find((c) => c.id === ID.ad);
      assert.ok(card, `CONTROL: the live advert is on the strip for ${as}`);
      assert.equal(card.publisherName, NAME, `${as} reads the trimmed name`);
      assert.deepEqual(Object.keys(card).sort(), CARD_KEYS, `${as}: the card carries a key it did not before the name`);
      assertNothingElse(res.body, `the strip to ${as}`);
    }
  } finally { await app.close(); }
});

test('THE PAGE (I2) carries the publisher\'s name with the page\'s own keys and nothing of the account', async (t) => {
  if (needDb(t)) return;
  const app = serve(); await app.ready();
  try {
    for (const [as, headers] of [['a guest', APP], ['a signed-in stranger', who.S.headers]] as const) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/ads/${ID.ad}`, headers });
      assert.equal(res.statusCode, 200, as);
      const page = res.json() as Record<string, unknown>;
      assert.equal(page.publisherName, NAME, as);
      assert.deepEqual(Object.keys(page).sort(), DETAIL_KEYS, `${as}: the page carries a key it did not before the name`);
      assertNothingElse(res.body, `the page to ${as}`);
    }
  } finally { await app.close(); }
});

test('the name is read live, an account with no name is the empty string, and a paused advert names nobody', async (t) => {
  if (needDb(t)) return;
  const app = serve(); await app.ready();
  try {
    const nameless = await app.inject({ method: 'GET', url: `/api/v1/ads/${ID.nameless}`, headers: APP });
    assert.equal(nameless.statusCode, 200);
    assert.equal(nameless.json().publisherName, '', 'an account with no name');

    await inEtl("UPDATE accounts SET name = 'الاسم الجديد' WHERE id = $1", [who.P.id]);
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/ads/${ID.ad}`, headers: APP })).json().publisherName, 'الاسم الجديد',
      'a copy taken when the advert was posted would still say the old name');
    await inEtl('UPDATE accounts SET name = $2 WHERE id = $1', [who.P.id, NAME]);

    await inEtl('UPDATE sponsored_ads SET is_active = false WHERE id = $1', [ID.ad]);
    const paused = await app.inject({ method: 'GET', url: `/api/v1/ads/${ID.ad}`, headers: APP });
    assert.equal(paused.statusCode, 404, 'a paused advert is not on the page');
    assert.ok(!paused.body.includes(NAME), 'a paused advert named its publisher');
    const strip = await app.inject({ method: 'GET', url: '/api/v1/ads/strip?limit=12', headers: APP });
    assert.ok(!strip.body.includes(NAME), 'a paused advert named its publisher on the strip');
    await inEtl('UPDATE sponsored_ads SET is_active = true WHERE id = $1', [ID.ad]);
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/ads/${ID.ad}`, headers: APP })).statusCode, 200, 'CONTROL: switched on again');
  } finally { await app.close(); }
});

test('the publisher\'s OWN list (I8) and read (I9) carry their own name, so «إعلاناتي» draws it', async (t) => {
  if (needDb(t)) return;
  const app = serve(); await app.ready();
  try {
    const list = await app.inject({ method: 'GET', url: '/api/v1/me/ads', headers: who.P.headers });
    assert.equal(list.statusCode, 200);
    const mine = (list.json().items as Record<string, unknown>[]).find((a) => a.id === ID.ad);
    assert.ok(mine, 'CONTROL: the list holds the advert');
    assert.equal(mine.publisherName, NAME, 'I8');
    const one = await app.inject({ method: 'GET', url: `/api/v1/me/ads/${ID.ad}`, headers: who.P.headers });
    assert.equal(one.statusCode, 200);
    assert.equal(one.json().publisherName, NAME, 'I9');
    // Another account\'s advert is not in the stranger\'s list, and so is not named there.
    const strangers = await app.inject({ method: 'GET', url: '/api/v1/me/ads', headers: who.S.headers });
    assert.ok(!strangers.body.includes(NAME), 'a stranger\'s own list named another publisher');
  } finally { await app.close(); }
});
