// منصة مقاولون — S-R: the caller's own ratings page and the profile's rating card, over HTTP, against the database (owner, 12 Nov 2026:
// one page with every rating type; the card is «a combination or the average of the three types»; «be precise and guess all the cases»).
//
// The ratings are written as the loader writes rows (app.role etl), so a fixture can name its times and its kinds exactly; the doors that
// write them are proved where they live (0271, 0402). What is proved HERE is what the reads make of them: the summary by value (count-
// weighted, rounded half away from zero, null at nothing), the list by value and in order across the two tables (a tie on the time broken
// by the id), what is left out (taken down, written by the caller, about somebody else), how a deleted writer shows, that the pages
// partition the set under every kind, that a cursor of another list or kind is 400 `bad_cursor`, that GET /me carries the same summary,
// and that each half of the list walks its index.
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { myRatings, NO_NAME, NO_PROJECT_TITLE } from '../../core/src/ratings.ts';
import { PROFILE_DOORS, PROFILE_ITEMS_PAGE_SIZE, PROFILE_LISTS, SIGNED_DOORS } from '../../core/src/profiles.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt. The writers of the ratings never sign in: they carry a tag, not a phone.
const S = '+966552180180', C = '+966552180181';
const PHONES = [S, C];
const TAG = 'sr-ratings-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
/** s: the rated account the page is about. c: a second one, rated by the same people (isolation, rounding). */
let s: Who, c: Who;
/** The writers: a (a name and a picture), b (deleted in one test), d (rates only a property, and shares a thread with s). */
let a = '', b = '', d = '';
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Server = ReturnType<typeof buildServer>;

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const MINE = "SELECT id FROM accounts WHERE phone = ANY($1) OR legacy_phone LIKE $2";
/** Every rating, hire, project, deal, ad and thread of the cast, in the order their keys allow. */
async function wipe(): Promise<void> {
  const p = [PHONES, `${TAG}%`];
  await inEtl(`DELETE FROM reviews WHERE subject_id IN (${MINE}) OR rater_id IN (${MINE})`, p);
  await inEtl(`DELETE FROM engagements WHERE customer_id IN (${MINE}) OR contractor_id IN (${MINE})`, p);
  await inEtl(`DELETE FROM requests WHERE customer_id IN (${MINE})`, p);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${MINE}) OR taker_id IN (${MINE})`, p);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${MINE})`, p);
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${MINE})`, p);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${MINE}) OR party_high IN (${MINE})`, p);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${MINE})`, p);
  await inEtl(`DELETE FROM sponsored_ads WHERE publisher_id IN (${MINE})`, p);                    // S-C3b's queue rows
  await inEtl(`DELETE FROM moderator_elevations WHERE account_id IN (${MINE})`, p);               // S-C3b's moderator
  await inEtl(`DELETE FROM moderators WHERE account_id IN (${MINE})`, p);
  await inEtl(`UPDATE accounts SET deleted_at = NULL WHERE id IN (${MINE})`, p);
}
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await wipe();
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${MINE})`, [PHONES, `${TAG}%`]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1) OR legacy_phone LIKE $2', [PHONES, `${TAG}%`]);
}

