// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A late press on a queue item a colleague already decided is refused (pwR5-Q3a), over HTTP, against the database, on all seven decision routes.
//
// THE OWNER, 28 Nov 2026, option (a): no notice to the other moderators; the server refuses the late press, 409 `conflict`, reason `state_changed`; the decision carries the status the
// moderator SAW (`seenStatus`); nothing is written and nobody is told. What the helper answers is proved against the database in `backend/db/test/0535_…test.mjs`; THIS file proves the
// ROUTES: that each door asks it, that the refusal is the wire's, and — read in the item owner's own `notifications`, after writes made the way production makes them (never in ETL
// mode, where every notice is skipped and a «tells nobody» test stays green for the wrong reason, LESSONS 12 Nov) — that a refused press leaves the owner told ONCE.
//   per queue   A decides; B's late press is 409 and the row, the owner's inbox and the outbox are A's alone; the CONTROLS: a takedown that saw the new state passes (the owner told again),
//               a press that said nothing re-decides as before (the opt-in); A's own press replayed (its answer lost) is the quiet success; a colleague's identical decision is still refused
//   the race    two moderators released together on one row: ONE 200 and ONE 409, the owner told once; the waiter is the racing call itself
//   the wire    an unknown `seenStatus` is a 400; a key with no row is the door's own 404
//   by queue    a project that left review is 409 where no `seenStatus` is the door's 404; a report's stale dismissal leaves «resolved + took down»; a complaint: the closed case keeps
//               `closed`, the quiet no-op stays, a tied moderator's stale press is `state_changed` BEFORE `routed`; a verification: `replaced` still wins
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { moderationState } from '../../core/src/moderation-state.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; phone: string; headers: Record<string, string> };
let m1: Who, m2: Who, tied: Who;
let city = 0, region = 0;
let seq = 0;
// Built, never typed: the prefix is seven digits, so no nine-digit run of a mobile number is written in this file (backend/etl/fixtures/known-numbers.txt).
const PREFIX = '+9665535';
const phoneOf = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone LIKE $1) OR key LIKE $1 OR key = '127.0.0.1'", [`${PREFIX}%`]);
  await owner!.query('DELETE FROM otp_requests WHERE phone LIKE $1', [`${PREFIX}%`]);
  // A register whose rows can be deleted is not a register: only the loader's role may, so the cleanup says so, in one transaction (the same way complaints-admin.db.test.ts does).
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE complainant_phone LIKE $1 OR against_phone LIKE $1)', [`${PREFIX}%`]);
    await owner!.query('DELETE FROM complaint_evidence WHERE complaint_id IN (SELECT id FROM complaints WHERE complainant_phone LIKE $1 OR against_phone LIKE $1)', [`${PREFIX}%`]);
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'complaint' AND aggregate_id IN (SELECT id::text FROM complaints WHERE complainant_phone LIKE $1 OR against_phone LIKE $1)", [`${PREFIX}%`]);
    await owner!.query('DELETE FROM complaints WHERE complainant_phone LIKE $1 OR against_phone LIKE $1', [`${PREFIX}%`]);
    await owner!.query('DELETE FROM accounts WHERE phone LIKE $1', [`${PREFIX}%`]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const signIn = async (first: Server, name: string, moderator: boolean): Promise<Who> => {
  const phone = phoneOf();
  const id = (await owner!.query('INSERT INTO accounts (phone, name, city_id, is_canary) VALUES ($1, $2, $3, true) RETURNING id', [phone, name, city])).rows[0].id as string;
  await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
  const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
  assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
  if (moderator) {
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
    const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [id])).rows[0].id;
    await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')", [id, session]);
  }
  return { id, phone, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
};
// An item's owner, a reporter, a contractor, a complainant: people who never press a moderation button, so they need no sign-in (and no OTP cooldown). Each item gets its OWN, so an inbox read is that item's.
const newOwner = async (name: string): Promise<Who> => {
  const phone = phoneOf();
  const id = (await owner!.query('INSERT INTO accounts (phone, name, city_id, is_canary) VALUES ($1, $2, $3, true) RETURNING id', [phone, name, city])).rows[0].id as string;
  return { id, phone, headers: {} };
};
before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, c) => { sent.set(p, c); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    await owner.query("SET lock_timeout = '30s'");
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    const c = (await owner.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'")).rows[0];
    city = Number(c.id); region = Number(c.region_id);
    const first = serve();
    m1 = await signIn(first, 'مشرف أ', true); m2 = await signIn(first, 'مشرف ب', true); tied = await signIn(first, 'مشرف مرتبط', true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; issues?: string[] } } }) => ({ status: res.statusCode, ...res.json().error });
const STALE = { status: 409, code: 'conflict', reason: 'state_changed' };

