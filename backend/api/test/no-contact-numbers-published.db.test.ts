// منصة مقاولون — NO CONTACT NUMBER IS PUBLISHED, swept over every GET route the server registers, by VALUE
// (owner, 10 Nov 2026: "so that the contact should be through the app only", asked where it applies and answered
// "Everywhere a user contacts another user"; S3 of the notifications lane).
//
// WHAT THIS HOLDS
//  - a property, a listing, a sponsored ad and a contractor, all LIVE and all carrying numbers — the typed contact number of each advert,
//    the contractor's PROVED contact and WhatsApp numbers, and the login numbers of the contractor and of the publisher —
//    are read by a stranger, signed in and not, on EVERY GET route the server registers, with every id and slug of the
//    fixture put in every path parameter, and every value a parameter's schema declares put in that parameter (the profile's
//    `:door`, a photo's `:ordinal`). No body, on any of them, contains any of those numbers. By value, not by key:
//    a field renamed `tel` would pass a test that looked for `phone`, and a number inside a string would pass one that
//    looked at keys at all.
//  - the sweep is not vacuous: the same walk, signed in as the OWNERS, finds the owner's own numbers (the edit forms and
//    `GET /me` keep them: an owner reads what they typed), so a pass means "the numbers are not there", not "the fixture
//    never put them anywhere" — and the detail routes, and the public profile of both people who carry numbers, answered
//    200 with their rows to the stranger.
//  - the routes are enumerated from the DEFINER (`buildServer`'s `onRoute`), not from a list this file keeps, so a GET
//    route added next month is swept by this test the day it is registered. And it is READ, not named: a route whose
//    schema refuses every address the walk can build fails the stranger's walk, unless BY_NAME_ONLY names it with why.
//    Until 12 Nov 2026 eleven routes were named and never read, the five of the public profile among them: an id in
//    `:door` is a 400 before any handler runs (mokawlon-25).
//
//  - the sponsored ad joined at S3b, once the app stopped dialling it: a LIVE sponsored ad carrying a typed number is read
//    by the same walk (its detail page, by id and by slug, is among the routes).
//
// NOT HELD HERE: the moderator's queue still shows the advertiser's number (a moderator reviews it and is staff, not a user
// contacting a user — a decision, written in the commit that made it). And the profile's doors through a project, a rating
// and a chat (by-request, by-review, by-thread) answer 404 here, because the fixture has none of the three: those are held
// by value in ratings.db.test.ts (S-C1, S-C2: no account id, no login number, on every door).
//
// The numbers are declared in `backend/etl/fixtures/known-numbers.txt`, never assembled at run time.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import type { RouteOptions } from 'fastify';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const TAG = 'q12-no-contact-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };

/** Every number the fixture plants. The login numbers are the identity; the others are what an owner typed. */
const NUM = {
  contractorLogin: '+966590012001',
  contractorContact: '+966590012002',
  contractorWhatsapp: '+966590012003',
  propertyContact: '+966590012004',
  listingContact: '+966590012005',
  publisherLogin: '+966590012006',
  adContact: '+966590012007',
} as const;
type NumKey = keyof typeof NUM;
/** What is searched for: the nine national digits, which every spelling (+966…, 966…, 0…) contains. */
const core = (n: string): string => n.slice(-9);

let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who = {} as Record<'C' | 'P' | 'V', Who>;
const ID: Record<string, string> = {};