let n = 0;
/** A project rating. `hire`: a real hire behind it, the subject the contractor (or, `subjectIsCustomer`, the customer); else legacy. */
async function projectRating(o: { subject: string; rater: string; rate: number; at: string; type?: string | null; hire?: boolean;
  subjectIsCustomer?: boolean; reply?: string; takenDown?: boolean; body?: string; criteria?: Record<string, number> }): Promise<{ id: string; request: string | null }> {
  let request: string | null = null, engagement: string | null = null;
  if (o.hire !== false) {
    const customer = o.subjectIsCustomer ? o.subject : o.rater, contractor = o.subjectIsCustomer ? o.rater : o.subject;
    request = (await inEtl(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, project_type_key)
      VALUES ($1, $2, 'مشروع للتقييم', 'open', now(), now(), $3) RETURNING id`, [customer, `${TAG}${process.pid}-${++n}`, o.type ?? null])).rows[0].id;
    engagement = (await inEtl(`INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, completed_at)
      VALUES ($1, $2, $3, now() - interval '9 days', now() - interval '8 days') RETURNING id`, [request, customer, contractor])).rows[0].id;
  }
  const id = (await inEtl(`INSERT INTO reviews (subject_id, rater_id, engagement_id, legacy, rate, body, written_at, reply, replied_at, deleted_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8, CASE WHEN $8::text IS NULL THEN NULL ELSE $7::timestamptz + interval '1 hour' END,
            CASE WHEN $9 THEN now() END) RETURNING id`,
    [o.subject, o.rater, engagement, engagement === null, o.rate, o.body ?? 'عمل متقن', o.at, o.reply ?? null, o.takenDown === true])).rows[0].id;
  for (const [criterion, score] of Object.entries(o.criteria ?? {})) {
    await inEtl('INSERT INTO review_criteria_scores (review_id, criterion, score) VALUES ($1, $2, $3)', [id, criterion, score]);
  }
  return { id, request };
}
/** A property rating: an ad of the subject's, the deal the rater took, the rating, and the pair's thread. */
/** A goods rating (S-G2): a listing of the subject's, a confirmed deal with the rater, and the rater's rating of it. */
async function goodRating(o: { subject: string; rater: string; rate: number; at: string; title?: string; dealTitle?: string }): Promise<{ id: string; listing: string }> {
  let listing = '';
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    listing = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true) RETURNING id`,
      [o.subject, `${TAG}${process.pid}-${++n}`, o.title ?? 'أسمنت مقاوم'])).rows[0].id as string;
    await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/g.webp')`, [listing]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  const deal = (await inEtl(`INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, state, proposed_at, answered_at)
    VALUES ($1, $2, $3, $4, 'confirmed', $5::timestamptz - interval '2 days', $5::timestamptz - interval '1 day') RETURNING id`,
    [listing, o.subject, o.rater, o.dealTitle ?? o.title ?? 'أسمنت مقاوم', o.at])).rows[0].id;
  const id = (await inEtl(`INSERT INTO listing_reviews (deal_id, listing_id, subject_id, rater_id, rate, body, written_at)
    VALUES ($1, $2, $3, $4, $5, 'سلعة ممتازة', $6::timestamptz) RETURNING id`, [deal, listing, o.subject, o.rater, o.rate, o.at])).rows[0].id;
  return { id, listing };
}

async function propertyRating(o: { subject: string; rater: string; rate: number; at: string; title?: string; dealTitle?: string; takenDown?: boolean }):
    Promise<{ id: string; property: string }> {
  let property = '';
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    property = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
      [o.subject, `${TAG}${process.pid}-${++n}`, o.title ?? 'شقة للبيع'])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [property]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  const deal = (await inEtl(`INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, proposed_at, answered_at)
    VALUES ($1, $2, $3, $4, 'confirmed', $5::timestamptz - interval '2 days', $5::timestamptz - interval '1 day') RETURNING id`,
    [property, o.subject, o.rater, o.dealTitle ?? o.title ?? 'شقة للبيع', o.at])).rows[0].id;
  await inEtl(`INSERT INTO conversations (party_low, party_high) VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid))
    ON CONFLICT DO NOTHING`, [o.subject, o.rater]);
  const id = (await inEtl(`INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate, body, written_at, deleted_at)
    VALUES ($1, $2, $3, $4, $5, 'تعامل راقٍ', $6::timestamptz, CASE WHEN $7 THEN now() END) RETURNING id`,
    [deal, property, o.subject, o.rater, o.rate, o.at, o.takenDown === true])).rows[0].id;
  return { id, property };
}

before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, code) => { sent.set(p, code); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    const first = serve();
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const r = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(r.accessToken, `${name} never signed in: ${JSON.stringify(r)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${r.accessToken}` } };
    };
    try { s = await signIn(S, 'مقيَّم'); c = await signIn(C, 'مقيَّم ثان'); } finally { await first.close(); }
    const writer = async (k: string, name: string, image: string) =>
      (await inEtl('INSERT INTO accounts (legacy_phone, name, image_url) VALUES ($1, $2, $3) RETURNING id', [TAG + k, name, image])).rows[0].id as string;
    a = await writer('a', 'أحمد', 'https://files.example/public/a.webp');
    b = await writer('b', 'بدر', 'https://files.example/public/b.webp');
    d = await writer('d', 'دانة', '');
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
beforeEach(async () => { if (pool) await wipe(); });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const page = (app: Server, who: Who, qs = '') => app.inject({ method: 'GET', url: `/api/v1/me/ratings${qs}`, headers: who.headers });
const label = async (key: string) => (await owner!.query('SELECT label FROM project_types WHERE key = $1', [key])).rows[0].label as string;
const ZERO = { count: 0, avg: null };

describe('S-R: the caller\'s ratings page and the profile\'s rating card', () => {
  test('every kind on one page, newest first across both tables, by value; the card is count-weighted; what is not received is not there', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const T = (h: number) => new Date(Date.parse('2026-11-10T12:00:00Z') - h * 3_600_000).toISOString();
      const pr1 = await propertyRating({ subject: s.id, rater: a, rate: 4, at: T(0.5), title: 'فيلا للبيع في حي النرجس' });
      // A project rating and a property rating written at ONE instant: the id decides (both uuidv7, the later one larger).
      // Its criteria (owner, 14 Nov 2026: the contractor page's «الالتزام بالوقت» and the rest move to the ratings page): three of four.
      const rv1 = await projectRating({ subject: s.id, rater: a, rate: 4.5, at: T(1), type: 'structure', reply: 'شكرًا لك',
        criteria: { workmanship: 5, punctuality: 4.5, priceAccuracy: 3 } });
      const pr2 = await propertyRating({ subject: s.id, rater: d, rate: 5, at: T(1), title: 'أرض للبيع', dealTitle: '   ' });
      assert.ok(pr2.id > rv1.id, 'CONTROL: the later row has the larger id');
      // s as the CUSTOMER, rated by the contractor it hired, on a project with no type: a project rating all the same (0272).
      const rv2 = await projectRating({ subject: s.id, rater: b, rate: 3, at: T(2), type: null, subjectIsCustomer: true });
      // Migrated from the old app with no hire behind it, at a value no half allows: listed as it is, about no thing.
      const rv3 = await projectRating({ subject: s.id, rater: a, rate: 4.3, at: T(3), hire: false });
      // Two goods ratings (S-G2): one titled, one whose deal's title was blank. a and d share a thread with s (their property deals').
      const gr1 = await goodRating({ subject: s.id, rater: a, rate: 2, at: T(1.5), title: 'بلك أسمنتي' });
      const gr2 = await goodRating({ subject: s.id, rater: d, rate: 3.5, at: T(2.5), dealTitle: '   ' });
      // Left out: taken down (both kinds), written BY s, about somebody else.
      await projectRating({ subject: s.id, rater: b, rate: 1, at: T(0.1), hire: false, takenDown: true });
      await propertyRating({ subject: s.id, rater: b, rate: 1, at: T(0.2), takenDown: true });
      await projectRating({ subject: a, rater: s.id, rate: 2, at: T(0.3), hire: false });
      await projectRating({ subject: c.id, rater: a, rate: 5, at: T(0.4), hire: false });
      await propertyRating({ subject: c.id, rater: d, rate: 2, at: T(0.4) });
      // b leaves: its rating stays, under the generic name and with no picture.
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [b]);

      const res = await page(app, s);
      assert.equal(res.statusCode, 200, res.body);
      // project: 4.5 + 3 + 4.3 = 11.8 over 3 = 3.93 -> 3.9; property: 4 + 5 = 9 over 2 = 4.5; good: 2 + 3.5 = 5.5 over 2 = 2.75 -> 2.8;
      // overall, the average of the three (owner, 14 Nov 2026): (3.9 + 4.5 + 2.8) / 3 = 3.733 -> 3.7, over 7 ratings (by count across
      // the three it would be 26.3 over 7 = 3.8; without the goods, (3.9 + 4.5) / 2 = 4.2).
      const summary = { overall: { count: 7, avg: 3.7 }, project: { count: 3, avg: 3.9 }, property: { count: 2, avg: 4.5 }, good: { count: 2, avg: 2.8 } };
      assert.deepEqual(JSON.parse(res.body), {
        summary,
        items: [
          { kind: 'property', id: pr1.id, thingId: pr1.property, title: 'فيلا للبيع في حي النرجس', rate: 4, body: 'تعامل راقٍ', writtenAt: T(0.5),
            reply: null, repliedAt: null, raterName: 'أحمد', raterImageUrl: 'https://files.example/public/a.webp', criteria: {} },
          // d shares a thread with s (the deal's), so its name is readable; it has no picture; the deal's title was blank.
          { kind: 'property', id: pr2.id, thingId: pr2.property, title: 'عقار', rate: 5, body: 'تعامل راقٍ', writtenAt: T(1),
            reply: null, repliedAt: null, raterName: 'دانة', raterImageUrl: null, criteria: {} },
          { kind: 'project', id: rv1.id, thingId: rv1.request, title: await label('structure'), rate: 4.5, body: 'عمل متقن', writtenAt: T(1),
            reply: 'شكرًا لك', repliedAt: new Date(Date.parse(T(1)) + 3_600_000).toISOString(), raterName: 'أحمد', raterImageUrl: 'https://files.example/public/a.webp',
            criteria: { workmanship: 5, punctuality: 4.5, priceAccuracy: 3 } },
          { kind: 'good', id: gr1.id, thingId: gr1.listing, title: 'بلك أسمنتي', rate: 2, body: 'سلعة ممتازة', writtenAt: T(1.5),
            reply: null, repliedAt: null, raterName: 'أحمد', raterImageUrl: 'https://files.example/public/a.webp', criteria: {} },
          { kind: 'project', id: rv2.id, thingId: rv2.request, title: NO_PROJECT_TITLE, rate: 3, body: 'عمل متقن', writtenAt: T(2),
            reply: null, repliedAt: null, raterName: NO_NAME, raterImageUrl: null, criteria: {} },
          { kind: 'good', id: gr2.id, thingId: gr2.listing, title: 'سلعة', rate: 3.5, body: 'سلعة ممتازة', writtenAt: T(2.5),
            reply: null, repliedAt: null, raterName: 'دانة', raterImageUrl: null, criteria: {} },
          { kind: 'project', id: rv3.id, thingId: null, title: NO_PROJECT_TITLE, rate: 4.3, body: 'عمل متقن', writtenAt: T(3),
            reply: null, repliedAt: null, raterName: 'أحمد', raterImageUrl: 'https://files.example/public/a.webp', criteria: {} },
        ],
        nextCursor: null,
      });
      // Nobody's account id rides on it, and no phone.
      for (const id of [a, b, d, c.id]) assert.ok(!res.body.includes(id), `an account id is in the body: ${id}`);
      for (const p of PHONES) assert.ok(!res.body.includes(p.slice(4)), 'a number is in the body');
      // The card: GET /me carries the same summary; the other account's is its own.
      assert.deepEqual((await app.inject({ method: 'GET', url: '/api/v1/me', headers: s.headers })).json().ratings, summary);
      assert.deepEqual((await page(app, c)).json().summary,
        { overall: { count: 2, avg: 3.5 }, project: { count: 1, avg: 5 }, property: { count: 1, avg: 2 }, good: ZERO });
      // The kinds narrow the list and never the card.
      const only = async (kind: string) => (await page(app, s, `?kind=${kind}`)).json();
      assert.deepEqual((await only('project')).items.map((i: { id: string }) => i.id), [rv1.id, rv2.id, rv3.id]);
      assert.deepEqual((await only('property')).items.map((i: { id: string }) => i.id), [pr1.id, pr2.id]);
      assert.deepEqual((await only('good')).items.map((i: { id: string }) => i.id), [gr1.id, gr2.id]);
      for (const kind of ['project', 'property', 'good']) assert.deepEqual((await only(kind)).summary, summary, kind);
    } finally { await app.close(); }
  });

  test('the card rounds half away from zero and is null at nothing; an account never rated has zeros, everywhere', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const fresh = { summary: { overall: ZERO, project: ZERO, property: ZERO, good: ZERO }, items: [], nextCursor: null };
      assert.deepEqual((await page(app, c)).json(), fresh);
      assert.deepEqual((await app.inject({ method: 'GET', url: '/api/v1/me', headers: c.headers })).json().ratings, fresh.summary);
      // 4.5 and 4 are 4.25: half away from zero is 4.3 (a banker's rounding would say 4.2).
      await propertyRating({ subject: c.id, rater: a, rate: 4.5, at: '2026-11-10T10:00:00Z' });
      await propertyRating({ subject: c.id, rater: d, rate: 4, at: '2026-11-10T11:00:00Z' });
      assert.deepEqual((await page(app, c)).json().summary,
        { overall: { count: 2, avg: 4.3 }, project: ZERO, property: { count: 2, avg: 4.3 }, good: ZERO });
      // 1, 1 and 2 are 1.333...: 1.3. And a project kind beside it is one of the three, whatever its count: (1.3 + 5) / 2 = 3.15 ->
      // 3.2 half away from zero (by count it would be (1+1+2+5)/4 = 2.25 -> 2.3).
      await propertyRating({ subject: c.id, rater: b, rate: 1, at: '2026-11-10T12:00:00Z' });
      await inEtl('DELETE FROM property_reviews WHERE subject_id = $1 AND rate = 4.5', [c.id]);
      await inEtl('UPDATE property_reviews SET rate = 1 WHERE subject_id = $1 AND rate = 4', [c.id]);
      await propertyRating({ subject: c.id, rater: a, rate: 2, at: '2026-11-10T13:00:00Z' });
      assert.deepEqual((await page(app, c)).json().summary.property, { count: 3, avg: 1.3 });
      await projectRating({ subject: c.id, rater: a, rate: 5, at: '2026-11-10T14:00:00Z', hire: false });
      assert.deepEqual((await page(app, c)).json().summary.overall, { count: 4, avg: 3.2 });
    } finally { await app.close(); }
  });

  test('the pages partition the set under every kind, ties across the two tables included; a cursor of another list or kind is 400 bad_cursor', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const ids = new Set<string>();
      const at = (k: number) => new Date(Date.parse('2026-11-01T00:00:00Z') + Math.floor(k / 3) * 60_000).toISOString();
      // 23 project ratings and 6 property ratings, three to a minute, so every page boundary can fall inside a tie.
      for (let k = 0; k < 23; k++) ids.add((await projectRating({ subject: s.id, rater: k % 2 ? a : d, rate: 3 + (k % 3), at: at(k), hire: false })).id);
      for (let k = 0; k < 6; k++) ids.add((await propertyRating({ subject: s.id, rater: k % 2 ? a : d, rate: 4, at: at(k * 4) })).id);
      const walk = async (kind: string) => {
        const seen: { id: string; writtenAt: string }[] = [];
        const sizes: number[] = [];
        let cursor: string | null = null, pages = 0;
        do {
          const qs = [kind ? `kind=${kind}` : '', cursor ? `cursor=${encodeURIComponent(cursor)}` : ''].filter(Boolean).join('&');
          const res = await page(app, s, qs ? `?${qs}` : '');
          assert.equal(res.statusCode, 200, res.body);
          const body = res.json();
          sizes.push(body.items.length);
          seen.push(...body.items);
          cursor = body.nextCursor; pages++;
        } while (cursor !== null && pages < 10);
        // newest first, the id breaking a tie, and no row twice
        for (let i = 1; i < seen.length; i++) {
          const [p, q] = [seen[i - 1], seen[i]];
          assert.ok(p.writtenAt > q.writtenAt || (p.writtenAt === q.writtenAt && p.id > q.id), `out of order at ${i}`);
        }
        return { ids: seen.map((x) => x.id), pages, sizes };
      };
      const all = await walk('');
      // Twenty a page is the wire's promise, written here, not read from the code.
      assert.deepEqual([all.ids.length, new Set(all.ids).size, all.sizes], [29, 29, [20, 9]]);
      assert.deepEqual(new Set(all.ids), ids);
      const projects = await walk('project'), properties = await walk('property');
      assert.deepEqual([projects.sizes, properties.sizes], [[20, 3], [6]]);
      assert.deepEqual(new Set([...projects.ids, ...properties.ids]), ids);

      // Cursors this list did not mint, or minted under another kind.
      const first = (await page(app, s, '?kind=project')).json().nextCursor as string;
      assert.ok(first);
      const refused = async (qs: string) => { const r = await page(app, s, qs); return [r.statusCode, r.json().error?.code]; };
      assert.equal((await page(app, s, `?kind=project&cursor=${encodeURIComponent(first)}`)).statusCode, 200);
      assert.deepEqual(await refused(`?kind=property&cursor=${encodeURIComponent(first)}`), [400, 'bad_cursor']);
      assert.deepEqual(await refused(`?cursor=${encodeURIComponent(first)}`), [400, 'bad_cursor']);
      assert.deepEqual(await refused('?cursor=garbage'), [400, 'bad_cursor']);
      assert.deepEqual(await refused(`?cursor=${encodeURIComponent(encodeCursor('G12', '2026-11-01 00:00:00+00', ids.values().next().value as string))}`), [400, 'bad_cursor']);
      assert.deepEqual(await refused(`?cursor=${encodeURIComponent(encodeCursor('ratings:all', 'not a time', ids.values().next().value as string))}`), [400, 'bad_cursor']);
      assert.deepEqual(await refused('?kind=goods'), [400, 'validation_failed']);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me/ratings', headers: APP })).statusCode, 401, 'not signed in');
    } finally { await app.close(); }
  });

  test('each half of the list walks its own index, under the kinds that ask for it', async (t) => {
    if (needDb(t)) return;
    await projectRating({ subject: s.id, rater: a, rate: 4, at: '2026-11-10T10:00:00Z', hire: false });
    await propertyRating({ subject: s.id, rater: d, rate: 4, at: '2026-11-10T11:00:00Z' });
    await goodRating({ subject: s.id, rater: d, rate: 5, at: '2026-11-10T12:00:00Z' });
    const client = await pool!.connect();
    try {
      const plan = async (kind?: 'project' | 'property' | 'good'): Promise<Record<string, string>> => {
        await client.query('BEGIN');
        try {
          await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [s.id]);
          for (const off of ['enable_seqscan', 'enable_bitmapscan', 'enable_sort', 'enable_incremental_sort']) await client.query(`SET LOCAL ${off} = off`);
          const used: Record<string, string> = {};
          await myRatings({ query: async (sql: string, params?: unknown[]) => {
            if (/FROM reviews r|FROM property_reviews p|FROM listing_reviews g/.test(sql)) {
              const json = (await client.query(`EXPLAIN (FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan;
              type Node = Record<string, unknown> & { Plans?: Node[] };
              const walk = (n: Node): void => {
                if (['reviews', 'property_reviews', 'listing_reviews'].includes(String(n['Relation Name'])) && /Index/.test(String(n['Node Type']))) used[String(n['Relation Name'])] = String(n['Index Name']);
                if (['reviews', 'property_reviews', 'listing_reviews'].includes(String(n['Relation Name'])) && !/Index/.test(String(n['Node Type']))) used[String(n['Relation Name'])] = String(n['Node Type']);
                // A row security policy's own reads (SubPlan, InitPlan) are not the page's scan.
                (n.Plans ?? []).filter((x) => !['SubPlan', 'InitPlan'].includes(String(x['Parent Relationship']))).forEach(walk);
              };
              walk(json as Node);
            }
            return client.query(sql, params);
          } } as never, { kind });
          return used;
        } finally { await client.query('ROLLBACK'); }
      };
      assert.deepEqual(await plan(), { reviews: 'reviews_subject', property_reviews: 'property_reviews_subject', listing_reviews: 'listing_reviews_subject' });
      assert.deepEqual(await plan('project'), { reviews: 'reviews_subject' });
      assert.deepEqual(await plan('property'), { property_reviews: 'property_reviews_subject' });
      assert.deepEqual(await plan('good'), { listing_reviews: 'listing_reviews_subject' });
    } finally { client.release(); }
  });
});