// ---- the seven kinds, made the way their owners make them, and decided through the route the app calls ----
type Item = { id: string; key: string; ownerId: string };
const photos = async (table: string, fk: string, id: string, n: number) => { for (let i = 1; i <= n; i++) await owner!.query(`INSERT INTO ${table} (${fk}, ordinal, url) VALUES ($1, $2, $3)`, [id, i, `https://x/${i}.webp`]); };
async function insertWithPhotos(sql: string, params: unknown[], table: string, fk: string, n: number): Promise<string> {
  await owner!.query('BEGIN');
  try { const id = (await owner!.query(sql, params)).rows[0].id as string; await photos(table, fk, id, n); await owner!.query('COMMIT'); return id; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const MAKE: Record<string, () => Promise<Item>> = {
  async listing() {
    const seller = await newOwner('صاحب');
    const id = await insertWithPhotos(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, city_id, region_id, price)
      VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', $3, $4, 22) RETURNING id`, [seller.id, `l-${process.pid}-${++seq}`, city, region], 'listing_images', 'listing_id', 1);
    return { id, key: id, ownerId: seller.id };
  },
  async property() {
    const seller = await newOwner('صاحب');
    const expiry = (await owner!.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'YYYY-MM-DD') AS v`)).rows[0].v;
    const id = await insertWithPhotos(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id, price, area, ad_license_number, ad_license_expiry)
      VALUES ($1, $2, 'فيلا للبيع بحي الملقا', 'villa', 'sale', 'sale', $3, $4, 2500000, 400, '7200012345', $5) RETURNING id`, [seller.id, `p-${process.pid}-${++seq}`, city, region, expiry], 'property_images', 'property_id', 3);
    return { id, key: id, ownerId: seller.id };
  },
  async ad() {
    const seller = await newOwner('صاحب');
    const id = (await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
      VALUES ($1, $2, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4) RETURNING id`, [seller.id, `ad-${process.pid}-${++seq}`, city, region])).rows[0].id as string;
    return { id, key: id, ownerId: seller.id };
  },
  async request() {
    const seller = await newOwner('صاحب');
    const id = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, city_id, budget_max)
      VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'pending', $3, 60000) RETURNING id`, [seller.id, `rq-${process.pid}-${++seq}`, city])).rows[0].id as string;
    return { id, key: id, ownerId: seller.id };
  },
};
const URL_OF: Record<string, (k: string) => string> = {
  listing: (k) => `/api/v1/admin/listings/${k}/decision`, property: (k) => `/api/v1/admin/properties/${k}/decision`, ad: (k) => `/api/v1/admin/ads/${k}/decision`, request: (k) => `/api/v1/admin/requests/${k}/decision`,
  report: (k) => `/api/v1/admin/reports/${k}/resolve`, verification: (k) => `/api/v1/admin/verification/${k}/decision`, complaint: (k) => `/api/v1/admin/complaints/${k}/decision`,
};
const press = (app: Server, kind: string, who: Who, key: string, body: object) => app.inject({ method: 'POST', url: URL_OF[kind]!(key), headers: who.headers, payload: body });
const TABLE: Record<string, [string, string, string]> = {   // table, key column, status column
  listing: ['listings', 'id', 'status'], property: ['properties', 'id', 'status'], ad: ['sponsored_ads', 'id', 'status'], request: ['requests', 'id', 'status'],
};
const RUN: Record<string, string> = { listing: 'expires_at', property: 'expires_at', ad: 'expires_at', request: 'published_at' };
const rowOf = async (kind: string, key: string) => {
  const [t, k] = TABLE[kind]!;
  return (await owner!.query(`SELECT status::text AS status, review_note, reviewed_by, reviewed_at, ${RUN[kind]} AS run FROM ${t} WHERE ${k} = $1`, [key])).rows[0] as
    { status: string; review_note: string | null; reviewed_by: string | null; reviewed_at: Date | null; run: Date | null };
};
const inbox = async (who: string) => (await owner!.query('SELECT title, body, type::text AS type FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows as { title: string; body: string; type: string }[];
const outboxCount = async () => Number((await owner!.query('SELECT count(*) AS n FROM outbox')).rows[0].n);
// What a queue's decision means for each kind: the words of an approval and of a refusal, and the status the colleague moves it to.
const ACCEPT: Record<string, string> = { listing: 'approved', property: 'approved', ad: 'approved', request: 'open' };
const REFUSE = 'rejected';
const PENDING = 'pending';

for (const kind of ['listing', 'property', 'ad', 'request']) {
  describe(`${kind}: a late press on an item a colleague decided`, () => {
    test(`B's reject, which saw it waiting, is 409 state_changed: the row, the owner's inbox and the outbox are A's alone; the owner is told ONCE`, async (t) => {
      if (needDb(t)) return; const app = serve();
      try {
        const it = await MAKE[kind]!();
        const a = await press(app, kind, m1, it.key, { status: ACCEPT[kind], seenStatus: PENDING });
        assert.equal(a.statusCode, 200, a.body);
        const before = { row: await rowOf(kind, it.key), told: await inbox(it.ownerId), out: await outboxCount() };
        assert.equal(before.row.status, ACCEPT[kind]);
        assert.equal(before.row.reviewed_by, m1.id);
        assert.equal(before.told.filter((n) => n.type === 'moderation').length, 1, 'CONTROL: A\'s decision told the owner once');
        const late = await press(app, kind, m2, it.key, { status: REFUSE, note: 'قرار متأخر', seenStatus: PENDING });
        assert.deepEqual(refusal(late), STALE);
        const after = { row: await rowOf(kind, it.key), told: await inbox(it.ownerId), out: await outboxCount() };
        assert.deepEqual(after.row, before.row, 'the row still holds A\'s status, note, decider and run');
        assert.deepEqual(after.told, before.told, 'the owner\'s inbox is unchanged: nothing written, nobody told');
        assert.equal(after.out, before.out, 'no outbox row from B');
      } finally { await app.close(); }
    });

    test(`CONTROLS: a takedown that saw the published state passes and tells the owner again; a press that said nothing re-decides as before (the opt-in); an unknown seenStatus is 400`, async (t) => {
      if (needDb(t)) return; const app = serve();
      try {
        const it = await MAKE[kind]!();
        assert.equal((await press(app, kind, m1, it.key, { status: ACCEPT[kind], seenStatus: PENDING })).statusCode, 200);
        // The takedown from «المنشورة»: B saw it approved (published), so he is not stale, and the owner is told a second time, in B's words.
        const down = await press(app, kind, m2, it.key, { status: REFUSE, note: 'مخالف', seenStatus: ACCEPT[kind] });
        assert.equal(down.statusCode, 200, down.body);
        // MC-S2 (0533): the takedown of a PUBLISHED project is a CANCEL (closed, hidden by the cancel), which no queue re-decides; the other three kinds are «rejected» as before.
        const cancelled = kind === 'request';
        assert.equal((await rowOf(kind, it.key)).status, cancelled ? 'closed' : REFUSE);
        assert.equal((await rowOf(kind, it.key)).reviewed_by, m2.id);
        assert.equal((await inbox(it.ownerId)).filter((n) => n.type === 'moderation').length, 2, 'the takedown told the owner a second time');
        // A press with NO seenStatus (the paused site, an older build) keeps today's door: it re-decides what a colleague decided. A cancelled project is no row to that door (404), so a project's
        // re-decision is shown on one that was only REFUSED (never published, so no cancel).
        if (cancelled) assert.deepEqual(refusal(await press(app, kind, m1, it.key, { status: ACCEPT[kind] })), { status: 404, code: 'not_found' }, 'the cancelled project is no row to the door');
        const redo = cancelled ? await MAKE[kind]!() : it;
        if (cancelled) assert.equal((await press(app, kind, m2, redo.key, { status: REFUSE, seenStatus: PENDING })).statusCode, 200, 'the first refusal of a project never published needs no note');
        const old = await press(app, kind, m1, redo.key, { status: ACCEPT[kind] });
        assert.equal(old.statusCode, 200, old.body);
        assert.equal((await rowOf(kind, redo.key)).status, ACCEPT[kind], 'the guard is the field, not the route');
        // On the wire.
        assert.equal((await press(app, kind, m1, it.key, { status: ACCEPT[kind], seenStatus: 'archived' })).statusCode, 400, 'an unknown seenStatus is refused');
        assert.deepEqual(refusal(await press(app, kind, m1, '01890a5d-ac96-774b-bcce-b30209a00999', { status: ACCEPT[kind], seenStatus: PENDING })), { status: 404, code: 'not_found' }, 'a key with no row is the door\'s own 404');
      } finally { await app.close(); }
    });

    test(`A's OWN press replayed (its answer was lost) is the quiet success: 200, the owner's inbox and the run unchanged; a COLLEAGUE's identical decision is still 409`, async (t) => {
      if (needDb(t)) return; const app = serve();
      try {
        const it = await MAKE[kind]!();
        const first = await press(app, kind, m1, it.key, { status: ACCEPT[kind], seenStatus: PENDING });
        assert.equal(first.statusCode, 200, first.body);
        const before = { row: await rowOf(kind, it.key), told: await inbox(it.ownerId), out: await outboxCount() };
        const again = await press(app, kind, m1, it.key, { status: ACCEPT[kind], seenStatus: PENDING });
        assert.equal(again.statusCode, 200, `the replay: ${again.body}`);
        assert.equal(again.json().status, ACCEPT[kind]);
        assert.deepEqual({ row: await rowOf(kind, it.key), told: await inbox(it.ownerId), out: await outboxCount() }, before, 'the replay wrote nothing and told nobody');
        // WRONG PICK: the same words from M2, who did not decide it.
        assert.deepEqual(refusal(await press(app, kind, m2, it.key, { status: ACCEPT[kind], seenStatus: PENDING })), STALE);
        // And his own press that asks for something else is not a replay.
        assert.deepEqual(refusal(await press(app, kind, m1, it.key, { status: REFUSE, seenStatus: PENDING })), STALE);
        assert.deepEqual({ row: await rowOf(kind, it.key), told: await inbox(it.ownerId) }, { row: before.row, told: before.told });
      } finally { await app.close(); }
    });

    test(`THE RACE: two moderators, both seeing it waiting, released together on one row: exactly ONE 200 and ONE 409, and the owner is told once`, async (t) => {
      if (needDb(t)) return; const app = serve();
      try {
        const it = await MAKE[kind]!();
        const [table, col] = TABLE[kind]!;
        // The row is held by an owner transaction, so BOTH requests reach the database and wait there; releasing it starts them together. The waiter is the racing call itself.
        await owner!.query('BEGIN');
        let held = true;
        try {
          await owner!.query(`SELECT 1 FROM ${table} WHERE ${col} = $1 FOR UPDATE`, [it.key]);
          const a = press(app, kind, m1, it.key, { status: ACCEPT[kind], seenStatus: PENDING });
          const b = press(app, kind, m2, it.key, { status: REFUSE, note: 'رفض', seenStatus: PENDING });
          let waiting = 0;
          for (let i = 0; i < 80 && waiting < 2; i++) {
            waiting = Number((await owner!.query("SELECT count(*) AS n FROM pg_locks WHERE NOT granted")).rows[0].n);
            if (waiting < 2) await new Promise((r) => setTimeout(r, 100));
          }
          assert.ok(waiting >= 2, `only ${waiting} request(s) were waiting on the row`);
          await owner!.query('COMMIT'); held = false;
          const out = await Promise.all([a, b]);
          const codes = out.map((r) => r.statusCode).sort();
          assert.deepEqual(codes, [200, 409], `one decided, one refused: ${out.map((r) => r.body).join(' | ')}`);
          const loser = out.find((r) => r.statusCode === 409)!;
          assert.deepEqual(refusal(loser), STALE);
          assert.equal((await inbox(it.ownerId)).filter((n) => n.type === 'moderation').length, 1, 'the owner is told once: by whoever won');
        } finally { if (held) await owner!.query('ROLLBACK'); }
      } finally { await app.close(); }
    });
  });
}

// The core function itself, asked directly as the moderator the routes ask it as (the routes above prove each door; this proves what the function says, and that a wrong answer is not swallowed).
describe('core: moderationState', () => {
  test('as an elevated moderator it answers holds, changed and none for a real item, and a wrong word from the database is an error, never a silent «go on»', async (t) => {
    if (needDb(t)) return;
    const it = await MAKE.ad!();
    const sessionId = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [m1.id])).rows[0].id as string;
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.account_id', $1, true), set_config('app.role', 'user', true), set_config('app.session_id', $2, true)`, [m1.id, sessionId]);
      assert.equal(await moderationState(client, 'ad', it.id, 'pending', { status: 'approved' }), 'holds', 'it still waits, as he saw it');
      assert.equal(await moderationState(client, 'ad', it.id, 'approved', { status: 'rejected' }), 'changed', 'he saw it approved, it waits: it moved');
      assert.equal(await moderationState(client, 'ad', '01890a5d-ac96-774b-bcce-b30209a00999', 'pending', { status: 'approved' }), 'none', 'no such row: the door answers its own 404');
      await assert.rejects(() => moderationState(client, 'ad', it.id, 'pending', { status: 'approved' }).then(() => moderationState(client, 'nonsense' as never, it.id, 'pending', { status: 'approved' })), /22023|seven names/, 'a kind that is none of the seven is an error');
    } finally { await client.query('ROLLBACK').catch(() => {}); client.release(); }
    const odd = { query: async () => ({ rows: [{ state: 'maybe' }] }) } as never;
    await assert.rejects(() => moderationState(odd, 'ad', it.id, 'pending', { status: 'approved' }), /answered 'maybe'/);
  });
});

