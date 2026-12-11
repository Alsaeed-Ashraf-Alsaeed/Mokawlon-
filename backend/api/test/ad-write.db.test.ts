// منصة مقاولون — I3 and I4 over HTTP, against the database (batch 26).
//
// The third of a family, and the tests are shaped like the other two so a reader comparing
// them sees the DIFFERENCES: no catalogue pair to satisfy, no photo floor, four pictures
// rather than ten, three trades, and a price the client never sends.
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
// Imported directly as well as driven through the routes: `core-coverage.test.ts` asks that a
// module running SQL be reached by a test with a real schema behind it.
import { createAd, type AdDraft } from '../../core/src/ad-write.ts';
import { withActor } from '../../core/src/actor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const PUBLISHER = '+966552180002';
const STRANGER = '+966552170098';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let city = 0, trades: number[] = [];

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
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'",
    [[PUBLISHER, STRANGER]]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[PUBLISHER, STRANGER]]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[PUBLISHER, STRANGER]]);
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
    trades = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 4')).rows.map((r) => Number(r.id));
    assert.equal(trades.length, 4, 'the trades catalogue is too small for these cases');
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'ناشر', true) RETURNING id`, [PUBLISHER])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: PUBLISHER }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: PUBLISHER, code: sent.get(PUBLISHER) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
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

async function uploaded(app: ReturnType<typeof buildServer>): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}
const post = (app: ReturnType<typeof buildServer>, payload: object) =>
  app.inject({ method: 'POST', url: '/api/v1/ads', payload, headers: me.headers });
const draft = (over: Record<string, unknown> = {}) => ({
  title: 'مؤسسة الإنشاءات الحديثة', details: 'خدمات مقاولات عامة في الرياض',
  kind: 'offering', contactPhone: '+966552170098', cityId: city,
  priceText: '١٢٥٠ ريال قابل للتفاوض', tradeIds: [trades[0], trades[1]], uploadIds: [],
  ...over,
});
const refusal = (res: { statusCode: number; json(): { error: { code: string; field?: string; reason?: string } } }) =>
  ({ status: res.statusCode, ...res.json().error });

describe('posting a sponsored announcement (I3)', () => {
  test('it is born pending, with its trades, and the PRICE is derived not sent', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = [await uploaded(app), await uploaded(app)];
    const made = await post(app, draft({ uploadIds: pics }));
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    const { id, slug, status } = made.json();
    assert.equal(status, 'pending');
    assert.match(slug, /-[0-9a-z]{6}$/, 'the address is minted from the title with a random tail');

    const row = (await owner!.query(
      `SELECT publisher_id, status::text AS status, kind::text AS kind, price_text, price,
              contact_phone, city_id, region_id
         FROM sponsored_ads WHERE id = $1`, [id])).rows[0];
    assert.equal(row.publisher_id, me.id);
    assert.equal(row.status, 'pending');
    assert.equal(row.kind, 'offering');
    // THE GENERATED COLUMN. The client sent Arabic-Indic digits in free text and the database
    // produced the number — nothing in the API parsed it, and the app role holds no grant to
    // write `price` at all.
    assert.equal(row.price_text, '١٢٥٠ ريال قابل للتفاوض');
    assert.equal(Number(row.price), 1250);
    // The region is READ from the city, never taken from the client.
    assert.ok(row.region_id !== null, 'the region was not derived from the city');

    const t2 = (await owner!.query(
      'SELECT trade_id, ordinal FROM sponsored_ad_trades WHERE ad_id = $1 ORDER BY ordinal', [id])).rows;
    assert.deepEqual(t2.map((r) => Number(r.trade_id)), [trades[0], trades[1]]);
    assert.deepEqual(t2.map((r) => Number(r.ordinal)), [1, 2]);
    const imgs = (await owner!.query(
      'SELECT upload_id FROM sponsored_ad_images WHERE ad_id = $1 ORDER BY ordinal', [id])).rows;
    assert.deepEqual(imgs.map((r) => r.upload_id), pics);
    await app.close();
  });

  test('NO photographs is fine here, where the other two boards refuse it', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const made = await post(app, draft({ uploadIds: [] }));
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM sponsored_ad_images WHERE ad_id = $1', [made.json().id])).rows[0].count), 0);
    // And FOUR is the ceiling, not ten — the one line that differs from the sibling doors.
    const five = [];
    for (let i = 0; i < 5; i++) five.push(await uploaded(app));
    assert.equal((await post(app, draft({ uploadIds: five }))).statusCode, 400,
      'the schema should refuse a fifth picture before it reaches the door');
    await app.close();
  });

  test('the trades are checked, counted and de-duplicated', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    // A trade nobody defined. The foreign key would say 23503; the route says which field.
    assert.deepEqual(refusal(await post(app, draft({ tradeIds: [32767] }))),
      { status: 409, code: 'conflict', reason: 'unknown_trade', field: 'tradeIds' });
    // 0575 (legal issue 19): «عامل», known and no longer offered, by its own name.
    const { rows: [labourer] } = await owner!.query("SELECT id FROM trades WHERE label = 'عامل' AND retired");
    assert.ok(labourer, 'the seed has not retired «عامل»: this measures nothing'); // CONTROL
    assert.deepEqual(refusal(await post(app, draft({ tradeIds: [Number(labourer.id)] }))),
      { status: 409, code: 'conflict', reason: 'trade_retired', field: 'tradeIds' });
    // Four is one too many, and the schema refuses it before core counts.
    assert.equal((await post(app, draft({ tradeIds: trades }))).statusCode, 400);
    // The same trade twice is a 400 rather than a 23505 from the composite primary key.
    assert.equal((await post(app, draft({ tradeIds: [trades[0], trades[0]] }))).statusCode, 400);
    // A city the catalogue does not hold. (A region's own entry IS a city, the owner, 22 October 2026:
    // see "a region's own entry is a city" below.)
    assert.deepEqual(refusal(await post(app, draft({ cityId: 32000 }))),
      { status: 409, code: 'conflict', reason: 'unknown_city', field: 'cityId' });
    await app.close();
  });

  test('a refused create leaves NO announcement, even though the row went in first', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const mine = await uploaded(app);
    const before = Number((await owner!.query(
      'SELECT count(*) FROM sponsored_ads WHERE publisher_id = $1', [me.id])).rows[0].count);
    const tradesBefore = Number((await owner!.query(
      'SELECT count(*) FROM sponsored_ad_trades')).rows[0].count);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO uploads (account_id, kind, object_key, public_key, content_type, bytes,
                            completed_at, public_url)
       VALUES ($1, 'public_image', 'incoming/x/ad-theirs.webp', 'public/images/ad-theirs.webp',
               'image/webp', 64, now(), 'https://files.mokawlon.com/public/images/ad-theirs.webp')
       RETURNING id`, [them])).rows[0].id;
    assert.deepEqual(refusal(await post(app, draft({ uploadIds: [mine, theirs] }))),
      { status: 409, code: 'conflict', reason: 'unknown_photo', field: 'uploadIds' });
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM sponsored_ads WHERE publisher_id = $1', [me.id])).rows[0].count), before,
      'a refused announcement was left in the table');
    // THE TRADES ARE THE POINT HERE, because `setTrades` runs BEFORE the pictures are checked.
    //
    // The first version of this assertion counted ORPHANED trade rows and expected zero. That
    // check cannot fail: `sponsored_ad_trades_ad_id_fkey` is ON DELETE CASCADE, so a trade row
    // without a parent is impossible by construction, and the assertion was green whether the
    // rollback worked, whether `setTrades` ran, or whether either existed at all. Green by
    // absence of the mechanism, in the assertion written to answer my own weak point — found
    // by `mokawlon-a0` asking to test this properly rather than by the test failing.
    //
    // What CAN be false is the count returning to its baseline, and it is paired with positive
    // evidence that `setTrades` does write rows at all — otherwise "no trades were left" is
    // satisfied by never writing any.
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM sponsored_ad_trades')).rows[0].count), tradesBefore,
      'the refused create left trade rows behind');
    const good = await post(app, draft({ tradeIds: [trades[0], trades[1]] }));
    assert.equal(good.statusCode, 200);
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM sponsored_ad_trades WHERE ad_id = $1', [good.json().id])).rows[0].count),
      2, 'setTrades writes nothing, so the assertion above was never measuring a rollback');
    await app.close();
  });
});

