// منصة مقاولون — REPORT-BY-CONTENT over HTTP, against the database: O1b (POST /reports/by-content) and M2b
// (POST /me/blocked/by-content), the owner's decisions of 3 and 5 Nov 2026.
//
// A property's, a listing's, a sponsored advert's and a request's page name no account, so a reader reports or blocks
// by the content's id and the server finds whom it names (core's content-owner.ts). This file proves, for every kind:
// the owner found from the live relation and from nothing else (a pending advert, an id of another kind, an id of
// nothing — each the same 404); the report filed on that owner with the server's summary, answering its id alone; the
// block made on that owner like any block (M1 lists them by name, M3 lifts it by the id the 200 carried); one's own
// content refused; the body naming exactly one; and the two meters — O1's share of the address for a report, taken
// first, and BLOCK_BY_CONTENT's per account for a block, every answer counted and a refused one too.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { CONTENT_KINDS } from '../../core/src/content-owner.ts';
import { BLOCK_BY_CONTENT } from '../../core/src/social.ts';
import { REPORT_FILINGS } from '../../core/src/reports.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Built at runtime in the invented +96650000 range, so no phone-shaped digits sit in this file.
const PH = (n: number) => `+96650000${7340 + n}`;
const V = PH(1), O = PH(2), X = PH(3);
const PHONES = [V, O, X];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let v: Who, o: Who, x: Who;
/** O's live property, listing, sponsored advert and open request; O's pending and O's closed property; V's own live property. */
const AD: Record<string, string> = {};
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00997';
const TITLE = { property: 'شقة للبيع في الياسمين', listing: 'بلاط بورسلين', ad: 'خصم على العزل', request: 'ترميم واجهة فيلا من دورين' };

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    const mine = '(SELECT id FROM accounts WHERE phone = ANY($1))';
    await owner!.query(`DELETE FROM reports WHERE reported_id IN ${mine} OR reporter_id IN ${mine}`, [PHONES]);
    await owner!.query(`DELETE FROM blocks WHERE blocker_id IN ${mine} OR blocked_id IN ${mine}`, [PHONES]);
    await owner!.query(`DELETE FROM properties WHERE owner_id IN ${mine}`, [PHONES]);
    await owner!.query(`DELETE FROM listings WHERE owner_id IN ${mine}`, [PHONES]);
    await owner!.query(`DELETE FROM sponsored_ads WHERE publisher_id IN ${mine}`, [PHONES]);
    await owner!.query(`DELETE FROM requests WHERE customer_id IN ${mine}`, [PHONES]);
    await owner!.query(`DELETE FROM accounts WHERE phone = ANY($1)`, [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const WEB = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Server = ReturnType<typeof serve>;
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const report = (app: Server, headers: Record<string, string>, body: object) =>
  app.inject({ method: 'POST', url: '/api/v1/reports/by-content', headers, payload: body });
const blockBy = (app: Server, who: Who | null, body: object) =>
  app.inject({ method: 'POST', url: '/api/v1/me/blocked/by-content', headers: who ? who.headers : WEB, payload: body });
const reportMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope = 'report_file' AND key = '127.0.0.1'");
const blockMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope = 'block_by_content' AND key = ANY($1)", [[v.id, o.id, x.id]]);
/** Every block this file's accounts set, lifted as the loader lifts them: `blocks` refuses anyone but the blocker. */
async function unblockAll(): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM blocks WHERE blocker_id = ANY($1)', [[v.id, o.id, x.id]]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

/** A property made live as the board reads it: the photo floor, a licence, approved. */
async function property(by: Who, key: string, title: string, live: boolean): Promise<string> {
  await owner!.query('BEGIN');
  try {
    const id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                               ad_license_number, ad_license_expiry, contact_phone, expires_at)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb,
               '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400), NULL, now() + interval '60 days') RETURNING id`,
      [by.id, `by-content-${process.pid}-${key}`, title])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query('COMMIT');
    if (live) await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [id]);
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, c) => { sent.set(p, c); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    const first = serve();
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      v = await signIn(V, 'زائر'); o = await signIn(O, 'معلن الإعلانات'); x = await signIn(X, 'زائر آخر');
    } finally { await first.close(); }
    AD.property = await property(o, 'p', TITLE.property, true);
    AD.pending = await property(o, 'pending', 'شقة تنتظر المراجعة', false);
    // Approved, so row security alone would show it to anyone; closed (sold or let), so the live view — and its detail
    // page — do not.
    AD.sold = await property(o, 'sold', 'شقة بيعت', true);
    await owner!.query(`UPDATE properties SET deal_status = 'closed' WHERE id = $1`, [AD.sold]);
    AD.mine = await property(v, 'mine', 'شقة الزائر نفسه', true);
    // A listing and its photo in one transaction (a listing with none is refused at commit), then approved.
    await owner!.query('BEGIN');
    try {
      AD.listing = (await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
         VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 1) RETURNING id`, [o.id, `by-content-${process.pid}-l`, TITLE.listing])).rows[0].id as string;
      await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [AD.listing]);
      await owner!.query('COMMIT');
    } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    await owner!.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '90 days' WHERE id = $1`, [AD.listing]);
    // A sponsored advert, live as the strip reads it, written as the loader writes one (an author's is sent for review).
    await owner!.query('BEGIN');
    try {
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      AD.ad = (await owner!.query(
        `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority,
                                    status, reviewed_at, is_active, owner_visible, expires_at)
         VALUES ($1, $2, $3, 'تفاصيل', 'offering', 3, '1000 ريال', 100, 'approved', now(), true, true, now() + interval '30 days') RETURNING id`,
        [o.id, `by-content-${process.pid}-ad`, TITLE.ad])).rows[0].id as string;
      await owner!.query('COMMIT');
    } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    AD.request = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
      VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [o.id, `by-content-${process.pid}-r`, TITLE.request])).rows[0].id as string;
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

