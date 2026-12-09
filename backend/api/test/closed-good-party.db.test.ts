// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A CLOSED GOOD opens for its owner and for the people who took it, and for nobody else; and a taker's «مراسلة» opens THEIR chat
// with the seller, never a new one (goods P1b; the owner, 9 Dec 2026, first-hand: «4-a», a sold, rented or met good still opens for
// its owner and its taker, as a closed property does since 25 Nov: closed-property-party.db.test.ts is this file's twin).
//
// Over the real routes and the real schema, each deal made the way the app makes it (chat by the good, propose, answer). What each
// half holds:
//   THE PAGE   GET /api/v1/listings/:id answers a good closed by its deal («تم البيع»: a sale sold out, a rental taken, a wish met)
//              to its owner and to every TAKER of a confirmed deal on it never reopened (by id and by slug; both part-takers of a
//              good sold in two parts; the renter; the supplier who met a wish), says whom it is read as (`takenByYou`), and answers
//              EVERYBODY ELSE the very 404 a good that never existed answers: a signed-in stranger, one who wrote to it and was not
//              named, a guest, the taker of a good reopened and closed again by hand, a deleted or refused good, a seller who has
//              since been suspended. Each refusal stands beside a control that shows the same request answered when it should be.
//   THE CHAT   POST /api/v1/chats {listingId} on a closed good answers a taker with the thread their deal was agreed in
//              (`created: false`), each part-taker their own, and writes nothing. Anybody else still meets 404, and creates no
//              thread either.
//   THE GATES  read as the database OWNER (no row policy applies), so the explicit taker, owner_visible and «تم البيع» predicates
//              are the ones refusing: `listings_board` alone admits every approved good of a visible seller to anybody.
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { listingById } from '../../core/src/listing-detail.ts';
import { openThreadByAdvert } from '../../core/src/chat.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const O = '+966590023101', T = '+966590023102', S = '+966590023103', X = '+966590023104', U = '+966590023105';
const PHONES = [O, T, S, X, U];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
/** o: sells (or wishes). t: writes to the good and takes it. u: takes the other part. s: writes to it too, is never named. x: never wrote. */
let o: Who, t: Who, s: Who, x: Who, u: Who;
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Server = ReturnType<typeof buildServer>;
const NOTHING = '01890a5d-ac96-774b-bcce-ffffffffff78';
const TITLE = 'أسمنت مقاوم للكبريتات';

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  const mine = 'SELECT id FROM accounts WHERE phone = ANY($1)';
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await inEtl(`DELETE FROM listing_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`, [PHONES]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
}
const fresh = async () => {
  const ids = [o.id, t.id, s.id, x.id, u.id];
  await inEtl('DELETE FROM listing_reviews WHERE subject_id = ANY($1) OR rater_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM account_ratings WHERE account_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM listing_deals WHERE owner_id = ANY($1) OR taker_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM advert_contacts WHERE owner_id = ANY($1) OR other_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM listings WHERE owner_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM blocks WHERE blocker_id = ANY($1) OR blocked_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM conversations WHERE party_low = ANY($1) OR party_high = ANY($1)', [ids]);
  await inEtl('UPDATE accounts SET deleted_at = NULL, suspended_at = NULL, suspended_until = NULL WHERE id = ANY($1)', [ids]);
  await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair', 'chat_by_advert')");
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
};

let n = 0;
type Mode = 'sale' | 'whole' | 'rent' | 'wanted';
/**
 * One live good of `by`, as the board reads it (approved, active, unexpired). A sale of 10 bags at 22 a bag (taken in parts), a
 * sale with no quantity stated (`whole`: taken whole, so the switch may put it back on sale; a counted good a deal emptied comes
 * back only through «تعديل», `restate_quantity`, goods PT1c-d), a daily rental, or a wish to buy 10 bags (no photograph: a «مطلوب»
 * post carries none).
 */