describe('editing a sponsored announcement (I4)', () => {
  test('an edit replaces trades and pictures, and sends it back for review', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const first = [await uploaded(app), await uploaded(app)];
    const { id } = (await post(app, draft({ uploadIds: first }))).json();
    await owner!.query(
      `UPDATE sponsored_ads SET status = 'approved', reviewed_at = now() WHERE id = $1`, [id]);
    assert.equal((await owner!.query('SELECT status FROM sponsored_ads WHERE id = $1', [id])).rows[0].status,
      'approved');

    const next = [await uploaded(app)];
    const saved = await app.inject({
      method: 'PUT', url: `/api/v1/ads/${id}`, headers: me.headers,
      payload: draft({ title: 'مؤسسة الإنشاءات الحديثة للمقاولات', tradeIds: [trades[2]], uploadIds: next }),
    });
    assert.equal(saved.statusCode, 200, JSON.stringify(saved.json()));
    assert.equal(saved.json().status, 'pending', 'an edited announcement kept an approval it was not reviewed under');
    const row = (await owner!.query('SELECT title FROM sponsored_ads WHERE id = $1', [id])).rows[0];
    assert.equal(row.title, 'مؤسسة الإنشاءات الحديثة للمقاولات');
    assert.deepEqual((await owner!.query(
      'SELECT trade_id FROM sponsored_ad_trades WHERE ad_id = $1', [id])).rows.map((r) => Number(r.trade_id)),
      [trades[2]], 'the trades were not replaced');
    assert.deepEqual((await owner!.query(
      'SELECT upload_id FROM sponsored_ad_images WHERE ad_id = $1 ORDER BY ordinal', [id])).rows
      .map((r) => r.upload_id), next);
    // The two that fell out are let go, so the worker takes their objects.
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL', [first])).rows[0].count),
      2, 'the replaced pictures are stored for ever');
    await app.close();
  });

  test('a photograph alone is an edit, and so is a trade: changed, an approved announcement goes back and off the strip, and the publisher is told; saved as it is, it keeps its approval (W-13c)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = [await uploaded(app), await uploaded(app)];
    const { id } = (await post(app, draft({ uploadIds: pics, tradeIds: [trades[0]] }))).json();
    const approve = () => owner!.query(
      "UPDATE sponsored_ads SET status = 'approved', reviewed_at = now(), review_note = 'تم' WHERE id = $1", [id]);
    const live = async () => (await app.inject({ method: 'GET', url: `/api/v1/ads/${id}`, headers: APP })).statusCode;
    await approve();
    assert.equal(await live(), 200);
    for (const [what, payload] of [
      ['one photograph fewer', draft({ uploadIds: [pics[0]], tradeIds: [trades[0]] })],
      ['another trade', draft({ uploadIds: [pics[0]], tradeIds: [trades[1]] })],
    ] as const) {
      const edited = await app.inject({ method: 'PUT', url: `/api/v1/ads/${id}`, headers: me.headers, payload });
      assert.equal(edited.statusCode, 200, edited.body);
      assert.equal(edited.json().status, 'pending', `${what}: the publisher was told the announcement is still approved`);
      assert.deepEqual((await owner!.query('SELECT status, review_note FROM sponsored_ads WHERE id = $1', [id])).rows[0],
        { status: 'pending', review_note: '' }, what);
      assert.equal(await live(), 404, `${what}: an announcement no moderator saw is on the strip`);
      await approve();
    }
    const same = await app.inject({
      method: 'PUT', url: `/api/v1/ads/${id}`, headers: me.headers,
      payload: draft({ uploadIds: [pics[0]], tradeIds: [trades[1]] }),
    });
    assert.equal(same.statusCode, 200, same.body);
    assert.equal(same.json().status, 'approved', 'an unchanged save lost its approval');
    await app.close();
  });

  test('somebody else\'s announcement is a 404, and is left alone', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind)
       VALUES ($1, $2, 'إعلان الغريب', 'تفاصيل', 'offering') RETURNING id`,
      [them, `غريب-ad-${Date.now()}`])).rows[0].id;
    const res = await app.inject({
      method: 'PUT', url: `/api/v1/ads/${theirs}`, headers: me.headers,
      payload: draft({ title: 'استوليت على هذا الإعلان' }),
    });
    assert.equal(res.statusCode, 404);
    assert.equal((await owner!.query('SELECT title FROM sponsored_ads WHERE id = $1', [theirs])).rows[0].title,
      'إعلان الغريب', 'a stranger edited somebody else\'s announcement');
    await app.close();
  });

  test('the TWO DOORS agree on meaning, and the in-process one is named', async (t) => {
    if (needDb(t)) return;
    // `mokawlon-a0` measured these apart: the HTTP schema made a repeated trade a 400 while
    // core silently de-duplicated it and created the announcement — two answers to one input,
    // and AGENTS.md has BOTH doors live (the website's server code calls core in-process).
    //
    // They now agree that a repeat is REFUSED. They still differ in SHAPE, and that is
    // declared here rather than left for somebody to discover: the HTTP door refuses first
    // with a 400 whose `issues` name the field, so the 422s are reachable only in process.
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const sessionId = (await owner!.query(
      `SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL
        ORDER BY created_at DESC LIMIT 1`, [me.id])).rows[0].id as string;
    const inProcess = (d: Record<string, unknown>) => withActor(
      pool!, { role: 'user', accountId: me.id, sessionId }, (tx) => createAd(tx, draft(d) as AdDraft));

    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['a repeated trade', { tradeIds: [trades[0], trades[0]] }, 'duplicate_trade'],
      ['four trades', { tradeIds: trades }, 'too_many_trades'],
      ['five pictures', { uploadIds: ['a', 'b', 'c', 'd', 'e'] }, 'too_many_photos'],
    ];
    for (const [what, over, named] of cases) {
      // IN PROCESS: the named outcome, which is the contract a webapp caller gets.
      const patched = what === 'five pictures'
        ? { uploadIds: [await uploaded(app), await uploaded(app), await uploaded(app),
                        await uploaded(app), await uploaded(app)] }
        : over;
      assert.equal((await inProcess(patched)).outcome, named, `in process, ${what}`);
      // OVER HTTP: a 400 that NAMES THE FIELD in `issues` — which is why the 422 above is not
      // a loss to a client, and why widening the schema to reach it would be the wrong fix.
      const res = await post(app, draft(patched));
      assert.equal(res.statusCode, 400, `over HTTP, ${what}`);
      const body = res.json() as { error: { code: string; issues?: string[] } };
      assert.equal(body.error.code, 'validation_failed');
      const field = what === 'five pictures' ? '/uploadIds' : '/tradeIds';
      assert.ok((body.error.issues ?? []).some((i) => i.startsWith(field)),
        `the 400 does not name ${field}: ${JSON.stringify(body.error.issues)}`);
    }
    // CONTROL: the same door accepts the valid version of each, so the refusals above are the
    // rule and not a payload that could never succeed.
    assert.equal((await post(app, draft({ tradeIds: [trades[0], trades[1]] }))).statusCode, 200);
    await app.close();
  });

  test('core is reached directly too, with the real grants behind it', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const sessionId = (await owner!.query(
      `SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL
        ORDER BY created_at DESC LIMIT 1`, [me.id])).rows[0].id as string;
    const out = await withActor(pool!, { role: 'user', accountId: me.id, sessionId },
      (tx) => createAd(tx, draft() as AdDraft));
    assert.equal(out.outcome, 'created');
    await app.close();
  });
});

// ---------------------------------------------------------------------------------------
// I5–I11 — the announcement's life after it is posted (batch 27)

const approveInDb = (id: string) => owner!.query(
  `UPDATE sponsored_ads SET status = 'approved', reviewed_at = now() WHERE id = $1`, [id]);

describe('pausing, withdrawing and listing my own (I5, I6, I8, I9)', () => {
  test('pausing does not cost the publisher their approval, and has ONE field', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, draft())).json();
    await approveInDb(id);
    const off = await app.inject({ method: 'PATCH', url: `/api/v1/ads/${id}/active`,
      payload: { isActive: false }, headers: me.headers });
    assert.equal(off.statusCode, 200, JSON.stringify(off.json()));
    assert.deepEqual(off.json(), { isActive: false });
    assert.equal((await owner!.query('SELECT status FROM sponsored_ads WHERE id = $1', [id])).rows[0].status,
      'approved', 'pausing sent the announcement back for review');
    // ONE FIELD. Its siblings take `dealStatus` too; this table has no such column, so
    // sending one is a 400 rather than a value silently dropped.
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/ads/${id}/active`,
      payload: { isActive: true, dealStatus: 'sold' }, headers: me.headers })).statusCode, 400);
    // AND IT SWITCHES BACK ON while its run lasts. A property can be refused here on a lapsed
    // licence; an announcement has no licence. Over a run that has ended, the next test.
    const on = await app.inject({ method: 'PATCH', url: `/api/v1/ads/${id}/active`,
      payload: { isActive: true }, headers: me.headers });
    assert.deepEqual([on.statusCode, on.json()], [200, { isActive: true }]);

    // A STRANGER'S ANNOUNCEMENT IS A 404, and this case was missing until a surviving mutant
    // pointed at it: removing the publisher clause from `setAdActive` left every test green,
    // because nothing here had ever tried to pause somebody else's row. The mutant still
    // survives — `sponsored_ads_own` refuses another account's UPDATE, so the clause is
    // redundant today exactly as it is in `editAd` — but the BEHAVIOUR is pinned now, which
    // is what was actually missing. Disclosed rather than presented as a kill.
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, is_active)
       VALUES ($1, $2, 'إعلان الغريب', 'تفاصيل', 'offering', true) RETURNING id`,
      [them, `غريب-pause-${Date.now()}`])).rows[0].id;
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/ads/${theirs}/active`,
      payload: { isActive: false }, headers: me.headers })).statusCode, 404,
      'a stranger paused somebody else\'s announcement');
    assert.equal((await owner!.query(
      'SELECT is_active FROM sponsored_ads WHERE id = $1', [theirs])).rows[0].is_active, true,
      'the stranger\'s announcement was switched off');
    await app.close();
  });

  test('an approved announcement whose run has ended cannot be switched back on: 422 ad_run_ended, nothing written; off and in review it is free (rev11\'s S-a on SWITCH-RUN)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, draft())).json();
    await approveInDb(id);
    const patch = (isActive: boolean, onId = id) =>
      app.inject({ method: 'PATCH', url: `/api/v1/ads/${onId}/active`, payload: { isActive }, headers: me.headers });
    const active = async (onId = id) => (await owner!.query('SELECT is_active FROM sponsored_ads WHERE id = $1', [onId])).rows[0].is_active;
    // THE CONTROL: on its run, switched off and on again.
    assert.equal((await patch(false)).statusCode, 200);
    assert.equal((await patch(true)).statusCode, 200);

    // Its run ends (aged by hand, as retire_expired_ads finds it). Off it may go: that hides nothing the run has not.
    await owner!.query("UPDATE sponsored_ads SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
    assert.deepEqual([(await patch(false)).statusCode, await active()], [200, false]);
    // ON IT MAY NOT, and nothing is written: it answered 200, stayed off the strip, and the sweep switched it off again.
    const on = await patch(true);
    assert.deepEqual([on.statusCode, on.json()], [422, { error: { code: 'ad_run_ended' } }]);
    assert.equal(await active(), false);
    // Its way back is the renewal (I12), which the refusal's own code names apart from the listings' `run_ended`.
    assert.equal((await app.inject({ method: 'POST', url: `/api/v1/ads/${id}/renew`, payload: {}, headers: me.headers })).statusCode, 200);
    // In review an old run is no run (the approval starts a new one, 0349): the switch is free until then.
    assert.equal((await owner!.query('SELECT status::text AS s FROM sponsored_ads WHERE id = $1', [id])).rows[0].s, 'pending');
    assert.equal((await patch(false)).statusCode, 200);
    assert.equal((await patch(true)).statusCode, 200);

    // Somebody else's ended announcement is a 404, the same as none: the refusal says nothing about anyone else's.
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`, [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, is_active)
       VALUES ($1, $2, 'إعلان الغريب', 'تفاصيل', 'offering', false) RETURNING id`,
      [them, `غريب-ended-${Date.now()}`])).rows[0].id;
    await owner!.query("UPDATE sponsored_ads SET status = 'approved', reviewed_at = now(), expires_at = now() - interval '1 minute' WHERE id = $1", [theirs]);
    const notMine = await patch(true, theirs);
    assert.deepEqual([notMine.statusCode, notMine.json().error.code, await active(theirs)], [404, 'not_found', false]);
    await app.close();
  });

  test('withdrawing is final and lets the pictures go; a stranger gets 404', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pics = [await uploaded(app), await uploaded(app)];
    const { id } = (await post(app, draft({ uploadIds: pics }))).json();
    await approveInDb(id);
    const gone = await app.inject({ method: 'DELETE', url: `/api/v1/ads/${id}`, headers: me.headers });
    assert.equal(gone.statusCode, 204);
    const row = (await owner!.query(
      'SELECT deleted_at, is_active FROM sponsored_ads WHERE id = $1', [id])).rows[0];
    assert.ok(row.deleted_at);
    assert.equal(row.is_active, false);
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL', [pics])).rows[0].count),
      2, 'the withdrawn announcement\'s pictures are stored for ever');
    // Twice over is a 404, and a withdrawn announcement is no longer pausable or editable.
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/ads/${id}`, headers: me.headers })).statusCode, 404);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/ads/${id}/active`,
      payload: { isActive: true }, headers: me.headers })).statusCode, 404);
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/ads/${id}`, headers: me.headers })).statusCode, 404);
    await app.close();
  });

  test('/me/ads shows what no strip shows, and ONLY the caller\'s', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, draft({ tradeIds: [trades[0], trades[1]] }))).json();
    // SOMEBODY ELSE'S, approved, so the list has something to leak. `sponsored_ads_board`
    // lets the app role SELECT every approved row, so RLS does not scope this route — the
    // WHERE is the only layer, and a single-publisher fixture could not tell.
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind)
       VALUES ($1, $2, 'إعلان الغريب', 'تفاصيل', 'offering') RETURNING id`,
      [them, `غريب-ad-${Date.now()}`])).rows[0].id;
    await approveInDb(theirs);

    const mine = (await app.inject({ method: 'GET', url: '/api/v1/me/ads', headers: me.headers })).json();
    const ids = mine.items.map((i: { id: string }) => i.id);
    assert.ok(ids.includes(id), 'the publisher cannot see their own announcement');
    assert.ok(!ids.includes(theirs), 'the list leaked another account\'s announcement');
    const row = mine.items.find((i: { id: string }) => i.id === id);
    assert.equal(row.status, 'pending');
    assert.deepEqual(row.tradeIds, [trades[0], trades[1]]);
    assert.equal(Number(row.price), 1250, 'the generated price is not published');
    // The number on the advert, the publisher's own, which the edit form sends back (W-5b).
    assert.equal(row.contactPhone, '+966552170098');

    // I9 — one by id, and a stranger's is a 404 rather than a different answer.
    const one = await app.inject({ method: 'GET', url: `/api/v1/me/ads/${id}`, headers: me.headers });
    assert.equal(one.statusCode, 200);
    assert.equal(one.json().id, id);
    assert.equal(one.json().contactPhone, '+966552170098');
    // None is null, not the publisher's login number.
    const bare = (await post(app, draft({ contactPhone: null }))).json().id as string;
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/ads/${bare}`, headers: me.headers })).json().contactPhone, null);
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/ads/${theirs}`,
      headers: me.headers })).statusCode, 404, 'a stranger\'s announcement was readable by id');
    await app.close();
  });

  test('one of mine, whole — for the edit form (H4f-1): each photograph beside the upload behind it, null where the migration left an address alone', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const ids = [await uploaded(app), await uploaded(app)];
      const created = await post(app, draft({ uploadIds: ids }));
      assert.equal(created.statusCode, 200, created.body);
      const { id } = created.json();
      const detail = () => app.inject({ method: 'GET', url: `/api/v1/me/ads/${id}`, headers: me.headers });
      const d = (await detail()).json();
      assert.deepEqual(d.photos.map((p: { uploadId: string | null }) => p.uploadId), ids, 'the uploads, in order');
      assert.ok(d.photos.every((p: { url: string }) => p.url.startsWith('https://files.mokawlon.com/public/images/')), 'a photograph without its public address');
      // SENT BACK UNCHANGED, IT SAVES UNCHANGED: I4 takes exactly what this answers.
      const put = await app.inject({ method: 'PUT', url: `/api/v1/ads/${id}`,
        payload: draft({ uploadIds: d.photos.map((p: { uploadId: string }) => p.uploadId) }), headers: me.headers });
      assert.equal(put.statusCode, 200, put.body);
      // A photograph the migration carried over as an address has no upload, and says so.
      await owner!.query('INSERT INTO sponsored_ad_images (ad_id, ordinal, url) VALUES ($1, 3, $2)',
        [id, 'https://storage.googleapis.com/x/images/old.gif']);
      assert.deepEqual((await detail()).json().photos.map((p: { uploadId: string | null }) => p.uploadId), [...ids, null]);
      // The list carries the same shape, so a card can count what it cannot edit.
      const mine = (await app.inject({ method: 'GET', url: '/api/v1/me/ads', headers: me.headers })).json();
      const row = mine.items.find((i: { id: string }) => i.id === id);
      assert.equal(row.photos.length, 3);
      assert.equal(row.photos[2].uploadId, null);
    } finally { await app.close(); }
  });
});