describe('project: it left review since', () => {
  test('a project that went on to «inProgress» is 409 state_changed for a press that saw it open, and the door\'s own 404 for a press that said nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const it = await MAKE.request!();
      await owner!.query("UPDATE requests SET status = 'open', published_at = now() WHERE id = $1", [it.id]);
      await owner!.query("UPDATE requests SET status = 'inProgress' WHERE id = $1", [it.id]);
      assert.deepEqual(refusal(await press(app, 'request', m1, it.key, { status: REFUSE, note: 'x', seenStatus: 'open' })), STALE);
      assert.deepEqual(refusal(await press(app, 'request', m1, it.key, { status: REFUSE, note: 'x' })), { status: 404, code: 'not_found' }, 'with no seenStatus: today\'s door, today\'s 404');
    } finally { await app.close(); }
  });

  test('A takes an open project down (MC-S2: a cancel) or refuses a waiting one; B, who saw it before, presses «open» from a stale row: refused, the project is as A left it, and the customer is told once (A\'s)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const status = async (id: string) => (await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s as string;
      // A published project taken down: MC-S2 cancels it («closed»), and B who saw it open is stale.
      const it = await MAKE.request!();
      assert.equal((await press(app, 'request', m1, it.key, { status: 'open', seenStatus: 'pending' })).statusCode, 200);
      assert.equal((await press(app, 'request', m1, it.key, { status: 'rejected', note: 'تفاصيل غير كافية', seenStatus: 'open' })).statusCode, 200);
      const before = await inbox(it.ownerId);
      assert.deepEqual(refusal(await press(app, 'request', m2, it.key, { status: 'open', seenStatus: 'open' })), STALE);
      assert.deepEqual(await inbox(it.ownerId), before);
      assert.equal(await status(it.id), 'closed');
      // A project never published, refused the first time (no note needed): it is «rejected», and B who saw it waiting is stale.
      const first = await MAKE.request!();
      assert.equal((await press(app, 'request', m1, first.key, { status: 'rejected', seenStatus: 'pending' })).statusCode, 200);
      const told = await inbox(first.ownerId);
      assert.deepEqual(refusal(await press(app, 'request', m2, first.key, { status: 'open', seenStatus: 'pending' })), STALE);
      assert.deepEqual(await inbox(first.ownerId), told);
      assert.equal(await status(first.id), 'rejected');
    } finally { await app.close(); }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