async function good(by: Who, mode: Mode = 'sale', title = TITLE): Promise<{ id: string; slug: string }> {
  const slug = `closed-good-${process.pid}-${++n}`;
  const [offerType, offerGroup] = mode === 'rent' ? ['rent', 'rent'] : mode === 'wanted' ? ['wantedBuy', 'wanted'] : ['sale', 'sale'];
  const counted = mode === 'sale' || mode === 'wanted';
  let id = '';
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    id = (await owner!.query(counted
      ? `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity, unit_key, price, price_unit,
                               status, reviewed_at, is_active, expires_at)
         VALUES ($1, $2, $3, 'cement', $4, $5, 10, 'كيس', 22, 'perUnit', 'approved', now(), true, now() + interval '30 days') RETURNING id`
      : `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, ${mode === 'rent' ? 'price_unit, ' : ''}
                               status, reviewed_at, is_active, expires_at)
         VALUES ($1, $2, $3, 'cement', $4, $5, 22, ${mode === 'rent' ? "'perDay', " : ''}'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [by.id, slug, title, offerType, offerGroup])).rows[0].id as string;
    if (mode !== 'wanted') {
      await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/g1.webp'), ($1, 2, 'https://x/g2.webp')`, [id]);
    }
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  return { id, slug };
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
      o = await signIn(O, 'بائع الأسمنت'); t = await signIn(T, 'المشتري'); s = await signIn(S, 'مهتم آخر');
      x = await signIn(X, 'غريب'); u = await signIn(U, 'مشتري الجزء الآخر');
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
beforeEach(async () => { if (pool) await fresh(); });
function needDb(c: { skip(r: string): void }): boolean { if (pool) return false; c.skip(`no database: ${why}`); return true; }

/** The chat by the good, as the app opens it from the good's page: records the contact, answers the thread. */
async function contact(app: Server, who: Who, g: string): Promise<string> {
  const r = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { listingId: g } });
  assert.ok(r.statusCode === 200 || r.statusCode === 201, `the chat did not open: ${r.statusCode} ${r.body}`);
  return String(r.json().id);
}
/** The owner proposes in `thread` (the whole good, or `quantity` of it), and `taker` says yes. */
async function agreeIn(app: Server, taker: Who, g: string, thread: string, quantity?: number): Promise<string> {
  await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
  const p = await app.inject({ method: 'POST', url: `/api/v1/goods/${g}/deal`, headers: o.headers,
    payload: quantity === undefined ? { threadId: thread } : { threadId: thread, quantity } });
  assert.equal(p.statusCode, 200, `propose: ${p.body}`);
  const deal = String(p.json().deal.id);
  const a = await app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/answer`, headers: taker.headers, payload: { accept: true } });
  assert.equal(a.statusCode, 200, `answer: ${a.body}`);
  return deal;
}
const take = async (app: Server, taker: Who, g: string, quantity?: number): Promise<{ deal: string; thread: string }> => {
  const thread = await contact(app, taker, g);
  return { deal: await agreeIn(app, taker, g, thread, quantity), thread };
};
const availability = (app: Server, g: string, dealStatus: string) =>
  app.inject({ method: 'PATCH', url: `/api/v1/listings/${g}/availability`, headers: o.headers, payload: { dealStatus } });
const read = (app: Server, address: string, who?: Who) =>
  app.inject({ method: 'GET', url: `/api/v1/listings/${address}`, headers: who ? who.headers : APP });
const threads = async (a: Who, b: Who): Promise<number> =>
  Number((await owner!.query('SELECT count(*)::int AS n FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [a.id, b.id])).rows[0].n);
const dealStatus = async (g: string): Promise<string> =>
  String((await owner!.query('SELECT deal_status FROM listings WHERE id = $1', [g])).rows[0].deal_status);

/** What a good that never existed answers, byte for byte: the one answer every refusal below must equal. */
async function missing(app: Server, who?: Who): Promise<{ status: number; body: string }> {
  const r = await read(app, NOTHING, who);
  return { status: r.statusCode, body: r.body };
}

describe('THE PAGE: a closed good opens for its owner and its takers, and for nobody else', () => {
  test('the buyer reads it, by id and by slug, as the taker; the owner reads it, as the owner', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      await inEtl("UPDATE accounts SET image_url = 'https://x/seller.webp' WHERE id = $1", [o.id]);
      // CONTROL: live, it is everybody's, a guest's too, and nobody is the taker of it.
      const live = await read(app, g.id, t);
      assert.equal(live.statusCode, 200);
      assert.equal(live.json().takenByYou, false);
      assert.equal((await read(app, g.id)).json().takenByYou, false, 'CONTROL: a guest reads the live good');
      await take(app, t, g.id);
      assert.equal(await dealStatus(g.id), 'sold', 'CONTROL: the whole good taken, it is «تم البيع»');

      for (const address of [g.id, g.slug]) {
        const asTaker = await read(app, address, t);
        assert.equal(asTaker.statusCode, 200, `the taker, by ${address === g.id ? 'id' : 'slug'}: ${asTaker.body}`);
        const body = asTaker.json();
        assert.equal(body.id, g.id);
        assert.equal(body.dealStatus, 'sold', 'the page says what it is');
        assert.equal(body.takenByYou, true, 'the taker is told the good is theirs to message about');
        assert.equal(body.title, TITLE);
        assert.equal(body.images.length, 2, 'the closed page is the good, photographs and all');
        // Never a contact number, an account id or the seller's login: the page publishes what the live one does.
        const wire = JSON.stringify(body);
        assert.ok(!wire.includes(O.slice(4)) && !wire.includes(T.slice(4)), 'a number reached the closed page');
        assert.ok(!wire.includes(o.id) && !wire.includes(t.id), 'an account id reached the closed page');
        // The seller is named and pictured as the chat names and pictures them: from their own account (the live-only profile door
        // answers nothing for a closed good). No ratings are read there, and none are made up.
        assert.equal(body.sellerName, 'بائع الأسمنت', 'the closed page names its seller');
        assert.equal(body.sellerImageUrl, 'https://x/seller.webp', 'and shows their picture');
        // The answer turns on who asks, so no shared cache may keep it for somebody else.
        assert.match(String(asTaker.headers['cache-control']), /private/);
        assert.match(String(asTaker.headers.vary), /Authorization/i);

        const asOwner = await read(app, address, o);
        assert.equal(asOwner.statusCode, 200, `the owner: ${asOwner.body}`);
        assert.equal(asOwner.json().takenByYou, false, 'the owner took nothing');
        assert.equal(asOwner.json().dealStatus, 'sold');
        assert.equal(asOwner.json().sellerName, 'بائع الأسمنت');
      }
    } finally { await app.close(); }
  });

  test('DENIED: a stranger, a person who only wrote to it, a guest and a bad token meet the very 404 of a good that never existed', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      // S wrote to the good, was ASKED «تم الاتفاق؟», and said no: a deal that was never confirmed makes nobody its taker.
      const sThread = await contact(app, s, g.id);
      await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
      const asked = await app.inject({ method: 'POST', url: `/api/v1/goods/${g.id}/deal`, headers: o.headers, payload: { threadId: sThread } });
      assert.equal(asked.statusCode, 200, asked.body);
      const no = await app.inject({ method: 'POST', url: `/api/v1/deals/${asked.json().deal.id}/answer`, headers: s.headers, payload: { accept: false } });
      assert.equal(no.statusCode, 200, no.body);
      await take(app, t, g.id);
      const never = await missing(app, x);
      assert.equal(never.status, 404, 'CONTROL: a good that never existed is a 404');
      assert.equal((await read(app, g.id, t)).statusCode, 200, 'CONTROL: the same request, as the taker, is answered');

      for (const [who, label] of [[x, 'a stranger'], [s, 'one who wrote to it and declined its deal'], [undefined, 'a guest']] as const) {
        for (const address of [g.id, g.slug]) {
          const r = await read(app, address, who);
          assert.deepEqual({ status: r.statusCode, body: r.body }, await missing(app, who), `${label} (${address === g.id ? 'id' : 'slug'}) learnt that the good exists`);
        }
      }
      // A token that does not verify is the 401 every signed-in read answers, never a quiet guest and never the page.
      const bad = await app.inject({ method: 'GET', url: `/api/v1/listings/${g.id}`, headers: { ...APP, authorization: 'Bearer not-a-token' } });
      assert.equal(bad.statusCode, 401);
    } finally { await app.close(); }
  });

  test('ONE GOOD\'S TAKER IS NOT ANOTHER\'S: the buyer of one closed good meets the 404 on the seller\'s other closed good', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const first = await good(o, 'whole', 'خلاطة أولى'), second = await good(o, 'whole', 'خلاطة ثانية');
      await take(app, t, first.id);
      await take(app, u, second.id);
      assert.deepEqual([(await read(app, first.id, t)).statusCode, (await read(app, second.id, u)).statusCode], [200, 200],
        'CONTROL: each reads the good they took');
      for (const address of [second.id, second.slug]) {
        const r = await read(app, address, t);
        assert.deepEqual({ status: r.statusCode, body: r.body }, await missing(app, t),
          `the buyer of the first read the second (${address === second.id ? 'id' : 'slug'})`);
      }
    } finally { await app.close(); }
  });

  test('THE READ ASKS THE GATE ITSELF: handed a closed good\'s id by a caller that was never resolved, it answers nothing to a stranger', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      await contact(app, s, g.id);
      await take(app, t, g.id);
      // listingById as each person, inside their own transaction, exactly as the route reads (withActor).
      const as = async (who: Who | null, closedParty: boolean) => {
        const cx = await pool!.connect();
        try {
          await cx.query('BEGIN');
          if (who) await cx.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who.id]);
          const q = { query: async (sql: string, p: readonly unknown[] = []) => ({ rows: (await cx.query(sql, p as unknown[])).rows as Record<string, unknown>[] }) };
          const r = await listingById(q, g.id, closedParty);
          await cx.query('ROLLBACK');
          return r;
        } finally { cx.release(); }
      };
      assert.equal((await as(t, true))?.takenByYou, true, 'CONTROL: the taker is read');
      assert.equal((await as(o, true))?.takenByYou, false, 'CONTROL: the owner is read');
      assert.equal(await as(x, true), null, 'a stranger was handed a closed good by the read');
      assert.equal(await as(s, true), null, 'one who wrote to it was handed a closed good by the read');
      assert.equal(await as(null, true), null, 'a guest was handed a closed good by the read');
      assert.equal(await as(t, false), null, 'the live read shows a closed good');
    } finally { await app.close(); }
  });

  test('TAKEN IN PARTS: while some is left it is everybody\'s; sold out, BOTH part-takers read it as theirs, and one who only wrote does not', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      await contact(app, s, g.id);
      await take(app, t, g.id, 4);
      assert.equal(await dealStatus(g.id), 'available', 'CONTROL: 6 bags are left, so the good is still on the board');
      const half = await read(app, g.id, t);
      assert.equal(half.statusCode, 200);
      assert.equal(half.json().takenByYou, false, 'a live good is read live: nobody is its taker while it is on the board');
      await take(app, u, g.id, 6);
      assert.equal(await dealStatus(g.id), 'sold', 'CONTROL: the last 6 bags sold it out');
      for (const [who, label] of [[t, 'the first part-taker'], [u, 'the second part-taker']] as const) {
        const r = await read(app, g.id, who);
        assert.equal(r.statusCode, 200, `${label}: ${r.body}`);
        assert.equal(r.json().takenByYou, true, `${label} is told the good is theirs to message about`);
      }
      assert.deepEqual({ status: (await read(app, g.id, s)).statusCode }, { status: 404 }, 'one who only wrote to it read a sold-out good');
      assert.equal((await read(app, g.id, o)).json().takenByYou, false, 'CONTROL: the owner reads it as the owner');
    } finally { await app.close(); }
  });

  test('A RENTAL taken and A WISH met: the renter, and the supplier who met the wish, read it as theirs; the customer as the owner', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const rental = await good(o, 'rent', 'خلاطة خرسانة للإيجار');
      await take(app, t, rental.id);
      assert.equal(await dealStatus(rental.id), 'sold', 'CONTROL: a rental taken is «تم التأجير» (deal_status sold)');
      const renter = await read(app, rental.id, t);
      assert.equal(renter.statusCode, 200, renter.body);
      assert.deepEqual([renter.json().offerGroup, renter.json().takenByYou], ['rent', true]);

      // A wish is the CUSTOMER's (0568): o posts it, t (a supplier) answers it in the chat, o asks «تم الاتفاق؟», t says yes.
      const wish = await good(o, 'wanted', 'مطلوب أسمنت مقاوم');
      await contact(app, s, wish.id);                // another supplier wrote too, and was never asked
      await take(app, t, wish.id);
      assert.equal(await dealStatus(wish.id), 'sold', 'CONTROL: a met wish is closed for good');
      const supplier = await read(app, wish.id, t);
      assert.equal(supplier.statusCode, 200, supplier.body);
      assert.deepEqual([supplier.json().offerGroup, supplier.json().takenByYou], ['wanted', true], 'the supplier who met it opens the wish');
      const customer = await read(app, wish.id, o);
      assert.deepEqual([customer.statusCode, customer.json().takenByYou], [200, false], 'the customer opens their own wish');
      assert.equal((await read(app, wish.id, s)).statusCode, 404, 'the supplier who was not asked read a met wish');
      assert.equal((await read(app, wish.id)).statusCode, 404, 'a guest read a met wish');
    } finally { await app.close(); }
  });

  test('closed BY HAND (no deal): its owner reads it, and nobody else, the person who wrote to it included', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      await contact(app, t, g.id);
      assert.equal((await availability(app, g.id, 'sold')).statusCode, 200);
      const owned = await read(app, g.id, o);
      assert.equal(owned.statusCode, 200, owned.body);
      assert.equal(owned.json().takenByYou, false);
      assert.equal((await read(app, g.id, t)).statusCode, 404, 'a closing by hand names no taker');
      assert.equal((await read(app, g.id)).statusCode, 404);
    } finally { await app.close(); }
  });

  test('ONLY A CLOSED GOOD: an owner\'s own paused, waiting or refused good is not served by the public page (their own door is «عروضي»\'s)', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const paused = await good(o, 'sale', 'أسمنت موقوف');
      await inEtl('UPDATE listings SET is_active = false WHERE id = $1', [paused.id]);
      const waiting = await good(o, 'sale', 'أسمنت بانتظار المراجعة');
      await inEtl("UPDATE listings SET status = 'pending' WHERE id = $1", [waiting.id]);
      const refused = await good(o, 'sale', 'أسمنت مرفوض');
      await inEtl("UPDATE listings SET status = 'rejected' WHERE id = $1", [refused.id]);
      const reserved = await good(o, 'sale', 'أسمنت محجوز');
      assert.equal((await availability(app, reserved.id, 'reserved')).statusCode, 200);
      for (const [g, label] of [[paused, 'paused'], [waiting, 'waiting'], [refused, 'refused']] as const) {
        assert.equal((await read(app, g.id, o)).statusCode, 404, `the public page served the owner\'s ${label} good`);
        assert.equal((await read(app, g.id, t)).statusCode, 404, `the public page served another\'s ${label} good`);
      }
      assert.equal((await read(app, reserved.id, x)).statusCode, 200, 'CONTROL: a reserved good is live, as it always was');
      assert.equal((await read(app, reserved.id, x)).json().takenByYou, false);
    } finally { await app.close(); }
  });

  test('a pause and the clock move nothing a party agreed on: a sold good paused, or past its end, still opens for its taker', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      await take(app, t, g.id);
      await inEtl("UPDATE listings SET is_active = false, expires_at = now() - interval '1 day' WHERE id = $1", [g.id]);
      const r = await read(app, g.id, t);
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(r.json().takenByYou, true);
      assert.equal((await read(app, g.id, x)).statusCode, 404, 'CONTROL: still nobody else\'s');
    } finally { await app.close(); }
  });

  test('REOPENED: back on the board it is everybody\'s and nobody is its taker; closed again by hand it is the owner\'s alone', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o, 'whole');
      await take(app, t, g.id);
      assert.equal((await availability(app, g.id, 'available')).statusCode, 200);
      const live = await read(app, g.id, x);
      assert.equal(live.statusCode, 200, 'a reopened good is on the board again');
      assert.equal(live.json().takenByYou, false);
      assert.equal((await read(app, g.id, t)).json().takenByYou, false, 'the old buyer took nothing now');
      assert.equal((await availability(app, g.id, 'sold')).statusCode, 200);
      assert.equal((await read(app, g.id, t)).statusCode, 404, 'a deal a reopening ended is no taker of the next closing');
      assert.equal((await read(app, g.id, o)).statusCode, 200);
    } finally { await app.close(); }
  });

  test('a deleted good, a good refused after its sale and a suspended seller\'s good are not opened for the taker', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const gone = await good(o, 'sale', 'أسمنت محذوف');
      await take(app, t, gone.id);
      assert.equal((await read(app, gone.id, t)).statusCode, 200, 'CONTROL');
      await inEtl('UPDATE listings SET deleted_at = now() WHERE id = $1', [gone.id]);
      assert.equal((await read(app, gone.id, t)).statusCode, 404, 'a deleted good opened for its taker');
      assert.equal((await read(app, gone.id, o)).statusCode, 404, 'a deleted good opened for its owner on the public page');

      const refusedLater = await good(o, 'sale', 'أسمنت رُفض بعد البيع');
      await take(app, t, refusedLater.id);
      assert.equal((await read(app, refusedLater.id, t)).statusCode, 200, 'CONTROL');
      await inEtl("UPDATE listings SET status = 'rejected' WHERE id = $1", [refusedLater.id]);
      assert.equal((await read(app, refusedLater.id, t)).statusCode, 404, 'a good refused after its sale opened for its taker');
      assert.equal((await read(app, refusedLater.id, o)).statusCode, 404, 'a good refused after its sale opened for its owner on the public page');

      const held = await good(o, 'sale', 'أسمنت بائعه موقوف');
      await take(app, t, held.id);
      assert.equal((await read(app, held.id, t)).statusCode, 200, 'CONTROL');
      await inEtl('UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1', [o.id]);
      assert.equal((await owner!.query('SELECT owner_visible FROM listings WHERE id = $1', [held.id])).rows[0].owner_visible, false,
        'CONTROL: the suspension hid the good');
      assert.equal((await read(app, held.id, t)).statusCode, 404, 'a suspended seller\'s good opened for its taker');
    } finally { await app.close(); }
  });
});