describe('renewing an ended announcement (I12, 0349)', () => {
  const renew = (app: ReturnType<typeof buildServer>, id: string, payload: object | undefined = {}, headers = me.headers) =>
    app.inject({ method: 'POST', url: `/api/v1/ads/${id}/renew`, headers, ...(payload === undefined ? {} : { payload }) });
  /** Approved, then its run ended and the sweep switched it off — what `retire_expired_ads` leaves (0100). */
  const ended = async (id: string) => owner!.query(
    `UPDATE sponsored_ads SET status = 'approved', reviewed_at = now(), expires_at = now() - interval '1 day',
            is_active = false WHERE id = $1`, [id]);

  test('an ended run goes back for review with no run held and switched on; a second press is not_renewable', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, draft())).json();
    await ended(id);
    const res = await renew(app, id);
    assert.equal(res.statusCode, 200, JSON.stringify(res.json()));
    assert.deepEqual(res.json(), { id, status: 'pending' });
    const mine = (await app.inject({ method: 'GET', url: `/api/v1/me/ads/${id}`, headers: me.headers })).json();
    assert.deepEqual([mine.status, mine.expiresAt, mine.isActive, mine.reviewNote], ['pending', null, true, '']);
    // The row moved under the page: renewed already, so pending, so refused by its reason.
    assert.deepEqual(refusal(await renew(app, id)), { status: 409, code: 'conflict', reason: 'not_renewable' });
    await app.close();
  });

  test('a run still going is not_renewable, a stranger\'s is a 404, and nothing is sent but {}', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, draft())).json();
    await approveInDb(id);
    await owner!.query("UPDATE sponsored_ads SET expires_at = now() + interval '5 days' WHERE id = $1", [id]);
    assert.deepEqual(refusal(await renew(app, id)), { status: 409, code: 'conflict', reason: 'not_renewable' });
    // Not an edit: nothing it says is sent, so a field is a 400 rather than a value dropped. No body at all reaches the
    // door as `{}` does — the schema requires nothing — and gets the same answer.
    assert.equal((await renew(app, id, { title: 'عنوان آخر' })).statusCode, 400);
    assert.deepEqual(refusal(await renew(app, id, undefined)), { status: 409, code: 'conflict', reason: 'not_renewable' });
    assert.equal((await renew(app, id, {}, APP)).statusCode, 401);

    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`, [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind)
       VALUES ($1, $2, 'إعلان الغريب', 'تفاصيل', 'offering') RETURNING id`,
      [them, `غريب-renew-${Date.now()}`])).rows[0].id;
    await ended(theirs);
    assert.deepEqual(refusal(await renew(app, theirs)), { status: 404, code: 'not_found' });
    assert.equal((await owner!.query('SELECT status FROM sponsored_ads WHERE id = $1', [theirs])).rows[0].status,
      'approved', 'a stranger renewed somebody else\'s announcement');
    await app.close();
  });
});