describe('report', () => {
  const file = async (kind = 'profile', contentId: string | null = null, reported?: string) => (await owner!.query(
    `INSERT INTO reports (reporter_id, reported_id, kind, content_id, reason, content_summary) VALUES ($1, $2, $3, $4, 'spam', 'بلاغ') RETURNING id`,
    [(await newOwner('مبلّغ')).id, reported ?? (await newOwner('مُبلَّغ عنه')).id, kind, contentId])).rows[0].id as string;
  const state = async (id: string) => (await owner!.query('SELECT status::text AS s, resolution_note AS n, resolved_by AS by, took_down FROM reports WHERE id = $1', [id])).rows[0] as { s: string; n: string; by: string | null; took_down: boolean };
  const reporterInbox = async (id: string) => (await owner!.query('SELECT n.title FROM notifications n JOIN reports r ON r.reporter_id = n.account_id WHERE r.id = $1', [id])).rows.length;

  test('A resolves; B\'s dismissal, which saw it pending, is 409 state_changed: the report keeps A\'s verdict, and the reporter is told once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await file();
      assert.equal((await press(app, 'report', m1, id, { status: 'resolved', note: 'تم', seenStatus: 'pending' })).statusCode, 200);
      const before = { s: await state(id), told: await reporterInbox(id), out: await outboxCount() };
      assert.equal(before.s.by, m1.id); assert.equal(before.told, 1);
      assert.deepEqual(refusal(await press(app, 'report', m2, id, { status: 'dismissed', note: 'لا شيء', seenStatus: 'pending' })), STALE);
      assert.deepEqual({ s: await state(id), told: await reporterInbox(id), out: await outboxCount() }, before);
      // CONTROLS: nothing said re-decides as today (the pinned re-decision); a press that saw «resolved» reverses.
      assert.equal((await press(app, 'report', m2, id, { status: 'dismissed', note: 'بلا ذكر' })).statusCode, 200);
      assert.equal((await state(id)).s, 'dismissed');
      assert.equal((await press(app, 'report', m1, id, { status: 'resolved', note: 'عدنا', seenStatus: 'dismissed' })).statusCode, 200);
      assert.equal((await press(app, 'report', m1, id, { status: 'resolved', seenStatus: 'archived' })).statusCode, 400, 'an unknown seenStatus is refused');
    } finally { await app.close(); }
  });

  test('A takes the content down; B\'s stale DISMISSAL is refused: the report is not left «dismissed» on content that is still hidden', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const target = await MAKE.listing!();
      const id = await file('good', target.id, target.ownerId);
      assert.equal((await press(app, 'report', m1, id, { status: 'resolved', note: 'مخالف', takedown: true, seenStatus: 'pending' })).statusCode, 200);
      assert.equal((await state(id)).took_down, true, 'CONTROL: the takedown happened');
      assert.deepEqual(refusal(await press(app, 'report', m2, id, { status: 'dismissed', note: 'لا مخالفة', seenStatus: 'pending' })), STALE);
      const s = await state(id);
      assert.deepEqual([s.s, s.took_down, s.by], ['resolved', true, m1.id]);
    } finally { await app.close(); }
  });

  test('A\'s own TAKEDOWN replayed (its answer was lost) is the quiet 200: the report, the reporter\'s and the owner\'s inboxes and the outbox are as the first press left them; B\'s identical takedown is refused', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const target = await MAKE.listing!();
      const id = await file('good', target.id, target.ownerId);
      const body = { status: 'resolved', note: 'مخالف', takedown: true, seenStatus: 'pending' };
      assert.equal((await press(app, 'report', m1, id, body)).statusCode, 200);
      const before = { s: await state(id), told: await reporterInbox(id), owner: await inbox(target.ownerId), item: await rowOf('listing', target.id), out: await outboxCount() };
      assert.equal(before.s.took_down, true, 'CONTROL: the takedown happened');
      const again = await press(app, 'report', m1, id, body);
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual({ s: await state(id), told: await reporterInbox(id), owner: await inbox(target.ownerId), item: await rowOf('listing', target.id), out: await outboxCount() }, before, 'the replay wrote nothing and told nobody');
      assert.deepEqual(refusal(await press(app, 'report', m2, id, body)), STALE);
    } finally { await app.close(); }
  });

  // pwR5-Q3aN1 (the Opus review of Q3-a, N-1): a report's `same` counts the takedown the press asked for. The first press resolved WITHOUT a takedown; the second, on the stale screen, adds one and says what it saw.
  test('A resolves WITHOUT a takedown, then presses again WITH one as he saw it (pending): 409 state_changed, the report, the listing and every inbox are as they were; the same body without seenStatus takes it down and tells the owner', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const target = await MAKE.listing!();
      const id = await file('good', target.id, target.ownerId);
      const first = await press(app, 'report', m1, id, { status: 'resolved', note: 'تم', seenStatus: 'pending' });
      assert.equal(first.statusCode, 200, first.body);
      assert.equal(first.json().report.tookDown, false, 'CONTROL: the first press took nothing down');
      const before = { s: await state(id), told: await reporterInbox(id), owner: await inbox(target.ownerId), item: await rowOf('listing', target.id), out: await outboxCount() };
      assert.deepEqual([before.s.s, before.s.took_down, before.s.by], ['resolved', false, m1.id]);
      assert.equal((await owner!.query('SELECT deleted_at IS NULL AS live FROM listings WHERE id = $1', [target.id])).rows[0].live, true, 'CONTROL: the listing is live');
      // WRONG PICK: the old answer was 200 `tookDown: false`, nothing written, the listing live behind it.
      const late = await press(app, 'report', m1, id, { status: 'resolved', note: 'تم', takedown: true, seenStatus: 'pending' });
      assert.deepEqual(refusal(late), STALE, late.body);
      assert.deepEqual({ s: await state(id), told: await reporterInbox(id), owner: await inbox(target.ownerId), item: await rowOf('listing', target.id), out: await outboxCount() }, before, 'the refusal wrote nothing and told nobody');
      assert.equal((await owner!.query('SELECT deleted_at IS NULL AS live FROM listings WHERE id = $1', [target.id])).rows[0].live, true, 'the listing is still live: the refusal is honest, the takedown was not made');
      // A colleague's same press is refused for the decider, as before.
      assert.deepEqual(refusal(await press(app, 'report', m2, id, { status: 'resolved', note: 'تم', takedown: true, seenStatus: 'pending' })), STALE);
      // CONTROL: the same body WITHOUT seenStatus is today's door: it takes the content down, and tells its owner.
      const ownerTold = (await inbox(target.ownerId)).length;
      const down = await press(app, 'report', m1, id, { status: 'resolved', note: 'تم', takedown: true });
      assert.equal(down.statusCode, 200, down.body);
      assert.equal(down.json().report.tookDown, true);
      assert.equal((await owner!.query('SELECT deleted_at IS NULL AS live FROM listings WHERE id = $1', [target.id])).rows[0].live, false, 'the listing is hidden');
      assert.equal((await state(id)).took_down, true);
      assert.equal((await inbox(target.ownerId)).length, ownerTold + 1, 'its owner is told, once, in the receiver\'s own notifications');
    } finally { await app.close(); }
  });

  test('A\'s TAKEDOWN press whose answer was lost, sent again: 200 tookDown true, the listing still hidden and its owner told ONCE (no second notice); B\'s identical press is refused', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const target = await MAKE.listing!();
      const id = await file('good', target.id, target.ownerId);
      const body = { status: 'resolved', note: 'مخالف', takedown: true, seenStatus: 'pending' };
      const first = await press(app, 'report', m1, id, body);
      assert.equal(first.statusCode, 200, first.body);
      assert.equal(first.json().report.tookDown, true);
      const before = { s: await state(id), told: await reporterInbox(id), owner: await inbox(target.ownerId), item: await rowOf('listing', target.id), out: await outboxCount() };
      assert.equal(before.owner.length, 1, 'CONTROL: the owner was told once by the first press');
      const again = await press(app, 'report', m1, id, body);
      assert.equal(again.statusCode, 200, again.body);
      assert.equal(again.json().report.tookDown, true, 'the answer says what the first one said');
      assert.deepEqual({ s: await state(id), told: await reporterInbox(id), owner: await inbox(target.ownerId), item: await rowOf('listing', target.id), out: await outboxCount() }, before, 'the replay wrote nothing and told nobody a second time');
      assert.equal((await owner!.query('SELECT deleted_at IS NULL AS live FROM listings WHERE id = $1', [target.id])).rows[0].live, false, 'the listing is still hidden');
      assert.deepEqual(refusal(await press(app, 'report', m2, id, body)), STALE, 'WRONG PICK: a colleague\'s identical press');
    } finally { await app.close(); }
  });

  // pwR5-Q3aN1, fix round 1 (the Opus review, SF-1): `report_restore` never clears `took_down`, so after takedown -> restore the report still says «took one down». The helper reads whether THIS decision hid the content
  // (`took_down AND took_down_at = resolved_at`), so the stale takedown press after a restore is refused too, and the listing is not left live behind a 200 `tookDown: true`.
  test('takedown, then RESTORE: a stale takedown press on the dismissal, and after a REOPEN and a resolve WITHOUT a takedown a stale takedown press on the resolution, are both 409 state_changed: nothing is written and the listing stays live', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const live = async (listing: string) => (await owner!.query('SELECT deleted_at IS NULL AS live FROM listings WHERE id = $1', [listing])).rows[0].live as boolean;
      const everything = async (id: string, target: { id: string; ownerId: string }) => ({ s: await state(id), told: await reporterInbox(id), owner: await inbox(target.ownerId), item: await rowOf('listing', target.id), out: await outboxCount(), live: await live(target.id) });
      const restore = (id: string) => app.inject({ method: 'POST', url: `/api/v1/admin/reports/${id}/restore`, headers: m1.headers, payload: { note: 'أعيد المحتوى' } });
      // (1) takedown -> restore -> the stale takedown press on the DISMISSAL.
      const t1 = await MAKE.listing!();
      const r1 = await file('good', t1.id, t1.ownerId);
      const down = await press(app, 'report', m1, r1, { status: 'resolved', note: 'مخالف', takedown: true, seenStatus: 'pending' });
      assert.equal(down.statusCode, 200, down.body);
      assert.equal(await live(t1.id), false, 'CONTROL: the takedown hid the listing');
      const back = await restore(r1);
      assert.equal(back.statusCode, 200, back.body);
      const dismissed = await state(r1);
      assert.deepEqual([dismissed.s, dismissed.took_down, dismissed.by], ['dismissed', true, m1.id], 'CONTROL: the restore dismissed it and left took_down (the report\'s history) set');
      assert.equal(await live(t1.id), true, 'CONTROL: the restore put the listing back');
      const before1 = await everything(r1, t1);
      // WRONG PICK: took_down alone answered 200 `tookDown: true` here, wrote nothing, and left the listing live.
      const late1 = await press(app, 'report', m1, r1, { status: 'dismissed', note: 'أعيد', takedown: true, seenStatus: 'pending' });
      assert.deepEqual(refusal(late1), STALE, late1.body);
      assert.deepEqual(await everything(r1, t1), before1, 'nothing written, nobody told, the listing still live');
      // (2) takedown -> restore -> reopen -> resolve WITHOUT a takedown -> the stale takedown press on the RESOLUTION.
      const t2 = await MAKE.listing!();
      const r2 = await file('good', t2.id, t2.ownerId);
      assert.equal((await press(app, 'report', m1, r2, { status: 'resolved', note: 'مخالف', takedown: true, seenStatus: 'pending' })).statusCode, 200);
      assert.equal((await restore(r2)).statusCode, 200);
      assert.equal((await press(app, 'report', m1, r2, { status: 'pending' })).statusCode, 200, 'the reopen');
      const again = await press(app, 'report', m1, r2, { status: 'resolved', note: 'تم' });
      assert.equal(again.statusCode, 200, again.body);
      assert.equal(again.json().report.tookDown, true, 'CONTROL: the answer still carries the report\'s history');
      assert.equal(await live(t2.id), true, 'CONTROL: the listing is live');
      const before2 = await everything(r2, t2);
      const late2 = await press(app, 'report', m1, r2, { status: 'resolved', note: 'تم', takedown: true, seenStatus: 'pending' });
      assert.deepEqual(refusal(late2), STALE, late2.body);
      assert.deepEqual(await everything(r2, t2), before2, 'nothing written, nobody told, the listing still live');
      assert.deepEqual(refusal(await press(app, 'report', m2, r2, { status: 'resolved', note: 'تم', takedown: true, seenStatus: 'pending' })), STALE, 'a colleague\'s same press');
      // CONTROL: the same body WITHOUT seenStatus is today's door: it takes the listing down again and tells its owner.
      const ownerTold = (await inbox(t2.ownerId)).length;
      const take = await press(app, 'report', m1, r2, { status: 'resolved', note: 'تم', takedown: true });
      assert.equal(take.statusCode, 200, take.body);
      assert.equal(await live(t2.id), false, 'the listing is hidden again');
      assert.equal((await inbox(t2.ownerId)).length, ownerTold + 1, 'its owner is told, read in the receiver\'s own notifications');
      // CONTROL (the pair meets at a decision that hid it): that takedown, whose answer is lost and sent again with what he saw, is the quiet 200.
      const doneAgain = { s: await state(r2), told: await reporterInbox(r2), owner: await inbox(t2.ownerId), out: await outboxCount() };
      const replay = await press(app, 'report', m1, r2, { status: 'resolved', note: 'تم', takedown: true, seenStatus: 'pending' });
      assert.equal(replay.statusCode, 200, replay.body);
      assert.deepEqual({ s: await state(r2), told: await reporterInbox(r2), owner: await inbox(t2.ownerId), out: await outboxCount() }, doneAgain, 'the replay wrote nothing and told nobody');
    } finally { await app.close(); }
  });

  test('A\'s own verdict replayed is the quiet success (no new notice); B\'s identical one is refused; a key with no row is the door\'s 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await file();
      assert.equal((await press(app, 'report', m1, id, { status: 'resolved', note: 'تم', seenStatus: 'pending' })).statusCode, 200);
      const before = { s: await state(id), told: await reporterInbox(id), out: await outboxCount() };
      const again = await press(app, 'report', m1, id, { status: 'resolved', note: 'تم', seenStatus: 'pending' });
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual({ s: await state(id), told: await reporterInbox(id), out: await outboxCount() }, before);
      assert.deepEqual(refusal(await press(app, 'report', m2, id, { status: 'resolved', note: 'تم', seenStatus: 'pending' })), STALE);
      assert.deepEqual(refusal(await press(app, 'report', m1, '01890a5d-ac96-774b-bcce-b30209a00999', { status: 'resolved', seenStatus: 'pending' })), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });

  test('THE RACE: two moderators released together on one report: ONE 200 and ONE 409, the reporter told once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await file();
      await owner!.query('BEGIN');
      let held = true;
      try {
        await owner!.query('SELECT 1 FROM reports WHERE id = $1 FOR UPDATE', [id]);
        const a = press(app, 'report', m1, id, { status: 'resolved', note: 'أ', seenStatus: 'pending' });
        const b = press(app, 'report', m2, id, { status: 'dismissed', note: 'ب', seenStatus: 'pending' });
        let waiting = 0;
        for (let i = 0; i < 80 && waiting < 2; i++) { waiting = Number((await owner!.query('SELECT count(*) AS n FROM pg_locks WHERE NOT granted')).rows[0].n); if (waiting < 2) await new Promise((r) => setTimeout(r, 100)); }
        assert.ok(waiting >= 2, `only ${waiting} request(s) were waiting on the row`);
        await owner!.query('COMMIT'); held = false;
        const out = await Promise.all([a, b]);
        assert.deepEqual(out.map((r) => r.statusCode).sort(), [200, 409], out.map((r) => r.body).join(' | '));
        assert.deepEqual(refusal(out.find((r) => r.statusCode === 409)!), STALE);
        assert.equal(await reporterInbox(id), 1);
      } finally { if (held) await owner!.query('ROLLBACK'); }
    } finally { await app.close(); }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
