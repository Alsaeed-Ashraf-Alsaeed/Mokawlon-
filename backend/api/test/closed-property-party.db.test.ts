// منصة مقاولون — a CLOSED property opens for its owner and for the person who took it, and for nobody else; and the taker's «مراسلة»
// opens THEIR chat with the publisher, never a new one (pathwalk F34 and items 25 and 26, the owner on 25 Nov 2026: «a — the owner and
// the buyer can still open the advertise» and «it should show for the buyer and the owner and it should just open the chat»).
//
// Over the real routes and the real schema, the deal made the way the app makes it (chat by advert, propose, answer). What each half
// holds:
//   THE PAGE   GET /api/v1/properties/:id answers a closed advert to its owner and to the taker of the confirmed deal that closed it
//              (by id and by slug), says whom it is read as (`takenByYou`), and answers EVERYBODY ELSE the very 404 an advert that never
//              existed answers: a signed-in stranger, one who contacted the advert but was not named, a guest, the taker of an advert
//              reopened and closed again by hand, a deleted advert, a publisher who has since been suspended. Those are the denial
//              tests the owner's rule asks for, each beside a control that shows the same request is answered when it should be.
//   THE CHAT   POST /api/v1/chats {propertyId} on a closed advert answers the taker with the thread the deal was agreed in
//              (`created: false`) and writes nothing: no conversation row appears, whether the deal's thread is the advert's own or
//              the pair's general one. Anybody else still meets 404, and creates no thread either.
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { propertyById } from '../../core/src/property-detail.ts';
import { openThreadByAdvert } from '../../core/src/chat.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const O = '+966590023011', T = '+966590023012', S = '+966590023013', X = '+966590023014';
const PHONES = [O, T, S, X];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
/** o: publishes. t: contacts the ad and takes it. s: contacts it too, is never named. x: a stranger who never wrote. */
let o: Who, t: Who, s: Who, x: Who;
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Server = ReturnType<typeof buildServer>;
const NOTHING = '01890a5d-ac96-774b-bcce-ffffffffff77';

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  const mine = 'SELECT id FROM accounts WHERE phone = ANY($1)';
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await inEtl(`DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`, [PHONES]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
}
const fresh = async () => {
  const ids = [o.id, t.id, s.id, x.id];
  await inEtl('DELETE FROM property_reviews WHERE subject_id = ANY($1) OR rater_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM account_ratings WHERE account_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM property_deals WHERE owner_id = ANY($1) OR taker_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM advert_contacts WHERE owner_id = ANY($1) OR other_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM properties WHERE owner_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM blocks WHERE blocker_id = ANY($1) OR blocked_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM conversations WHERE party_low = ANY($1) OR party_high = ANY($1)', [ids]);
  await inEtl('UPDATE accounts SET deleted_at = NULL, suspended_at = NULL, suspended_until = NULL WHERE id = ANY($1)', [ids]);
  await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair', 'chat_by_advert')");
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
};

let n = 0;
/** One live property of `by`, as the board reads it (three photographs, a licence, approved). */
async function advert(by: Who, title = 'فيلا للبيع في حي النرجس'): Promise<{ id: string; slug: string }> {
  let id: string, slug = `closed-party-${process.pid}-${++n}`;
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
      [by.id, slug, title])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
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
    try { o = await signIn(O, 'ناشر العقار'); t = await signIn(T, 'السيد'); s = await signIn(S, 'مهتم آخر'); x = await signIn(X, 'غريب'); }
    finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
beforeEach(async () => { if (pool) await fresh(); });
function needDb(c: { skip(r: string): void }): boolean { if (pool) return false; c.skip(`no database: ${why}`); return true; }

