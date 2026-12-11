// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS E2, THE PROJECTS' QUEUE (the G7 lesson, docs/LESSONS.md 2026-11-27: «diff the page's published keys against the card's»).
// A MODERATOR READS A PENDING PROJECT'S ANSWERS BEFORE HE PUBLISHES IT. The project page publishes the customer's answers the moment
// he publishes it — a written «أخرى: …» and the free-text answers included, which no word filter reads (the owner, 28 Nov 2026) —
// and until this change the queue row carried no `specs`: the page the moderator opens from the queue reads the public door, which
// serves no pending project, so it kept the row's empty answers. Written the way production writes it (POST through the route, as a
// signed-in customer) and read the way each person reads it, with their own door. Every value is written out here by hand.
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

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552170076';
const MODERATOR = '+966552170074';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let mod: { id: string; headers: Record<string, string> };
let city = 0, trade = 0;

const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake',
  async delete(key) { objects.delete(key); },
  async move(from, to) { const o = objects.get(from); if (o) { objects.set(to, o); objects.delete(from); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) {
    return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 };
  },
  async head(key) { return objects.get(key) ?? null; },
  publicUrl: (key) => `https://files.mokawlon.com/${key}`,
};

async function clean(): Promise<void> {
  for (const phone of [CUSTOMER, MODERATOR]) {
    await owner!.query(
      "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'", [phone]);
    await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [phone]);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [phone]);
  }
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string) => {
      const id = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      return { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    };
    me = await signIn(CUSTOMER, 'عميل');
    mod = await signIn(MODERATOR, 'مشرف');
    // A moderator, and a step-up on THIS session: the queue is behind the `elevated` guard.
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod.id]);
    const session = (await owner.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [mod.id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [mod.id, session]);
    await first.close();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

type Server = ReturnType<typeof buildServer>;

const post = (app: Server, payload: object) => app.inject({ method: 'POST', url: '/api/v1/requests', payload, headers: me.headers });
const decide = (app: Server, id: string, payload: object) =>
  app.inject({ method: 'POST', url: `/api/v1/admin/requests/${id}/decision`, payload, headers: mod.headers });

/** The row as the moderator's QUEUE serves it (the pending list, or a history tab), by id. */
async function queueRow(app: Server, id: string, status?: string): Promise<Record<string, any> | undefined> {
  const r = await app.inject({ method: 'GET', url: `/api/v1/admin/requests${status ? `?status=${status}` : ''}`, headers: mod.headers });
  assert.equal(r.statusCode, 200, `the moderator's queue was refused: ${r.statusCode} ${r.body}`);
  return (r.json().items as Record<string, any>[]).find((x) => x.id === id);
}

// A bathroom, supplied and installed: a count, a yes, a free-text answer (`accessNotes`, the site block's) and a choice written as
// «أخرى: …» (`accessRoad`), beside a key no block declares, which the open board drops.
const SPECS = { bathroomCount: 2, replumb: true, accessNotes: 'المدخل من الباب الخلفي للفيلا', accessRoad: 'أخرى: طريق ترابي',
  notAKeyAnybodyDeclared: 'x' };
// What the open board publishes of them, written out: every declared answer, the written «أخرى» included, the stray key gone.
const PUBLISHED = { bathroomCount: 2, replumb: true, accessNotes: 'المدخل من الباب الخلفي للفيلا', accessRoad: 'أخرى: طريق ترابي' };
const PROJECT = () => ({
  details: 'تجديد دورتي مياه مع تغيير السباكة', cityId: city, budgetMin: 5000, budgetMax: 15000, isUrgent: false,
  projectTypeKey: 'bathroom', contractScope: 'supplyAndInstall', specs: SPECS,
  tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [],
});

describe('goods E2: a moderator reads a pending project\'s answers in the queue, before he publishes it', () => {
  test('THE QUEUE and THE «الكل» TAB carry the answers the open board will publish — a written «أخرى» and a free-text answer included — and the page, once published, publishes exactly those', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = await post(app, PROJECT());
      assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
      const id = made.json().id as string;
      // A key no block declares, written into the STORED answers as the loader writes them (verbatim): the create door dropped the
      // one it was sent, so without this the stored answers are already the published ones and a queue that skipped the filter
      // could not be told from one that ran it.
      await owner!.query(`UPDATE requests SET specs = specs || '{"notAKeyAnybodyDeclared": "x"}'::jsonb WHERE id = $1`, [id]);
      assert.deepEqual((await owner!.query('SELECT specs FROM requests WHERE id = $1', [id])).rows[0].specs,
        { ...PUBLISHED, notAKeyAnybodyDeclared: 'x' }, 'CONTROL: the stored answers hold the stray key');
      // THE PRECONDITION the review rests on: the project is pending, and the page the moderator opens from the queue does not serve it.
      assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s, 'pending');
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/requests/${id}`, headers: mod.headers })).statusCode, 404,
        'the public page serves a pending project, so the queue row would not be the moderator\'s only copy');

      const pending = await queueRow(app, id);
      assert.ok(pending, 'the pending queue does not list the project');
      assert.deepEqual(pending.specs, PUBLISHED, 'THE QUEUE ROW DOES NOT CARRY THE ANSWERS: they would go public unread');
      const all = await queueRow(app, id, 'all');
      assert.ok(all, 'the «الكل» tab does not list the pending project');
      assert.deepEqual(all.specs, PUBLISHED, 'the history route\'s row does not carry the answers');

      // Published: the page publishes what the moderator read, no more.
      assert.equal((await decide(app, id, { status: 'open', seenStatus: 'pending' })).statusCode, 200);
      const page = await app.inject({ method: 'GET', url: `/api/v1/requests/${id}`, headers: APP });
      assert.equal(page.statusCode, 200, `the published project's page was not served: ${page.body}`);
      assert.deepEqual(page.json().specs, PUBLISHED, 'the page publishes answers the queue row did not show');
      assert.deepEqual((await queueRow(app, id, 'published'))?.specs, PUBLISHED, '«المنشورة»');

      // THE G7 PIN: every key the page publishes that the card does not carry, as a LITERAL set. Each is the platform's or the
      // poster's account's (counters, the publication time, the poster's first name and picture, the caller's own block, the
      // ratings, a cancel told to the parties, the site's pin told to the hired contractor alone), or the card's under another name
      // (`trades` is the card's `tradeIds`, the region its city's): none is the customer's words. A key the page gains lands here.
      const cardKeys = new Set(Object.keys((await queueRow(app, id, 'published'))!));
      assert.deepEqual(Object.keys(page.json()).filter((k) => !cardKeys.has(k)).sort(), [
        'applicationsCount', 'cancelledAt', 'customerBlockedByCaller', 'posterFirstName', 'posterImageUrl', 'posterRating',
        'posterReviews', 'publishedAt', 'regionId', 'siteLocation', 'trades', 'views']);
    } finally { await app.close(); }
  });
});