describe('verification', () => {
  const asked = async (): Promise<Who> => {
    const c = await newOwner('مقاول');
    await owner!.query('INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 1, $2)', [c.id, `verification/${c.id}/cr.jpg`]);
    await owner!.query('BEGIN');
    try {
      await owner!.query("SELECT set_config('app.account_id', $1, true)", [c.id]);
      await owner!.query(`INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal)
        VALUES ($1, 'مؤسسة البناء الحديث', 'commercialRegistration', '1010101010', 1)`, [c.id]);
      await owner!.query('COMMIT');
    } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    return c;
  };
  const req = async (id: string) => (await owner!.query('SELECT status::text AS s, note, decided_by AS by, submissions FROM verification_requests WHERE account_id = $1', [id])).rows[0] as { s: string; note: string; by: string | null; submissions: number };
  const told = async (id: string) => (await owner!.query("SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND type = 'moderation'", [id])).rows[0].n as number;

  test('A verifies; B\'s rejection, which saw it pending, is 409 state_changed: the request keeps A\'s verdict, and the contractor is told once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const c = await asked();
      assert.equal((await press(app, 'verification', m1, c.id, { status: 'verified', submissions: 1, seenStatus: 'pending' })).statusCode, 200);
      const before = { r: await req(c.id), told: await told(c.id), out: await outboxCount() };
      assert.deepEqual([before.r.s, before.r.by, before.told], ['verified', m1.id, 1]);
      assert.deepEqual(refusal(await press(app, 'verification', m2, c.id, { status: 'rejected', submissions: 1, note: 'غير واضح', seenStatus: 'pending' })), STALE);
      assert.deepEqual({ r: await req(c.id), told: await told(c.id), out: await outboxCount() }, before);
      // CONTROLS: said nothing, «rejected» on the badge that now stands is 0564's 409 `verified` and moves nothing (a badge is taken away only through
      // its own door, /removal); said nothing, the door still re-decides a REFUSED request («a moderator may still change their mind»); an unknown
      // seenStatus is 400; a stranger kind of id is the door's 404.
      assert.deepEqual(refusal(await press(app, 'verification', m2, c.id, { status: 'rejected', submissions: 1, note: 'مراجعة' })), { status: 409, code: 'conflict', reason: 'verified' });
      assert.deepEqual({ r: await req(c.id), told: await told(c.id), out: await outboxCount() }, before);
      const d = await asked();
      assert.equal((await press(app, 'verification', m1, d.id, { status: 'rejected', submissions: 1, note: 'غير واضح', seenStatus: 'pending' })).statusCode, 200);
      assert.equal((await press(app, 'verification', m2, d.id, { status: 'verified', submissions: 1 })).statusCode, 200);
      assert.deepEqual([(await req(d.id)).s, (await req(d.id)).by], ['verified', m2.id]);
      assert.equal((await press(app, 'verification', m1, c.id, { status: 'verified', submissions: 1, seenStatus: 'archived' })).statusCode, 400);
      assert.deepEqual(refusal(await press(app, 'verification', m1, '01890a5d-ac96-774b-bcce-b30209a00999', { status: 'verified', submissions: 1, seenStatus: 'pending' })), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });

  test('A\'s own verdict replayed is the quiet success; B\'s identical one is refused', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const c = await asked();
      assert.equal((await press(app, 'verification', m1, c.id, { status: 'verified', submissions: 1, seenStatus: 'pending' })).statusCode, 200);
      const before = { r: await req(c.id), told: await told(c.id), out: await outboxCount() };
      const again = await press(app, 'verification', m1, c.id, { status: 'verified', submissions: 1, seenStatus: 'pending' });
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual({ r: await req(c.id), told: await told(c.id), out: await outboxCount() }, before);
      assert.deepEqual(refusal(await press(app, 'verification', m2, c.id, { status: 'verified', submissions: 1, seenStatus: 'pending' })), STALE);
    } finally { await app.close(); }
  });

  test('ORDER: a request sent again goes back to pending, so `seenStatus: pending` still holds and the door\'s own `replaced` stops the press', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const c = await asked();
      await owner!.query('UPDATE verification_requests SET submissions = 2 WHERE account_id = $1', [c.id]);
      assert.deepEqual(refusal(await press(app, 'verification', m1, c.id, { status: 'verified', submissions: 1, seenStatus: 'pending' })), { status: 409, code: 'conflict', reason: 'replaced' });
    } finally { await app.close(); }
  });

  test('THE RACE: two moderators released together on one request: ONE 200 and ONE 409, the contractor told once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const c = await asked();
      await owner!.query('BEGIN');
      let held = true;
      try {
        await owner!.query('SELECT 1 FROM verification_requests WHERE account_id = $1 FOR UPDATE', [c.id]);
        const a = press(app, 'verification', m1, c.id, { status: 'verified', submissions: 1, seenStatus: 'pending' });
        const b = press(app, 'verification', m2, c.id, { status: 'rejected', submissions: 1, note: 'ب', seenStatus: 'pending' });
        let waiting = 0;
        for (let i = 0; i < 80 && waiting < 2; i++) { waiting = Number((await owner!.query('SELECT count(*) AS n FROM pg_locks WHERE NOT granted')).rows[0].n); if (waiting < 2) await new Promise((r) => setTimeout(r, 100)); }
        assert.ok(waiting >= 2, `only ${waiting} request(s) were waiting on the row`);
        await owner!.query('COMMIT'); held = false;
        const out = await Promise.all([a, b]);
        assert.deepEqual(out.map((r) => r.statusCode).sort(), [200, 409], out.map((r) => r.body).join(' | '));
        assert.deepEqual(refusal(out.find((r) => r.statusCode === 409)!), STALE);
        assert.equal(await told(c.id), 1);
      } finally { if (held) await owner!.query('ROLLBACK'); }
    } finally { await app.close(); }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