describe('the moderator\'s queue and decision (I10, I11)', () => {
  test('403 for a publisher; oldest-first, filtered and exclusive for a moderator', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const first = (await post(app, draft({ title: 'إعلان أول' }))).json().id;

    const seen = await app.inject({ method: 'GET', url: '/api/v1/admin/ads', headers: me.headers });
    assert.deepEqual([seen.statusCode, seen.json().error.reason], [403, 'not_elevated']);
    assert.equal((await app.inject({ method: 'POST', url: `/api/v1/admin/ads/${first}/decision`,
      payload: { status: 'approved' }, headers: me.headers })).statusCode, 403);

    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
    const session = (await owner!.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      [me.id])).rows[0].id;
    await owner!.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '12 hours')`, [me.id, session]);
    try {
      // A QUEUE NEEDS MORE THAN ONE ROW: a second pending one that is NEWER, one already
      // approved, and one withdrawn. Three mutants survived on the listings side without this.
      const second = (await post(app, draft({ title: 'إعلان ثانٍ' }))).json().id;
      const done = (await post(app, draft({ title: 'إعلان ثالث' }))).json().id;
      await approveInDb(done);
      const gone = (await post(app, draft({ title: 'إعلان رابع' }))).json().id;
      await app.inject({ method: 'DELETE', url: `/api/v1/ads/${gone}`, headers: me.headers });

      const queue = (await app.inject({ method: 'GET', url: '/api/v1/admin/ads', headers: me.headers })).json();
      const ids = queue.items.map((i: { id: string }) => i.id);
      assert.ok(ids.includes(first) && ids.includes(second), 'a pending announcement is missing');
      assert.ok(!ids.includes(done), 'an approved announcement is in the pending queue');
      assert.ok(!ids.includes(gone), 'a WITHDRAWN announcement is in the queue');
      assert.ok(ids.indexOf(first) < ids.indexOf(second), 'the queue is not oldest-first');
      const row = queue.items.find((i: { id: string }) => i.id === first);
      assert.equal(row.publisherId, me.id);
      assert.ok(typeof row.updatedAt === 'string');
      // The number the moderator approves for publication (I2 dials it once the ad is live), as the app's queue
      // opens the ad's page with it (W-5b).
      assert.equal(row.contactPhone, '+966552170098');
      // PENDING ONLY in this order (0327): oldest first and unpaged. A decision's status is no tab; the history's tabs
      // («المنشورة», «المرفوضة», «الكل», G5) are admin-history.db.test.ts's.
      for (const s of ['approved', 'pending,approved'])
        assert.equal((await app.inject({ method: 'GET', url: `/api/v1/admin/ads?status=${s}`, headers: me.headers })).statusCode,
          400, `the queue accepted the status ${s}, not a tab`);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/ads?status=pending', headers: me.headers })).statusCode,
        200, 'pending, asked by name, is refused');

      // THE DECISION, on somebody else's so the publisher is actually told.
      await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
      const them = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
        [STRANGER])).rows[0].id;
      await owner!.query('UPDATE sponsored_ads SET publisher_id = $2 WHERE id = $1', [second, them]);
      const decided = await app.inject({ method: 'POST', url: `/api/v1/admin/ads/${second}/decision`,
        payload: { status: 'rejected', note: 'المحتوى لا يطابق شروط النشر' }, headers: me.headers });
      assert.equal(decided.statusCode, 200, JSON.stringify(decided.json()));
      const after = (await owner!.query(
        'SELECT status, review_note FROM sponsored_ads WHERE id = $1', [second])).rows[0];
      assert.equal(after.status, 'rejected');
      const notice = (await owner!.query(
        `SELECT title, body, type::text AS type FROM notifications
          WHERE account_id = $1 ORDER BY created_at DESC LIMIT 1`, [them])).rows[0];
      assert.equal(notice.title, 'لم يتم نشر إعلانك المموّل');
      assert.equal(notice.body, 'إعلانك "إعلان ثانٍ": المحتوى لا يطابق شروط النشر');
      assert.equal(notice.type, 'moderation');

      // A withdrawn announcement is a 404, and `pending` is not a decision a route may make.
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/admin/ads/${gone}/decision`,
        payload: { status: 'approved' }, headers: me.headers })).statusCode, 404);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/admin/ads/${first}/decision`,
        payload: { status: 'pending' }, headers: me.headers })).statusCode, 400);
    } finally {
      await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [me.id]);
      await owner!.query('DELETE FROM moderators WHERE account_id = $1', [me.id]);
    }
    await app.close();
  });

  test('THE RUN (pathwalk item 39, the owner 25 Nov 2026: «approving an ad asks a duration»): an approval takes the days it is given, 1 to 365 as the property and goods boards bound it, thirty when none; a run already held is kept; a refusal takes none; and the publisher is told in the same transaction', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
    const session = (await owner!.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [me.id])).rows[0].id;
    await owner!.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')`, [me.id, session]);
    try {
      await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
      const them = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`, [STRANGER])).rows[0].id as string;
      /** A pending announcement of somebody else's, so the publisher is told and the notice can be read in their inbox. */
      const pending = async (title: string): Promise<string> => {
        const id = (await post(app, draft({ title }))).json().id as string;
        await owner!.query('UPDATE sponsored_ads SET publisher_id = $2 WHERE id = $1', [id, them]);
        return id;
      };
      const decide = (id: string, payload: object) =>
        app.inject({ method: 'POST', url: `/api/v1/admin/ads/${id}/decision`, payload, headers: me.headers });
      /** Days between now and the run's end, rounded: 90 for a run of ninety days given a moment ago. */
      const days = async (id: string): Promise<number | null> => {
        const r = (await owner!.query(
          'SELECT round(extract(epoch FROM (expires_at - now())) / 86400)::int AS d FROM sponsored_ads WHERE id = $1', [id])).rows[0];
        return r.d === null ? null : Number(r.d);
      };
      const told = async (id: string): Promise<string[]> => (await owner!.query(
        `SELECT title FROM notifications WHERE account_id = $1 AND target_id = $2 AND type = 'moderation' ORDER BY created_at`, [them, id]))
        .rows.map((r) => r.title as string);

      // The days given are the run, and the publisher is told in the same transaction.
      const a90 = await pending('إعلان تسعون');
      const ok = await decide(a90, { status: 'approved', runDays: 90 });
      assert.equal(ok.statusCode, 200, JSON.stringify(ok.json()));
      assert.equal(await days(a90), 90, 'the run is not the days the moderator chose');
      assert.deepEqual(await told(a90), ['تم نشر إعلانك المموّل'], 'the publisher was not told in their inbox');
      // None given: thirty, the paid placement's own number (0100).
      const a30 = await pending('إعلان ثلاثون');
      assert.equal((await decide(a30, { status: 'approved' })).statusCode, 200);
      assert.equal(await days(a30), 30);
      // The bounds, the same as the property and goods boards: 1 to 365, an integer. A refusal leaves the advert pending and unannounced.
      const bad = await pending('إعلان حدود');
      for (const runDays of [0, -1, 366, 1.5, 'ثلاثون']) {
        assert.equal((await decide(bad, { status: 'approved', runDays })).statusCode, 400, `runDays ${JSON.stringify(runDays)} was taken`);
      }
      assert.deepEqual((await owner!.query('SELECT status, expires_at FROM sponsored_ads WHERE id = $1', [bad])).rows[0],
        { status: 'pending', expires_at: null }, 'a refused run moved the advert');
      assert.deepEqual(await told(bad), [], 'a refused run told the publisher');
      assert.equal((await decide(bad, { status: 'approved', runDays: 365 })).statusCode, 200);
      assert.equal(await days(bad), 365);
      const one = await pending('إعلان يوم');
      assert.equal((await decide(one, { status: 'approved', runDays: 1 })).statusCode, 200);
      assert.equal(await days(one), 1);

      // A RUN ALREADY HELD IS KEPT (0253, 0349): an approved advert its publisher edited goes back to review with its run, and its
      // approval gives it no new one, whatever the moderator chose: a moderator cannot extend what was sold.
      const held = (await post(app, draft({ title: 'إعلان محتفظ بمدته' }))).json().id as string;
      await approveInDb(held);
      await owner!.query("UPDATE sponsored_ads SET expires_at = now() + interval '12 days' WHERE id = $1", [held]);
      const edited = await app.inject({ method: 'PUT', url: `/api/v1/ads/${held}`, headers: me.headers, payload: draft({ title: 'إعلان محتفظ بمدته بعد التعديل' }) });
      assert.equal(edited.json().status, 'pending', 'the edit did not send it back, so the fixture proves nothing');
      assert.equal(await days(held), 12, 'CONTROL: the edit kept the run it was sold');
      await owner!.query('UPDATE sponsored_ads SET publisher_id = $2 WHERE id = $1', [held, them]);
      assert.equal((await decide(held, { status: 'approved', runDays: 180 })).statusCode, 200);
      assert.equal(await days(held), 12, 'a moderator extended a run the publisher was sold');
      assert.deepEqual(await told(held), ['تم نشر إعلانك المموّل']);

      // A refusal takes no run: the schema allows the field, the database ignores it.
      const refused = await pending('إعلان مرفوض');
      assert.equal((await decide(refused, { status: 'rejected', note: 'مخالف', runDays: 90 })).statusCode, 200);
      assert.equal(await days(refused), null, 'a refusal gave the advert a run');
      assert.deepEqual(await told(refused), ['لم يتم نشر إعلانك المموّل']);
    } finally {
      await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [me.id]);
      await owner!.query('DELETE FROM moderators WHERE account_id = $1', [me.id]);
    }
    await app.close();
  });
});

/** A region's own entry that has districts, with one of them: «الرياض» and its 112 are the first in the seeds. */
async function regionEntryWithADistrict(): Promise<{ id: number; region: number; district: number }> {
  const { rows: [r] } = await owner!.query(
    `SELECT c.id, c.region_id, (SELECT d.id FROM districts d WHERE d.city_id = c.id ORDER BY d.id LIMIT 1) AS district
       FROM cities c WHERE c.is_region AND EXISTS (SELECT 1 FROM districts d WHERE d.city_id = c.id) ORDER BY c.id LIMIT 1`);
  assert.ok(r?.district, 'the seeds hold no region entry with districts, so this measures nothing'); // CONTROL
  return { id: Number(r.id), region: Number(r.region_id), district: Number(r.district) };
}

describe("a region's own entry is a city (the owner, 22 October 2026)", () => {
  // Both apps' pickers offer each region's entry as its seat city, the old data holds it, and districts hang
  // off it (254 of 612). Every write refused it until 0334; now it is a place like any other city.
  test('posted in one, with one of its districts, the place is that entry, its region and the district', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const seat = await regionEntryWithADistrict();
    const made = await post(app, draft({ cityId: seat.id, districtId: seat.district }));
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    const row = (await owner!.query('SELECT city_id, region_id, district_id FROM sponsored_ads WHERE id = $1', [made.json().id])).rows[0];
    assert.deepEqual([Number(row.city_id), Number(row.region_id), Number(row.district_id)], [seat.id, seat.region, seat.district]);
    await app.close();
  });
});
