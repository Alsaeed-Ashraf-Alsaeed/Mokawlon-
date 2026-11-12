// منصة مقاولون — J2 BY ADVERT over HTTP, against the database (J-2a; the owner's decision of 27 Oct 2026).
//
// «مراسلة المعلن» on a property or a listing opens a thread with its advertiser, whose account no card or detail page
// carries: the client sends the advert's id and the server finds the owner, from the live view. This file proves the
// body's one-of-three, the owner found from a live advert and from nothing else, the advert's title as the summary, the
// caller's own advert, the blocked pair, the 200 that carries no owner, and the meter — every answered call counted, a
// refused one too, none a caller can make fail after the take (J-2a's review, F1), and opening by account not counted.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { CHAT_BY_ADVERT } from '../../core/src/chat.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const V = '+966552180166', O = '+966552180167', X = '+966552180168', W = '+966552180169';
const PHONES = [V, O, X, W];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let v: Who, o: Who, x: Who, w: Who;
/** This file's adverts: O's live property and listing, O's pending property, O's sold listing, V's own live property,
 *  and X's live property (X blocks V). */
const AD: Record<string, string> = {};
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00998';

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM listings WHERE owner_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const freshMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope = 'chat_by_advert' AND key = ANY($1)", [[v.id, o.id, x.id, w.id]]);
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });

/** A property written as the owner and made live as the board reads it: the photo floor, a licence, approved. */
async function property(by: Who, key: string, title: string, live: boolean): Promise<string> {
  await owner!.query('BEGIN');
  try {
    const id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                               ad_license_number, ad_license_expiry, contact_phone, expires_at)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb,
               '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400), NULL, now() + interval '60 days') RETURNING id`,
      [by.id, `chat-by-advert-${process.pid}-${key}`, title])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query('COMMIT');
    if (live) await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [id]);
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
/** A listing, approved; `sold` takes it off the live view the way its owner's «تم البيع» does. */
async function listing(by: Who, key: string, title: string, sold: boolean): Promise<string> {
  // The listing and its photo in one transaction: a listing with none is refused at commit.
  await owner!.query('BEGIN');
  let id: string;
  try {
    id = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 1) RETURNING id`, [by.id, `chat-by-advert-${process.pid}-${key}`, title])).rows[0].id as string;
    await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  await owner!.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '90 days' WHERE id = $1`, [id]);
  if (sold) await owner!.query(`UPDATE listings SET deal_status = 'sold' WHERE id = $1`, [id]);
  return id;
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
      v = await signIn(V, 'زائر'); o = await signIn(O, 'معلن'); x = await signIn(X, 'معلن يحجب'); w = await signIn(W, 'زائر آخر');
      AD.property = await property(o, 'p', 'شقة للبيع في الملقا', true);
      AD.pending = await property(o, 'pending', 'شقة تنتظر المراجعة', false);
      AD.listing = await listing(o, 'l', 'أسمنت مقاوم', false);
      AD.sold = await listing(o, 'sold', 'حديد بيع', true);
      AD.mine = await property(v, 'mine', 'شقة الزائر نفسه', true);
      AD.blocker = await property(x, 'x', 'شقة من حجب الزائر', true);
      // X blocks V, through M2 as X — `blocks` refuses a block written by anyone else.
      const b = await first.inject({ method: 'PUT', url: `/api/v1/me/blocked/${v.id}`, headers: x.headers });
      assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const open = (app: Server, who: Who, body: object) => app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: body });
const read = (app: Server, who: Who, id: string) => app.inject({ method: 'GET', url: `/api/v1/chats/${id}`, headers: who.headers });