describe('complaint', () => {
  const register = async (against = '') => {
    const complainant = await newOwner('مشتكٍ');
    const { case_number } = (await owner!.query(`SELECT * FROM complaint_register($1,$2,'ad'::complaint_category,$3,$4,'',NULL::bytea,$5)`,
      ['مقدم الشكوى', complainant.phone, 'موضوع الشكوى', 'تفاصيل كافية لوصف الشكوى المقدمة ضد الطرف الآخر.', against])).rows[0] as { case_number: string };
    return { caseNumber: case_number, complainant };
  };
  const stages = async (c: string) => Number((await owner!.query('SELECT count(*) AS n FROM complaint_timeline t JOIN complaints x ON x.id = t.complaint_id WHERE x.case_number = $1', [c])).rows[0].n);
  const status = async (c: string) => (await owner!.query('SELECT status::text AS s FROM complaints WHERE case_number = $1', [c])).rows[0].s as string;
  const told = async (id: string) => (await owner!.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = $1', [id])).rows[0].n as number;
  const move = (app: Server, who: Who, c: string, body: object) => press(app, 'complaint', who, c, body);

  test('A moves received → inReview; B\'s other move, which saw «received», is 409 state_changed: no new stage, no notice, no outbox row; B who saw «inReview» is 200', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { caseNumber, complainant } = await register();
      assert.equal((await move(app, m1, caseNumber, { status: 'inReview', action: 'underStudy', seenStatus: 'received' })).statusCode, 200);
      const before = { stages: await stages(caseNumber), told: await told(complainant.id), out: await outboxCount(), s: await status(caseNumber) };
      assert.deepEqual(refusal(await move(app, m2, caseNumber, { status: 'awaitingComplainant', action: 'clarificationRequested', note: 'سؤال', seenStatus: 'received' })), STALE);
      assert.deepEqual({ stages: await stages(caseNumber), told: await told(complainant.id), out: await outboxCount(), s: await status(caseNumber) }, before, 'a refused move writes no stage and tells nobody');
      assert.equal((await move(app, m2, caseNumber, { status: 'awaitingComplainant', action: 'clarificationRequested', note: 'سؤال', seenStatus: 'inReview' })).statusCode, 200, 'CONTROL: a move that saw the current stage passes');
      assert.equal(await status(caseNumber), 'awaitingComplainant');
      // The wire: all seven complaint statuses are accepted as seenStatus (appealed included), a stranger word is 400, and a press that said nothing keeps today's door.
      assert.equal((await move(app, m1, caseNumber, { status: 'inReview', action: 'underStudy', seenStatus: 'appealed' })).statusCode, 409, 'appealed is a status a moderator can have seen: the case is not appealed, so it is a stale press, not a 400');
      assert.equal((await move(app, m1, caseNumber, { status: 'inReview', action: 'underStudy', seenStatus: 'archived' })).statusCode, 400);
      assert.equal((await move(app, m1, caseNumber, { status: 'inReview', action: 'underStudy' })).statusCode, 200, 'said nothing: the door as it was');
    } finally { await app.close(); }
  });

  test('A\'s own move replayed from the row he still sees is the quiet success; the same move by B, a different action of his own, or a different note is refused', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { caseNumber } = await register();
      const body = { status: 'inReview', action: 'underStudy', note: 'قيد الدراسة', seenStatus: 'received' };
      assert.equal((await move(app, m1, caseNumber, body)).statusCode, 200);
      const before = { stages: await stages(caseNumber), out: await outboxCount() };
      const again = await move(app, m1, caseNumber, body);
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual({ stages: await stages(caseNumber), out: await outboxCount() }, before, 'no new stage');
      assert.deepEqual(refusal(await move(app, m2, caseNumber, body)), STALE);
      assert.deepEqual(refusal(await move(app, m1, caseNumber, { ...body, action: 'clarificationRequested' })), STALE);
      assert.deepEqual(refusal(await move(app, m1, caseNumber, { ...body, note: 'ملاحظة أخرى' })), STALE);
    } finally { await app.close(); }
  });

  test('a CLOSED case keeps its own refusal: `closed`, never state_changed, whatever it was seen as; the same closure twice is still the quiet no-op', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { caseNumber } = await register();
      const close = { status: 'rejected', action: 'noViolationFound', note: 'لا مخالفة' };
      assert.equal((await move(app, m1, caseNumber, { ...close, seenStatus: 'received' })).statusCode, 200);
      assert.deepEqual(refusal(await move(app, m2, caseNumber, { status: 'inReview', action: 'underStudy', seenStatus: 'inReview' })), { status: 409, code: 'conflict', reason: 'closed' });
      assert.deepEqual(refusal(await move(app, m2, caseNumber, { status: 'inReview', action: 'underStudy', seenStatus: 'received' })), { status: 409, code: 'conflict', reason: 'closed' });
      const before = { stages: await stages(caseNumber), out: await outboxCount() };
      assert.equal((await move(app, m1, caseNumber, { ...close, seenStatus: 'rejected' })).statusCode, 200, 'the same closure twice: the door\'s quiet no-op');
      assert.equal((await move(app, m2, caseNumber, { ...close, seenStatus: 'received' })).statusCode, 200, 'and by another moderator too: the door\'s no-op comes first, as it always did');
      assert.deepEqual({ stages: await stages(caseNumber), out: await outboxCount() }, before);
    } finally { await app.close(); }
  });

  test('the complainant\'s reply moves the case back to «inReview» under B\'s open row: B\'s stale closure is refused', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { caseNumber } = await register();
      assert.equal((await move(app, m1, caseNumber, { status: 'awaitingComplainant', action: 'clarificationRequested', note: 'أرسل المستند', seenStatus: 'received' })).statusCode, 200);
      // The complainant answers: the case is back in review (the door of the complainant's own, as production calls it).
      await owner!.query(`UPDATE complaints SET status = 'inReview' WHERE case_number = $1`, [caseNumber]);
      assert.deepEqual(refusal(await move(app, m2, caseNumber, { status: 'rejected', action: 'noViolationFound', note: 'إغلاق', seenStatus: 'awaitingComplainant' })), STALE);
      assert.equal(await status(caseNumber), 'inReview');
    } finally { await app.close(); }
  });

  test('ORDER: a moderator tied to the complainant is told `state_changed` BEFORE `routed` on a stale press, and `routed` on a fresh one', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { caseNumber, complainant } = await register();
      // The moderator's OWN act: a complaint of his naming the complainant's number, so the door routes this case to another moderator.
      await owner!.query(`SELECT * FROM complaint_register($1,$2,'ad'::complaint_category,$3,$4,'',NULL::bytea,$5)`,
        ['المشرف', tied.phone, 'موضوع الشكوى', 'تفاصيل كافية لوصف الشكوى المقدمة ضد الطرف الآخر.', complainant.phone]);
      assert.deepEqual(refusal(await move(app, tied, caseNumber, { status: 'inReview', action: 'underStudy', seenStatus: 'received' })), { status: 409, code: 'conflict', reason: 'routed' }, 'CONTROL: a fresh press by the tied moderator is routed away');
      assert.equal((await move(app, m1, caseNumber, { status: 'inReview', action: 'underStudy', seenStatus: 'received' })).statusCode, 200);
      assert.deepEqual(refusal(await move(app, tied, caseNumber, { status: 'awaitingComplainant', action: 'clarificationRequested', seenStatus: 'received' })), STALE, 'stale: the row moved, so state_changed comes first');
      assert.deepEqual(refusal(await move(app, tied, caseNumber, { status: 'awaitingComplainant', action: 'clarificationRequested', seenStatus: 'inReview' })), { status: 409, code: 'conflict', reason: 'routed' }, 'fresh again: routed');
    } finally { await app.close(); }
  });

  test('THE RACE: two moderators released together on one case: ONE 200 and ONE 409, no second stage', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { caseNumber } = await register();
      const base = await stages(caseNumber);
      await owner!.query('BEGIN');
      let held = true;
      try {
        await owner!.query('SELECT 1 FROM complaints WHERE case_number = $1 FOR UPDATE', [caseNumber]);
        const a = move(app, m1, caseNumber, { status: 'inReview', action: 'underStudy', seenStatus: 'received' });
        const b = move(app, m2, caseNumber, { status: 'awaitingComplainant', action: 'clarificationRequested', note: 'ب', seenStatus: 'received' });
        let waiting = 0;
        for (let i = 0; i < 80 && waiting < 2; i++) { waiting = Number((await owner!.query('SELECT count(*) AS n FROM pg_locks WHERE NOT granted')).rows[0].n); if (waiting < 2) await new Promise((r) => setTimeout(r, 100)); }
        assert.ok(waiting >= 2, `only ${waiting} request(s) were waiting on the row`);
        await owner!.query('COMMIT'); held = false;
        const out = await Promise.all([a, b]);
        assert.deepEqual(out.map((r) => r.statusCode).sort(), [200, 409], out.map((r) => r.body).join(' | '));
        assert.deepEqual(refusal(out.find((r) => r.statusCode === 409)!), STALE);
        assert.equal(await stages(caseNumber), base + 1, 'exactly one stage was written');
      } finally { if (held) await owner!.query('ROLLBACK'); }
    } finally { await app.close(); }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// MC-S2 (0533) landed under Q3-a's helper. Three ORDERS the rebase must keep, each over HTTP with the row, the owner's inbox and the outbox read back after a refusal.