// S-C1 (0427): a person's PUBLIC profile and the ratings they received, opened through a thing (owner, 10 Nov item 14; 12 Nov: «the
// same rating to appear to the users main profile so other users can see it»). The card and the list are held to the person's OWN
// (GET /me, /me/ratings) by value, every door to the person it names, and every miss to one 404.
describe('S-C1: a public profile, opened through a thing, shows the same card and ratings as the person\'s own page', () => {
  const profile = (app: Server, who: Who | null, path: string) =>
    app.inject({ method: 'GET', url: `/api/v1/profiles/${path}`, headers: who === null ? APP : who.headers });

  test('the doors are the six things a profile is opened through, a moderator\'s seventh (0432) and a rater\'s eighth (0460); three refuse a guest', () => {
    assert.deepEqual([...PROFILE_DOORS], ['property', 'listing', 'request', 'review', 'thread', 'contractor', 'account', 'rated']);
    assert.deepEqual([...SIGNED_DOORS].sort(), ['account', 'rated', 'thread']);
  });

  test('by-rated (0460): the person a rating is about, to the person who wrote it alone — the same card and list as their other doors; 404 to anyone else, 401 to a guest', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      // c rates s for a good; the notice of s's reply carries the rating's id, and c's tap reads s through it.
      const gr = await goodRating({ subject: s.id, rater: c.id, rate: 4, at: '2026-11-10T11:00:00Z', title: 'بلك أسمنتي' });
      const down = await propertyRating({ subject: s.id, rater: c.id, rate: 2, at: '2026-11-10T12:00:00Z', takenDown: true });
      const card = await profile(app, c, `by-rated/${gr.id}`);
      assert.equal(card.statusCode, 200, card.body);
      // The same person, the same answer, as the listing's door gives it to the same caller; and so the list.
      assert.deepEqual(card.json(), (await profile(app, c, `by-listing/${gr.listing}`)).json());
      assert.equal(card.json().name, 'مقيَّم');
      assert.equal(card.headers['cache-control'], 'private, no-cache');
      for (const id of [s.id, c.id]) assert.ok(!card.body.includes(id), 'an account id is in the body');
      const list = await profile(app, c, `by-rated/${gr.id}/ratings`);
      assert.equal(list.statusCode, 200, list.body);
      assert.deepEqual(list.json(), (await profile(app, c, `by-listing/${gr.listing}/ratings`)).json());
      assert.deepEqual(list.json().items.map((i: { id: string }) => i.id), [gr.id], 'the taken-down rating is not listed');
      // Anyone else: the subject themself, through their own rating's id — one 404, the card and the list alike.
      for (const [who, path, why] of [[s, `by-rated/${gr.id}`, 'the subject'], [c, `by-rated/${down.id}`, 'a taken-down rating'],
        [c, 'by-rated/01890a5d-ac96-774b-bcce-b30209a00999', 'nothing there'], [c, 'by-rated/not-a-rating', 'a key of the wrong shape']] as const) {
        for (const p of [path, `${path}/ratings`]) {
          const r = await profile(app, who, p);
          assert.deepEqual([r.statusCode, r.json()], [404, { error: { code: 'not_found' } }], `${why}: ${p}`);
        }
      }
      // A guest is refused before the database is asked.
      for (const p of [`by-rated/${gr.id}`, `by-rated/${gr.id}/ratings`]) assert.equal((await profile(app, null, p)).statusCode, 401, p);
    } finally { await app.close(); }
  });

  test('every door names its person; the card and the list are the person\'s own; nobody\'s id or phone; a stranger and a guest read the same', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const T = (h: number) => new Date(Date.parse('2026-11-10T12:00:00Z') - h * 3_600_000).toISOString();
      const pr1 = await propertyRating({ subject: s.id, rater: a, rate: 4, at: T(0.5), title: 'فيلا للبيع في حي النرجس' });
      const pr2 = await propertyRating({ subject: s.id, rater: d, rate: 5, at: T(1), title: 'أرض للبيع' });
      const rv1 = await projectRating({ subject: s.id, rater: a, rate: 4.5, at: T(2), type: 'structure', reply: 'شكرًا لك',
        criteria: { cleanliness: 4, workmanship: 3.5 } });
      const gr1 = await goodRating({ subject: s.id, rater: d, rate: 3, at: T(3), title: 'بلك أسمنتي' });
      await inEtl("UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days', deal_status = 'available', is_active = true WHERE id = $1", [pr1.property]);
      const thread = (await owner!.query('SELECT id FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [s.id, d])).rows[0].id as string;
      const joined = async (id: string) => (await owner!.query("SELECT to_char(created_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS j FROM accounts WHERE id = $1", [id])).rows[0].j as string;

      // s is a broker whose FAL is current (0488, the owner: «yes»): the profile says «مرخّص من فال», never the number.
      await owner!.query("UPDATE accounts SET fal_number = '1100012345', fal_verified_at = now(), fal_expires_on = (now() AT TIME ZONE 'Asia/Riyadh')::date + 365, fal_lapsed_at = NULL WHERE id = $1", [s.id]);
      const own = (await app.inject({ method: 'GET', url: '/api/v1/me', headers: s.headers })).json().ratings;
      assert.equal(own.overall.count, 4, 'CONTROL: the fixture is rated four times');
      const sProfile = { name: 'مقيَّم', imageUrl: null, kind: 'customer', city: null, joinedAt: await joined(s.id), verified: false,
        nafathVerified: false, falVerified: true, contractorSlug: null, ratings: own };
      // The publisher of a live property ad and of a live goods listing: s, the same answer to a stranger and to a guest.
      for (const [path, who] of [[`by-property/${pr1.property}`, c], [`by-property/${pr1.property}`, null], [`by-listing/${gr1.listing}`, c]] as const) {
        const r = await profile(app, who, path);
        assert.equal(r.statusCode, 200, `${path}: ${r.body}`);
        assert.deepEqual(JSON.parse(r.body), sProfile, path);
        assert.equal(r.headers['cache-control'], 'private, no-cache');
        for (const id of [s.id, c.id, a, d]) assert.ok(!r.body.includes(id), `${path}: an account id is in the body`);
        for (const p of PHONES) assert.ok(!r.body.includes(p.slice(4)), `${path}: a number is in the body`);
        assert.ok(!r.body.includes('1100012345'), `${path}: the FAL number is in the body`);
      }
      // The list is the person's own list, item for item, under every kind; the card never narrows.
      for (const qs of ['', '?kind=project', '?kind=property', '?kind=good']) {
        const pub = await profile(app, c, `by-listing/${gr1.listing}/ratings${qs}`);
        assert.equal(pub.statusCode, 200, pub.body);
        assert.deepEqual(JSON.parse(pub.body), (await page(app, s, qs)).json(), `the public list is the own list${qs}`);
        for (const id of [s.id, c.id, a, d]) assert.ok(!pub.body.includes(id), 'an account id is in the list');
      }
      assert.deepEqual((await profile(app, c, `by-listing/${gr1.listing}/ratings`)).json().items.map((i: { id: string }) => i.id),
        [pr1.id, pr2.id, rv1.id, gr1.id]);
      // The project rating carries its criteria to a stranger and to a guest alike; the other kinds carry none.
      for (const who of [c, null]) {
        assert.deepEqual((await profile(app, who, `by-property/${pr1.property}/ratings`)).json().items.map((i: { criteria: unknown }) => i.criteria),
          [{}, {}, { cleanliness: 4, workmanship: 3.5 }, {}], who === null ? 'a guest' : 'a stranger');
      }
      // A rating's RATER through its row (any kind), the project's CUSTOMER through the project, the OTHER party through the thread.
      const aProfile = { name: 'أحمد', imageUrl: 'https://files.example/public/a.webp', kind: 'customer', city: null, joinedAt: await joined(a),
        verified: false, nafathVerified: false, falVerified: false, contractorSlug: null,
        ratings: { overall: ZERO, project: ZERO, property: ZERO, good: ZERO } };
      for (const path of [`by-review/${pr1.id}`, `by-review/${rv1.id}`, `by-request/${rv1.request}`]) {
        assert.deepEqual((await profile(app, c, path)).json(), aProfile, path);
      }
      assert.equal((await profile(app, c, `by-review/${gr1.id}`)).json().name, 'دانة');
      assert.equal((await profile(app, s, `by-thread/${thread}`)).json().name, 'دانة', 'the other party of the caller\'s own thread');
      assert.equal((await profile(app, null, `by-thread/${thread}`)).statusCode, 401, 'a guest has no threads');
      // A contractor, by the address the contractor page uses: kind and slug say so.
      await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [s.id]);
      await inEtl('UPDATE accounts SET slug = $2, is_canary = false WHERE id = $1', [s.id, `${TAG}${process.pid}-c`]); // the directory lists no canary
      try {
        const asContractor = (await profile(app, c, `by-contractor/${TAG}${process.pid}-c`)).json();
        assert.deepEqual([asContractor.kind, asContractor.contractorSlug, asContractor.ratings], ['contractor', `${TAG}${process.pid}-c`, own]);
      } finally {
        await inEtl('DELETE FROM contractor_profiles WHERE account_id = $1', [s.id]);
        await inEtl('UPDATE accounts SET is_canary = true WHERE id = $1', [s.id]);
      }
      // A cursor of the person's own list is not this list's.
      const cursor = encodeURIComponent(encodeCursor('ratings:all', T(0.5), pr1.id));
      assert.equal((await profile(app, c, `by-listing/${gr1.listing}/ratings?cursor=${cursor}`)).statusCode, 400);
    } finally { await app.close(); }
  });

  test('every miss is one 404: no such thing, an ad off the board, a project its page does not show, a stranger\'s thread, a taken-down rating, a deleted or suspended person', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const pr = await propertyRating({ subject: s.id, rater: a, rate: 4, at: '2026-11-10T10:00:00Z' });
      const gr = await goodRating({ subject: s.id, rater: d, rate: 3, at: '2026-11-10T11:00:00Z' });
      const down = await propertyRating({ subject: c.id, rater: a, rate: 2, at: '2026-11-10T12:00:00Z', takenDown: true });
      const thread = (await owner!.query('SELECT id FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [s.id, a])).rows[0].id as string;
      const miss = async (who: Who | null, path: string, why: string) => {
        const r = await profile(app, who, path);
        assert.deepEqual([r.statusCode, r.json()], [404, { error: { code: 'not_found' } }], why);
        const list = await profile(app, who, `${path}/ratings`);
        assert.deepEqual([list.statusCode, list.json()], [404, { error: { code: 'not_found' } }], `${why} (its list)`);
      };
      const NOBODY = '01890a5d-ac96-774b-bcce-b30209a00999';
      for (const door of ['by-property', 'by-listing', 'by-request', 'by-review', 'by-thread']) await miss(c, `${door}/${NOBODY}`, `${door}: nothing there`);
      await miss(c, 'by-contractor/no-such-address', 'no such contractor');
      await miss(c, `by-property/${pr.property}`, 'an ad that never went live (pending)');
      await miss(c, `by-thread/${thread}`, 'a thread the caller is not in');
      await miss(c, `by-review/${down.id}`, 'a taken-down rating');
      assert.equal((await profile(app, c, `by-listing/${gr.listing}`)).statusCode, 200, 'CONTROL: the listing is live');
      await inEtl('UPDATE listings SET is_active = false WHERE id = $1', [gr.listing]);
      await miss(c, `by-listing/${gr.listing}`, 'a listing off the board');
      await inEtl('UPDATE listings SET is_active = true WHERE id = $1', [gr.listing]);
      // A project opens its customer only while its own public page shows it (request_shown): not waiting for review, not
      // rejected, not deleted.
      const rv = await projectRating({ subject: s.id, rater: a, rate: 5, at: '2026-11-10T13:00:00Z' });
      assert.equal((await profile(app, c, `by-request/${rv.request}`)).statusCode, 200, 'CONTROL: an open project opens its customer');
      for (const status of ['pending', 'rejected']) {
        await inEtl('UPDATE requests SET status = $2::request_status WHERE id = $1', [rv.request, status]);
        await miss(c, `by-request/${rv.request}`, `a project its page does not show (${status})`);
      }
      await inEtl("UPDATE requests SET status = 'open', deleted_at = now() WHERE id = $1", [rv.request]);
      await miss(c, `by-request/${rv.request}`, 'a deleted project');
      await inEtl('UPDATE requests SET deleted_at = NULL WHERE id = $1', [rv.request]);
      assert.equal((await profile(app, c, `by-request/${rv.request}`)).statusCode, 200, 'CONTROL: restored, it opens again');
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [a, s.id]);
      try { await miss(s, `by-thread/${thread}`, 'a blocked pair'); }
      finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [a, s.id]); }
      assert.equal((await profile(app, s, `by-thread/${thread}`)).statusCode, 200, 'CONTROL: unblocked, the thread opens the profile');
      await inEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [a]);
      try { await miss(s, `by-thread/${thread}`, 'a suspended person'); await miss(c, `by-review/${pr.id}`, 'a suspended rater'); }
      finally { await inEtl('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [a]); }
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [d]);
      await miss(c, `by-review/${gr.id}`, 'a deleted rater');
    } finally { await app.close(); }
  });
});