/** The chat by advert, as the app opens it from the ad: records the contact, answers the thread. */
async function contact(app: Server, who: Who, ad: string): Promise<string> {
  const r = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { propertyId: ad } });
  assert.ok(r.statusCode === 200 || r.statusCode === 201, `the chat did not open: ${r.statusCode} ${r.body}`);
  return String(r.json().id);
}
/** The whole deal: contact, propose, accept, in the thread `thread` (the ad's own unless a test says otherwise). */
async function sellIn(app: Server, buyer: Who, ad: string, thread: string): Promise<string> {
  const p = await app.inject({ method: 'POST', url: `/api/v1/properties/${ad}/deal`, headers: o.headers, payload: { threadId: thread } });
  assert.equal(p.statusCode, 200, `propose: ${p.body}`);
  const deal = String(p.json().deal.id);
  const a = await app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/answer`, headers: buyer.headers, payload: { accept: true } });
  assert.equal(a.statusCode, 200, `answer: ${a.body}`);
  return deal;
}
const sell = async (app: Server, buyer: Who, ad: string): Promise<{ deal: string; thread: string }> => {
  const thread = await contact(app, buyer, ad);
  return { deal: await sellIn(app, buyer, ad, thread), thread };
};
const flags = (app: Server, ad: string, dealStatus: string) =>
  app.inject({ method: 'PATCH', url: `/api/v1/properties/${ad}/flags`, headers: o.headers, payload: { dealStatus } });
const read = (app: Server, address: string, who?: Who) =>
  app.inject({ method: 'GET', url: `/api/v1/properties/${address}`, headers: who ? who.headers : APP });
const threads = async (a: Who, b: Who): Promise<number> =>
  Number((await owner!.query('SELECT count(*)::int AS n FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [a.id, b.id])).rows[0].n);

/** What an advert that never existed answers, byte for byte: the one answer every refusal below must equal. */
async function missing(app: Server, who?: Who): Promise<{ status: number; body: string }> {
  const r = await read(app, NOTHING, who);
  return { status: r.statusCode, body: r.body };
}

describe('THE PAGE: a closed advert opens for its owner and its taker, and for nobody else', () => {
  test('the taker reads it, by id and by slug, as the taker; the owner reads it, as the owner', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await inEtl("UPDATE accounts SET image_url = 'https://x/publisher.webp' WHERE id = $1", [o.id]);
      // CONTROL: live, it is everybody's, and nobody is the taker of it.
      const live = await read(app, ad.id, t);
      assert.equal(live.statusCode, 200);
      assert.equal(live.json().takenByYou, false);
      await sell(app, t, ad.id);

      for (const address of [ad.id, ad.slug]) {
        const mineAsTaker = await read(app, address, t);
        assert.equal(mineAsTaker.statusCode, 200, `the taker, by ${address === ad.id ? 'id' : 'slug'}: ${mineAsTaker.body}`);
        const body = mineAsTaker.json();
        assert.equal(body.id, ad.id);
        assert.equal(body.dealStatus, 'closed', 'the page says what it is');
        assert.equal(body.takenByYou, true, 'the taker is told the advert is theirs to message about');
        assert.equal(body.title, 'فيلا للبيع في حي النرجس');
        assert.equal(body.images.length, 3, 'the closed page is the advert, photographs and all');
        // Never a contact number, an account id or the publisher's login: the page publishes what the live one does.
        const wire = JSON.stringify(body);
        assert.ok(!wire.includes(O.slice(4)) && !wire.includes(T.slice(4)), 'a number reached the closed page');
        assert.ok(!wire.includes(o.id) && !wire.includes(t.id), 'an account id reached the closed page');
        // The publisher is named and pictured as the chat names and pictures them: from their own account, for its two parties alone
        // (the live-only definers answer nothing for a closed advert). No ratings are read there, and none are made up: zeros would
        // read «لا تقييمات» over a publisher who has some, so the page draws none for a closed advert.
        assert.equal(body.advertiserName, 'ناشر العقار', 'the closed page names its publisher');
        assert.equal(body.advertiserImageUrl, 'https://x/publisher.webp', 'and shows their picture');
        // The answer turns on who asks, so no shared cache may keep it for somebody else.
        assert.match(String(mineAsTaker.headers['cache-control']), /private/);
        assert.match(String(mineAsTaker.headers.vary), /Authorization/i);

        const mineAsOwner = await read(app, address, o);
        assert.equal(mineAsOwner.statusCode, 200, `the owner: ${mineAsOwner.body}`);
        assert.equal(mineAsOwner.json().takenByYou, false, 'the owner took nothing');
        assert.equal(mineAsOwner.json().dealStatus, 'closed');
        assert.equal(mineAsOwner.json().advertiserName, 'ناشر العقار');
      }
    } finally { await app.close(); }
  });

  test('DENIED: a stranger, a person who only contacted it, a guest and a bad token meet the very 404 of an advert that never existed', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await contact(app, s, ad.id);                  // S wrote to the advert and was never named
      await sell(app, t, ad.id);
      const never = await missing(app, x);
      assert.equal(never.status, 404, 'CONTROL: an advert that never existed is a 404');
      assert.equal((await read(app, ad.id, t)).statusCode, 200, 'CONTROL: the same request, as the taker, is answered');

      for (const [who, who_] of [[x, 'a stranger'], [s, 'one who contacted it and was not named'], [undefined, 'a guest']] as const) {
        for (const address of [ad.id, ad.slug]) {
          const r = await read(app, address, who);
          assert.deepEqual({ status: r.statusCode, body: r.body }, await missing(app, who), `${who_} (${address === ad.id ? 'id' : 'slug'}) learnt that the advert exists`);
        }
      }
      // A token that does not verify is the 401 every signed-in read answers, never a quiet guest and never the page.
      const bad = await app.inject({ method: 'GET', url: `/api/v1/properties/${ad.id}`, headers: { ...APP, authorization: 'Bearer not-a-token' } });
      assert.equal(bad.statusCode, 401);
    } finally { await app.close(); }
  });

  test('THE READ ASKS THE GATE ITSELF: handed a closed advert\'s id by a caller that was never resolved, it answers nothing to a stranger', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await sell(app, t, ad.id);
      // propertyById as each person, inside their own transaction, exactly as the route reads (withActor).
      const as = async (who: Who | null, closedParty: boolean) => {
        const cx = await pool!.connect();
        try {
          await cx.query('BEGIN');
          if (who) await cx.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who.id]);
          const q = { query: async (sql: string, p: readonly unknown[] = []) => ({ rows: (await cx.query(sql, p as unknown[])).rows as Record<string, unknown>[] }) };
          const r = await propertyById(q, ad.id, closedParty);
          await cx.query('ROLLBACK');
          return r;
        } finally { cx.release(); }
      };
      assert.equal((await as(t, true))?.takenByYou, true, 'CONTROL: the taker is read');
      assert.equal((await as(o, true))?.takenByYou, false, 'CONTROL: the owner is read');
      assert.equal(await as(x, true), null, 'a stranger was handed a closed advert by the read');
      assert.equal(await as(s, true), null);
      assert.equal(await as(null, true), null, 'a guest was handed a closed advert by the read');
      assert.equal(await as(t, false), null, 'the live read shows a closed advert');
    } finally { await app.close(); }
  });

  test('the rail of a closed advert is nobody\'s: the similar route stays live-only', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await sell(app, t, ad.id);
      const r = await app.inject({ method: 'GET', url: `/api/v1/properties/${ad.id}/similar`, headers: t.headers });
      assert.equal(r.statusCode, 404);
    } finally { await app.close(); }
  });

  test('closed BY HAND (no deal): its owner reads it, and nobody else, the person who wrote to it included', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await contact(app, t, ad.id);
      assert.equal((await flags(app, ad.id, 'closed')).statusCode, 200);
      const owned = await read(app, ad.id, o);
      assert.equal(owned.statusCode, 200);
      assert.equal(owned.json().takenByYou, false);
      assert.equal((await read(app, ad.id, t)).statusCode, 404, 'a closing by hand names no taker');
      assert.equal((await read(app, ad.id)).statusCode, 404);
    } finally { await app.close(); }
  });

  test('ONLY A CLOSED ADVERT: an owner\'s own paused, waiting or refused advert is not served by the public page (their own door is «عقاراتي»\'s)', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const paused = await advert(o, 'شقة موقوفة');
      await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [paused.id]);
      const waiting = await advert(o, 'شقة بانتظار المراجعة');
      await inEtl("UPDATE properties SET status = 'pending' WHERE id = $1", [waiting.id]);
      const refused = await advert(o, 'شقة مرفوضة');
      await inEtl("UPDATE properties SET status = 'rejected', review_note = 'ملاحظة' WHERE id = $1", [refused.id]);
      const reserved = await advert(o, 'شقة محجوزة');
      assert.equal((await flags(app, reserved.id, 'reserved')).statusCode, 200);
      for (const [ad, label] of [[paused, 'paused'], [waiting, 'waiting'], [refused, 'refused']] as const) {
        assert.equal((await read(app, ad.id, o)).statusCode, 404, `the public page served the owner\'s ${label} advert`);
        assert.equal((await read(app, ad.id, t)).statusCode, 404, `the public page served another\'s ${label} advert`);
      }
      assert.equal((await read(app, reserved.id, x)).statusCode, 200, 'CONTROL: a reserved advert is live, as it always was');
      assert.equal((await read(app, reserved.id, x)).json().takenByYou, false);
    } finally { await app.close(); }
  });

  test('REOPENED: back on the board it is everybody\'s and nobody is its taker; closed again by hand it is the owner\'s alone', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await sell(app, t, ad.id);
      assert.equal((await flags(app, ad.id, 'available')).statusCode, 200);
      const live = await read(app, ad.id, x);
      assert.equal(live.statusCode, 200, 'a reopened advert is on the board again');
      assert.equal(live.json().takenByYou, false);
      assert.equal((await read(app, ad.id, t)).json().takenByYou, false, 'the old buyer took nothing now');
      assert.equal((await flags(app, ad.id, 'closed')).statusCode, 200);
      assert.equal((await read(app, ad.id, t)).statusCode, 404, 'a deal a reopening ended is no taker of the next closing');
      assert.equal((await read(app, ad.id, o)).statusCode, 200);
    } finally { await app.close(); }
  });

  test('a deleted advert and a suspended publisher\'s advert are not opened: the owner\'s own row is the only way back to either', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const gone = await advert(o, 'شقة محذوفة');
      await sell(app, t, gone.id);
      assert.equal((await read(app, gone.id, t)).statusCode, 200, 'CONTROL');
      await inEtl('UPDATE properties SET deleted_at = now() WHERE id = $1', [gone.id]);
      assert.equal((await read(app, gone.id, t)).statusCode, 404, 'a deleted advert opened for its taker');
      assert.equal((await read(app, gone.id, o)).statusCode, 404, 'a deleted advert opened for its owner');

      // A moderator's takedown AFTER the sale (the advert refused): the page is not served to either, whatever the deal says.
      const refusedLater = await advert(o, 'شقة رُفضت بعد البيع');
      await sell(app, t, refusedLater.id);
      assert.equal((await read(app, refusedLater.id, t)).statusCode, 200, 'CONTROL');
      await inEtl("UPDATE properties SET status = 'rejected', review_note = 'مخالفة' WHERE id = $1", [refusedLater.id]);
      assert.equal((await read(app, refusedLater.id, t)).statusCode, 404, 'an advert refused after its sale opened for its taker');
      assert.equal((await read(app, refusedLater.id, o)).statusCode, 404, 'an advert refused after its sale opened for its owner');

      const held = await advert(o, 'شقة ناشرها موقوف');
      await sell(app, t, held.id);
      assert.equal((await read(app, held.id, t)).statusCode, 200, 'CONTROL');
      await inEtl('UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1', [o.id]);
      assert.equal((await owner!.query('SELECT owner_visible FROM properties WHERE id = $1', [held.id])).rows[0].owner_visible, false,
        'CONTROL: the suspension hid the advert');
      assert.equal((await read(app, held.id, t)).statusCode, 404, 'a suspended publisher\'s advert opened for its taker');
    } finally { await app.close(); }
  });
});

