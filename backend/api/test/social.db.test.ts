// منصة مقاولون — V1/V2, L1–L3, M1–M3, N1–N4 over HTTP, against the database (batch 48, 0291).
//
// Every table here is the caller's own under RLS; this file proves the routes keep it so:
// a token is mine and forgotten on sign-out, a saved thing is listed once however often it
// is saved and is gone with the thing, a block lists a name and refuses oneself, a book is
// created-or-replaced whole with its photos in order, twenty is the shelf, and nothing of
// anybody else's is readable or deletable.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { blockedAccounts, savedIds } from '../../core/src/social.ts';
import { myIdeabooks, putIdeabook } from '../../core/src/ideabooks.ts';
import type { Tx } from '../../core/src/actor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = '+966552180126', CONTRACTOR = '+966552180127', OTHER = '+966552180128';
const PHONES = [ME, CONTRACTOR, OTHER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let me: Who, contractor: Who, other: Who;
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    const signIn = async (phone: string, name: string, isContractor: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (isContractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    me = await signIn(ME, 'أنا', false); contractor = await signIn(CONTRACTOR, 'مقاول ظاهر', true); other = await signIn(OTHER, 'آخر', false);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;

describe('push tokens (V1, V2)', () => {
  test('a token is mine and platformed; re-registering moves it; forgetting is mine only; short is 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const token = 't'.repeat(40);
      const put = (who: Record<string, string>, payload: Record<string, unknown>) => app.inject({ method: 'PUT', url: '/api/v1/push-tokens', headers: who, payload });
      const forget = (who: Record<string, string>, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/v1/push-tokens/forget', headers: who, payload });
      assert.equal((await put(me.headers, { token, platform: 'android' })).statusCode, 204);
      assert.deepEqual((await owner!.query('SELECT account_id, platform::text AS platform FROM push_tokens WHERE token = $1', [token])).rows[0], { account_id: me.id, platform: 'android' });
      assert.equal((await put(other.headers, { token, platform: 'ios' })).statusCode, 204, 'a device that changes hands');
      assert.deepEqual((await owner!.query('SELECT account_id, platform::text AS platform FROM push_tokens WHERE token = $1', [token])).rows[0], { account_id: other.id, platform: 'ios' });
      assert.equal((await forget(me.headers, { token })).statusCode, 204);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM push_tokens WHERE token = $1', [token])).rows[0].count), 1, 'somebody else forgot my device');
      assert.equal((await forget(other.headers, { token })).statusCode, 204);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM push_tokens WHERE token = $1', [token])).rows[0].count), 0);
      assert.equal((await put(me.headers, { token: 'short', platform: 'web' })).statusCode, 400);
      assert.equal((await put(me.headers, { token, platform: 'blackberry' })).statusCode, 400);
      assert.equal((await put(me.headers, { platform: 'android' })).statusCode, 400, 'a register with no token');
      assert.equal((await put(me.headers, { token, platform: 'android', account: other.id })).statusCode, 400, 'nothing but the token and the platform');
      assert.equal((await forget(me.headers, {})).statusCode, 400, 'a forget with no token');
      assert.equal((await put(APP, { token, platform: 'web' })).statusCode, 401);
      assert.equal((await forget(APP, { token })).statusCode, 401);
    } finally { await app.close(); }
  });

  test('the token is never accepted from a URL: the path-carrying shapes are gone', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const token = 'u'.repeat(40);
      const viaPath = await app.inject({ method: 'PUT', url: `/api/v1/push-tokens/${token}`, headers: me.headers, payload: { platform: 'android' } });
      assert.equal(viaPath.statusCode, 404, 'a register with the token in the path');
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/push-tokens/${token}`, headers: me.headers })).statusCode, 404, 'a forget with the token in the path');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM push_tokens WHERE token = $1', [token])).rows[0].count), 0, 'nothing filed from a path');
      assert.deepEqual(viaPath.json(), { error: { code: 'not_found' } }, 'the envelope, not Fastify\'s default body');
      assert.equal(viaPath.body.includes(token), false, 'the refusal does not echo the path');
    } finally { await app.close(); }
  });
});

describe('saved things (L1, L2, L3)', () => {
  test('saved once however often; listed by kind, mine only; gone with the thing; nowhere 404; myself 409', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const saveIt = (who: Who, kind: string, id: string) => app.inject({ method: 'PUT', url: `/api/v1/me/saved/${kind}/${id}`, headers: who.headers, payload: {} });
      const listIt = async (who: Who, kind: string) => (await app.inject({ method: 'GET', url: `/api/v1/me/saved/${kind}`, headers: who.headers })).json().ids as string[];
      assert.equal((await saveIt(me, 'contractor', contractor.id)).statusCode, 204);
      assert.equal((await saveIt(me, 'contractor', contractor.id)).statusCode, 204);
      assert.deepEqual(await listIt(me, 'contractor'), [contractor.id]);
      assert.deepEqual(await listIt(other, 'contractor'), []);
      assert.deepEqual(await listIt(me, 'listing'), []);
      assert.deepEqual(refusal(await saveIt(me, 'contractor', NOWHERE)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await saveIt(me, 'contractor', me.id)), { status: 409, code: 'conflict', reason: 'self' });
      assert.deepEqual(refusal(await saveIt(me, 'listing', NOWHERE)), { status: 404, code: 'not_found' });
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me/saved/goods', headers: me.headers })).statusCode, 400);
      // A request I saved goes with the request.
      const req = (await owner!.query(`INSERT INTO requests (customer_id, slug, details) VALUES ($1, 'طلب-' || gen_random_uuid()::text, 'ترميم واجهة المنزل وصبغها') RETURNING id`, [other.id])).rows[0].id as string;
      assert.equal((await saveIt(me, 'request', req)).statusCode, 204);
      assert.deepEqual(await listIt(me, 'request'), [req]);
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)"); await owner!.query('DELETE FROM requests WHERE id = $1', [req]); await owner!.query('COMMIT');
      assert.deepEqual(await listIt(me, 'request'), []);
      // Unsave, twice, and the core control.
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/saved/contractor/${contractor.id}`, headers: other.headers })).statusCode, 204, 'unsaving what is not mine is not a refusal');
      assert.deepEqual(await listIt(me, 'contractor'), [contractor.id], 'somebody else unsaved my contractor');
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/saved/contractor/${contractor.id}`, headers: me.headers })).statusCode, 204);
      assert.deepEqual(await withActor(pool!, { role: 'user', accountId: me.id, sessionId: await session(me) }, (tx) => savedIds(tx, 'contractor')), []);
    } finally { await app.close(); }
  });
});

describe('blocked accounts (M1, M2, M3)', () => {
  test('a block lists the name the directory shows, refuses oneself and nobody, lifts cleanly; mine only', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const blockIt = (who: Who, id: string) => app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${id}`, headers: who.headers, payload: {} });
      const listIt = async (who: Who) => (await app.inject({ method: 'GET', url: '/api/v1/me/blocked', headers: who.headers })).json().items as { id: string; name: string }[];
      assert.equal((await blockIt(me, contractor.id)).statusCode, 204); assert.equal((await blockIt(me, contractor.id)).statusCode, 204);
      assert.equal((await blockIt(me, other.id)).statusCode, 204);
      const mine = await listIt(me);
      assert.deepEqual(mine.map((x) => x.id).sort(), [contractor.id, other.id].sort());
      assert.equal(mine.find((x) => x.id === contractor.id)!.name, 'مقاول ظاهر', 'a visible contractor\'s name is not shown');
      assert.deepEqual(await listIt(other), []);
      assert.deepEqual(refusal(await blockIt(me, me.id)), { status: 409, code: 'conflict', reason: 'self' });
      assert.deepEqual(refusal(await blockIt(me, NOWHERE)), { status: 404, code: 'not_found' });
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${contractor.id}`, headers: other.headers })).statusCode, 204);
      assert.equal((await listIt(me)).length, 2, 'somebody else lifted my block');
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${contractor.id}`, headers: me.headers })).statusCode, 204);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${other.id}`, headers: me.headers })).statusCode, 204);
      assert.deepEqual(await withActor(pool!, { role: 'user', accountId: me.id, sessionId: await session(me) }, (tx) => blockedAccounts(tx)), []);
    } finally { await app.close(); }
  });
});

describe('دفاتر الأفكار (N1–N4)', () => {
  test('create-or-replace whole with the photos in order; the shelf holds twenty; a duplicate picture is 409; mine only; drop', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const put = (who: Who, id: string, body: object) => app.inject({ method: 'PUT', url: `/api/v1/me/ideabooks/${id}`, headers: who.headers, payload: body });
      const id = randomUUID();
      const photos = [{ imageUrl: 'https://files.mokawlon.com/public/images/a.webp', title: 'مطبخ', contractorName: 'مقاول ظاهر', contractorId: contractor.id, trades: ['نجارة'] },
                      { imageUrl: 'https://files.mokawlon.com/public/images/b.webp', note: 'للحديقة' }];
      const made = await put(me, id, { title: 'أفكار المطبخ', items: photos });
      assert.equal(made.statusCode, 200, made.body);
      assert.deepEqual(made.json().photos.map((p: { ordinal: number; imageUrl: string; contractorName: string; trades: string[] }) => [p.ordinal, p.imageUrl.slice(-6), p.contractorName, p.trades]),
        [[1, 'a.webp', 'مقاول ظاهر', ['نجارة']], [2, 'b.webp', '', []]]);
      // Replace whole: reversed, one dropped, one added, retitled.
      const again = await put(me, id, { title: 'المطبخ الجديد', items: [photos[1], { imageUrl: 'https://files.mokawlon.com/public/images/c.webp' }] });
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual([again.json().title, again.json().photos.map((p: { imageUrl: string }) => p.imageUrl.slice(-6))], ['المطبخ الجديد', ['b.webp', 'c.webp']]);
      assert.deepEqual(refusal(await put(me, id, { title: 'x', items: [photos[1], photos[1]] })), { status: 409, code: 'conflict', reason: 'duplicate_photo' });
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers })).json().photos.length, 2, 'a refused replace changed the book');
      // Mine only: another reads 404, replaces 404, deletes 404.
      assert.deepEqual(refusal(await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks/${id}`, headers: other.headers })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await put(other, id, { title: 'سرقة', items: [] })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await app.inject({ method: 'DELETE', url: `/api/v1/me/ideabooks/${id}`, headers: other.headers })), { status: 404, code: 'not_found' });
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers })).json().title, 'المطبخ الجديد');
      // The shelf: nineteen more, then the twenty-first is refused.
      for (let i = 0; i < 19; i++) assert.equal((await put(me, randomUUID(), { title: `دفتر ${i}`, items: [] })).statusCode, 200);
      const list = (await app.inject({ method: 'GET', url: '/api/v1/me/ideabooks', headers: me.headers })).json().items as { id: string; photos: number; coverUrl: string | null }[];
      assert.equal(list.length, 20); assert.deepEqual([list.find((b) => b.id === id)!.photos, list.find((b) => b.id === id)!.coverUrl?.slice(-6)], [2, 'b.webp']);
      assert.deepEqual(refusal(await put(me, randomUUID(), { title: 'الواحد والعشرون', items: [] })), { status: 422, code: 'shelf_full', reason: 'twenty' });
      assert.equal((await put(me, id, { title: 'تعديل لا إضافة', items: [] })).statusCode, 200, 'replacing a book counted as a new one');
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers })).statusCode, 204);
      assert.equal((await withActor(pool!, { role: 'user', accountId: me.id, sessionId: await session(me) }, (tx) => myIdeabooks(tx))).length, 19);
      assert.equal((await put(me, id, { title: 'x', items: [{ imageUrl: 'y' }] })).statusCode, 400, 'the schema let a bad url in');
    } finally { await app.close(); }
  });

  test('a replace keeps what it does not change: a kept photo keeps its saved date, migrated texts, live links, and the contractor\'s picture and place (0336)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query('DELETE FROM ideabooks WHERE account_id = $1', [me.id]);
      const put = (body: object, id: string) => app.inject({ method: 'PUT', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers, payload: body });
      const img = (n: string) => `https://files.mokawlon.com/public/images/k${n}.webp`;
      const id = randomUUID();
      const a = { imageUrl: img('a'), title: 'مجلس', note: 'رخام أفتح', photoNote: 'سقف خشب', contractorId: contractor.id, contractorName: 'مقاول ظاهر',
                  contractorImageUrl: 'https://files.mokawlon.com/public/images/avatar.webp', contractorLocation: 'الرياض', contractorVerified: true, trades: ['نجارة'] };
      const made = await put({ title: 'أفكار', items: [a, { imageUrl: img('b') }, { imageUrl: img('c') }] }, id);
      assert.equal(made.statusCode, 200, made.body);
      // N3's answer, like N2's, carries the contractor's picture and place.
      assert.deepEqual([made.json().photos[0].contractorImageUrl, made.json().photos[0].contractorLocation], [a.contractorImageUrl, 'الرياض']);
      // What the app role cannot write, set as the load sets it: a saved date in the past and the migrated texts.
      await owner!.query(`UPDATE ideabook_items SET saved_at = '2025-03-01T09:00:00Z', legacy_saved_text = '2025-03-01 12:00:00.000',
                                 legacy_date_text = '2024-12-31' WHERE book_id = $1`, [id]);
      const raw = async () => (await owner!.query(
        `SELECT image_url, ordinal, saved_at, legacy_saved_text, legacy_date_text, contractor_id, contractor_name, contractor_image_url,
                contractor_location, contractor_verified, trades, title, note, photo_note FROM ideabook_items WHERE book_id = $1 ORDER BY ordinal`, [id])).rows
        .map((r) => ({ ...r, image_url: String(r.image_url).split('/').pop(), saved_at: new Date(r.saved_at).toISOString() }));
      const kept = (r: Record<string, unknown>) => [r.saved_at, r.legacy_saved_text, r.legacy_date_text];
      const PAST = ['2025-03-01T09:00:00.000Z', '2025-03-01 12:00:00.000', '2024-12-31'];
      const before = await raw();

      // A rename that sends each picture alone: everything of every photo stays, the title moves.
      const renamed = await put({ title: 'أفكار المجلس', items: [{ imageUrl: img('a') }, { imageUrl: img('b') }, { imageUrl: img('c') }] }, id);
      assert.equal(renamed.statusCode, 200, renamed.body);
      assert.equal(renamed.json().title, 'أفكار المجلس');
      assert.deepEqual(await raw(), before, 'a rename changed a photo');

      // The middle one taken out: the other two close up, and keep theirs.
      assert.equal((await put({ title: 'أفكار المجلس', items: [{ imageUrl: img('a') }, { imageUrl: img('c') }] }, id)).statusCode, 200);
      const closed = await raw();
      assert.deepEqual(closed.map((r) => [r.image_url, r.ordinal]), [['ka.webp', 1], ['kc.webp', 2]]);
      for (const r of closed) assert.deepEqual(kept(r), PAST, `${r.image_url} lost what it was saved with`);
      assert.deepEqual([closed[0].contractor_id, closed[0].contractor_image_url, closed[0].contractor_location, closed[0].contractor_verified,
                        closed[0].trades, closed[0].title, closed[0].note, closed[0].photo_note],
        [contractor.id, a.contractorImageUrl, 'الرياض', true, ['نجارة'], 'مجلس', 'رخام أفتح', 'سقف خشب']);

      // A contractor's picture that is not an https URL is refused, as the photo's own is, and nothing moves.
      assert.equal((await put({ title: 'أفكار المجلس', items: [{ imageUrl: img('a'), contractorImageUrl: 'http://files.mokawlon.com/a.webp' }, { imageUrl: img('c') }] }, id)).statusCode, 400);
      assert.deepEqual(await raw(), closed, 'a refused replace changed a photo');

      // Reordered, one added, and the kept one re-pointed at somebody else and renamed: the live link stays, the copy's
      // fields the draft names are written, an empty string clears — the contractor's picture too — and the new photo
      // is saved now.
      const moved = await put({ title: 'أفكار المجلس', items: [
        { imageUrl: img('d'), title: 'جديد' }, { imageUrl: img('c') },
        { imageUrl: img('a'), contractorId: other.id, contractorName: 'اسم آخر', note: '', contractorImageUrl: '' }] }, id);
      assert.equal(moved.statusCode, 200, moved.body);
      const after = await raw();
      assert.deepEqual(after.map((r) => [r.image_url, r.ordinal]), [['kd.webp', 1], ['kc.webp', 2], ['ka.webp', 3]]);
      assert.deepEqual(kept(after[2]), PAST); assert.deepEqual(kept(after[1]), PAST);
      assert.deepEqual([after[2].contractor_id, after[2].contractor_name, after[2].note, after[2].title, after[2].contractor_image_url, after[2].contractor_location],
        [contractor.id, 'اسم آخر', '', 'مجلس', '', 'الرياض']);
      assert.ok(Date.parse(after[0].saved_at) > Date.parse(PAST[0]), 'the new photo took a saved date it was not given');
      assert.deepEqual([after[0].legacy_saved_text, after[0].title], [null, 'جديد']);

      // Sixty, reversed: no ordinal is free to move through, so the key's deferral is what lets it land.
      const sixty = Array.from({ length: 60 }, (_, i) => ({ imageUrl: img(`s${i}`) }));
      assert.equal((await put({ title: 'ستون', items: sixty }, id)).statusCode, 200);
      await owner!.query("UPDATE ideabook_items SET saved_at = '2025-03-01T09:00:00Z' WHERE book_id = $1", [id]);
      const reversed = await put({ title: 'ستون', items: [...sixty].reverse() }, id);
      assert.equal(reversed.statusCode, 200, reversed.body);
      const full = await raw();
      assert.deepEqual([full.length, full[0].image_url, full[59].image_url], [60, 'ks59.webp', 'ks0.webp']);
      assert.ok(full.every((r) => r.saved_at === PAST[0]), 'a reversed book restamped its photos');
    } finally { await app.close(); }
  });

  test('N2 and N3 draw the contractor\'s seal as it is today, not the one the client sent (0547)', async (t) => {
    if (needDb(t)) return; const app = serve();
    const was = (await owner!.query('SELECT is_canary, verification_status::text AS s, verified_at FROM accounts WHERE id = $1', [contractor.id])).rows[0];
    try {
      await owner!.query('DELETE FROM ideabooks WHERE account_id = $1', [me.id]);
      const id = randomUUID();
      const sent = { imageUrl: 'https://files.mokawlon.com/public/images/seal.webp', contractorId: contractor.id, contractorName: 'مقاول ظاهر', contractorVerified: true };
      const made = await app.inject({ method: 'PUT', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers, payload: { title: 'ختم', items: [sent] } });
      assert.equal(made.statusCode, 200, made.body);
      const n2 = async () => {
        const r = await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers });
        assert.equal(r.statusCode, 200, r.body);
        return r.json().photos[0].contractorVerified;
      };
      // CONTROL: the copy holds what the client sent, and the contractor holds no seal (a canary, unverified).
      assert.equal((await owner!.query('SELECT contractor_verified FROM ideabook_items WHERE book_id = $1', [id])).rows[0].contractor_verified, true);
      assert.deepEqual([was.is_canary, was.s], [true, 'unverified']);
      assert.equal(made.json().photos[0].contractorVerified, false, 'N3 answered with the seal the client sent');
      assert.equal(await n2(), false, 'N2 drew the seal the client sent');
      await owner!.query(`UPDATE accounts SET is_canary = false, verification_status = 'verified', verified_at = now() WHERE id = $1`, [contractor.id]);
      assert.equal(await n2(), true, 'a contractor verified and listed today drew no seal');
    } finally {
      await owner!.query('UPDATE accounts SET is_canary = $2, verification_status = $3::verification_status, verified_at = $4 WHERE id = $1',
        [contractor.id, was.is_canary, was.s, was.verified_at]);
      await app.close();
    }
  });

  test('a save hands its caller the key immediate again, whether the save was kept or refused (0336)', async (t) => {
    if (needDb(t)) return;
    await owner!.query('DELETE FROM ideabooks WHERE account_id = $1', [me.id]);
    const img = (n: string) => `https://files.mokawlon.com/public/images/m${n}.webp`;
    const id = randomUUID();
    const as = { role: 'user', accountId: me.id, sessionId: await session(me) } as const;
    await withActor(pool!, as, (tx) => putIdeabook(tx, id, 'مفتاح', [{ imageUrl: img('1') }, { imageUrl: img('2') }]));
    // In the save's own transaction, after it: a statement that puts two photos on one ordinal is refused at that
    // statement, as before 0336 — not passed, to fail at the commit or never, because the save left the key deferred.
    // A kept save re-asks for IMMEDIATE before it releases its savepoint; a refused one rolls back to it, which
    // restores the mode it began with.
    const collide = (tx: Tx) => tx.query('UPDATE ideabook_items SET ordinal = 1 WHERE book_id = $1 AND ordinal = 2', [id])
      .then(() => null, (e: { code?: string; constraint?: string }) => ({ code: e.code, constraint: e.constraint }));
    const thenCollide = async (save: (tx: Tx) => ReturnType<typeof putIdeabook>) => {
      let seen: unknown = null;
      await withActor(pool!, as, async (tx) => {
        const out = await save(tx); seen = { outcome: out.outcome, collision: await collide(tx) };
        throw new Error('roll back');
      }).catch((e: Error) => { if (e.message !== 'roll back') throw e; });
      return seen;
    };
    const refused = { code: '23505', constraint: 'ideabook_items_pkey' };
    assert.deepEqual(await thenCollide((tx) => putIdeabook(tx, id, 'مفتاح', [{ imageUrl: img('2') }, { imageUrl: img('1') }])),
      { outcome: 'saved', collision: refused });
    assert.deepEqual(await thenCollide((tx) => putIdeabook(tx, id, 'مفتاح', [{ imageUrl: img('2') }, { imageUrl: img('1') }, { imageUrl: img('3'), contractorId: randomUUID() }])),
      { outcome: 'unknown_subject', collision: refused });
  });

  test('a new photo takes its contractor from its portfolio row: a contractorId sent beside it is not applied, a work the saver cannot see links none even then, and without a portfolioId the sent one stands (W-4d)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query('DELETE FROM ideabooks WHERE account_id = $1', [me.id]);
      const img = (n: string) => `https://files.mokawlon.com/public/images/w4d-${n}.webp`;
      const work = async (n: string, hidden: boolean) => (await owner!.query(
        `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, is_hidden)
         VALUES ($1, (SELECT coalesce(max(ordinal), 0) + 1 FROM contractor_portfolio WHERE account_id = $1), 'مطبخ', $2, $3) RETURNING id`,
        [contractor.id, img(n), hidden])).rows[0].id as string;
      const shown = await work('shown', false), hidden = await work('hidden', true);
      try {
        const id = randomUUID();
        const saved = await app.inject({ method: 'PUT', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers, payload: { title: 'روابط', items: [
          { imageUrl: img('shown'), portfolioId: shown, contractorId: other.id },
          { imageUrl: img('hidden'), portfolioId: hidden, contractorId: other.id },
          { imageUrl: img('none'), contractorId: other.id },
          { imageUrl: img('bare') },
        ] } });
        assert.equal(saved.statusCode, 200, saved.body);
        const links = (await owner!.query('SELECT image_url, contractor_id, portfolio_id FROM ideabook_items WHERE book_id = $1 ORDER BY ordinal', [id])).rows
          .map((r) => [String(r.image_url).split('/').pop(), r.contractor_id, r.portfolio_id]);
        assert.deepEqual(links, [
          ['w4d-shown.webp', contractor.id, shown],
          ['w4d-hidden.webp', null, hidden],
          ['w4d-none.webp', other.id, null],
          ['w4d-bare.webp', null, null],
        ]);
        // N3's answer says the same.
        assert.deepEqual(saved.json().photos.map((p: { contractorId: string | null }) => p.contractorId), [contractor.id, null, other.id, null]);
        // A work that is not there is still nobody's to name: the foreign key refuses it, as before, and the refusal names
        // the link as it was sent (W-4e) — the first refused, in the order sent; a photo before it, whole, refuses nothing.
        const missing = randomUUID(), nobody = randomUUID(), later = randomUUID();
        const put = (items: Record<string, unknown>[]) => app.inject({ method: 'PUT', url: `/api/v1/me/ideabooks/${randomUUID()}`, headers: me.headers, payload: { title: 'x', items } });
        const gone = await put([{ imageUrl: img('fine'), portfolioId: shown }, { imageUrl: img('gone'), portfolioId: missing, contractorId: contractor.id },
          { imageUrl: img('later'), portfolioId: later }]);
        assert.deepEqual([gone.statusCode, gone.json()], [409, { error: { code: 'conflict', reason: 'unknown_subject', portfolioId: missing } }]);
        const noOne = await put([{ imageUrl: img('nobody'), contractorId: nobody }]);
        assert.deepEqual([noOne.statusCode, noOne.json()], [409, { error: { code: 'conflict', reason: 'unknown_subject', contractorId: nobody } }]);
        // Dropping the named link and sending again saves: the client's retry.
        const again = await put([{ imageUrl: img('fine'), portfolioId: shown }, { imageUrl: img('gone'), portfolioId: null, contractorId: contractor.id }]);
        assert.equal(again.statusCode, 200);
      } finally {
        await owner!.query('DELETE FROM ideabooks WHERE account_id = $1', [me.id]);
        await owner!.query('DELETE FROM contractor_portfolio WHERE id = ANY ($1::uuid[])', [[shown, hidden]]);
      }
    } finally { await app.close(); }
  });

  test('N1 gives each book its Firestore-era id: the load\'s legacy_key, null for a book made since; only the caller\'s own books (W-4d)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query('DELETE FROM ideabooks WHERE account_id = ANY ($1::uuid[])', [[me.id, other.id]]);
      const made = randomUUID(), migrated = randomUUID(), theirs = randomUUID();
      for (const [who, id] of [[me, made], [me, migrated], [other, theirs]] as const) {
        assert.equal((await app.inject({ method: 'PUT', url: `/api/v1/me/ideabooks/${id}`, headers: who.headers, payload: { title: 'دفتر', items: [] } })).statusCode, 200);
      }
      // As the load sets it: the app role cannot write legacy_key (0150's lock).
      await owner!.query("UPDATE ideabooks SET legacy_key = 'lx3k9w2a' WHERE id = $1", [migrated]);
      await owner!.query("UPDATE ideabooks SET legacy_key = 'theirs01' WHERE id = $1", [theirs]);
      const items = (await app.inject({ method: 'GET', url: '/api/v1/me/ideabooks', headers: me.headers })).json().items as { id: string; legacyKey: unknown }[];
      assert.deepEqual(Object.fromEntries(items.map((b) => [b.id, b.legacyKey])), { [made]: null, [migrated]: 'lx3k9w2a' });
      // Asked with a picture, the same field rides along.
      const asked = (await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks?image=${encodeURIComponent('https://files.mokawlon.com/public/images/x.webp')}`, headers: me.headers })).json().items as { id: string; legacyKey: unknown }[];
      assert.equal(asked.find((b) => b.id === migrated)?.legacyKey, 'lx3k9w2a');
    } finally {
      await owner!.query('DELETE FROM ideabooks WHERE account_id = ANY ($1::uuid[])', [[me.id, other.id]]);
      await app.close();
    }
  });

  test('the shelf asked with a picture says which books hold it; without one, no holds; a bad picture or another key is 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query('DELETE FROM ideabooks WHERE account_id = $1', [me.id]);
      const pic = 'https://files.mokawlon.com/public/images/held.webp';
      const holding = randomUUID(), empty = randomUUID();
      for (const [id, items] of [[holding, [{ imageUrl: pic }]], [empty, [{ imageUrl: 'https://files.mokawlon.com/public/images/else.webp' }]]] as const) {
        assert.equal((await app.inject({ method: 'PUT', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers, payload: { title: 'دفتر', items } })).statusCode, 200);
      }
      const shelf = async (q: string) => app.inject({ method: 'GET', url: `/api/v1/me/ideabooks${q}`, headers: me.headers });
      const asked = (await shelf(`?image=${encodeURIComponent(pic)}`)).json().items as { id: string; holds?: boolean }[];
      assert.deepEqual(Object.fromEntries(asked.map((b) => [b.id, b.holds])), { [holding]: true, [empty]: false });
      const plain = (await shelf('')).json().items as Record<string, unknown>[];
      assert.equal(plain.length, 2); assert.ok(plain.every((b) => !('holds' in b)), 'holds answered when nobody asked');
      assert.equal((await shelf('?image=held.webp')).statusCode, 400, 'a picture that is not an https URL was taken');
      assert.equal((await shelf('?book=1')).statusCode, 400, 'an unknown key was ignored');
      // The other's shelf is not consulted: the same picture, asked by somebody holding nothing, is no book at all.
      assert.deepEqual((await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks?image=${encodeURIComponent(pic)}`, headers: other.headers })).json().items, []);
    } finally { await app.close(); }
  });
});