/** Each kind's body field, the content, the report kind it files as, and the summary a moderator reads — written out
 *  here, not read from BY_CONTENT, so the expectation is not the code's own. */
const KINDS = () => [
  { field: 'propertyId', id: AD.property, kind: 'property', summary: TITLE.property },
  { field: 'listingId', id: AD.listing, kind: 'good', summary: TITLE.listing },
  { field: 'sponsoredAdId', id: AD.ad, kind: 'sponsoredAd', summary: TITLE.ad },
  { field: 'requestId', id: AD.request, kind: 'askedService', summary: TITLE.request },
];

describe('a report filed by content (O1b)', () => {
  test('every kind of content is here, and nothing else', () => {
    assert.deepEqual([...CONTENT_KINDS].sort(), ['listing', 'property', 'request', 'sponsoredAd']);
  });

  test('each kind files on its owner, with the server\'s summary and no key, and answers the id alone; a guest files as nobody', async (t) => {
    if (needDb(t)) return; await reportMeter(); const app = serve();
    try {
      for (const k of KINDS()) {
        const res = await report(app, v.headers, { [k.field]: k.id, reason: 'scam', details: 'يطلب تحويلاً قبل المعاينة' });
        assert.equal(res.statusCode, 200, `${k.field}: ${res.body}`);
        assert.deepEqual(Object.keys(res.json()), ['id'], 'the answer names nobody');
        const { rows: [r] } = await owner!.query(
          'SELECT reporter_id, reported_id, kind::text, reason::text, details, content_id, content_key, content_summary, status::text FROM reports WHERE id = $1', [res.json().id]);
        assert.deepEqual(r, { reporter_id: v.id, reported_id: o.id, kind: k.kind, reason: 'scam', details: 'يطلب تحويلاً قبل المعاينة',
          content_id: k.id, content_key: null, content_summary: k.summary, status: 'pending' }, k.field);
      }
      const guest = await report(app, WEB, { propertyId: AD.property, reason: 'spam' });
      assert.equal(guest.statusCode, 200, guest.body);
      assert.deepEqual((await owner!.query('SELECT reporter_id, reported_id, details FROM reports WHERE id = $1', [guest.json().id])).rows[0],
        { reporter_id: null, reported_id: o.id, details: '' });
    } finally { await reportMeter(); await app.close(); }
  });

  test('content the caller could not open is a 404, the same for a pending or a closed advert, another kind\'s id and nothing; one\'s own is 409', async (t) => {
    if (needDb(t)) return; await reportMeter(); const app = serve();
    try {
      const before = Number((await owner!.query('SELECT count(*) FROM reports WHERE reported_id = $1', [o.id])).rows[0].count);
      const answers = [];
      for (const body of [{ propertyId: AD.pending }, { propertyId: AD.sold }, { listingId: AD.property }, { requestId: AD.listing }, { sponsoredAdId: NOWHERE }]) {
        const res = await report(app, v.headers, { ...body, reason: 'spam' });
        assert.deepEqual(refusal(res), { status: 404, code: 'not_found' }, JSON.stringify(body));
        answers.push(res.body);
      }
      assert.equal(new Set(answers).size, 1, 'a hidden advert answers as no advert, byte for byte');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM reports WHERE reported_id = $1', [o.id])).rows[0].count), before, 'nothing filed');
      assert.deepEqual(refusal(await report(app, v.headers, { propertyId: AD.mine, reason: 'spam' })), { status: 409, code: 'conflict', reason: 'self' });
    } finally { await reportMeter(); await app.close(); }
  });

  test('the body names exactly one content and nothing of whom it names; a NUL in the words is a 400 at the door (B-NUL), nothing metered', async (t) => {
    if (needDb(t)) return; await reportMeter(); const app = serve();
    try {
      for (const body of [
        { reason: 'spam' },
        { propertyId: AD.property, listingId: AD.listing, reason: 'spam' },
        { propertyId: AD.property, requestId: AD.request, reason: 'spam' },
        { propertyId: AD.property, reportedUserId: o.id, reason: 'spam' },
        { propertyId: AD.property, contentSummary: 'ملخص من العميل', reason: 'spam' },
        { propertyId: AD.property, contentKey: 'key', reason: 'spam' },
        { propertyId: AD.property, kind: 'profile', reason: 'spam' },
        { propertyId: AD.property },
        { propertyId: AD.property, reason: 'tiktok' },
        { propertyId: 'not-an-id', reason: 'spam' },
        { propertyId: AD.property, reason: 'spam', details: 'a\u0000b' },
        { propertyId: AD.property, reason: 'spam', details: 'x'.repeat(501) },
      ]) assert.equal((await report(app, v.headers, body)).statusCode, 400, JSON.stringify(body).slice(0, 120));
      assert.equal((await owner!.query("SELECT 1 FROM rate_limits WHERE scope = 'report_file' AND key = '127.0.0.1'")).rows.length, 0, 'a 400 took a share');
    } finally { await reportMeter(); await app.close(); }
  });

  test('E6: «سبب آخر» with fewer than ten characters of words is a 400 naming `details`, before the content is looked up or the share taken; ten pass', async (t) => {
    if (needDb(t)) return; await reportMeter(); const app = serve();
    try {
      const filed = async () => Number((await owner!.query('SELECT count(*) FROM reports WHERE content_id = $1', [AD.property])).rows[0].count);
      const before = await filed();
      for (const details of [undefined, '', '   ', 'لا يوجد']) {
        const res = await report(app, v.headers, details === undefined ? { propertyId: AD.property, reason: 'other' } : { propertyId: AD.property, reason: 'other', details });
        assert.deepEqual(refusal(res), { status: 400, code: 'validation_failed', issues: ['details'] }, JSON.stringify(details));
      }
      // Asked first: a refused «سبب آخر» on content that is not there is the same 400, never the 404 that would say what exists.
      assert.deepEqual(refusal(await report(app, v.headers, { propertyId: NOWHERE, reason: 'other' })), { status: 400, code: 'validation_failed', issues: ['details'] });
      assert.equal(await filed(), before, 'a refused «سبب آخر» was filed');
      assert.equal((await owner!.query("SELECT count(*)::int AS n FROM rate_limits WHERE scope = 'report_file' AND key = '127.0.0.1'")).rows[0].n, 0, 'a refused «سبب آخر» took the share');
      const ok = await report(app, v.headers, { propertyId: AD.property, reason: 'other', details: 'الصور لا تخص هذا العقار' });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal(await filed(), before + 1);
    } finally { await reportMeter(); await app.close(); }
  });

  test('the address\'s share is O1\'s own: taken first, a 404 spends it, and O1 and O1b draw on one share', async (t) => {
    if (needDb(t)) return; await reportMeter(); const app = serve();
    try {
      assert.deepEqual(REPORT_FILINGS, { perHour: 10, perDay: 30 });
      const o1 = await app.inject({ method: 'POST', url: '/api/v1/reports', headers: v.headers, payload: { reportedUserId: o.id, kind: 'profile', reason: 'spam' } });
      assert.equal(o1.statusCode, 200, o1.body);
      for (let i = 0; i < 5; i++) assert.equal((await report(app, v.headers, { propertyId: AD.property, reason: 'spam' })).statusCode, 200);
      for (let i = 0; i < 4; i++) assert.equal((await report(app, v.headers, { propertyId: NOWHERE, reason: 'spam' })).statusCode, 404);
      const over = await report(app, x.headers, { listingId: AD.listing, reason: 'spam' });
      assert.deepEqual(refusal(over), { status: 429, code: 'rate_limited' }); assert.equal(over.headers['retry-after'], '3600');
    } finally { await reportMeter(); await app.close(); }
  });
});