// S-C2 (0429): the rest of a FULL profile (owner, 10 Nov item 14) — what the person publishes: their live property ads, live goods
// listings and published projects, through the same doors, each item held BY VALUE to the card its own board serves.
/** A live goods listing of `ownerId`'s, posted at `at`. (S-C2 and S-C3.) */
const listing = async (ownerId: string, at: string): Promise<string> => {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    const id = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, posted_at)
       VALUES ($1, $2, 'أسمنت مقاوم', 'cement', 'sale', 'sale', 22, 'approved', now(), true, $3::timestamptz) RETURNING id`,
      [ownerId, `${TAG}${process.pid}-${++n}`, at])).rows[0].id as string;
    await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/g.webp')`, [id]);
    await owner!.query('COMMIT');
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
};
/** A live property ad of `ownerId`'s, posted at `at` (three photos, then approved, as the board takes it). (S-C2 and S-C3.) */
const ad = async (ownerId: string, at: string, live = true): Promise<string> => {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    const id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number,
                               ad_license_expiry, posted_at)
       VALUES ($1, $2, 'شقة للبيع في حي الياسمين', 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb, '7200012345',
               ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400), $3::timestamptz) RETURNING id`,
      [ownerId, `${TAG}${process.pid}-${++n}`, at])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    if (live) await owner!.query("UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days', "
      + "deal_status = 'available', is_active = true WHERE id = $1", [id]);
    await owner!.query('COMMIT');
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
};
/** A published, open project of `customerId`'s, published at `at`. (S-C2 and S-C3.) */
const project = async (customerId: string, at: string): Promise<string> =>
  (await inEtl(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'مشروع ترميم', 'open', $3::timestamptz, now()) RETURNING id`, [customerId, `${TAG}${process.pid}-${++n}`, at])).rows[0].id as string;