describe('THE CHAT: the taker\'s «مراسلة» on a closed advert opens THEIR chat with its publisher, and makes none', () => {
  const open = (app: Server, who: Who, ad: string) =>
    app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { propertyId: ad } });

  test('the taker gets the thread the deal was agreed in, `created: false`, naming the publisher; no conversation row is written', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const { thread } = await sell(app, t, ad.id);
      const before = await threads(o, t);
      const r = await open(app, t, ad.id);
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(r.json(), { id: thread, created: false, otherId: o.id });
      assert.equal(await threads(o, t), before, 'a thread was made');
    } finally { await app.close(); }
  });

  test('a deal agreed in the pair\'s GENERAL thread (before every contact had its own) opens that thread, not a new one', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const general = String((await app.inject({ method: 'POST', url: '/api/v1/chats', headers: t.headers, payload: { otherUserId: o.id } })).json().id);
      // The contact was made before 0436, from no advert's page: the server holds it, and the deal is proposed in the general thread.
      await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('property', $1, $2, $3)", [ad.id, o.id, t.id]);
      await sellIn(app, t, ad.id, general);
      const before = await threads(o, t);
      const r = await open(app, t, ad.id);
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(r.json(), { id: general, created: false, otherId: o.id });
      assert.equal(await threads(o, t), before, 'a thread about the advert was made beside the general one');
    } finally { await app.close(); }
  });

  test('DENIED: the owner, a person who wrote to it and a stranger get the 404 of every other miss, and no thread appears', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await contact(app, s, ad.id);
      await sell(app, t, ad.id);
      const pairs = [[o, s], [o, x], [o, t]] as const;
      const counts = async () => { const out: number[] = []; for (const [a, b] of pairs) out.push(await threads(a, b)); return out; };
      const before = await counts();
      for (const [who, label] of [[s, 'one who wrote to it'], [x, 'a stranger'], [o, 'the owner']] as const) {
        const r = await open(app, who, ad.id);
        assert.equal(r.statusCode, 404, `${label}: ${r.body}`);
      }
      assert.deepEqual(await counts(), before, 'a refusal wrote a thread');
      const guest = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: APP, payload: { propertyId: ad.id } });
      assert.equal(guest.statusCode, 401);
    } finally { await app.close(); }
  });

  test('closed by hand, or reopened and closed by hand: no taker, so no chat is opened by the advert (and none is made)', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await sell(app, t, ad.id);
      assert.equal((await flags(app, ad.id, 'available')).statusCode, 200);
      assert.equal((await flags(app, ad.id, 'closed')).statusCode, 200);
      const before = await threads(o, t);
      assert.equal((await open(app, t, ad.id)).statusCode, 404);
      assert.equal(await threads(o, t), before);
    } finally { await app.close(); }
  });

  test('the gate asks CLOSED itself: a deal row a reopening did not mark (planted), on an advert that is paused now, opens nothing for its taker', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const { deal } = await sell(app, t, ad.id);
      assert.equal((await flags(app, ad.id, 'available')).statusCode, 200);
      await inEtl('UPDATE property_deals SET reopened_at = NULL WHERE id = $1', [deal]);
      await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [ad.id]);
      const before = await threads(o, t);
      assert.equal((await open(app, t, ad.id)).statusCode, 404, 'a paused advert\'s «مراسلة» was answered');
      assert.equal(await threads(o, t), before);
      assert.equal((await read(app, ad.id, t)).statusCode, 404, 'a paused advert was served to a taker whose deal says closed');
    } finally { await app.close(); }
  });

  test('a pair blocked since the deal: the answer names nobody (otherId null), as every thread a block closed does', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const { thread } = await sell(app, t, ad.id);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o.id, t.id]);
      const r = await open(app, t, ad.id);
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

  test('the page: only the owner and the taker, and never a publisher who left, with no policy to help', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await sell(app, t, ad.id);
      assert.equal((await asBypassing(t, (q) => propertyById(q, ad.id, true)))?.takenByYou, true, 'CONTROL: the taker');
      assert.equal((await asBypassing(o, (q) => propertyById(q, ad.id, true)))?.takenByYou, false, 'CONTROL: the owner');
      assert.equal(await asBypassing(x, (q) => propertyById(q, ad.id, true)), null, 'a stranger was read a closed advert');
      assert.equal(await asBypassing(s, (q) => propertyById(q, ad.id, true)), null, 'one who wrote to it was read a closed advert');
      assert.equal(await asBypassing(null, (q) => propertyById(q, ad.id, true)), null, 'a guest was read a closed advert');
      // A publisher who is no longer visible: the taker is refused by the gate itself.
      await inEtl('UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1', [o.id]);
      assert.equal(await asBypassing(t, (q) => propertyById(q, ad.id, true)), null, 'a suspended publisher\'s advert was read to its taker');
      assert.equal((await asBypassing(o, (q) => propertyById(q, ad.id, true)))?.takenByYou, false, 'CONTROL: the owner still reads their own');
    } finally { await app.close(); }
  });

  test('the chat: only the taker is handed the deal\'s thread, with no policy to help', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await contact(app, s, ad.id);
      const { thread } = await sell(app, t, ad.id);
      const out = (who: Who) => asBypassing(who, (q) => openThreadByAdvert(q, { kind: 'property', id: ad.id }));
      const got = await out(t);
      assert.deepEqual(got, { outcome: 'opened', id: thread, created: false, otherId: o.id }, 'CONTROL: the taker');
      assert.deepEqual(await out(s), { outcome: 'unknown' }, 'one who wrote to the advert was handed the deal\'s thread');
      assert.deepEqual(await out(x), { outcome: 'unknown' });
      assert.deepEqual(await out(o), { outcome: 'unknown' }, 'the publisher was handed a thread with themselves');
      // The page is not served for a publisher who left, so no «مراسلة» is drawn for it: the door agrees, with no policy to help.
      await inEtl('UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1', [o.id]);
      assert.deepEqual(await out(t), { outcome: 'unknown' }, 'a suspended publisher\'s thread was handed to the taker');
    } finally { await app.close(); }
  });
});
