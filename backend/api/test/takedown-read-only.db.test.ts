// منصة مقاولون — TAKEDOWN-RO (0384; owner, 8 Nov: "Show it read-only"): what a report's takedown hid stays in its
// owner's own list, marked `takenDown`, and nowhere else.
//
// Each of the four lists, over HTTP, as each owner: the owner's live row and the one a report took down, in the list's
// order, the second marked; not the one the owner withdrew; not anybody else's takedown; the hidden row's own detail
// still 404, so it stays read-only; and once put back it is an ordinary row again. Takedowns and restores go through
// the moderators' doors; the rows are written as the loader writes them, so `posted_at` is kept as given.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { owner: '+966552183724', stranger: '+966552183725', reporter: '+966552183726', moderator: '+966552183727' } as const;
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = 'owner' | 'stranger';
const who: Record<Who, { id: string; headers: Record<string, string> }> = {} as never;
let reporter = '', moderator = '', modSession = '';
let city = 0, region = 0;
const store: ObjectStore = {
  name: 'fake',
  async delete() {}, async move() {}, async settle() {}, async head() { return null; },
  async signPut(key, contentType, bytes) {
    return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 };
  },
  publicUrl: (key) => `https://files.mokawlon.com/${key}`,
};

/** The four lists: the route, the report kind its takedown is filed under, and how the loader writes one of its rows. */
const LISTS = [
  { name: 'G12', url: '/api/v1/me/properties', kind: 'property', table: 'properties',
    insert: `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, is_active,
                                     reviewed_at, posted_at, price, city_id, region_id, ad_license_number, ad_license_expiry, deleted_at)
             VALUES ($1, $2, 'عقار للاختبار', 'apartment', 'wantedBuy', 'wanted', 'approved', true, now(), $3, 100, $4, $5, '', NULL, $6) RETURNING id` },
  { name: 'H9', url: '/api/v1/me/listings', kind: 'good', table: 'listings',
    insert: `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, is_active,
                                   reviewed_at, migrated, posted_at, price, city_id, region_id, deleted_at)
             VALUES ($1, $2, 'عرض للاختبار', 'excavator', 'sale', 'sale', 'approved', true, now(), true, $3, 100, $4, $5, $6) RETURNING id` },
  { name: 'I8', url: '/api/v1/me/ads', kind: 'sponsoredAd', table: 'sponsored_ads',
    insert: `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, posted_at, deleted_at)
             SELECT $1, $2, 'إعلان للاختبار', 'تفاصيل', 'offering', $4, $3, $6 WHERE $5::int IS NOT NULL RETURNING id` },
  { name: 'D9', url: '/api/v1/me/requests', kind: 'askedService', table: 'requests',
    insert: `INSERT INTO requests (customer_id, slug, details, status, city_id, posted_at, published_at, reviewed_at, deleted_at)
             SELECT $1, $2, 'مشروع للاختبار', 'open', $4, $3, $3, now(), $6 WHERE $5::int IS NOT NULL RETURNING id` },
] as const;
type List = (typeof LISTS)[number];
/** Each list's rows by role: the owner's live one, the owner's one a report takes down, the owner's one they withdrew
 *  themselves, and the stranger's one a report takes down. */
const rows: Record<string, { live: string; hidden: string; withdrawn: string; theirs: string; report: string }> = {};

async function clean(): Promise<void> {
  const phones = Object.values(PH);
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'",
    [phones]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [phones]);
  await owner!.query('BEGIN');
  await owner!.query("SELECT set_config('app.role','etl',true)");
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [phones]);
  await owner!.query('COMMIT');
}