//   1  request door     a STALE press with an empty note on a project published meanwhile is 409 state_changed (the helper first), never 422 note_required; a FRESH one is 422 note_required
//   2  report           the report whose project a moderator CANCELLED: a stale verdict is 409 state_changed, the restore is a DIFFERENT 409 (restore_cancelled): two reasons the app maps apart.
//                       The restore door takes no `seenStatus` (no app caller; unguarded by design, plan review R-Q3 §251), so «a restore carrying a stale seenStatus» cannot be sent: the wire says 400
//   3  cancelled project a moderator-cancelled project (closed, hidden by the cancel, marked) is a row the helper sees, so the press that saw it earlier is 409 state_changed, not the door's 404
//   4  own cancel      the moderator who made a cancel THROUGH THIS DOOR (a refusal of a published project) and sends the same refusal again, as he saw it, gets the door's own 200 with nothing written (the row, its
//                       offers and visits, the owner's and every offer holder's inbox, the outbox); a colleague's equal refusal, the report door's takedown (even by the moderator who approved the project or
//                       resolved the report) and his own APPROVAL after his cancel are 409 state_changed
describe('MC-S2 (0533) beside Q3-a: the order of the two refusals, and the project a moderator cancelled', () => {
  const projectRow = async (id: string) => (await owner!.query(
    `SELECT status::text AS status, review_note, reviewed_by, reviewed_at, published_at, cancelled_at, cancelled_by_moderator_at, deleted_at FROM requests WHERE id = $1`, [id])).rows[0];
  const fingerprint = async (it: Item) => ({ row: await projectRow(it.id), told: await inbox(it.ownerId), out: await outboxCount() });
  const NOTE_REQUIRED = { status: 422, code: 'note_required', field: 'note' };
  const EMPTY_NOTES: (string | null | undefined)[] = [undefined, '', '   ', null];
  const withNote = (base: object, note: string | null | undefined) => (note === undefined ? base : { ...base, note });

  test('ORDER 1: a project published since B looked: his refusal with an empty note is 409 state_changed (never 422 note_required); the same press that saw it open is 422 note_required; with a note it is the cancel', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const it = await MAKE.request!();
      assert.equal((await press(app, 'request', m1, it.key, { status: 'open', seenStatus: 'pending' })).statusCode, 200);
      const before = await fingerprint(it);
      assert.equal(before.row.status, 'open');
      assert.ok(before.row.published_at, 'CONTROL: A published it, so a refusal now is a cancel, and a cancel needs the reason the customer reads');
      // B's screen still says «pending»: to him this is the FIRST refusal, which needs no note. Stale, so the helper answers before the door's own note check does.
      for (const note of EMPTY_NOTES) {
        const body = withNote({ status: 'rejected', seenStatus: 'pending' }, note);
        assert.deepEqual(refusal(await press(app, 'request', m2, it.key, body)), STALE, JSON.stringify(body));
      }
      assert.deepEqual(await fingerprint(it), before, 'the stale presses wrote nothing and told nobody');
      // CONTROL (the opt-in): a press that said nothing meets the door as it always did, and the door says note_required.
      assert.deepEqual(refusal(await press(app, 'request', m2, it.key, { status: 'rejected' })), NOTE_REQUIRED, 'with no seenStatus the door\'s own order');
      // FRESH: B saw it published («المنشورة»), so he is not stale and the door's own refusal stands.
      for (const note of EMPTY_NOTES) {
        const body = withNote({ status: 'rejected', seenStatus: 'open' }, note);
        assert.deepEqual(refusal(await press(app, 'request', m2, it.key, body)), NOTE_REQUIRED, JSON.stringify(body));
      }
      assert.deepEqual(await fingerprint(it), before, 'the fresh presses with no note cancelled nothing');
      // CONTROL: a fresh press WITH the reason is the cancel (a 200 with the status he asked for), and it is B's.
      const done = await press(app, 'request', m2, it.key, { status: 'rejected', note: 'الصور غير واضحة', seenStatus: 'open' });
      assert.equal(done.statusCode, 200, done.body);
      const after = await projectRow(it.id);
      assert.equal(after.status, 'closed'); assert.ok(after.cancelled_by_moderator_at, 'the mark'); assert.ok(after.deleted_at, 'hidden by the cancel'); assert.equal(after.reviewed_by, m2.id);
    } finally { await app.close(); }
  });

  test('ORDER 2: a report whose project a moderator CANCELLED: the stale verdict is 409 state_changed and the restore is 409 restore_cancelled (two reasons); neither writes or tells; a restore cannot carry a seenStatus', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const customer = await newOwner('عميل المشروع');
      const reporter = await newOwner('مبلّغ');
      const projectId = (await owner!.query(
        `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, reviewed_at) VALUES ($1, $2, 'ترميم فيلا من طابقين', 'open', $3, now() - interval '1 day', now() - interval '1 day') RETURNING id`,
        [customer.id, `rq-${process.pid}-${++seq}`, city])).rows[0].id as string;
      const report = (await owner!.query(
        `INSERT INTO reports (reporter_id, reported_id, kind, content_id, reason, content_summary) VALUES ($1, $2, 'askedService', $3, 'offensive', 'محتوى مسيء') RETURNING id`,
        [reporter.id, customer.id, projectId])).rows[0].id as string;
      const state = async () => ({
        report: (await owner!.query('SELECT status::text AS s, resolved_by AS by, took_down, resolution_note AS n FROM reports WHERE id = $1', [report])).rows[0],
        project: await projectRow(projectId), reporterTold: await inbox(reporter.id), customerTold: await inbox(customer.id), out: await outboxCount(),
      });
      const restore = (who: Who, body: object) => app.inject({ method: 'POST', url: `/api/v1/admin/reports/${report}/restore`, headers: who.headers, payload: body });
      // A's takedown of the PUBLISHED project cancels it (0533).
      const a = await press(app, 'report', m1, report, { status: 'resolved', note: 'مسيء', takedown: true, seenStatus: 'pending' });
      assert.equal(a.statusCode, 200, a.body);
      const before = await state();
      assert.deepEqual([before.project.status, before.project.deleted_at !== null, before.project.cancelled_by_moderator_at !== null], ['closed', true, true], 'CONTROL: the takedown of a published project is a cancel');
      assert.deepEqual([before.report.s, before.report.took_down, before.report.by], ['resolved', true, m1.id]);
      // B's screen still says «pending»: any verdict of his is refused as stale, and no matter which one.
      for (const body of [{ status: 'dismissed', note: 'لا شيء', seenStatus: 'pending' }, { status: 'resolved', note: 'مسيء', takedown: true, seenStatus: 'pending' }, { status: 'resolved', seenStatus: 'pending' }]) {
        assert.deepEqual(refusal(await press(app, 'report', m2, report, body)), STALE, JSON.stringify(body));
      }
      assert.deepEqual(await state(), before, 'the stale verdicts wrote nothing and told nobody');
      // The restore (no seenStatus, so never stale): MC-S2's own refusal, a DIFFERENT reason on the same 409.
      assert.deepEqual(refusal(await restore(m2, { note: 'أُعيد' })), { status: 409, code: 'conflict', reason: 'restore_cancelled' });
      assert.deepEqual(await state(), before, 'the refused restore un-hid nothing, wrote nothing and told nobody');
      // A restore does not carry the field: the route is closed over its body, so a stale press cannot be sent there.
      assert.equal((await restore(m2, { note: 'أُعيد', seenStatus: 'resolved' })).statusCode, 400);
      assert.deepEqual(await state(), before);
    } finally { await app.close(); }
  });

  test('ORDER 3: a project a moderator CANCELLED («ملغي») is a row that moved: the press that saw it pending or open is 409 state_changed, whatever it asks and whatever the note; no seenStatus is the door\'s 404; no queue lists it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const it = await MAKE.request!();
      assert.equal((await press(app, 'request', m1, it.key, { status: 'open', seenStatus: 'pending' })).statusCode, 200);
      const cancel = await press(app, 'request', m1, it.key, { status: 'rejected', note: 'مخالف للشروط', seenStatus: 'open' });
      assert.equal(cancel.statusCode, 200, cancel.body);
      const before = await fingerprint(it);
      assert.deepEqual([before.row.status, before.row.deleted_at !== null, before.row.cancelled_by_moderator_at !== null], ['closed', true, true], 'CONTROL: A cancelled it');
      // B looked while it was waiting («قيد المراجعة») or published («المنشورة»): both screens are stale now.
      for (const body of [{ status: 'open', seenStatus: 'pending' }, { status: 'rejected', note: 'x', seenStatus: 'pending' }, { status: 'rejected', note: 'x', seenStatus: 'open' },
        { status: 'rejected', seenStatus: 'open' }, { status: 'rejected', note: '', seenStatus: 'pending' }]) {
        assert.deepEqual(refusal(await press(app, 'request', m2, it.key, body)), STALE, JSON.stringify(body));
      }
      assert.deepEqual(await fingerprint(it), before, 'the late presses wrote nothing and told nobody');
      // A's OWN cancel sent again (its answer lost) is no longer in this list: it is the door's quiet success, written out with its row, its offers, its inboxes and the outbox in
      // «a moderator's own cancel sent again» below (step 3, decision 2).
      // The opt-in: a press that said nothing meets the door as it always did, and a cancelled project is no row to it.
      assert.deepEqual(refusal(await press(app, 'request', m2, it.key, { status: 'rejected', note: 'x' })), { status: 404, code: 'not_found' });
      // The enum has no value for «ملغي»: no queue tab lists a cancelled project (the history reads deleted_at IS NULL), so no press can have SEEN it; a caller that says so is wrong on the wire.
      assert.equal((await press(app, 'request', m2, it.key, { status: 'rejected', note: 'x', seenStatus: 'closed' })).statusCode, 400);
      assert.deepEqual(await fingerprint(it), before);
      const listed = async () => ((await app.inject({ method: 'GET', url: '/api/v1/admin/requests?status=all&limit=50', headers: m2.headers })).json().items as { id: string }[]).map((x) => x.id);
      const live = await MAKE.request!();
      assert.equal((await press(app, 'request', m1, live.key, { status: 'open', seenStatus: 'pending' })).statusCode, 200);
      const ids = await listed();
      assert.ok(ids.includes(live.id), 'CONTROL: a published project is listed in «الكل»');
      assert.ok(!ids.includes(it.id), 'a project a moderator cancelled is listed in no tab');
    } finally { await app.close(); }
  });

  // ---- 4: a moderator's own cancel sent again -------------------------------------------------------------------------------------------------------------------------------------------------------
  // The request door's cancel (0533) writes `reviewed_by = me, reviewed_at = now()` and the cancel's mark from the same now(). THE KEY of `same` is: the row is marked, `reviewed_by` is the caller, `reviewed_at`
  // IS the mark, and the press is the refusal. The report door's takedown never writes `reviewed_at`, so a project it cancelled carries the earlier approval's review time and never meets the key.
  const NOTE = 'مخالف للشروط';
  /** History planted the way the loader writes it (no notice is written in ETL mode): the offers and the invitation come BEFORE the cancel, so the cancel is what tells them. */
  const etl = async (sql: string, params: unknown[] = []) => {
    await owner!.query('BEGIN');
    try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
    catch (e) { await owner!.query('ROLLBACK'); throw e; }
  };
  type Published = { it: Item; holders: string[]; people: string[] };
  /** A project `m1` PUBLISHED (the route, not an UPDATE), with two waiting offers (one with a booked visit) and a contractor invited who never quoted. */
  const published = async (app: Server): Promise<Published> => {
    const it = await MAKE.request!();
    assert.equal((await press(app, 'request', m1, it.key, { status: 'open', seenStatus: 'pending' })).statusCode, 200);
    const [c1, c2, c3] = [await newOwner('مقاول ١'), await newOwner('مقاول ٢'), await newOwner('مقاول ٣')];
    for (const c of [c1, c2, c3]) await etl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [c.id]);
    await etl(`INSERT INTO applications (request_id, contractor_id, message, price, filed_price, status, visit_status, visit_at) VALUES ($1, $2, 'عرض', 250000, 250000, 'pending', 'proposed', now() + interval '1 day')`, [it.id, c1.id]);
    await etl(`INSERT INTO applications (request_id, contractor_id, message, price, filed_price, status) VALUES ($1, $2, 'عرض', 260000, 260000, 'pending')`, [it.id, c2.id]);
    await etl('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [it.id, c3.id]);
    return { it, holders: [c1.id, c2.id, c3.id], people: [it.ownerId, c1.id, c2.id, c3.id] };
  };
  /** EVERYTHING a press could touch, as ONE string: the project row (every column, so a touched `updated_at` shows), its offers and visits, its engagements, its invitations, the inbox of the owner and of each offer holder, and the outbox. */
  const whole = async (p: Published) => JSON.stringify({
    project: (await owner!.query('SELECT to_jsonb(r) AS j FROM requests r WHERE id = $1', [p.it.id])).rows[0].j,
    offers: (await owner!.query('SELECT to_jsonb(a) AS j FROM applications a WHERE request_id = $1 ORDER BY id', [p.it.id])).rows.map((r) => r.j),
    engagements: (await owner!.query('SELECT to_jsonb(e) AS j FROM engagements e WHERE request_id = $1 ORDER BY id', [p.it.id])).rows.map((r) => r.j),
    invitations: (await owner!.query('SELECT to_jsonb(i) AS j FROM request_invitations i WHERE request_id = $1 ORDER BY contractor_id', [p.it.id])).rows.map((r) => r.j),
    inboxes: await Promise.all(p.people.map(async (id) => (await owner!.query('SELECT to_jsonb(n) AS j FROM notifications n WHERE account_id = $1 ORDER BY created_at, id', [id])).rows.map((r) => r.j))),
    outbox: (await owner!.query('SELECT count(*)::int AS n, coalesce(md5(string_agg(o::text, \'|\' ORDER BY o.id)), \'\') AS h FROM outbox o')).rows[0],
  });
  const REFUSE_BODY = (seen: string) => ({ status: 'rejected', note: NOTE, seenStatus: seen });
  const filedReport = async (p: Published) => {
    const reporter = await newOwner('مبلّغ');
    return (await owner!.query(
      `INSERT INTO reports (reporter_id, reported_id, kind, content_id, reason, content_summary) VALUES ($1, $2, 'askedService', $3, 'offensive', 'محتوى مسيء') RETURNING id`,
      [reporter.id, p.it.ownerId, p.it.id])).rows[0].id as string;
  };

  test('(a) A refuses a published project with a note (the cancel) and sends the SAME refusal again, as he saw it: the door\'s own 200, byte for byte what the first answered, and nothing is written, nobody is told', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const p = await published(app);
      const first = await press(app, 'request', m1, p.it.key, REFUSE_BODY('open'));
      assert.equal(first.statusCode, 200, first.body);
      const done = await whole(p);
      // CONTROLS: it is a cancel A made through this door, from one clock, and everybody was told once.
      const row = await projectRow(p.it.id);
      assert.deepEqual([row.status, row.deleted_at !== null, row.cancelled_by_moderator_at !== null, row.reviewed_by], ['closed', true, true, m1.id]);
      assert.equal(row.reviewed_at.getTime(), row.cancelled_by_moderator_at.getTime(), 'one clock: the review time IS the mark');
      const offers = (await owner!.query('SELECT status::text AS s, visit_status::text AS v FROM applications WHERE request_id = $1 ORDER BY contractor_id', [p.it.id])).rows;
      assert.deepEqual(offers.map((o) => [o.s, o.v]).sort(), [['rejected', 'none'], ['rejected', 'none']], 'both offers ended, the booked visit with them');
      for (const id of p.holders) assert.equal((await inbox(id)).filter((n) => n.type === 'moderation').length, 1, 'each offer holder and the invited contractor were told once, by the cancel');
      assert.equal((await inbox(p.it.ownerId)).filter((n) => n.type === 'moderation').length, 2, 'the owner: A\'s approval and the cancel');
      // THE REPLAY, as he saw it open and as a project sent back to waiting.
      for (const seen of ['open', 'pending']) {
        const again = await press(app, 'request', m1, p.it.key, REFUSE_BODY(seen));
        assert.equal(again.statusCode, 200, `${seen}: ${again.body}`);
        assert.deepEqual(again.json(), first.json(), `${seen}: the same status and body the door answered for the original cancel`);
        assert.equal(await whole(p), done, `${seen}: the row, the offers, the visits, the engagements, the owner's and the offer holders' notifications and the outbox are byte for byte as the cancel left them`);
      }
    } finally { await app.close(); }
  });

  test('(b) B presses that refusal after A\'s cancel: 409 state_changed, whatever he saw, and nothing is written', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const p = await published(app);
      assert.equal((await press(app, 'request', m1, p.it.key, REFUSE_BODY('open'))).statusCode, 200);
      const done = await whole(p);
      for (const seen of ['open', 'pending']) {
        assert.deepEqual(refusal(await press(app, 'request', m2, p.it.key, REFUSE_BODY(seen))), STALE, `B, saw ${seen}`);
        assert.equal(await whole(p), done, `B, saw ${seen}: nothing written`);
      }
      // CONTROL: the same words from A are the quiet success, so the 409 above is B's alone.
      assert.equal((await press(app, 'request', m1, p.it.key, REFUSE_BODY('open'))).statusCode, 200);
      assert.equal(await whole(p), done);
    } finally { await app.close(); }
  });

  test('(c) a REPORT\'s takedown cancels the project; A, who approved it, presses a stale refusal: 409 state_changed, even when A is the one who resolved the report', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const resolver of [m2, m1]) {
        const p = await published(app);                                       // A (m1) approved it
        const report = await filedReport(p);
        const down = await press(app, 'report', resolver, report, { status: 'resolved', note: 'مسيء', takedown: true, seenStatus: 'pending' });
        assert.equal(down.statusCode, 200, down.body);
        const row = await projectRow(p.it.id);
        assert.deepEqual([row.status, row.cancelled_by_moderator_at !== null, row.reviewed_by], ['closed', true, m1.id], 'CONTROL: the report door cancelled it, and A\'s approval is still the last review');
        assert.notEqual(row.reviewed_at.getTime(), row.cancelled_by_moderator_at.getTime(), 'CONTROL: the report door wrote no review time, so the pair does not meet');
        const done = await whole(p);
        for (const seen of ['open', 'pending']) {
          assert.deepEqual(refusal(await press(app, 'request', m1, p.it.key, REFUSE_BODY(seen))), STALE, `A, saw ${seen}, report resolved by ${resolver === m1 ? 'A himself' : 'B'}`);
          assert.equal(await whole(p), done, 'nothing written');
        }
      }
    } finally { await app.close(); }
  });

  test('(d) A cancels, then A presses APPROVE as he saw it: 409 state_changed, the cancel stands, nothing is written', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const p = await published(app);
      assert.equal((await press(app, 'request', m1, p.it.key, REFUSE_BODY('open'))).statusCode, 200);
      const done = await whole(p);
      for (const seen of ['open', 'pending']) {
        assert.deepEqual(refusal(await press(app, 'request', m1, p.it.key, { status: 'open', seenStatus: seen })), STALE, `A approves, saw ${seen}`);
        assert.equal(await whole(p), done);
      }
      assert.equal((await projectRow(p.it.id)).status, 'closed');
    } finally { await app.close(); }
  });
});