async function inEtl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  const mine = 'SELECT id FROM accounts WHERE legacy_phone LIKE $1';
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`, [`${TAG}%`]);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, [`${TAG}%`]);
  await inEtl(`DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`, [`${TAG}%`]);
  await inEtl(`DELETE FROM contractor_profiles WHERE account_id IN (${mine})`, [`${TAG}%`]);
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
    const cities = (await owner.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows;
    assert.equal(cities.length, 1, 'the city catalogue is not seeded');
    // A contractor is in the directory only when the account is NOT a canary (0338), so C is the one real-shaped account.
    const account = async (k: 'C' | 'P' | 'V', phone: string | null, name: string, canary = true): Promise<void> => {
      const id = (await owner!.query(
        'INSERT INTO accounts (phone, legacy_phone, name, city_id, is_canary) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [phone, TAG + k, name, cities[0].id, canary])).rows[0].id as string;
      const sid = (await owner!.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(TAG + k)])).rows[0].id as string;
      const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
      who[k] = { id, headers: { ...APP, authorization: `Bearer ${token}` } };
    };
    await account('C', NUM.contractorLogin, 'مؤسسة بلا رقم', false);
    await account('P', NUM.publisherLogin, 'ناشر الإعلانات');
    await account('V', null, 'زائر غريب');
    // The contractor: a profile with a typed contact and a typed WhatsApp number, both PROVED (0222), which is the only way
    // the old page published a typed number instead of the login one.
    await owner.query('INSERT INTO contractor_profiles (account_id, rating_count, rating_avg, rating_score) VALUES ($1, 3, 4.5, 2.25)', [who.C.id]);
    await owner.query('UPDATE contractor_profiles SET contact_phone = $2, whatsapp_phone = $3 WHERE account_id = $1',
      [who.C.id, NUM.contractorContact, NUM.contractorWhatsapp]);
    await owner.query('UPDATE contractor_profiles SET contact_phone_proved_at = now(), whatsapp_phone_proved_at = now() WHERE account_id = $1', [who.C.id]);
    // C's address, as the directory publishes it: an account has no slug until one is given, and the profile's `by-contractor`
    // door is opened by it. Read back, and refused if empty: until 12 Nov 2026 this read a NULL, and the walk put the word
    // "null" in every parameter where it meant this slug.
    await owner.query('UPDATE accounts SET slug = $2 WHERE id = $1', [who.C.id, `nc-contractor-${process.pid}`]);
    ID.contractorSlug = (await owner.query('SELECT slug FROM accounts WHERE id = $1', [who.C.id])).rows[0].slug as string;
    assert.ok(typeof ID.contractorSlug === 'string' && ID.contractorSlug !== '', 'the contractor has no address');
    // A property, live: the photo floor, a licence, approved — the way chat-by-advert.db.test.ts writes one.
    ID.property = (await owner.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                               ad_license_number, ad_license_expiry, contact_phone, expires_at)
       VALUES ($1, $2, 'شقة للبيع بلا رقم', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb,
               '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400), $4, now() + interval '60 days') RETURNING id`,
      [who.P.id, `nc-prop-${process.pid}`, cities[0].id, NUM.propertyContact])).rows[0].id as string;
    ID.propertySlug = `nc-prop-${process.pid}`;
    await owner.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [ID.property]);
    ID.listing = (await owner.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity, contact_phone)
       VALUES ($1, $2, 'أسمنت بلا رقم', 'cement', 'sale', 'sale', 1, $3) RETURNING id`,
      [who.P.id, `nc-listing-${process.pid}`, NUM.listingContact])).rows[0].id as string;
    ID.listingSlug = `nc-listing-${process.pid}`;
    await owner.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [ID.listing]);
    // A sponsored ad, live the way the strip shows one (sponsored_ads_live asks status, is_active, owner_visible, the run),
    // with the number its advertiser typed into it: the one S3b took off the page.
    ID.ad = (await owner.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority, contact_phone,
                                  status, reviewed_at, is_active, owner_visible, expires_at)
       VALUES ($1, $2, 'إعلان ممول بلا رقم', 'تفاصيل', 'offering', $3, '1000 ريال', 100, $4,
               'approved', now(), true, true, now() + interval '30 days') RETURNING id`,
      [who.P.id, `nc-ad-${process.pid}`, cities[0].id, NUM.adContact])).rows[0].id as string;
    ID.adSlug = `nc-ad-${process.pid}`;
    await owner.query('COMMIT');
    await owner.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [ID.property]);
    await owner.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '90 days' WHERE id = $1`, [ID.listing]);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const routes: RouteOptions[] = [];
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, onRoute: (r) => { routes.push(r); } });
/** Every GET route the definer registered, one per address. HEAD is Fastify's twin of each GET and answers with no body to read. */
const gets = (): RouteOptions[] => [...new Map(routes.filter((r) => [r.method].flat().includes('GET')).map((r) => [r.url, r])).values()];
/** The values a path parameter's schema declares, when it declares a set: the profile's `:door` is `by-property` … `by-contractor`,
 *  and an integer (a photo's `:ordinal`) is its least value. An id put there is refused by the schema with a 400 before any handler
 *  runs, so a walk that gave such a parameter only the fixture's ids read the route by its name and nothing else: eleven routes,
 *  the five profile routes among them, until 12 Nov 2026 (mokawlon-25). */
const declared = (r: RouteOptions, name: string): string[] | null => {
  type Param = { enum?: unknown[]; type?: unknown; minimum?: unknown };
  const s = (r.schema as { params?: { properties?: Record<string, Param> } } | undefined)?.params?.properties?.[name];
  if (Array.isArray(s?.enum)) return s.enum.map(String);
  if (s?.type === 'integer') return [String(typeof s.minimum === 'number' ? s.minimum : 1)];
  return null;
};
/** The GET routes the walk still reads by name only (every address it builds is refused by the route's schema), each with why no
 *  stranger reads a person through it. A route that joins this set fails the stranger's walk below until it is named here. */
const BY_NAME_ONLY: Readonly<Record<string, string>> = {
  '/api/v1/admin/complaints/:caseNumber': 'a case number has its own shape; behind `elevated`, a moderator with a live elevation',
  '/api/v1/admin/complaints/:caseNumber/evidence/:ordinal': 'the same case number; behind `elevated`',
  '/api/v1/contractors/:id/reviews/mine': 'asks ?projectId=; the signed-in caller\'s OWN review of their project',
};
/** The route's addresses: each id and slug of the fixture in every parameter, and each parameter that declares a set takes every
 *  value of it in turn (every combination), so each address can reach the handler. Read from the definer, like the routes. */
const addresses = (r: RouteOptions, values: string[]): string[] => {
  const names = [...r.url.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1]);
  if (names.length === 0) return [r.url];
  let fixed: Record<string, string>[] = [{}];
  for (const n of names) {
    const set = declared(r, n);
    if (set) fixed = fixed.flatMap((f) => set.map((v) => ({ ...f, [n]: v })));
  }
  return fixed.flatMap((f) => values.map((v) => r.url.replace(/:([A-Za-z0-9_]+)/g, (_, n: string) => encodeURIComponent(f[n] ?? v))));
};
type Read = { route: string; url: string; status: number; body: string };

/** Walk every GET route as `headers`, every id and slug of the fixture in every parameter; the bodies come back. */
async function sweep(headers: Record<string, string>): Promise<{ asked: number; bodies: Read[] }> {
  const app = serve();
  try {
    await app.ready();
    const values = [ID.property, ID.propertySlug, ID.listing, ID.listingSlug, ID.ad, ID.adSlug, who.C.id, ID.contractorSlug, who.P.id, who.V.id];
    const bodies: Read[] = [];
    for (const r of gets()) {
      for (const u of addresses(r, values)) {
        const res = await app.inject({ method: 'GET', url: u, headers });
        bodies.push({ route: r.url, url: u, status: res.statusCode, body: res.body });
      }
    }
    return { asked: bodies.length, bodies };
  } finally { await app.close(); }
}
const found = (bodies: { body: string }[], which: NumKey[]): NumKey[] =>
  which.filter((k) => bodies.some((b) => b.body.includes(core(NUM[k]))));
const ALL = Object.keys(NUM) as NumKey[];

describe('no GET route publishes a contact number to a stranger (S3a, S3b)', () => {
  test('CONTROL: the four detail pages answer 200 with their rows, and the fixture is live', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const get = (url: string) => app.inject({ method: 'GET', url, headers: who.V.headers });
      const p = await get(`/api/v1/properties/${ID.property}`), l = await get(`/api/v1/listings/${ID.listing}`);
      const c = await get(`/api/v1/contractors/${who.C.id}`);
      const a = await get(`/api/v1/ads/${ID.ad}`), aSlug = await get(`/api/v1/ads/${ID.adSlug}`);
      assert.deepEqual([p.statusCode, l.statusCode, c.statusCode, a.statusCode, aSlug.statusCode], [200, 200, 200, 200, 200],
        `${p.body.slice(0, 120)} | ${l.body.slice(0, 120)} | ${c.body.slice(0, 120)} | ${a.body.slice(0, 120)} | ${aSlug.body.slice(0, 120)}`);
      assert.equal(a.json().title, 'إعلان ممول بلا رقم');
      assert.equal(p.json().title, 'شقة للبيع بلا رقم');
      assert.equal(l.json().title, 'أسمنت بلا رقم');
      assert.equal(c.json().name, 'مؤسسة بلا رقم');
      // The public profile (S-C1, S-C2) opens the two people who carry numbers, through the doors the walk now fills: the
      // publisher through their ad and their listing, the contractor through their address; and its lists hold their items.
      const prof = async (path: string) => { const r = await get(`/api/v1/profiles/${path}`); assert.equal(r.statusCode, 200, `${path}: ${r.body.slice(0, 160)}`); return r.json(); };
      assert.equal((await prof(`by-property/${ID.property}`)).name, 'ناشر الإعلانات');
      assert.equal((await prof(`by-listing/${ID.listing}`)).name, 'ناشر الإعلانات');
      const cp = await prof(`by-contractor/${ID.contractorSlug}`);
      assert.deepEqual([cp.name, cp.kind, cp.contractorSlug], ['مؤسسة بلا رقم', 'contractor', ID.contractorSlug]);
      const ids = (page: { items: { id: string }[] }) => page.items.map((i) => i.id);
      assert.deepEqual(ids(await prof(`by-property/${ID.property}/properties`)), [ID.property], 'the publisher\'s live ad is on their profile');
      assert.deepEqual(ids(await prof(`by-property/${ID.property}/listings`)), [ID.listing], 'and their live listing');
    } finally { await app.close(); }
  });

  test('a stranger, signed in, reads no number on any GET route, in any parameter', async (t) => {
    if (needDb(t)) return;
    const { asked, bodies } = await sweep(who.V.headers);
    assert.ok(gets().length > 60 && asked > 250, `only ${asked} requests over ${gets().length} routes: the walk did not read the routes`);
    assert.ok(bodies.filter((b) => b.status === 200).length > 40, 'hardly any route answered 200');
    // Every route reached its handler at least once: one its schema refused at every address was read by name only.
    const read = [...new Set(bodies.map((b) => b.route))];
    const byName = read.filter((r) => bodies.every((b) => b.route !== r || b.status === 400)).sort();
    assert.deepEqual(byName, Object.keys(BY_NAME_ONLY).sort(), 'a GET route the walk reads by name only: fill its parameters, or name it in BY_NAME_ONLY with why');
    // The public profile's five routes each opened a person (a door that misses is a 404 with no fields, which proves nothing).
    const profiles = read.filter((r) => r.startsWith('/api/v1/profiles/'));
    assert.equal(profiles.length, 5, `the profile's routes: ${profiles}`);
    for (const r of profiles) assert.ok(bodies.some((b) => b.route === r && b.status === 200), `${r}: no address answered 200`);
    const leaks = ALL.flatMap((k) => bodies.filter((b) => b.body.includes(core(NUM[k]))).map((b) => `${k} in GET ${b.url}`));
    assert.deepEqual(leaks, []);
  });

  test('and so is a visitor who is not signed in at all', async (t) => {
    if (needDb(t)) return;
    const { bodies } = await sweep(APP);
    const leaks = ALL.flatMap((k) => bodies.filter((b) => b.body.includes(core(NUM[k]))).map((b) => `${k} in GET ${b.url}`));
    assert.deepEqual(leaks, []);
  });

  test('CONTROL: signed in as the publisher, the same walk finds the publisher\'s own numbers (an owner reads what they typed)', async (t) => {
    if (needDb(t)) return;
    const { bodies } = await sweep(who.P.headers);
    const seen = found(bodies, ALL);
    // The edit forms: the advert's own number. The login number is the owner's own `GET /me`.
    for (const k of ['propertyContact', 'listingContact', 'publisherLogin', 'adContact'] as NumKey[]) {
      assert.ok(seen.includes(k), `the walk cannot see ${k} even where the owner reads it, so a pass above proves nothing (saw ${seen})`);
    }
    // And NOT somebody else's.
    for (const k of ['contractorLogin', 'contractorContact', 'contractorWhatsapp'] as NumKey[]) {
      assert.ok(!seen.includes(k), `the publisher's walk found ${k}`);
    }
  });

  test('CONTROL: signed in as the contractor, the walk finds the contractor\'s own numbers', async (t) => {
    if (needDb(t)) return;
    const { bodies } = await sweep(who.C.headers);
    const seen = found(bodies, ALL);
    assert.ok(seen.includes('contractorLogin') || seen.includes('contractorContact'),
      `the walk cannot see the contractor's numbers even in GET /me (saw ${seen})`);
    for (const k of ['propertyContact', 'listingContact', 'publisherLogin', 'adContact'] as NumKey[]) {
      assert.ok(!seen.includes(k), `the contractor's walk found ${k}`);
    }
  });
});