describe('S-C2: a public profile lists the person\'s own live ads, goods listings and projects, as their boards\' cards', () => {
  const get = (app: Server, who: Who | null, path: string) =>
    app.inject({ method: 'GET', url: `/api/v1/${path}`, headers: who === null ? APP : who.headers });
  const ids = (r: { json(): { items: { id: string }[] } }) => r.json().items.map((i) => i.id);
  const liveAd = (id: string) => inEtl("UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days', "
    + "deal_status = 'available', is_active = true WHERE id = $1", [id]);

  test('the three lists, by the wire\'s names and the database\'s', () => {
    assert.deepEqual(PROFILE_LISTS, { properties: 'property', listings: 'listing', projects: 'request' });
    assert.equal(PROFILE_ITEMS_PAGE_SIZE, 15);
  });

  test('each list is the person\'s live items, each its board\'s own card; what is off the board or someone else\'s is not there; a guest reads the same', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const T = (h: number) => new Date(Date.parse('2026-11-10T12:00:00Z') - h * 3_600_000).toISOString();
      // s publishes two ads (one live, one waiting for review) and two listings (one live, one off the board); c publishes a live ad.
      const ad1 = await propertyRating({ subject: s.id, rater: a, rate: 4, at: T(1), title: 'فيلا للبيع في حي النرجس' });
      const ad2 = await propertyRating({ subject: s.id, rater: d, rate: 5, at: T(2), title: 'أرض للبيع' });
      const adC = await propertyRating({ subject: c.id, rater: a, rate: 3, at: T(3), title: 'شقة للإيجار' });
      await liveAd(ad1.property); await liveAd(adC.property);
      const g1 = await goodRating({ subject: s.id, rater: d, rate: 3, at: T(4), title: 'بلك أسمنتي' });
      const g2 = await goodRating({ subject: s.id, rater: a, rate: 4, at: T(5), title: 'حديد تسليح' });
      await inEtl('UPDATE listings SET is_active = false WHERE id = $1', [g2.listing]);
      // a's projects: one open, one waiting for review (each through a rating a gave as its customer).
      const rv1 = await projectRating({ subject: s.id, rater: a, rate: 5, at: T(6) });
      const rv2 = await projectRating({ subject: s.id, rater: a, rate: 4, at: T(7) });
      await inEtl("UPDATE requests SET status = 'pending' WHERE id = $1", [rv2.request]);

      const board = async (path: string, id: string) =>
        (await get(app, c, path)).json().items.find((i: { id: string }) => i.id === id);
      for (const who of [c, null]) {
        const ads = await get(app, who, `profiles/by-listing/${g1.listing}/properties`);
        assert.equal(ads.statusCode, 200, ads.body);
        assert.deepEqual(ads.json(), { items: [await board('properties', ad1.property)], nextCursor: null },
          'the live ad, as GET /properties serves its card; not the one waiting, not c\'s');
        const goods = await get(app, who, `profiles/by-listing/${g1.listing}/listings`);
        assert.deepEqual(goods.json(), { items: [await board('listings', g1.listing)], nextCursor: null }, 'the live listing only');
        assert.deepEqual((await get(app, who, `profiles/by-listing/${g1.listing}/projects`)).json(), { items: [], nextCursor: null },
          's has no projects');
        const projects = await get(app, who, `profiles/by-request/${rv1.request}/projects`);
        assert.deepEqual(projects.json(), { items: [await board('requests', rv1.request!)], nextCursor: null },
          'the customer\'s open project, as GET /requests serves its card; not the one waiting');
        assert.deepEqual(ids(await get(app, who, `profiles/by-request/${rv1.request}/properties`)), [], 'a has no ads');
        for (const path of ['properties', 'listings', 'projects']) {
          const r = await get(app, who, `profiles/by-listing/${g1.listing}/${path}`);
          assert.equal(r.headers['cache-control'], 'private, no-cache');
          for (const id of [s.id, c.id, a, d]) assert.ok(!r.body.includes(id), `${path}: an account id is in the body`);
        }
      }
      // The same person through another door is the same list.
      assert.deepEqual(ids(await get(app, c, `profiles/by-property/${ad1.property}/properties`)), [ad1.property]);
      assert.deepEqual(ids(await get(app, c, `profiles/by-review/${rv1.id}/projects`)), [rv1.request]);
    } finally { await app.close(); }
  });

  test('fifteen a page, newest first, a cursor resumes only its own door, key and list; a blocked person\'s items are not shown to who blocked them', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const at = (m: number) => new Date(Date.parse('2026-11-10T12:00:00Z') - m * 60_000).toISOString();
      const made: string[] = [];
      for (let m = 0; m < 16; m++) made.push(await listing(s.id, at(m)));
      const door = `profiles/by-listing/${made[0]}`;
      const one = await get(app, c, `${door}/listings`);
      assert.equal(one.statusCode, 200, one.body);
      assert.deepEqual(ids(one), made.slice(0, 15), 'the newest fifteen, newest first');
      const next = one.json().nextCursor as string;
      assert.equal(typeof next, 'string');
      const two = await get(app, c, `${door}/listings?cursor=${encodeURIComponent(next)}`);
      assert.deepEqual([ids(two), two.json().nextCursor], [made.slice(15), null], 'the sixteenth, and the end');
      for (const [path, why] of [
        [`${door}/properties`, 'another list'],
        [`profiles/by-listing/${made[1]}/listings`, 'another key, the same person'],
        [`${door}/ratings`, 'the ratings list'],
      ] as const) {
        const r = await get(app, c, `${path}?cursor=${encodeURIComponent(next)}`);
        assert.deepEqual([r.statusCode, r.json()], [400, { error: { code: 'bad_cursor' } }], why);
      }
      const own = encodeCursor('instant', at(3), made[3]);
      assert.equal((await get(app, c, `${door}/listings?cursor=${encodeURIComponent(own)}`)).statusCode, 400, 'a cursor of no list');
      // c blocks s: the profile still opens (S-C1), the list is empty, as c's boards hide s's listings.
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [c.id, s.id]);
      try {
        assert.equal((await get(app, c, door)).statusCode, 200, 'the profile itself still opens');
        assert.deepEqual((await get(app, c, `${door}/listings`)).json(), { items: [], nextCursor: null }, 'nothing for who blocked');
        assert.equal(ids(await get(app, null, `${door}/listings`)).length, 15, 'a guest blocks nobody');
      } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [c.id, s.id]); }
      assert.equal(ids(await get(app, c, `${door}/listings`)).length, 15, 'CONTROL: unblocked, the list is back');
    } finally { await app.close(); }
  });

  test('a page is fifteen of what the board shows: an item the board hides, or one of another list, never takes a place on it', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const at = (m: number) => new Date(Date.parse('2026-11-10T12:00:00Z') - m * 60_000).toISOString();
      // Fifteen live of each, older; then, NEWER than all of them, what each board hides and what belongs to another list.
      const ads: string[] = [], goods: string[] = [], projects: string[] = [];
      for (let m = 10; m < 25; m++) { ads.push(await ad(s.id, at(m))); goods.push(await listing(s.id, at(m))); projects.push(await project(a, at(m))); }
      await ad(s.id, at(1), false);                                         // an ad waiting for review
      const off = await listing(s.id, at(2));
      await inEtl('UPDATE listings SET is_active = false WHERE id = $1', [off]);    // a listing off the board
      const gone = await project(a, at(3));
      await inEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);  // a deleted project, published once
      await ad(s.id, at(4));                                                // a live ad, newer than every listing
      const newest = ads.length;
      for (const [door, list, want] of [
        [`by-listing/${goods[0]}`, 'listings', goods],
        [`by-listing/${goods[0]}`, 'properties', null],
        [`by-request/${projects[0]}`, 'projects', projects],
      ] as const) {
        const r = await get(app, c, `profiles/${door}/${list}`);
        assert.equal(r.statusCode, 200, r.body);
        if (want === null) {
          // Sixteen live ads: the newest fifteen, then the sixteenth; the one waiting for review never takes a place.
          assert.equal(ids(r).length, 15, 'fifteen ads on the first page');
          const two = await get(app, c, `profiles/${door}/${list}?cursor=${encodeURIComponent(r.json().nextCursor)}`);
          assert.deepEqual([ids(two), two.json().nextCursor], [[ads[newest - 1]], null], 'the oldest live ad, and the end');
        } else {
          assert.deepEqual([ids(r), r.json().nextCursor], [[...want], null], `${list}: exactly the fifteen, and no next page`);
        }
      }
    } finally { await app.close(); }
  });

  test('every miss is the profile\'s one 404 on every list; a guest has no threads', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const pr = await propertyRating({ subject: s.id, rater: a, rate: 4, at: '2026-11-10T10:00:00Z' });
      const thread = (await owner!.query('SELECT id FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [s.id, a])).rows[0].id as string;
      const NOBODY = '01890a5d-ac96-774b-bcce-b30209a00999';
      for (const list of ['properties', 'listings', 'projects']) {
        for (const path of [`by-property/${NOBODY}`, `by-property/${pr.property}`, 'by-contractor/no-such-address', `by-thread/${thread}`]) {
          const r = await get(app, c, `profiles/${path}/${list}`);
          assert.deepEqual([r.statusCode, r.json()], [404, { error: { code: 'not_found' } }], `${path}/${list}`);
        }
        const g = await get(app, null, `profiles/by-thread/${thread}/${list}`);
        assert.equal(g.statusCode, 401, `a guest on by-thread/${list}`);
        assert.equal((await get(app, s, `profiles/by-thread/${thread}/${list}`)).statusCode, 200, `CONTROL: s's own thread opens a's ${list}`);
      }
    } finally { await app.close(); }
  });
});

