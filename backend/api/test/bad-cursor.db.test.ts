// منصة مقاولون — every paged route answers a cursor it did not mint with 400 `bad_cursor` (NIT-2, rev11's).
//
// The app shows «تعذر تحميل المزيد، أعد فتح الصفحة» for `bad_cursor` (api_messages.dart), and for no other code.
// Five routes answered `validation_failed` instead — chats, the inbox and the three moderator queues — so a phone
// that sent back a cursor the server would not take was told «أحد الحقول غير صحيح», a form's sentence on a list.
// Each route's own file held a status at most, and nothing held the CODE across the set. So this reads the set from
// the built server (every GET whose querystring declares `cursor`) and asks each, as a caller it serves, for a page
// after a cursor no route minted. A paged route added later joins the walk by declaring `cursor`, and one whose
// path this file cannot fill fails here until it can.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';
import type { RouteOptions } from 'fastify';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { encodeCursor, BadCursorError } from '../../core/src/cursor.ts';
import { BadCursorError as InboxBadCursor } from '../../core/src/notifications.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt. The contractor never signs in, so it has a tag, not a phone.
const MODERATOR = '+966552170360';
const PHONES = [MODERATOR];
const TAG = 'nit2-bad-cursor-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
let headers: Record<string, string> = {}, contractor = '', project = '';
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM requests WHERE customer_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1) OR legacy_phone LIKE $2', [PHONES, `${TAG}%`]);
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
    // One caller every route serves: a moderator elevated on this sign-in, who is also an ordinary signed-in account.
    const id = (await owner.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مشرف', true) RETURNING id", [MODERATOR])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: MODERATOR }, headers: APP });
    const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: MODERATOR, code: sent.get(MODERATOR) }, headers: APP })).json();
    assert.ok(d.accessToken, `the moderator never signed in: ${JSON.stringify(d)}`);
    headers = { ...APP, authorization: `Bearer ${d.accessToken}` };
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
    const session = (await owner.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id, session]);
    // A contractor the directory lists — an ordinary account (the directory leaves canaries out) with a profile — for the
    // two pages under a contractor's address. Brought as the loader brings a legacy one: an ordinary account otherwise
    // signs up with a number it can prove, and this one never signs in.
    await owner.query('BEGIN');
    try {
      await owner.query("SELECT set_config('app.role', 'etl', true)");
      contractor = (await owner.query("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'مقاول', false) RETURNING id", [`${TAG}contractor`])).rows[0].id as string;
      await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
      await owner.query('COMMIT');
    } catch (e) { await owner.query('ROLLBACK'); throw e; }
    // A project of the caller's own, for D11, the quotes on one's own project (D11-PAGE), which is nobody else's to page.
    project = (await owner.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
      VALUES ($1, $2, 'مشروع لصفحات العروض', 'open', now(), now()) RETURNING id`, [id, `${TAG}project`])).rows[0].id as string;
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

// THE SET, from the definer: every GET the server registers whose querystring declares `cursor`. A route paging by
// another name (J4's `before`, a message's id held to the uuid pattern by its schema) is not in it, by design.
const routes: RouteOptions[] = [];
buildServer({ probes: [], keys: [], onRoute: (r) => { routes.push(r); } });
type Query = { querystring?: { properties?: Record<string, { maxLength?: number }> } };
const cursorOf = (r: RouteOptions) => ((r.schema ?? {}) as Query).querystring?.properties?.cursor;
const paged = routes.filter((r) => [r.method].flat().includes('GET') && cursorOf(r) !== undefined);

/** The route's address with its path filled, or null for a parameter this file has no value for. */
const address = (url: string): string | null => {
  const filled = url.replace('/requests/:slugOrId/poster-reviews', `/requests/${project}/poster-reviews`)
    .replace('/profiles/:door/:key', `/profiles/by-request/${project}`)
    .replace(':slugOrId', contractor).replace('/requests/:id/applications', `/requests/${project}/applications`);
  return filled.includes(':') ? null : filled;
};

// Two cursors no route minted: text that is no cursor at all, and a well-formed envelope for an order no route has,
// under a key each order's check would take and an id of the right shape — so what refuses it is the route.
//
// DECLARED LIMIT: a cursor longer than the route's schema allows (`maxLength`: 36 on the inbox, which pages by a
// uuid; 200 or 400 elsewhere) is refused by the schema before the route runs, as `validation_failed`, on every route
// alike. The envelope is longer than the inbox's 36, so there it is that answer; the walk says which it expects by
// the route's own bound, and asks every route one character past its bound as well.
const CRAFTED: Record<string, string> = {
  'not a cursor': 'garbage',
  'an envelope for no route\'s order': encodeCursor('no-such-order', '2026-01-01 00:00:00+00', '0192f4c1-7b3e-7cde-8a11-0000000000a1'),
};

// NO EXCEPTION. C1 started again at page one for a cursor it could not read, and was declared here as the one
// exception, pinned by behaviour, until NIT-2b made it refuse as the rest do: the app appends a page under the rows it
// already shows, so a page one there repeated the directory from the top.

describe('a cursor no route minted is 400 `bad_cursor` on every paged route (NIT-2)', () => {
  test('THE SET: the walk saw exactly the twenty-eight paged routes, the five that answered `validation_failed` among them', () => {
    // Written out by route and method, never derived (rev11's N-a): a floor let a route leave the set unseen — its
    // `cursor` renamed, it stopped being walked and nothing failed. A route that leaves or joins changes this list,
    // and whoever changes it reads the new one.
    const urls = paged.map((r) => r.url);
    assert.deepEqual(paged.map((r) => `${[r.method].flat().join(',')} ${r.url}`).sort(), [
      // G5 (0379): the four queues' history tabs page by `cursor` too; on pending, a cursor is one no route minted.
      'GET /api/v1/admin/ads', 'GET /api/v1/admin/complaints', 'GET /api/v1/admin/listings', 'GET /api/v1/admin/properties',
      'GET /api/v1/admin/reports', 'GET /api/v1/admin/requests', 'GET /api/v1/admin/verification', 'GET /api/v1/chats',
      'GET /api/v1/contractors', 'GET /api/v1/contractors/:slugOrId/photos', 'GET /api/v1/contractors/:slugOrId/reviews',
      'GET /api/v1/ideas', 'GET /api/v1/listings', 'GET /api/v1/me/ads', 'GET /api/v1/me/listings', 'GET /api/v1/me/offers',
      'GET /api/v1/me/properties',
      // S-R (0410): the caller's own ratings page, one cursor name per kind.
      'GET /api/v1/me/ratings',
      'GET /api/v1/me/requests', 'GET /api/v1/notifications',
      // S-C2 (0429): what the person publishes, through the same doors; one cursor name per door, key and list.
      'GET /api/v1/profiles/:door/:key/listings', 'GET /api/v1/profiles/:door/:key/projects',
      'GET /api/v1/profiles/:door/:key/properties',
      // S-C1 (0427): a person's public ratings page, through a thing; one cursor name per door, key and kind.
      'GET /api/v1/profiles/:door/:key/ratings',
      'GET /api/v1/properties',
      'GET /api/v1/requests', 'GET /api/v1/requests/:id/applications',
      // G2's list (0391): a project customer's ratings, further down.
      'GET /api/v1/requests/:slugOrId/poster-reviews',
    ]);
    for (const u of ['/api/v1/chats', '/api/v1/notifications', '/api/v1/admin/complaints', '/api/v1/admin/reports', '/api/v1/admin/verification']) {
      assert.ok(urls.includes(u), `${u} is not in the walk`);
    }
    assert.ok(!urls.includes('/api/v1/chats/:id/messages'), 'J4 pages by `before`, and is not a cursor route');
  });

  test('EACH paged route DECLARES the 400 it answers, by a shape naming `code`', () => {
    // An undeclared status is serialised by no schema at all (server.ts, at ERROR_ONLY), so a route that answered
    // `bad_cursor` without declaring a 400 would be right on the wire by luck. C1 declared none until NIT-2b.
    type Declared = { response?: Record<string, { properties?: { error?: { properties?: Record<string, unknown> } } }> };
    const undeclared = paged.filter((r) => !((r.schema ?? {}) as Declared).response?.['400']?.properties?.error?.properties?.code)
      .map((r) => r.url);
    assert.deepEqual(undeclared, []);
  });

  test('ONE CLASS: no module here declares a `BadCursorError` but cursor.ts, and the inbox exports cursor.ts\'s', () => {
    // The wire cannot show this: the inbox's route caught its own copy, so it answered 400 either way. What a second
    // class costs is a handler checking the other one, which answers 500 (cursor.ts's note on the class).
    const declared: string[] = [];
    for (const dir of ['../../core/src/', '../src/']) {
      const root = new URL(dir, import.meta.url);
      for (const f of readdirSync(root, { recursive: true }) as string[]) {
        if (!f.endsWith('.ts')) continue;
        if (/\bclass\s+BadCursorError\b/.test(readFileSync(new URL(f, root), 'utf8'))) declared.push(`${dir}${f}`);
      }
    }
    assert.deepEqual(declared, ['../../core/src/cursor.ts']);
    assert.equal(InboxBadCursor, BadCursorError, 'notifications.ts exports a class of its own');
  });

  test('EACH paged route, as a caller it serves: page one is 200 (the control), each crafted cursor within its bound is 400 `bad_cursor`, and past it the schema\'s `validation_failed`', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    try {
      const wrong: string[] = [];
      for (const r of paged) {
        const at = address(r.url);
        if (at === null) { wrong.push(`${r.url}: a path parameter this file cannot fill`); continue; }
        // THE CONTROL: the caller reaches the page, so a 400 below is the cursor's and nothing else's.
        const one = await app.inject({ method: 'GET', url: at, headers });
        if (one.statusCode !== 200) { wrong.push(`${r.url}: page one answered ${one.statusCode} ${one.body}`); continue; }
        const bound = cursorOf(r)?.maxLength;
        if (bound === undefined) { wrong.push(`${r.url}: its cursor declares no maxLength`); continue; }
        const asked = { ...CRAFTED, 'one character past the bound': 'x'.repeat(bound + 1) };
        let reached = 0;
        for (const [what, cursor] of Object.entries(asked)) {
          const res = await app.inject({ method: 'GET', url: `${at}?cursor=${encodeURIComponent(cursor)}`, headers });
          const code = res.statusCode === 400 ? (res.json() as { error?: { code?: string } }).error?.code : undefined;
          if (cursor.length > bound) {
            if (res.statusCode !== 400 || code !== 'validation_failed') wrong.push(`${r.url}, ${what}: ${res.statusCode} ${res.body}, not 400 validation_failed`);
            continue;
          }
          reached++;
          if (res.statusCode !== 400 || code !== 'bad_cursor') wrong.push(`${r.url}, ${what}: ${res.statusCode} ${res.body}, not 400 bad_cursor`);
        }
        if (reached === 0) wrong.push(`${r.url}: no crafted cursor fits its bound, so none reached the route`);
      }
      assert.deepEqual(wrong, [], `a paged route answered otherwise:\n  ${wrong.join('\n  ')}`);
    } finally { await app.close(); }
  });
});