describe('THE CHAT: a taker\'s «مراسلة» on a closed good opens THEIR chat with its seller, and makes none', () => {
  const open = (app: Server, who: Who, g: string) =>
    app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { listingId: g } });

  test('the taker gets the thread the deal was agreed in, `created: false`, naming the seller; no conversation row is written', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      // The pair also has a GENERAL thread, older than the good's own: the deal's thread is the good's (0436), not the oldest.
      const general = String((await app.inject({ method: 'POST', url: '/api/v1/chats', headers: t.headers, payload: { otherUserId: o.id } })).json().id);
      const { thread } = await take(app, t, g.id);
      assert.notEqual(thread, general, 'CONTROL: the good has a thread of its own beside the general one');
      const before = await threads(o, t);
      const r = await open(app, t, g.id);
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(r.json(), { id: thread, created: false, otherId: o.id });
      assert.equal(await threads(o, t), before, 'a thread was made');
    } finally { await app.close(); }
  });

  test('two part-takers each get THEIR OWN thread with the seller; the supplier who met a wish gets theirs with the customer', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      const first = await take(app, t, g.id, 4);
      const second = await take(app, u, g.id, 6);
      assert.notEqual(first.thread, second.thread, 'CONTROL: two pairs, two threads');
      assert.deepEqual((await open(app, t, g.id)).json(), { id: first.thread, created: false, otherId: o.id });
      assert.deepEqual((await open(app, u, g.id)).json(), { id: second.thread, created: false, otherId: o.id });

      const wish = await good(o, 'wanted', 'مطلوب أسمنت مقاوم');
      const met = await take(app, s, wish.id);
      const before = await threads(o, s);
      assert.deepEqual((await open(app, s, wish.id)).json(), { id: met.thread, created: false, otherId: o.id });
      assert.equal(await threads(o, s), before, 'a thread was made');
    } finally { await app.close(); }
  });

  test('a deal agreed in the pair\'s GENERAL thread (before every contact had its own) opens that thread, not a new one', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      const general = String((await app.inject({ method: 'POST', url: '/api/v1/chats', headers: t.headers, payload: { otherUserId: o.id } })).json().id);
      // The contact was made before 0436, from no good's page: the server holds it, and the deal is proposed in the general thread.
      await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('listing', $1, $2, $3)", [g.id, o.id, t.id]);
      await agreeIn(app, t, g.id, general);
      const before = await threads(o, t);
      const r = await open(app, t, g.id);
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(r.json(), { id: general, created: false, otherId: o.id });
      assert.equal(await threads(o, t), before, 'a thread about the good was made beside the general one');
    } finally { await app.close(); }
  });

  test('DENIED: the owner, a person who wrote to it and a stranger get the 404 of every other miss, and no thread appears', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      await contact(app, s, g.id);
      await take(app, t, g.id);
      const pairs = [[o, s], [o, x], [o, t]] as const;
      const counts = async () => { const out: number[] = []; for (const [a, b] of pairs) out.push(await threads(a, b)); return out; };
      const before = await counts();
      for (const [who, label] of [[s, 'one who wrote to it'], [x, 'a stranger'], [o, 'the owner']] as const) {
        const r = await open(app, who, g.id);
        assert.equal(r.statusCode, 404, `${label}: ${r.body}`);
      }
      assert.deepEqual(await counts(), before, 'a refusal wrote a thread');
      const guest = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: APP, payload: { listingId: g.id } });
      assert.equal(guest.statusCode, 401);
    } finally { await app.close(); }
  });

  test('one good\'s taker is not another\'s: by the seller\'s other closed good, the buyer of the first is answered 404', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const first = await good(o, 'whole', 'خلاطة أولى'), second = await good(o, 'whole', 'خلاطة ثانية');
      await take(app, t, first.id);
      await take(app, u, second.id);
      assert.equal((await open(app, t, first.id)).statusCode, 200, 'CONTROL: by the good they took, their thread');
      const before = await threads(o, t);
      const r = await open(app, t, second.id);
      assert.equal(r.statusCode, 404, `by the other good: ${r.body}`);
      assert.equal(await threads(o, t), before, 'a refusal wrote a thread');
    } finally { await app.close(); }
  });

  test('reopened and closed by hand: no taker, so no chat is opened by the good (and none is made)', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o, 'whole');
      await take(app, t, g.id);
      assert.equal((await availability(app, g.id, 'available')).statusCode, 200);
      assert.equal((await availability(app, g.id, 'sold')).statusCode, 200);
      const before = await threads(o, t);
      assert.equal((await open(app, t, g.id)).statusCode, 404);
      assert.equal(await threads(o, t), before);
    } finally { await app.close(); }
  });

  test('the gate asks «تم البيع» itself: a deal row a reopening did not mark (planted), on a good paused while available, opens nothing', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o, 'whole');
      const { deal } = await take(app, t, g.id);
      assert.equal((await availability(app, g.id, 'available')).statusCode, 200);
      await inEtl('UPDATE listing_deals SET reopened_at = NULL WHERE id = $1', [deal]);
      await inEtl('UPDATE listings SET is_active = false WHERE id = $1', [g.id]);
      const before = await threads(o, t);
      assert.equal((await open(app, t, g.id)).statusCode, 404, 'a paused, available good\'s «مراسلة» was answered');
      assert.equal(await threads(o, t), before);
      assert.equal((await read(app, g.id, t)).statusCode, 404, 'a paused, available good was served to a taker whose deal says confirmed');
    } finally { await app.close(); }
  });

  test('a pair blocked since the deal: the answer names nobody (otherId null), as every thread a block closed does', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      const { thread } = await take(app, t, g.id);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o.id, t.id]);
      const r = await open(app, t, g.id);
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(r.json(), { id: thread, created: false, otherId: null });
    } finally { await app.close(); }
  });
});