/** A report against `reported`'s row, filed by the reporter through the app's own role. */
async function file(kind: string, reported: string, content: string): Promise<string> {
  const id = randomUUID();
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [reporter]);
    await c.query(`INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
      VALUES ($1, app_account_id(), $2, $3::report_kind, 'offensive', $4, 'اختبار')`, [id, reported, kind, content]);
    await c.query('COMMIT');
  } catch (err) { await c.query('ROLLBACK'); throw err; } finally { c.release(); }
  return id;
}
/** One of the moderators' doors, as an elevated moderator. */
async function asModerator(sql: string, params: unknown[]): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
      [moderator, modSession]);
    await owner!.query(sql, params);
    await owner!.query('COMMIT');
  } catch (err) { await owner!.query('ROLLBACK'); throw err; }
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    ({ id: city, region_id: region } = (await owner.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    for (const k of ['owner', 'stranger'] as const) {
      const phone = PH[k];
      const id = (await owner.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مالك', true) RETURNING id`, [phone])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      who[k] = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    }
    await first.close();
    reporter = (await owner.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مبلغ', true) RETURNING id`, [PH.reporter])).rows[0].id;
    moderator = (await owner.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مشرف', true) RETURNING id`, [PH.moderator])).rows[0].id;
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
    const s = (await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [moderator])).rows[0];
    modSession = s.id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')",
      [moderator, s.id, s.family_id]);
    // As the loader writes them: newest first is live, hidden, withdrawn, so each list's order is fixed.
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role','etl',true)");
    for (const l of LISTS) {
      const put = async (k: Who, tag: string, at: string, gone: string | null) => String((await owner!.query(l.insert,
        [who[k].id, `takedown-ro-${process.pid}-${l.name}-${tag}`, at, city, region, gone])).rows[0].id);
      rows[l.name] = {
        live: await put('owner', 'live', '2026-10-03 10:00:00+00', null),
        hidden: await put('owner', 'hidden', '2026-10-02 10:00:00+00', null),
        withdrawn: await put('owner', 'withdrawn', '2026-10-01 10:00:00+00', new Date().toISOString()),
        theirs: await put('stranger', 'theirs', '2026-10-02 10:00:00+00', null),
        report: '',
      };
    }
    await owner.query('COMMIT');
    for (const l of LISTS) {
      const r = rows[l.name];
      r.report = await file(l.kind, who.owner.id, r.hidden);
      await asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [r.report]);
      await asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [await file(l.kind, who.stranger.id, r.theirs)]);
    }
  } catch (err) {
    await owner?.query('ROLLBACK').catch(() => {});
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

type Row = { id: string; takenDown: boolean };
async function list(app: ReturnType<typeof buildServer>, l: List, k: Who): Promise<Row[]> {
  const res = await app.inject({ method: 'GET', url: l.url, headers: who[k].headers });
  assert.equal(res.statusCode, 200, `${l.url}: ${res.body}`);
  return (res.json() as { items: Row[] }).items.map((r) => ({ id: r.id, takenDown: r.takenDown }));
}

describe('TAKEDOWN-RO: a takedown stays in its owner\'s list, read-only', () => {
  for (const l of LISTS) {
    test(`${l.name} ${l.url}: the owner's live row, then the one a report took down, marked; not the one they withdrew`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      const r = rows[l.name];
      // THE CONTROL: both are gone from the table's own point of view, one by a takedown and one by its owner.
      const { rows: gone } = await owner!.query(`SELECT id FROM ${l.table} WHERE id = ANY($1) AND deleted_at IS NOT NULL ORDER BY id`,
        [[r.hidden, r.withdrawn]]);
      assert.equal(gone.length, 2, 'the fixture is not the shape this test reads');
      assert.deepEqual(await list(app, l, 'owner'), [{ id: r.live, takenDown: false }, { id: r.hidden, takenDown: true }]);
      await app.close();
    });

    test(`${l.name}: anybody else's takedown is theirs alone — each owner sees only their own`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      const r = rows[l.name];
      assert.deepEqual(await list(app, l, 'stranger'), [{ id: r.theirs, takenDown: true }]);
      await app.close();
    });

    test(`${l.name}: the hidden row's own detail is still 404 (a project's, 0511, is read by its owner, takenDown true)`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      const r = rows[l.name];
      assert.equal((await app.inject({ method: 'GET', url: `${l.url}/${r.live}`, headers: who.owner.headers })).statusCode, 200);
      // A PROJECT'S is read by its owner since 0511 (M14): the form opens prefilled from it, to replace it; `takenDown` says why.
      const hidden = await app.inject({ method: 'GET', url: `${l.url}/${r.hidden}`, headers: who.owner.headers });
      assert.equal(hidden.statusCode, l.url === '/api/v1/me/requests' ? 200 : 404);
      if (l.url === '/api/v1/me/requests') assert.equal(hidden.json().takenDown, true);
      await app.close();
    });
  }

  // MOD-CANCEL (0532, MC-S1; 0533, MC-S2): D9's rows and D10's one carry `cancelledByModerator` (a moderator's takedown CANCELLED the project) and `replaceable`
  // («عدّل وأعد الإرسال» is open to it: request_replace_refusal is NULL) on EVERY row, named in the response schema or the serializer strips them. Since 0533 a report's
  // takedown of a published open project IS the cancel (the fixture below), so the rows a takedown made are `cancelledByModerator: true` and replaceable (nobody was hired);
  // the control of a takedown that only HID a project (a completed one) is the last test of this describe.
  test('D9 and D10 carry both keys on every row: a live project is {false, false}; a report\'s takedown of an open project is a moderator\'s cancel, replaceable', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const r = rows.D9;
    const items = (await app.inject({ method: 'GET', url: '/api/v1/me/requests', headers: who.owner.headers })).json().items as Record<string, unknown>[];
    const flags = (x: Record<string, unknown> | undefined) => x && ({ id: x.id, takenDown: x.takenDown, cancelledByModerator: x.cancelledByModerator, replaceable: x.replaceable });
    assert.deepEqual(items.map((x) => typeof x.cancelledByModerator + '/' + typeof x.replaceable), ['boolean/boolean', 'boolean/boolean'], 'both keys are on EVERY row of D9');
    assert.deepEqual(flags(items.find((x) => x.id === r.live)), { id: r.live, takenDown: false, cancelledByModerator: false, replaceable: false });
    assert.deepEqual(flags(items.find((x) => x.id === r.hidden)), { id: r.hidden, takenDown: true, cancelledByModerator: true, replaceable: true });
    // D10, the one row: the same flags, and the live one carries them too (`false`, `false`), not by being absent.
    const one = async (id: string) => (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: who.owner.headers })).json() as Record<string, unknown>;
    assert.deepEqual(flags(await one(r.live)), { id: r.live, takenDown: false, cancelledByModerator: false, replaceable: false });
    assert.deepEqual(flags(await one(r.hidden)), { id: r.hidden, takenDown: true, cancelledByModerator: true, replaceable: true });
    // THE STRANGER's list, from the stranger's own takedown: replaceable by the stranger, whose it is.
    const theirs = (await app.inject({ method: 'GET', url: '/api/v1/me/requests', headers: who.stranger.headers })).json().items as Record<string, unknown>[];
    assert.deepEqual(flags(theirs[0]), { id: r.theirs, takenDown: true, cancelledByModerator: true, replaceable: true });
    await app.close();
  });

  test('put back, it is an ordinary row again on every list', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    for (const l of LISTS) {
      const r = rows[l.name];
      if (l.url === '/api/v1/me/requests') {
        // 0533: the takedown of this published open project CANCELLED it: its restore is refused by name and the row stays the read-only takedown it was.
        await assert.rejects(() => asModerator('SELECT report_restore($1)', [r.report]), (e) => (e as { constraint?: string }).constraint === 'restore_cancelled');
        assert.deepEqual(await list(app, l, 'owner'), [{ id: r.live, takenDown: false }, { id: r.hidden, takenDown: true }], `${l.name}: a cancelled project came back`);
        continue;
      }
      await asModerator('SELECT report_restore($1)', [r.report]);
      assert.deepEqual(await list(app, l, 'owner'), [{ id: r.live, takenDown: false }, { id: r.hidden, takenDown: false }], l.name);
    }
    await app.close();
  });

  test('0533 control: a takedown that only HID a project (a completed one) is not a cancel: D9 and D10 say {cancelledByModerator: false, replaceable: false}, and put back it is an ordinary row again', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    await owner!.query('BEGIN');
    await owner!.query("SELECT set_config('app.role','etl',true)");
    const done = String((await owner!.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at, city_id, region_id)
       VALUES ($1, $2, 'ترميم مكتمل', 'completed', now(), now(), now(), $3, $4) RETURNING id`, [who.owner.id, `takedown-ro-${process.pid}-done`, city, region])).rows[0].id);
    await owner!.query('COMMIT');
    const report = await file('askedService', who.owner.id, done);
    await asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [report]);
    const flags = (x: Record<string, unknown> | undefined) => x && ({ takenDown: x.takenDown, cancelledByModerator: x.cancelledByModerator, replaceable: x.replaceable });
    const items = (await app.inject({ method: 'GET', url: '/api/v1/me/requests', headers: who.owner.headers })).json().items as Record<string, unknown>[];
    assert.deepEqual(flags(items.find((x) => x.id === done)), { takenDown: true, cancelledByModerator: false, replaceable: false });
    const one = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${done}`, headers: who.owner.headers })).json() as Record<string, unknown>;
    assert.deepEqual(flags(one), { takenDown: true, cancelledByModerator: false, replaceable: false });
    await asModerator('SELECT report_restore($1)', [report]);
    const back = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${done}`, headers: who.owner.headers })).json() as Record<string, unknown>;
    assert.deepEqual(flags(back), { takenDown: false, cancelledByModerator: false, replaceable: false });
    await app.close();
  });
});