// S-C3 (owner, 12 Nov, first-hand to taker: «show the avatar of the one who published it, pressed -> their page»): each detail page
// carries its publisher's picture — and a listing, which named nobody, its seller's name — read from public_profile through the page's
// own door (0427), so the page and the profile it opens can never disagree. Proved by value against the profile route AND against the
// literal stored, for a stranger and a guest; a project still names its customer by the first name only (0318), the rest of them is
// the profile's; no account id in any body.
describe('S-C3: each detail page carries its publisher\'s picture, the very one the profile it opens shows', () => {
  const get = (app: Server, who: Who | null, path: string) =>
    app.inject({ method: 'GET', url: `/api/v1/${path}`, headers: who === null ? APP : who.headers });
  const A_IMAGE = 'https://files.example/public/a.webp';

  test('an ad, a listing and a project: the picture (and a listing\'s seller name) by value, as the profile shows it; null for none', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const T = (h: number) => new Date(Date.parse('2026-11-10T12:00:00Z') - h * 3_600_000).toISOString();
      // a has a picture; d has none (her image_url is '').
      const things = {
        a: { property: await ad(a, T(1)), listing: await listing(a, T(2)), request: await project(a, T(3)) },
        d: { property: await ad(d, T(4)), listing: await listing(d, T(5)), request: await project(d, T(6)) },
      };
      for (const who of [c, null]) {
        for (const [person, image, name] of [['a', A_IMAGE, 'أحمد'], ['d', null, 'دانة']] as const) {
          const { property, listing: good, request } = things[person];
          const header = async (door: string, id: string) => {
            const r = await get(app, who, `profiles/${door}/${id}`);
            assert.equal(r.statusCode, 200, r.body);
            return r.json() as { name: string; imageUrl: string | null };
          };
          const p = await get(app, who, `properties/${property}`);
          assert.equal(p.statusCode, 200, p.body);
          assert.deepEqual([p.json().advertiserName, p.json().advertiserImageUrl], [name, image], `${person}: the ad's advertiser`);
          assert.equal(p.json().advertiserImageUrl, (await header('by-property', property)).imageUrl, `${person}: the ad and its profile`);

          const l = await get(app, who, `listings/${good}`);
          assert.equal(l.statusCode, 200, l.body);
          assert.deepEqual([l.json().sellerName, l.json().sellerImageUrl], [name, image], `${person}: the listing's seller`);
          const lh = await header('by-listing', good);
          assert.deepEqual([l.json().sellerName, l.json().sellerImageUrl], [lh.name, lh.imageUrl], `${person}: the listing and its profile`);

          const q = await get(app, who, `requests/${request}`);
          assert.equal(q.statusCode, 200, q.body);
          assert.deepEqual([q.json().posterFirstName, q.json().posterImageUrl], [name, image], `${person}: the project's customer`);
          assert.equal(q.json().posterImageUrl, (await header('by-request', request)).imageUrl, `${person}: the project and its profile`);

          for (const r of [p, l, q]) for (const id of [s.id, c.id, a, b, d]) assert.ok(!r.body.includes(id), 'an account id is in a detail body');
        }
      }
    } finally { await app.close(); }
  });

  test('an ad and a listing carry their publisher\'s ratings, the very card their profile shows, to anybody; zeros for a person never rated', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const T = (h: number) => new Date(Date.parse('2026-11-10T12:00:00Z') - h * 3_600_000).toISOString();
      const things = { a: { property: await ad(a, T(1)), listing: await listing(a, T(2)) }, d: { property: await ad(d, T(3)), listing: await listing(d, T(4)) } };
      // a: projects 5 and 4 (4.5), a property 2 (2): the overall is (4.5 + 2) / 2 = 3.25 -> 3.3, over 3 ratings (by count, 11/3 = 3.7).
      await projectRating({ subject: a, rater: s.id, rate: 5, at: T(5), hire: false });
      await projectRating({ subject: a, rater: c.id, rate: 4, at: T(6), hire: false });
      await propertyRating({ subject: a, rater: d, rate: 2, at: T(7) });
      const A = { overall: { count: 3, avg: 3.3 }, project: { count: 2, avg: 4.5 }, property: { count: 1, avg: 2 }, good: ZERO };
      const NONE = { overall: ZERO, project: ZERO, property: ZERO, good: ZERO };
      for (const who of [c, null]) {
        for (const [person, card] of [['a', A], ['d', NONE]] as const) {
          const { property, listing: good } = things[person];
          const p = await get(app, who, `properties/${property}`);
          assert.equal(p.statusCode, 200, p.body);
          assert.deepEqual(p.json().advertiserRatings, card, `${person}: the ad's advertiser`);
          assert.deepEqual(p.json().advertiserRatings, (await get(app, who, `profiles/by-property/${property}`)).json().ratings, `${person}: the ad and its profile`);
          const l = await get(app, who, `listings/${good}`);
          assert.equal(l.statusCode, 200, l.body);
          assert.deepEqual(l.json().sellerRatings, card, `${person}: the listing's seller`);
          assert.deepEqual(l.json().sellerRatings, (await get(app, who, `profiles/by-listing/${good}`)).json().ratings, `${person}: the listing and its profile`);
        }
      }
    } finally { await app.close(); }
  });

  test('a project still names its customer by the first name only; the picture is theirs, the rest of the name is the profile\'s', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const request = await project(a, '2026-11-10T09:00:00Z');
      await inEtl("UPDATE accounts SET name = 'أحمد بن سالم' WHERE id = $1", [a]);
      try {
        for (const who of [c, null]) {
          const q = await get(app, who, `requests/${request}`);
          assert.deepEqual([q.json().posterFirstName, q.json().posterImageUrl], ['أحمد', A_IMAGE]);
          assert.ok(!q.body.includes('سالم'), 'the page names more of the customer than the first name');
          assert.equal((await get(app, who, `profiles/by-request/${request}`)).json().name, 'أحمد بن سالم',
            'CONTROL: the profile the picture opens names them in full');
        }
      } finally { await inEtl("UPDATE accounts SET name = 'أحمد' WHERE id = $1", [a]); }
    } finally { await app.close(); }
  });

  test('the picture follows the account: changed, it is the new one on every page; removed, it is null', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const at = '2026-11-10T08:00:00Z';
      const pages = [`properties/${await ad(b, at)}`, `listings/${await listing(b, at)}`, `requests/${await project(b, at)}`];
      const field = ['advertiserImageUrl', 'sellerImageUrl', 'posterImageUrl'];
      const seen = async () => Promise.all(pages.map(async (path, i) => (await get(app, c, path)).json()[field[i]]));
      assert.deepEqual(await seen(), Array(3).fill('https://files.example/public/b.webp'), 'b\'s picture');
      await inEtl("UPDATE accounts SET image_url = 'https://files.example/public/b2.webp' WHERE id = $1", [b]);
      try {
        assert.deepEqual(await seen(), Array(3).fill('https://files.example/public/b2.webp'), 'the new picture');
        await inEtl("UPDATE accounts SET image_url = '  ' WHERE id = $1", [b]);
        assert.deepEqual(await seen(), [null, null, null], 'a blank picture is none, as the profile says');
      } finally { await inEtl("UPDATE accounts SET image_url = 'https://files.example/public/b.webp' WHERE id = $1", [b]); }
    } finally { await app.close(); }
  });
});