describe('THE GATES DO NOT LEAN ON ROW SECURITY ALONE: read as the database owner (no policy applies), a stranger is still refused', () => {
  /** Runs `work` on the OWNER connection (no row policy applies to it) with the session naming `who`, and rolls back. */
  async function asBypassing<T>(who: Who | null, work: (q: { query(sql: string, p?: readonly unknown[]): Promise<{ rows: Record<string, unknown>[] }> }) => Promise<T>): Promise<T> {
    await owner!.query('BEGIN');
    try {
      await owner!.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who?.id ?? '']);
      return await work({ query: async (sql, p = []) => ({ rows: (await owner!.query(sql, p as unknown[])).rows as Record<string, unknown>[] }) });
    } finally { await owner!.query('ROLLBACK'); }
  }

  test('the page: only the owner and the takers, and never a seller who left, with no policy to help', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      await contact(app, s, g.id);
      await take(app, t, g.id);
      assert.equal((await asBypassing(t, (q) => listingById(q, g.id, true)))?.takenByYou, true, 'CONTROL: the taker');
      assert.equal((await asBypassing(o, (q) => listingById(q, g.id, true)))?.takenByYou, false, 'CONTROL: the owner');
      assert.equal(await asBypassing(x, (q) => listingById(q, g.id, true)), null, 'a stranger was read a closed good');
      assert.equal(await asBypassing(s, (q) => listingById(q, g.id, true)), null, 'one who wrote to it was read a closed good');
      assert.equal(await asBypassing(null, (q) => listingById(q, g.id, true)), null, 'a guest was read a closed good');
      // A seller who is no longer visible: the taker is refused by the gate itself.
      await inEtl('UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1', [o.id]);
      assert.equal(await asBypassing(t, (q) => listingById(q, g.id, true)), null, 'a suspended seller\'s good was read to its taker');
      assert.equal((await asBypassing(o, (q) => listingById(q, g.id, true)))?.takenByYou, false, 'CONTROL: the owner still reads their own');
    } finally { await app.close(); }
  });

  test('the chat: only a taker is handed the deal\'s thread, with no policy to help', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const g = await good(o);
      await contact(app, s, g.id);
      const { thread } = await take(app, t, g.id);
      const out = (who: Who) => asBypassing(who, (q) => openThreadByAdvert(q, { kind: 'listing', id: g.id }));
      assert.deepEqual(await out(t), { outcome: 'opened', id: thread, created: false, otherId: o.id }, 'CONTROL: the taker');
      assert.deepEqual(await out(s), { outcome: 'unknown' }, 'one who wrote to the good was handed the deal\'s thread');
      assert.deepEqual(await out(x), { outcome: 'unknown' });
      assert.deepEqual(await out(o), { outcome: 'unknown' }, 'the seller was handed a thread with themselves');
      // The page is not served for a seller who left, so no «مراسلة» is drawn for it: the door agrees, with no policy to help.
      await inEtl('UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1', [o.id]);
      assert.deepEqual(await out(t), { outcome: 'unknown' }, 'a suspended seller\'s thread was handed to the taker');
    } finally { await app.close(); }
  });
});