describe('a block made by content (M2b)', () => {
  test('each kind blocks its owner like any block: the 200 names the account, M1 lists it with the title it was made from and no name, M3 lifts it', async (t) => {
    if (needDb(t)) return; await blockMeter(); await unblockAll(); const app = serve();
    const listed = async (who: Who) => (await app.inject({ method: 'GET', url: '/api/v1/me/blocked', headers: who.headers })).json().items as
      { id: string; name: string; via: { kind: string; title: string } | null }[];
    try {
      const VIA: Record<string, string> = { propertyId: 'property', listingId: 'listing', sponsoredAdId: 'sponsoredAd', requestId: 'request' };
      for (const k of KINDS()) {
        const res = await blockBy(app, v, { [k.field]: k.id });
        assert.equal(res.statusCode, 200, `${k.field}: ${res.body}`);
        assert.deepEqual(res.json(), { id: o.id }, k.field);
        // V has no tie to O, so M1 may not say O's name (accounts_read); it says what the block was made from (0354).
        assert.deepEqual((await listed(v)).map((b) => [b.id, b.name, b.via]), [[o.id, '', { kind: VIA[k.field], title: k.summary }]], k.field);
        const lift = await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${o.id}`, headers: v.headers });
        assert.equal(lift.statusCode, 204, lift.body);
        assert.deepEqual(await listed(v), [], `${k.field}: lifted by the id the 200 named`);
      }
      // Twice is once, and the first title stays: a later block of the same owner from another advert rewrites nothing.
      assert.equal((await blockBy(app, v, { listingId: AD.listing })).statusCode, 200);
      assert.equal((await blockBy(app, v, { propertyId: AD.property })).statusCode, 200);
      assert.deepEqual((await listed(v)).map((b) => b.via), [{ kind: 'listing', title: TITLE.listing }]);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM blocks WHERE blocker_id = $1', [v.id])).rows[0].count), 1);
      // A block by account (M2) remembers nothing; and one by content does not rename a block that already stands.
      assert.equal((await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${o.id}`, headers: x.headers })).statusCode, 204);
      assert.equal((await blockBy(app, x, { propertyId: AD.property })).statusCode, 200);
      assert.deepEqual((await listed(x)).map((b) => [b.id, b.via]), [[o.id, null]]);
    } finally { await unblockAll(); await blockMeter(); await app.close(); }
  });

  test('the title a block remembers is the server\'s, cut to 200 as 0354 holds it, and only the blocker reads it', async (t) => {
    if (needDb(t)) return; await blockMeter(); await unblockAll(); const app = serve();
    try {
      const long = 'ترميم '.repeat(60).trim();
      const id = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
        VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [o.id, `by-content-${process.pid}-long`, long])).rows[0].id as string;
      assert.equal((await blockBy(app, v, { requestId: id })).statusCode, 200);
      const { rows: [b] } = await owner!.query('SELECT via_kind, via_title FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [v.id, o.id]);
      assert.equal(b.via_kind, 'request');
      assert.equal(Array.from(b.via_title as string).length, 200);
      assert.ok(long.startsWith(b.via_title as string), 'the start of the request, as the core cuts it');
      // Row security: the blocked person, and anybody else, reads no row of it (blocks_own).
      for (const who of [o, x]) {
        const items = (await app.inject({ method: 'GET', url: '/api/v1/me/blocked', headers: who.headers })).json().items as unknown[];
        assert.deepEqual(items, [], 'another account lists the block');
      }
    } finally { await unblockAll(); await blockMeter(); await app.close(); }
  });

  test('content the caller could not open is a 404, the same for each; one\'s own is 409; a guest is refused; the body names exactly one', async (t) => {
    if (needDb(t)) return; await blockMeter(); await unblockAll(); const app = serve();
    try {
      const answers = [];
      for (const body of [{ propertyId: AD.pending }, { propertyId: AD.sold }, { sponsoredAdId: AD.property }, { listingId: NOWHERE }]) {
        const res = await blockBy(app, v, body);
        assert.deepEqual(refusal(res), { status: 404, code: 'not_found' }, JSON.stringify(body));
        answers.push(res.body);
      }
      assert.equal(new Set(answers).size, 1, 'a hidden advert answers as no advert, byte for byte');
      assert.deepEqual(refusal(await blockBy(app, v, { propertyId: AD.mine })), { status: 409, code: 'conflict', reason: 'self' });
      assert.equal((await blockBy(app, null, { propertyId: AD.property })).statusCode, 401, 'a guest blocked');
      for (const body of [{}, { propertyId: AD.property, listingId: AD.listing }, { propertyId: AD.property, userId: o.id }, { requestId: 'nope' }]) {
        assert.equal((await blockBy(app, v, body)).statusCode, 400, JSON.stringify(body));
      }
      assert.equal(Number((await owner!.query('SELECT count(*) FROM blocks WHERE blocker_id = $1', [v.id])).rows[0].count), 0, 'nothing blocked');
    } finally { await unblockAll(); await blockMeter(); await app.close(); }
  });

  test('the meter: twenty an hour and sixty a day per account, every answer counted — 200, 404 and 409 alike — and M2 by account not at all', async (t) => {
    if (needDb(t)) return; await blockMeter(); await unblockAll(); const app = serve();
    try {
      assert.deepEqual(BLOCK_BY_CONTENT, { perHour: 20, perDay: 60 });
      assert.equal((await blockBy(app, v, { propertyId: AD.property })).statusCode, 200);
      assert.equal((await blockBy(app, v, { propertyId: NOWHERE })).statusCode, 404);
      assert.equal((await blockBy(app, v, { propertyId: AD.mine })).statusCode, 409);
      assert.equal((await blockBy(app, v, {})).statusCode, 400);
      const { rows: [m] } = await owner!.query("SELECT window_count, day_count FROM rate_limits WHERE scope = 'block_by_content' AND key = $1", [v.id]);
      assert.deepEqual([m?.window_count, m?.day_count], [3, 3], 'the 400 is the schema\'s and took nothing');
      for (let i = 0; i < 17; i++) assert.equal((await blockBy(app, v, { requestId: AD.request })).statusCode, 200);
      const over = await blockBy(app, v, { listingId: AD.listing });
      assert.deepEqual(refusal(over), { status: 429, code: 'rate_limited' }); assert.equal(over.headers['retry-after'], '3600');
      // The caller's own meter: another caller blocks, and the same caller still blocks by account (M2).
      assert.equal((await blockBy(app, x, { listingId: AD.listing })).statusCode, 200);
      assert.equal((await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${x.id}`, headers: v.headers })).statusCode, 204);
      // The day: the hour long past with twenty in it, fifty-nine today — one more, then the day is spent.
      await blockMeter();
      await owner!.query(`INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count, updated_at)
        VALUES ('block_by_content', $1, now() - interval '2 hours', 20, (now() AT TIME ZONE 'Asia/Riyadh')::date, 59, now())`, [v.id]);
      assert.equal((await blockBy(app, v, { propertyId: AD.property })).statusCode, 200);
      assert.deepEqual(refusal(await blockBy(app, v, { propertyId: AD.property })), { status: 429, code: 'rate_limited' });
    } finally { await unblockAll(); await blockMeter(); await app.close(); }
  });
});