// S-C3c (the owner, 15 Nov 2026: the project card is design B «but add also the avatar of the publisher», and «yes is should» to a
// real photo of the project and «موعد البدء» on it). D1's card on both tabs carries the poster's picture — the very one D2 and the
// profile show, through the same door — the first SITE photo by ordinal, and the start window when it is one of the catalogue's
// own choices and nothing else: a written «أخرى: …» is the customer's words, and a card is everyone's on every tab.
describe('S-C3c: the board card carries the poster\'s picture, the first site photo and «موعد البدء»', () => {
  const get = (app: Server, who: Who | null, path: string) =>
    app.inject({ method: 'GET', url: `/api/v1/${path}`, headers: who === null ? APP : who.headers });
  const A_IMAGE = 'https://files.example/public/a.webp';
  let k = 0;
  /** A published project of `customer`'s, the newest on its tab, with the type, the answers and the photos asked for. */
  const job = async (customer: string, o: { status?: string; type?: string | null; specs?: Record<string, unknown>;
    photos?: [string, number, string][] } = {}): Promise<string> => {
    const id = (await inEtl(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, project_type_key, specs)
      VALUES ($1, $2, 'مشروع للبطاقة', $3::request_status, now() + make_interval(secs => $4), now(), $5, $6::jsonb) RETURNING id`,
      [customer, `${TAG}${process.pid}-c${++k}`, o.status ?? 'open', k, o.type === undefined ? 'bathroom' : o.type,
        JSON.stringify(o.specs ?? {})])).rows[0].id as string;
    for (const [kind, ordinal, url] of o.photos ?? []) {
      await inEtl('INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES ($1, $2, $3, $4)', [id, kind, ordinal, url]);
    }
    return id;
  };
  /** The card D1 serves for `id`, on its tab, to `who`. */
  const cardOf = async (app: Server, who: Who | null, id: string, tab: 'open' | 'closed' = 'open') => {
    const r = await get(app, who, `requests?limit=50${tab === 'closed' ? '&status=closed' : ''}`);
    assert.equal(r.statusCode, 200, r.body);
    const found = (r.json().items as Record<string, unknown>[]).find((i) => i.id === id);
    assert.ok(found, `${id} is not on the ${tab} tab`);
    return found;
  };

  test('the picture is the one the project\'s page and its profile show, on both tabs, to anybody; null for none', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const jobs = { a: await job(a), d: await job(d), aClosed: await job(a, { status: 'closed' }), dClosed: await job(d, { status: 'closed' }) };
      for (const who of [c, null]) {
        for (const [key, tab, image] of [['a', 'open', A_IMAGE], ['d', 'open', null], ['aClosed', 'closed', A_IMAGE], ['dClosed', 'closed', null]] as const) {
          const id = jobs[key];
          const card = await cardOf(app, who, id, tab);
          assert.equal(card.posterImageUrl, image, `${key}: the card's picture`);
          const page = await get(app, who, `requests/${id}`);
          assert.equal(page.statusCode, 200, page.body);
          assert.equal(card.posterImageUrl, page.json().posterImageUrl, `${key}: the card and the project's page`);
          assert.equal(card.posterImageUrl, (await get(app, who, `profiles/by-request/${id}`)).json().imageUrl, `${key}: the card and the profile`);
          assert.ok(!JSON.stringify(card).includes(key.startsWith('a') ? a : d), 'an account id is on a card');
        }
      }
      // It follows the account, as the page's does: removed, the card has none.
      await inEtl("UPDATE accounts SET image_url = '  ' WHERE id = $1", [a]);
      try {
        assert.equal((await cardOf(app, c, jobs.a)).posterImageUrl, null, 'a blank picture is none');
      } finally { await inEtl('UPDATE accounts SET image_url = $2 WHERE id = $1', [a, A_IMAGE]); }
    } finally { await app.close(); }
  });

  test('the cover is the first SITE photo by ordinal, the page\'s first; an inspiration picture is never one; null for none', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const S1 = 'https://files.example/public/site-1.webp';
      const jobs = {
        // Inserted out of order, and with an inspiration picture at a lower ordinal than every site photo.
        mixed: await job(a, { photos: [['site', 3, 'https://files.example/public/site-3.webp'], ['inspiration', 1, 'https://files.example/public/idea-1.webp'],
          ['site', 2, 'https://files.example/public/site-2.webp']] }),
        inspirationOnly: await job(a, { photos: [['inspiration', 1, 'https://files.example/public/idea-only.webp']] }),
        none: await job(a),
        closed: await job(a, { status: 'closed', photos: [['site', 2, 'https://files.example/public/later.webp'], ['site', 1, S1]] }),
      };
      for (const who of [c, null]) {
        for (const [key, tab, cover, count] of [['mixed', 'open', 'https://files.example/public/site-2.webp', 2], ['inspirationOnly', 'open', null, 0],
          ['none', 'open', null, 0], ['closed', 'closed', S1, 2]] as const) {
          const card = await cardOf(app, who, jobs[key], tab);
          assert.deepEqual([card.coverPhoto, card.photoCount], [cover, count], `${key}: the cover and the count`);
          const page = (await get(app, who, `requests/${jobs[key]}`)).json();
          assert.equal(card.coverPhoto, page.sitePhotos[0] ?? null, `${key}: the card's cover is the page's first site photo`);
        }
      }
    } finally { await app.close(); }
  });

  test('«موعد البدء» is shown only as one of the catalogue\'s choices; free text, another kind, no type or no answer is null', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const choices = (await owner!.query(
        "SELECT options FROM spec_fields WHERE catalogue = 'project' AND owner_key = 'TIMELINE' AND key = 'startWindow'")).rows[0].options as string[];
      assert.ok(choices.includes('خلال أسبوع') && choices.includes('فوراً'), `CONTROL: the catalogue's choices are ${choices}`);
      const jobs = {
        week: await job(a, { specs: { startWindow: 'خلال أسبوع', durationExpectation: 'شهر' } }),
        written: await job(a, { specs: { startWindow: 'أخرى: بعد رمضان، كلمني' } }),
        nearMiss: await job(a, { specs: { startWindow: 'خلال أسبوع ' } }),
        number: await job(a, { specs: { startWindow: 7 } }),
        list: await job(a, { specs: { startWindow: ['فوراً'] } }),
        untyped: await job(a, { type: null, specs: { startWindow: 'فوراً' } }),
        unanswered: await job(a, { specs: { durationExpectation: 'شهر' } }),
        closed: await job(a, { status: 'closed', specs: { startWindow: 'فوراً' } }),
        closedWritten: await job(a, { status: 'closed', specs: { startWindow: 'أخرى: بعد رمضان، كلمني' } }),
      };
      for (const who of [c, null]) {
        for (const [key, tab, shown] of [['week', 'open', 'خلال أسبوع'], ['written', 'open', null], ['nearMiss', 'open', null], ['number', 'open', null],
          ['list', 'open', null], ['untyped', 'open', null], ['unanswered', 'open', null], ['closed', 'closed', 'فوراً'],
          ['closedWritten', 'closed', null]] as const) {
          const card = await cardOf(app, who, jobs[key], tab);
          assert.equal(card.startWindow, shown, `${key}: the card's start window`);
          assert.ok(!JSON.stringify(card).includes('رمضان'), `${key}: the customer's own words are on a card`);
          if (shown !== null) {
            assert.equal((await get(app, who, `requests/${jobs[key]}`)).json().specs.startWindow, shown, `${key}: the card and the page agree`);
          }
        }
      }
    } finally { await app.close(); }
  });
});

