// منصة مقاولون — D11 pages (D11-PAGE; rev11's FEATURE REVIEW 14, FR14-a), over HTTP and in core, against the database.
//
// GET /requests/:id/applications read the fifty newest quotes on the customer's own project and no more, though no door
// caps them (one a contractor), so the fifty-first could be neither seen nor accepted. This file pages a project of 53,
// five of them filed at one instant across the page break: page one fifty and a cursor, page two the rest and none,
// together every quote once, in the database's own order; a cursor this list did not mint — D19's, the bare shape,
// garbage — is 400 `bad_cursor`; a cursor of D11's on somebody else's project is that project's 404; and the plan's
// approved quote is found where D11's first page does not reach.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { approvedQuote, listQuotes, QUOTES_PAGE } from '../../core/src/application-read.ts';
import { encodeCursor } from '../../core/src/cursor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Built at runtime in the invented +96650000 range, so no phone-shaped digits sit in this file.
const PH = (n: number) => `+96650000${7360 + n}`;
const C = PH(1), X = PH(2);
const PHONES = [C, X];
const TAG = 'd11-page-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let c: Who, x: Who;
let project = '', other = '', approved = '';
const QUOTES = 53;

async function asLoader(work: () => Promise<void>): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await work();
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await asLoader(async () => {
    await owner!.query(`DELETE FROM applications WHERE request_id IN (SELECT id FROM requests WHERE slug LIKE $1)`, [`${TAG}%`]);
    await owner!.query(`DELETE FROM requests WHERE slug LIKE $1`, [`${TAG}%`]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1) OR legacy_phone LIKE $2', [PHONES, `${TAG}%`]);
  });
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });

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
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try { c = await signIn(C, 'عميل'); x = await signIn(X, 'عميل آخر'); } finally { await first.close(); }
    const req = async (who: Who, key: string) => (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
      VALUES ($1, $2, 'مشروع لصفحات العروض', 'open', now(), now()) RETURNING id`, [who.id, `${TAG}${key}`])).rows[0].id as string;
    project = await req(c, 'p'); other = await req(x, 'o');
    // 53 contractors, one quote each, as the loader brings them; 48..52 filed at one instant, so page one ends inside the
    // tie; the oldest, 53, approved — off page one, where the plan's seed once looked for it — and filed by the other
    // signed-in account, X, which row security lets read its own quote: approvedQuote's own check, not the policy, is
    // what keeps it from X.
    await asLoader(async () => {
      for (let g = 1; g <= QUOTES; g++) {
        const who = g === QUOTES ? x.id : (await owner!.query("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, false) RETURNING id",
          [`${TAG}c${g}`, `مقاول ${g}`])).rows[0].id as string;
        const at = g >= 48 && g <= 52 ? "now() - interval '48 minutes'" : `now() - interval '${g} minutes'`;
        // An approved quote carries when it was decided (applications_check2).
        const id = (await owner!.query(`INSERT INTO applications (request_id, contractor_id, message, price, status, filed_at, decided_at)
          VALUES ($1, $2, $3, $4, $5, date_trunc('second', ${at}) + interval '0.123456 seconds', $6) RETURNING id`,
          [project, who, `عرض ${g}`, 1000 + g, g === QUOTES ? 'approved' : 'pending', g === QUOTES ? new Date() : null])).rows[0].id as string;
        if (g === QUOTES) approved = id;
      }
    });
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const page = (app: ReturnType<typeof serve>, who: Who, id: string, q = '') =>
  app.inject({ method: 'GET', url: `/api/v1/requests/${id}/applications${q}`, headers: who.headers });
/** The project's quotes as the database orders them, by their own words: what page one and two must be, in turn. */
const ORDER = () => owner!.query(`SELECT message FROM applications WHERE request_id = $1 ORDER BY filed_at DESC, id DESC`, [project])
  .then((r) => r.rows.map((row) => row.message as string));

describe('D11 pages (D11-PAGE)', () => {
  test('fifty, then the rest: every quote once, in the database\'s order, across a tie at the break', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.equal(QUOTES_PAGE, 50);
      const one = await page(app, c, project);
      assert.equal(one.statusCode, 200, one.body);
      const a = one.json() as { items: { message: string }[]; nextCursor: string | null };
      assert.equal(a.items.length, 50);
      assert.equal(typeof a.nextCursor, 'string');
      const two = await page(app, c, project, `?cursor=${encodeURIComponent(a.nextCursor!)}`);
      assert.equal(two.statusCode, 200, two.body);
      const b = two.json() as { items: { message: string }[]; nextCursor: string | null };
      assert.equal(b.items.length, QUOTES - 50);
      assert.equal(b.nextCursor, null);
      const order = await ORDER();
      assert.deepEqual([...a.items, ...b.items].map((q) => q.message), order, 'by place: page one then page two is the database\'s order');
      assert.equal(new Set(order.slice(47, 52)).size, 5, 'CONTROL: five quotes share the instant at the break');
      // A smaller page asks the same order.
      const ten = (await page(app, c, project, '?limit=10')).json() as { items: { message: string }[]; nextCursor: string | null };
      assert.deepEqual(ten.items.map((q) => q.message), order.slice(0, 10));
      assert.equal(typeof ten.nextCursor, 'string');
    } finally { await app.close(); }
  });

  test('a cursor this list did not mint is 400 `bad_cursor` — D19\'s, the bare shape, an envelope for no order, garbage — and nothing past it is read', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const at = '2026-01-01 00:00:00.123456+00', id = '01890a5d-ac96-774b-bcce-b30209a00996';
      for (const [what, cursor] of [['D19\'s', encodeCursor('filed', at, id)], ['the bare shape', encodeCursor(null, at, id)],
        ['another own list\'s', encodeCursor('D9', at, id)], ['garbage', 'not-a-cursor']] as const) {
        const res = await page(app, c, project, `?cursor=${encodeURIComponent(cursor)}`);
        assert.deepEqual([res.statusCode, (res.json() as { error: { code: string } }).error.code], [400, 'bad_cursor'], what);
      }
      // D11's own cursor, on somebody else's project: that project's 404, the same as no project.
      const mine = (await page(app, c, project)).json() as { nextCursor: string };
      const theirs = await page(app, c, other, `?cursor=${encodeURIComponent(mine.nextCursor)}`);
      assert.equal(theirs.statusCode, 404);
      assert.equal((await page(app, x, project)).statusCode, 404, 'another customer pages this project');
    } finally { await app.close(); }
  });

  test('the approved quote is found where page one does not reach it, for the customer alone', async (t) => {
    if (needDb(t)) return;
    const session = async (who: Who) => ({ role: 'user' as const, accountId: who.id,
      sessionId: (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string });
    const first = await withActor(pool!, await session(c), (tx) => listQuotes(tx, project));
    assert.ok(first && !first.items.some((q) => q.id === approved), 'CONTROL: the approved quote is past page one');
    const won = await withActor(pool!, await session(c), (tx) => approvedQuote(tx, project));
    assert.equal(won?.id, approved);
    assert.equal(won?.status, 'approved');
    // CONTROL: X, the winning contractor, reads its own quote under row security; approvedQuote still answers none.
    const own = await withActor(pool!, await session(x), (tx) => tx.query('SELECT 1 FROM applications WHERE id = $1', [approved]));
    assert.equal(own.rows.length, 1, 'CONTROL: the policy lets the winner read its quote');
    assert.equal(await withActor(pool!, await session(x), (tx) => approvedQuote(tx, project)), null, 'the winner read it on a project not its own');
  });

  test('D11 answers the accepted quote on every page, as its own row reads, and null where none is: the app finds the hire off page one', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      type Page = { items: Record<string, unknown>[]; nextCursor: string | null; approved: Record<string, unknown> | null };
      const one = (await page(app, c, project)).json() as Page;
      assert.ok(!one.items.some((q) => q.id === approved), 'CONTROL: the accepted quote is past page one');
      const two = (await page(app, c, project, `?cursor=${encodeURIComponent(one.nextCursor!)}`)).json() as Page;
      const row = two.items.find((q) => q.id === approved);
      assert.ok(row, 'CONTROL: page two lists it');
      for (const [which, p] of [['page one', one], ['page two', two]] as const) {
        assert.deepEqual(p.approved, row, `${which}: \`approved\` is the row as the list answers it, no field more or less`);
      }
      assert.equal('proposedBy' in (one.approved!.visit as object), false, 'the visit says who proposed it relative to the caller only');
      // X's own project has no quote: no accepted one, and the field is there to say so.
      const none = (await page(app, x, other)).json() as Page;
      assert.deepEqual([none.items.length, 'approved' in none, none.approved], [0, true, null]);
    } finally { await app.close(); }
  });
});