describe('a thread opened BY ADVERT (J2, J-2a)', () => {
  test('a live property and a live listing reach their owner: a thread of its own for each advert (0436), the advert\'s title as its summary, the owner named as J3 names them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      const p = await open(app, v, { propertyId: AD.property });
      assert.equal(p.statusCode, 200, p.body);
      // The answer is the thread and who it is with — the advertiser's id, which J3 names to the same caller (owner,
      // 27 Oct 2026: known to the people who message them) — and nothing else: no phone, no name.
      assert.deepEqual(Object.keys(p.json()).sort(), ['created', 'id', 'otherId']); assert.equal(p.json().created, true);
      const id = p.json().id as string;
      const mine = (await read(app, v, id)).json();
      assert.deepEqual([mine.thread.otherId, mine.thread.otherName, mine.thread.projectSummary], [o.id, 'معلن', 'شقة للبيع في الملقا']);
      assert.equal(p.json().otherId, mine.thread.otherId, 'J2 names someone J3 does not');
      // The advertiser reads the visitor, as from any thread.
      assert.equal((await read(app, o, id)).json().thread.otherId, v.id);
      // J3 says what the thread is about (0436): this property.
      assert.deepEqual([mine.thread.advertKind, mine.thread.advertId], ['property', AD.property]);
      // Again from the same property: its thread, found. From O's LISTING: another thread, the listing's own (0436; the owner,
      // 12 Nov 2026: «with every listing chat you have to open a new chat»), found the same way after.
      assert.deepEqual((await open(app, v, { propertyId: AD.property })).json(), { id, created: false, otherId: o.id });
      const l = (await open(app, v, { listingId: AD.listing })).json();
      assert.notEqual(l.id, id, 'a second advert of the same owner landed in the first one\'s thread');
      assert.deepEqual([l.created, l.otherId], [true, o.id]);
      const listing = (await read(app, v, l.id)).json().thread;
      assert.deepEqual([listing.advertKind, listing.advertId, listing.projectSummary], ['listing', AD.listing, 'أسمنت مقاوم']);
      assert.deepEqual((await open(app, v, { listingId: AD.listing })).json(), { id: l.id, created: false, otherId: o.id });
      // By account: the pair's GENERAL thread, a third, about nothing; and the property's is still its own.
      const g = (await open(app, v, { otherUserId: o.id })).json();
      assert.ok(g.id !== id && g.id !== l.id, 'the general thread is one of the adverts\'');
      assert.deepEqual([(await read(app, v, g.id)).json().thread.advertKind, (await read(app, v, g.id)).json().thread.advertId], [null, null]);
      assert.deepEqual((await open(app, v, { propertyId: AD.property })).json(), { id, created: false, otherId: o.id });
    } finally { await app.close(); }
  });

  test('a summary the caller sends is kept; a blank one gives way to the advert\'s title; a listing\'s title is its own', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      // A fresh pair each time, both with O and both by O's listing: X sends a summary, W a blank one.
      const l = await open(app, x, { listingId: AD.listing, projectSummary: 'كم سعر الكيس؟' });
      assert.equal(l.statusCode, 200, l.body); assert.equal(l.json().created, true);
      assert.equal((await read(app, x, l.json().id)).json().thread.projectSummary, 'كم سعر الكيس؟');
      const blank = await open(app, w, { listingId: AD.listing, projectSummary: '   ' });
      assert.equal(blank.statusCode, 200, blank.body); assert.equal(blank.json().created, true);
      assert.equal((await read(app, w, blank.json().id)).json().thread.projectSummary, 'أسمنت مقاوم');
    } finally { await app.close(); }
  });

  test('an advert off the live view is 404 — pending, sold, or no such advert — and the caller\'s own is 409 self', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      assert.deepEqual(refusal(await open(app, x, { propertyId: AD.pending })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await open(app, x, { listingId: AD.sold })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await open(app, x, { propertyId: NOWHERE })), { status: 404, code: 'not_found' });
      // A listing's id as a property's is no advert either: each id is looked up in its own view.
      assert.deepEqual(refusal(await open(app, x, { propertyId: AD.listing })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await open(app, v, { propertyId: AD.mine })), { status: 409, code: 'conflict', reason: 'self' });
      // The owner suspended takes their adverts off the live view, so the same advert is now 404.
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role', 'etl', true)");
      await owner!.query('UPDATE properties SET owner_visible = false WHERE id = $1', [AD.property]); await owner!.query('COMMIT');
      try {
        assert.deepEqual(refusal(await open(app, x, { propertyId: AD.property })), { status: 404, code: 'not_found' });
      } finally {
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role', 'etl', true)");
        await owner!.query('UPDATE properties SET owner_visible = true WHERE id = $1', [AD.property]); await owner!.query('COMMIT');
      }
    } finally { await app.close(); }
  });

  test('an advertiser who blocked the caller: refused openly, 403, and no thread is made', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      assert.deepEqual(refusal(await open(app, v, { propertyId: AD.blocker })), { status: 403, code: 'blocked' });
      const { rows } = await owner!.query('SELECT 1 FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [v.id, x.id]);
      assert.equal(rows.length, 0, 'a thread was made with an advertiser who blocked the caller');
    } finally { await app.close(); }
  });

  test('the body names exactly one of an account, a property and a listing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const body of [
        {}, { projectSummary: 'x' },
        { propertyId: AD.property, listingId: AD.listing }, { otherUserId: o.id, propertyId: AD.property },
        { otherUserId: o.id, listingId: AD.listing }, { propertyId: 'not-a-uuid' }, { advertId: AD.property },
        // An advert's thread carries no request, so the body refuses one beside it — named or null (J-2a's review, F1).
        { propertyId: AD.property, requestId: NOWHERE }, { listingId: AD.listing, requestId: null },
        // ...and an account beside an advert stays two ids with a requestId too, where the rule inside an advert's branch
        // let the account's branch match alone and the call opened by account (J-2a's review, F4: X2, X3, X4).
        { otherUserId: o.id, propertyId: AD.property, requestId: null },
        { otherUserId: o.id, propertyId: AD.property, listingId: AD.listing, requestId: null },
        { otherUserId: o.id, listingId: AD.listing, requestId: NOWHERE },
        { propertyId: AD.property, listingId: AD.listing, requestId: null },
      ]) {
        assert.equal((await open(app, v, body)).statusCode, 400, JSON.stringify(body));
      }
    } finally { await app.close(); }
  });

  test('a requestId naming no request: by advert refused before the door, by account a 404 on the field — never a 500, and no thread made', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      // W and V have no thread: the pair conversation_open would INSERT, where the foreign key refused the request and the
      // call failed after the take (rev11's R3).
      const pair = () => owner!.query('SELECT 1 FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [w.id, v.id]);
      assert.equal((await pair()).rows.length, 0, 'CONTROL: W and V have no thread yet');
      assert.equal((await open(app, w, { propertyId: AD.mine, requestId: NOWHERE })).statusCode, 400);
      assert.deepEqual(refusal(await open(app, w, { otherUserId: v.id, requestId: NOWHERE })), { status: 404, code: 'not_found', field: 'requestId' });
      assert.equal((await pair()).rows.length, 0, 'a thread was made with a request that is none');
      // Neither reached the meter: the 400 is the schema's, and by account is not metered.
      const { rows } = await owner!.query("SELECT 1 FROM rate_limits WHERE scope = 'chat_by_advert' AND key = $1", [w.id]);
      assert.equal(rows.length, 0);
    } finally { await app.close(); }
  });

  test('a summary holding a NUL, which Postgres text cannot hold: 400 before the door, by advert and by account, nothing metered', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      // W and V have no thread (the test above made none): a NUL bound into conversation_open failed the call after the
      // take, a 500 that cost nothing (rev11's N2).
      for (const body of [{ propertyId: AD.mine, projectSummary: 'a\u0000b' }, { otherUserId: v.id, projectSummary: '\u0000' }]) {
        assert.equal((await open(app, w, body)).statusCode, 400, JSON.stringify(body));
      }
      const { rows } = await owner!.query("SELECT 1 FROM rate_limits WHERE scope = 'chat_by_advert' AND key = $1", [w.id]);
      assert.equal(rows.length, 0);
      // CONTROL: the same summary without the NUL opens W's thread with V by V's advert.
      const ok = await open(app, w, { propertyId: AD.mine, projectSummary: 'ab' });
      assert.equal(ok.statusCode, 200, ok.body); assert.equal(ok.json().created, true);
    } finally { await freshMeter(); await app.close(); }
  });

  test('every answer by advert is counted — 200, 404, 409 and 403 alike', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      assert.equal((await open(app, v, { propertyId: AD.property })).statusCode, 200);
      assert.equal((await open(app, v, { propertyId: NOWHERE })).statusCode, 404);
      assert.equal((await open(app, v, { propertyId: AD.mine })).statusCode, 409);
      assert.equal((await open(app, v, { propertyId: AD.blocker })).statusCode, 403);
      const { rows: [m] } = await owner!.query("SELECT window_count, day_count FROM rate_limits WHERE scope = 'chat_by_advert' AND key = $1", [v.id]);
      assert.deepEqual([m?.window_count, m?.day_count], [4, 4]);
    } finally { await freshMeter(); await app.close(); }
  });

  test('the meter: twenty an hour and sixty a day, every call by advert counted — a refused one too — and opening by account not at all', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(CHAT_BY_ADVERT, { perHour: 20, perDay: 60 });
      await freshMeter();
      // Ten answered, ten refused: twenty spent.
      for (let i = 0; i < 10; i++) assert.equal((await open(app, v, { propertyId: AD.property })).statusCode, 200);
      for (let i = 0; i < 10; i++) assert.equal((await open(app, v, { propertyId: NOWHERE })).statusCode, 404);
      const over = await open(app, v, { listingId: AD.listing });
      assert.deepEqual(refusal(over), { status: 429, code: 'rate_limited' }); assert.equal(over.headers['retry-after'], '3600');
      // The refusal is the caller's own meter: another caller opens, and the same caller still opens by account.
      assert.equal((await open(app, x, { listingId: AD.listing })).statusCode, 200);
      assert.equal((await open(app, v, { otherUserId: o.id })).statusCode, 200);
      // The day: an hour's window long past, twenty in it and fifty-nine today — one more opens, and then the day is
      // spent though the window has rolled.
      await freshMeter();
      await owner!.query(`INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count, updated_at)
        VALUES ('chat_by_advert', $1, now() - interval '2 hours', 20, (now() AT TIME ZONE 'Asia/Riyadh')::date, 59, now())`, [v.id]);
      assert.equal((await open(app, v, { propertyId: AD.property })).statusCode, 200);
      assert.deepEqual(refusal(await open(app, v, { propertyId: AD.property })), { status: 429, code: 'rate_limited' });
    } finally { await freshMeter(); await app.close(); }
  });

  test('a pair blocked AFTER its thread exists: that thread, created false, naming nobody, as by account — and J3 then 404, the thread closed', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      const first = await open(app, v, { propertyId: AD.property });
      assert.equal(first.statusCode, 200, first.body);
      const id = first.json().id as string;
      assert.equal((await read(app, v, id)).statusCode, 200, 'CONTROL: V reads the thread before the block');
      const b = await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${v.id}`, headers: o.headers });
      assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
      try {
        // The advertiser's id is null: J3 answers 404 on this thread, so J2 says no more than it does.
        assert.deepEqual((await open(app, v, { propertyId: AD.property })).json(), { id, created: false, otherId: null });
        assert.equal((await read(app, v, id)).statusCode, 404);
      } finally {
        const u = await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${v.id}`, headers: o.headers });
        assert.ok(u.statusCode < 300, `the block was not lifted: ${u.statusCode} ${u.body}`);
      }
    } finally { await freshMeter(); await app.close(); }
  });

  test('every state that takes an advert off the live view is a 404 — each alone, the advert answering again once it is put back', async (t) => {
    if (needDb(t)) return; const app = serve();
    // Each condition of 0207's two views, one at a time, written as the data load writes (the guards stand aside), and
    // put back. Deletion last: nothing puts a deleted advert back.
    const edit = async (table: string, id: string, set: string) => {
      await owner!.query('BEGIN');
      try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(`UPDATE ${table} SET ${set} WHERE id = $1`, [id]); await owner!.query('COMMIT'); }
      catch (e) { await owner!.query('ROLLBACK'); throw e; }
    };
    const LICENSED = "((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)";
    const states: [string, 'property' | 'listing', string, string][] = [
      ['rejected', 'property', "status = 'rejected'", "status = 'approved'"],
      ['paused', 'property', 'is_active = false', 'is_active = true'],
      ['closed', 'property', "deal_status = 'closed'", "deal_status = 'available'"],
      ['expired', 'property', "expires_at = now() - interval '1 minute'", "expires_at = now() + interval '60 days'"],
      ['its licence lapsing today', 'property', "ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date", `ad_license_expiry = ${LICENSED}`],
      ['its owner hidden', 'property', 'owner_visible = false', 'owner_visible = true'],
      ['deleted', 'property', 'deleted_at = now()', ''],
      ['rejected', 'listing', "status = 'rejected'", "status = 'approved'"],
      ['paused', 'listing', 'is_active = false', 'is_active = true'],
      ['expired', 'listing', "expires_at = now() - interval '1 minute'", "expires_at = now() + interval '90 days'"],
      ['its owner hidden', 'listing', 'owner_visible = false', 'owner_visible = true'],
      ['deleted', 'listing', 'deleted_at = now()', ''],
    ];
    try {
      for (const [state, kind, off, on] of states) {
        const [table, id, body] = kind === 'property' ? ['properties', AD.property, { propertyId: AD.property }] : ['listings', AD.listing, { listingId: AD.listing }];
        await freshMeter();
        // CONTROL: live, W opens (or finds) its thread with O.
        assert.equal((await open(app, w, body)).statusCode, 200, `CONTROL: the ${kind} is not live before «${state}»`);
        await edit(table, id, off);
        try { assert.deepEqual(refusal(await open(app, w, body)), { status: 404, code: 'not_found' }, `a ${kind} ${state}`); }
        finally { if (on) await edit(table, id, on); }
      }
    } finally { await freshMeter(); await app.close(); }
  });
});