// S-C3b (0432; owner, 12 Nov: «the admin page should have the same avatar»): an item waiting for review is in no public set, so its
// own door names nobody and the queue's avatar would open the profile's one 404. The door `by-account` takes the id the queue row
// already gave a MODERATOR (app_is_moderator(): a live elevation on this session, the switch being closed here) and opens that
// person's profile, card, ratings and lists, for a moderator alone: a guest is refused (401, as on by-thread), and anybody else —
// signed in, a listed moderator whose elevation lapsed — gets the same 404 as any miss. And each of the four queues carries the
// owner's picture beside the name it already did.
describe('S-C3b: a moderator opens the person behind a queue row; the queues carry the owner\'s picture', () => {
  const get = (app: Server, who: Who | null, path: string) =>
    app.inject({ method: 'GET', url: `/api/v1/${path}`, headers: who === null ? APP : who.headers });
  const A_IMAGE = 'https://files.example/public/a.webp';
  /** Makes `who` an elevated moderator on the session they signed in with; returns the undo. */
  const elevate = async (who: Who): Promise<() => Promise<unknown>> => {
    await inEtl('INSERT INTO moderators (account_id) VALUES ($1)', [who.id]);
    await inEtl(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
      SELECT $1, s.id, now() + interval '1 hour' FROM sessions s WHERE s.account_id = $1 AND s.revoked_at IS NULL`, [who.id]);
    return async () => {
      await inEtl('DELETE FROM moderator_elevations WHERE account_id = $1', [who.id]);
      await inEtl('DELETE FROM moderators WHERE account_id = $1', [who.id]);
    };
  };

  test('by-account: the moderator opens the person behind an ad waiting for review — the header, ratings and lists; nobody else does', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const undo = await elevate(c);
    try {
      const T = (h: number) => new Date(Date.parse('2026-11-10T12:00:00Z') - h * 3_600_000).toISOString();
      const waiting = await ad(a, T(1), false);
      const good = await listing(a, T(2));
      // CONTROL: the ad's own door names nobody, which is why the door exists.
      assert.equal((await get(app, c, `profiles/by-property/${waiting}`)).statusCode, 404, 'CONTROL: a waiting ad opens no profile');
      const row = (await get(app, c, 'admin/properties')).json().items.find((i: { id: string }) => i.id === waiting);
      assert.ok(row, 'the waiting ad is on the moderator\'s queue');
      assert.deepEqual([row.ownerId, row.ownerName, row.ownerImageUrl], [a, 'أحمد', A_IMAGE], 'the queue row: the owner and their picture');

      const door = `profiles/by-account/${row.ownerId}`;
      const header = await get(app, c, door);
      assert.equal(header.statusCode, 200, header.body);
      assert.deepEqual(header.json(), (await get(app, c, `profiles/by-listing/${good}`)).json(), 'the same person as through their listing');
      assert.deepEqual([header.json().name, header.json().imageUrl], ['أحمد', A_IMAGE]);
      assert.equal(header.headers['cache-control'], 'private, no-cache');
      assert.deepEqual((await get(app, c, `${door}/listings`)).json().items.map((i: { id: string }) => i.id), [good], 'their live listing');
      assert.deepEqual((await get(app, c, `${door}/properties`)).json(), { items: [], nextCursor: null }, 'the waiting ad is not live');
      assert.equal((await get(app, c, `${door}/ratings`)).statusCode, 200);
      for (const path of ['', '/ratings', '/properties', '/listings', '/projects']) {
        const r = await get(app, c, `${door}${path}`);
        for (const id of [s.id, c.id, a, b, d]) assert.ok(!r.body.includes(id), `${path || 'header'}: an account id is in the body`);
      }

      const MISS = { error: { code: 'not_found' } };
      for (const path of ['', '/ratings', '/properties', '/listings', '/projects']) {
        const stranger = await get(app, s, `${door}${path}`);
        assert.deepEqual([stranger.statusCode, stranger.json()], [404, MISS], `${path || 'header'}: a signed-in non-moderator gets the one miss`);
        const guest = await get(app, null, `${door}${path}`);
        assert.equal(guest.statusCode, 401, `${path || 'header'}: a guest is refused`);
      }
      // The moderator's own misses are the same miss: no such account, a malformed key, a deleted person.
      for (const key of ['00000000-0000-4000-8000-000000000000', 'not-an-id']) {
        assert.deepEqual([(await get(app, c, `profiles/by-account/${key}`)).statusCode], [404], key);
      }
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [b]);
      assert.equal((await get(app, c, `profiles/by-account/${b}`)).statusCode, 404, 'a deleted person is nobody\'s profile');
      assert.equal((await get(app, c, `profiles/by-account/${d}`)).statusCode, 200, 'CONTROL: a live person without a picture opens');
      // A listed moderator whose elevation has lapsed is nobody's moderator here, as on every admin read.
      await inEtl('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1', [c.id]);
      assert.equal((await get(app, c, door)).statusCode, 404, 'a lapsed elevation opens nothing');
      assert.equal((await get(app, c, 'admin/properties')).statusCode, 403, 'CONTROL: and the queue itself refuses them');
    } finally { await undo(); await app.close(); }
  });

  test('each of the four queues carries its owner\'s picture by value, null for none', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const undo = await elevate(c);
    try {
      const at = '2026-11-10T07:00:00Z';
      const things = [
        { route: 'admin/properties', id: await ad(a, at, false), none: await ad(d, at, false), who: 'ownerId', image: 'ownerImageUrl' },
        { route: 'admin/listings?status=all', id: await listing(a, at), none: await listing(d, at), who: 'sellerId', image: 'sellerImageUrl' },
        { route: 'admin/requests?status=all', id: await project(a, at), none: await project(d, at), who: 'customerId', image: 'customerImageUrl' },
      ];
      const sponsored = async (publisher: string) => (await inEtl(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind)
        VALUES ($1, $2, 'إعلان ممول للاختبار', 'تفاصيل', 'offering') RETURNING id`, [publisher, `${TAG}${process.pid}-${++n}`])).rows[0].id as string;
      things.push({ route: 'admin/ads', id: await sponsored(a), none: await sponsored(d), who: 'publisherId', image: 'publisherImageUrl' });
      for (const q of things) {
        const r = await get(app, c, q.route);
        assert.equal(r.statusCode, 200, `${q.route}: ${r.body}`);
        const rows = r.json().items as Record<string, unknown>[];
        const mine = rows.find((i) => i.id === q.id), theirs = rows.find((i) => i.id === q.none);
        assert.ok(mine && theirs, `${q.route}: both rows are on the queue`);
        assert.deepEqual([mine[q.who], mine[q.image]], [a, A_IMAGE], `${q.route}: the picture of the row's owner`);
        assert.deepEqual([theirs[q.who], theirs[q.image]], [d, null], `${q.route}: none is null`);
      }
    } finally { await undo(); await app.close(); }
  });
});
