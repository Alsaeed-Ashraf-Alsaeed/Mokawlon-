// منصة مقاولون — D11, D18 and D19 over HTTP, against the database (batch 34): the quotes, read.
//
// Three readers of one row, and the tests are about WHO sees it: the customer sees every quote
// on their own project and nobody else's (D11); either party sees one quote with its rounds
// and a stranger sees nothing (D18); a contractor sees their own offers across every project,
// paged, including one whose project has gone (D19).
//
// EVERY TEST CLOSES THE SERVER IN `finally`. The first version closed it on the last line, so a
// failed assertion left Fastify listening and `node --test` waited on it forever — twelve
// minutes of "running" with no output, twice in one evening, looking like a database hang.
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
import { withActor } from '../../core/src/actor.ts';
import { listQuotes, quoteWithRounds, myOffers } from '../../core/src/application-read.ts';
import { threadsOf } from '../../core/src/quote-rounds.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180022', CONTRACTOR = '+966552180023', RIVAL = '+966552180024';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who;
let city = 0, trade = 0;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  // AS THE LOADER. This file is the first api test whose fixtures hold `negotiation_rounds`,
  // and that table is append-only: `deny_change` refuses the cascade from a hard-deleted
  // account with 42501 `append_only: … is a record, not a working copy` — which is right,
  // and which stalled this file's `before` hook on every run until the cause was read. The
  // trigger lets the ETL path through, so the cleanup takes it: owner connection, `app.role`
  // = 'etl' for the one transaction.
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    // CLOSED IN `finally` BELOW. A sign-in that throws here used to leave this server listening,
    // and `node --test` then waited on it forever — a hung run that looked like a database hang.
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      customer = await signIn(CUSTOMER, 'عميل', false); contractor = await signIn(CONTRACTOR, 'مقاول', true); rival = await signIn(RIVAL, 'منافس', true);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['بناء ملحق خارجي من غرفتين ودورة مياه', 'تمديد شبكة كهرباء كاملة وتركيب لوحة توزيع', 'ترميم المطبخ مع تغيير السيراميك والدواليب',
  'تركيب مظلة سيارات من الحديد المجلفن', 'عزل مائي لسطح الفيلا ومعالجة تسريبات', 'تشطيب شقة كاملة دهان وأرضيات وأبواب',
  'تنسيق حديقة منزلية وزراعة نجيل طبيعي', 'صيانة مكيفات مركزية وتنظيف المجاري', 'هدم جدار داخلي وتوسعة صالة المجلس', 'تركيب مصعد منزلي لثلاثة أدوار',
  'سباكة كاملة لدورتي مياه وتغيير المواسير', 'واجهة حجر طبيعي للمنزل مع إضاءة خارجية',
  // «عروضي»'s chips and orders (16 Nov 2026), sixteen more.
  'بناء سور خارجي بارتفاع ثلاثة أمتار', 'تركيب أرضيات باركيه لغرفتي نوم', 'صبغ واجهة عمارة من أربعة أدوار', 'تركيب كاميرات مراقبة للفيلا',
  'إنشاء مسبح خارجي صغير مع مضخة', 'تبليط ممرات الحديقة بالحجر', 'تركيب نوافذ ألمنيوم عازلة للصوت', 'تجديد دورة مياه الضيوف بالكامل',
  'تركيب ألواح شمسية لسطح المنزل', 'عمل جبس بورد وإضاءة مخفية للصالة', 'تركيب باب حديد رئيسي للمدخل', 'ترميم شقوق جدار خارجي وعزله',
  'تمديد شبكة إنترنت داخلية للمكتب', 'تركيب مطبخ ألمنيوم جديد', 'تغليف درج رخام داخلي', 'بناء غرفة سائق مع دورة مياه',
  // The offers page's stars (17 Nov 2026).
  'تركيب جلسة خشبية مع مظلة في الحديقة',
  // «عروضي»'s offer states (17 Nov 2026): the hire cancelled and the hire taken down.
  'تركيب خزان مياه علوي مع مضخة ضغط', 'كسوة جدران المجلس بألواح خشبية',
  // What the customer did, on «عروضي»'s card (18 Nov 2026).
  'تبليط سطح المنزل ببلاط عازل للحرارة', 'تركيب درابزين زجاجي للدرج الداخلي', 'إنشاء مستودع صغير من ألواح الساندوتش'];
let n = 0;
async function openProject(app: Server): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const id = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [id]);
  return id;
}
const quote = async (app: Server, who: Who, req: string, price = 15000) => {
  const r = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers, payload: { message: 'عرض', price } });
  assert.equal(r.statusCode, 200, JSON.stringify(r.json())); return r.json().id as string;
};
const get = (app: Server, who: Who, url: string) => app.inject({ method: 'GET', url, headers: who.headers });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';

describe('the cost breakdown is the quote\'s parties\' (the owner, 29 September 2026)', () => {
  test('the project\'s customer reads a contractor\'s breakdown on D11 and D18, the contractor on D18 and D19 — and a rival with a quote on the same project reads none of it, asserted on the RAW BODY', async (t) => {
    // The owner: the project's customer sees it, and nobody else — what the quote form promised the
    // contractor all along. The lines ride every reader of core's quote row, so both halves are
    // asserted: the parties read the four figures, and a rival contractor reads not one of them on
    // any route it can call. The RAW body for that half, because a field can reach the wire as a
    // prop and render null.
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const a = await quote(app, contractor, req, 20000);
      const b = await quote(app, rival, req, 18000);
      await owner!.query('UPDATE applications SET cost_labour = 12345.5, cost_materials = 6789.25, cost_equipment = 2468.75, cost_other = 1357.5 WHERE id = $1', [a]);
      const lines = (q: Record<string, unknown>) => [q.costLabour, q.costMaterials, q.costEquipment, q.costOther];
      // Each with a decimal point, so no id or timestamp on the wire can contain one by chance.
      const SPLIT = [12345.5, 6789.25, 2468.75, 1357.5];

      const listed = (await get(app, customer, `/api/v1/requests/${req}/applications`)).json().items as Array<Record<string, unknown>>;
      assert.deepEqual(lines(listed.find((q) => q.id === a)!), SPLIT, "D11: the customer's list");
      assert.deepEqual(lines(listed.find((q) => q.id === b)!), [0, 0, 0, 0], 'D11: a quote that split nothing reads as zeros, not as absent');
      assert.deepEqual(lines((await get(app, customer, `/api/v1/requests/${req}/applications/${a}`)).json().quote), SPLIT, "D18: the customer's view of one");
      assert.deepEqual(lines((await get(app, contractor, `/api/v1/requests/${req}/applications/${a}`)).json().quote), SPLIT, "D18: the contractor's view of their own");
      const offers = (await get(app, contractor, '/api/v1/me/offers')).json().items as Array<Record<string, unknown>>;
      assert.deepEqual(lines(offers.find((q) => q.id === a)!), SPLIT, "D19: the contractor's offers");

      // THE RIVAL, a party to their own quote and not to the project: every route it can call
      // about this project, and not one of the four figures on the wire. The control that the
      // figures are distinctive enough to find is the customer's own D11 body, which holds them.
      const customerBody = (await get(app, customer, `/api/v1/requests/${req}/applications`)).body;
      assert.ok(SPLIT.every((n) => customerBody.includes(String(n))), 'CONTROL: the figures are findable in a body that carries them');
      for (const [what, res] of [
        ["D11 the project's list", await get(app, rival, `/api/v1/requests/${req}/applications`)],
        ["D18 the other contractor's quote", await get(app, rival, `/api/v1/requests/${req}/applications/${a}`)],
        ['D18 their own quote', await get(app, rival, `/api/v1/requests/${req}/applications/${b}`)],
        ['D19 their own offers', await get(app, rival, '/api/v1/me/offers')],
        ['D12 their own quote', await get(app, rival, `/api/v1/requests/${req}/applications/me`)],
      ] as const) {
        assert.ok(!SPLIT.some((n) => res.body.includes(String(n))), `${what} (${res.statusCode}) carries a figure of the other contractor's breakdown`);
      }
    } finally { await app.close(); }
  });
});

describe('what the contractor is NOT shown', () => {
  test('THE CUSTOMER\'S ACCOUNT ID reaches no contractor-facing quote read — D12, D18, D19 — after the customer counters and proposes a visit; asserted on the RAW BODY (rev, H5-1d)', async (t) => {
    // The stable per-customer handle D1 and D2 withhold by decision. It rode to the contractor as a
    // round's `byId` and as `visit.proposedBy`; the readers say both relative to the caller instead.
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const a = await quote(app, contractor, req, 50000);
      const counter = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${a}/rounds`,
        headers: customer.headers, payload: { kind: 'counter', price: 45000, note: 'ممكن أقل؟' } }); // 0489: a counter carries a message
      assert.equal(counter.statusCode, 200, counter.body);
      const visit = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/${a}/visit`,
        headers: customer.headers, payload: { status: 'proposed', visitAt: new Date(Date.now() + 86_400_000).toISOString() } });
      assert.equal(visit.statusCode, 200, visit.body);
      // CONTROL: the customer's id really is on the rows, so its absence below is not vacuous.
      const { rows: [on] } = await owner!.query(
        `SELECT (SELECT count(*)::int FROM negotiation_rounds WHERE application_id = $1 AND by_id = $2) AS rounds,
                (SELECT visit_proposed_by = $2 FROM applications WHERE id = $1) AS visit`, [a, customer.id]);
      assert.deepEqual(on, { rounds: 1, visit: true });
      for (const [what, res] of [
        ['D12 the contractor\'s own quote', await get(app, contractor, `/api/v1/requests/${req}/applications/me`)],
        ['D18 the contractor\'s view of one', await get(app, contractor, `/api/v1/requests/${req}/applications/${a}`)],
        ['D19 the contractor\'s offers', await get(app, contractor, '/api/v1/me/offers?limit=50')],
      ] as const) {
        assert.equal(res.statusCode, 200, what);
        assert.ok(!res.body.includes(customer.id), `${what} carries the customer's account id on the wire`);
      }
      // And what replaces it arrives: the round by role, the visit relative to the reader.
      const own = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual([own.thread.map((r: any) => r.byRole), own.visitProposedByMe], [['customer'], false]);
    } finally { await app.close(); }
  });
});

describe('the customer compares the quotes on their project (D11)', () => {
  test('every quote, newest first, with the contractor card and the visit — and only the owner', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
    const req = await openProject(app);
    const a = await quote(app, contractor, req, 20000); const b = await quote(app, rival, req, 18000);
    await owner!.query(`UPDATE applications SET visit_at = '2026-12-01T09:00:00Z', visit_status = 'proposed', visit_proposed_by = $2 WHERE id = $1`, [a, contractor.id]);
    const res = await get(app, customer, `/api/v1/requests/${req}/applications`);
    assert.equal(res.statusCode, 200, JSON.stringify(res.json()));
    const items = res.json().items as Array<Record<string, any>>;
    assert.deepEqual(items.map((i) => i.id), [b, a], 'not newest first');
    const mine = items.find((i) => i.id === a)!;
    assert.equal(mine.contractor.name, 'مقاول'); assert.equal(typeof mine.contractor.slug, 'string');
    assert.equal(mine.price, 20000); assert.equal(typeof mine.price, 'number');
    // `proposedByMe` is the CALLER's (H5-1d): the customer reads the contractor's proposal as theirs
    // to answer.
    assert.deepEqual(mine.visit, { at: '2026-12-01T09:00:00.000Z', status: 'proposed', proposedByMe: false },
      'the visit says whose it is relative to the reader, and carries no account id');
    assert.equal(mine.rounds, 0);
    assert.deepEqual(mine.thread, [], 'a quote with no rounds carries an empty thread, not none');
    // OWNER ONLY. Firebase let anyone read every application; the rival — a party to their
    // own quote, not to the project — gets the same 404 as a project that does not exist.
    for (const [what, r] of [['the rival', await get(app, rival, `/api/v1/requests/${req}/applications`)],
                              ['a project that does not exist', await get(app, customer, `/api/v1/requests/${NOWHERE}/applications`)]] as const) {
      assert.equal(r.statusCode, 404, `${what} got ${r.statusCode}`);
    }
    } finally { await app.close(); }
  });
  test('a withdrawn quote is still listed, so the card can say it was withdrawn', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
    const req = await openProject(app); const a = await quote(app, contractor, req);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers })).statusCode, 204);
    const items = (await get(app, customer, `/api/v1/requests/${req}/applications`)).json().items as Array<Record<string, any>>;
    assert.equal(items.find((i) => i.id === a)?.status, 'withdrawn');
    } finally { await app.close(); }
  });
  // THE OFFERS PAGE'S STARS (the owner, 17 Nov 2026: design C, and «الأفضل تقييماً» among its orders). Each offer draws
  // its contractor's stars as their card does — the OVERALL of every kind (0456), not D11's older project-only score —
  // and the page orders by the board's own fair score. Both figures are on the wire or the serialiser dropped them.
  test('each quote carries its contractor\'s overall stars and the fair score «الأفضل تقييماً» orders by, on D11, D18 and D19; none for a contractor with no rating', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
    const req = await openProject(app);
    const a = await quote(app, contractor, req); const b = await quote(app, rival, req);
    const listed = async () => {
      const res = await get(app, customer, `/api/v1/requests/${req}/applications`);
      assert.equal(res.statusCode, 200, JSON.stringify(res.json()));
      const items = res.json().items as Array<Record<string, any>>;
      return (id: string) => { const c = items.find((i) => i.id === id)?.contractor; assert.ok(c, `quote ${id} is not listed`); return c; };
    };
    let of = await listed();
    for (const id of [a, b]) {
      assert.deepEqual(of(id).overall, { count: 0, avg: null }, 'a contractor with no rating reads no stars, not zero stars');
      assert.equal(of(id).fair, null, 'and no fair score, which the page sorts after every rated offer');
    }
    // The owner's own example (15 Nov 2026): twenty ratings at 4.9 come before five at 5.0.
    await owner!.query("SELECT account_rating_add($1, 'property', 20, 98)", [contractor.id]);
    await owner!.query("SELECT account_rating_add($1, 'property', 5, 25)", [rival.id]);
    of = await listed();
    assert.deepEqual(of(a).overall, { count: 20, avg: 4.9 });
    assert.deepEqual(of(b).overall, { count: 5, avg: 5 });
    const stored = async (id: string): Promise<number> =>
      Number((await owner!.query('SELECT rating_fair FROM contractor_profiles WHERE account_id = $1', [id])).rows[0].rating_fair);
    assert.equal(of(a).fair, await stored(contractor.id), 'D11\'s fair score is not the board\'s stored one');
    assert.equal(of(b).fair, await stored(rival.id), 'D11\'s fair score is not the board\'s stored one');
    assert.equal(typeof of(a).fair, 'number', 'the fair score reached the wire as a string');
    assert.ok(of(a).fair > of(b).fair, `twenty at 4.9 (${of(a).fair}) must order above five at 5.0 (${of(b).fair})`);
    // One definition, three readers: the one-quote read (either party) and «عروضي» carry the same.
    for (const who of [customer, contractor]) {
      const one = (await get(app, who, `/api/v1/requests/${req}/applications/${a}`)).json();
      assert.deepEqual([one.quote.contractor.overall, one.quote.contractor.fair], [of(a).overall, of(a).fair], 'D18 disagrees with D11');
    }
    const mine = ((await get(app, contractor, '/api/v1/me/offers?limit=50')).json().items as any[]).find((i) => i.id === a);
    assert.deepEqual([mine?.contractor.overall, mine?.contractor.fair], [of(a).overall, of(a).fair], 'D19 disagrees with D11');
    } finally { await app.close(); }
  });
});

describe('one quote with its negotiation (D18)', () => {
  test('either party reads it with the rounds in order; a stranger and a wrong pair get 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
    const req = await openProject(app), other = await openProject(app);
    const a = await quote(app, contractor, req, 30000); const elsewhere = await quote(app, contractor, other);
    // Two rounds, written the way the trigger requires (in the maker's own name, in order).
    for (const [ord, by, role, kind, price] of [[1, customer.id, 'customer', 'counter', 25000], [2, contractor.id, 'contractor', 'accepted', 25000]] as const) {
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true)", [by]);
      await owner!.query('INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price) VALUES ($1,$2,$3,$4,$5,$6)', [a, ord, by, role, kind, price]);
      await owner!.query('COMMIT');
    }
    for (const who of [customer, contractor]) {
      const res = await get(app, who, `/api/v1/requests/${req}/applications/${a}`);
      assert.equal(res.statusCode, 200, JSON.stringify(res.json()));
      const { quote: q, rounds } = res.json();
      assert.equal(q.id, a); assert.equal(q.rounds, 2);
      assert.deepEqual(rounds.map((r: any) => [r.ordinal, r.byRole, r.kind, r.price]), [[1, 'customer', 'counter', 25000], [2, 'contractor', 'accepted', 25000]]);
    }
    // THE SAME ROUNDS INLINE (H5-1d), to the customer on D11 and the contractor on D12 — one
    // definition read three ways, so a card and the one-quote read cannot disagree.
    const d18 = (await get(app, customer, `/api/v1/requests/${req}/applications/${a}`)).json().rounds;
    const listed = ((await get(app, customer, `/api/v1/requests/${req}/applications`)).json().items as any[]).find((i) => i.id === a);
    assert.deepEqual(listed.thread, d18, 'D11 carries a different thread from D18');
    const own = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
    assert.deepEqual(own.thread, d18, 'D12 carries a different thread from D18');
    // One quote's rounds never ride on another's card: the other quote on another project is empty.
    const otherOwn = (await get(app, contractor, `/api/v1/requests/${other}/applications/me`)).json();
    assert.deepEqual(otherOwn.thread, []);
    // The one query behind all three, directly: every id asked is answered — its rounds in order,
    // or empty — and an id that is not a quote is empty rather than missing.
    const threads = await threadsOf(owner!, [a, elsewhere, NOWHERE]);
    assert.deepEqual([...threads.keys()], [a, elsewhere, NOWHERE]);
    assert.deepEqual(threads.get(a)!.map((r) => r.ordinal), [1, 2]);
    assert.deepEqual([threads.get(elsewhere), threads.get(NOWHERE)], [[], []]);
    assert.equal((await threadsOf(owner!, [])).size, 0);
    for (const [what, r] of [['the rival', await get(app, rival, `/api/v1/requests/${req}/applications/${a}`)],
                              ['a real quote under the wrong project', await get(app, customer, `/api/v1/requests/${req}/applications/${elsewhere}`)],
                              ['a quote that does not exist', await get(app, customer, `/api/v1/requests/${req}/applications/${NOWHERE}`)]] as const) {
      assert.equal(r.statusCode, 404, `${what} got ${r.statusCode}`);
    }
    } finally { await app.close(); }
  });
});

describe('whose visit proposal it is, told to each party as its own (H5-1d)', () => {
  test('the proposer reads `proposedByMe` true, the other party false — on D11, D12, D18 and D19 — and a quote with no proposal reads false to both', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
    const req = await openProject(app);
    const a = await quote(app, contractor, req, 22000);
    const read = async () => ({
      d11: ((await get(app, customer, `/api/v1/requests/${req}/applications`)).json().items as any[]).find((i) => i.id === a).visit.proposedByMe,
      d12: (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json().visitProposedByMe,
      d18customer: (await get(app, customer, `/api/v1/requests/${req}/applications/${a}`)).json().quote.visit.proposedByMe,
      d18contractor: (await get(app, contractor, `/api/v1/requests/${req}/applications/${a}`)).json().quote.visit.proposedByMe,
      d19: ((await get(app, contractor, '/api/v1/me/offers?limit=50')).json().items as any[]).find((i) => i.id === a).visit.proposedByMe,
    });
    assert.deepEqual(await read(), { d11: false, d12: false, d18customer: false, d18contractor: false, d19: false }, 'no proposal yet');
    await owner!.query(`UPDATE applications SET visit_at = '2026-12-02T09:00:00Z', visit_status = 'proposed', visit_proposed_by = $2 WHERE id = $1`, [a, customer.id]);
    assert.deepEqual(await read(), { d11: true, d12: false, d18customer: true, d18contractor: false, d19: false }, 'the customer proposed');
    await owner!.query(`UPDATE applications SET visit_proposed_by = $2 WHERE id = $1`, [a, contractor.id]);
    assert.deepEqual(await read(), { d11: false, d12: true, d18customer: false, d18contractor: true, d19: true }, 'the contractor proposed');
    } finally { await app.close(); }
  });
});

describe('«عروضي» — the contractor\'s offers across every project (D19)', () => {
  test('newest first, paged by a cursor this route minted, filtered by status, and an orphaned offer still lists', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
    const reqs: string[] = []; for (let i = 0; i < 3; i++) reqs.push(await openProject(app));
    // EXPLICIT moments IN THE FUTURE, oldest first, so the expected order is a fact of the
    // fixture — and so these three sort ahead of every quote the earlier tests in this file
    // filed for the same contractor, which are the rows a "newest first" page also shows.
    // (The first version put them in the PAST and the page came back full of somebody
    // else's tests.)
    const ids: string[] = [];
    for (const [i, r] of reqs.entries()) {
      ids.push(await quote(app, contractor, r));
      await owner!.query("UPDATE applications SET filed_at = now() + make_interval(hours => $2) WHERE id = $1", [ids[i], i + 1]);
    }
    // The rival's offer must not appear, and the second project is withdrawn: the offer on it
    // still lists, with `request: null`.
    await quote(app, rival, reqs[0]);
    await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [reqs[1]]);
    const p1 = await get(app, contractor, '/api/v1/me/offers?limit=2');
    assert.equal(p1.statusCode, 200, JSON.stringify(p1.json()));
    assert.deepEqual(p1.json().items.map((i: any) => i.id), [ids[2], ids[1]],
      `not newest first / not the caller's only — got ${JSON.stringify(p1.json().items.map((i: any) => [i.id, i.filedAt, i.request?.id ?? null]))} for ids ${JSON.stringify(ids)}`);
    assert.equal(p1.json().items[1].request, null, 'an offer on a withdrawn project lost its row');
    assert.equal(p1.json().items[0].request.id, reqs[2]);
    assert.ok(p1.json().nextCursor, 'a full page minted no cursor');
    // Page two starts exactly where page one stopped, and walking every page to the end
    // shows each offer once — the tiebreak on `id` is what makes that true across a shared
    // timestamp.
    const p2 = await get(app, contractor, `/api/v1/me/offers?limit=2&cursor=${encodeURIComponent(p1.json().nextCursor)}`);
    assert.equal(p2.json().items[0].id, ids[0], 'page two did not begin where page one stopped');
    const seen: string[] = []; let cursor: string | null = null;
    do {
      const page: { items: Array<{ id: string }>; nextCursor: string | null } =
        (await get(app, contractor, `/api/v1/me/offers?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json();
      seen.push(...page.items.map((i) => i.id)); cursor = page.nextCursor;
    } while (cursor);
    assert.equal(new Set(seen).size, seen.length, 'an offer appeared on two pages');
    for (const id of ids) assert.ok(seen.includes(id), `${id} never appeared on any page`);
    // A cursor this route did not mint is a 400, never a first page and never a 500.
    assert.equal((await get(app, contractor, "/api/v1/me/offers?cursor=Jzsgc2VsZWN0IDE7LS0")).statusCode, 400);
    // Status filter: withdraw one, ask for the withdrawn ones.
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${reqs[2]}/applications/me`, headers: contractor.headers })).statusCode, 204);
    const withdrawn = (await get(app, contractor, '/api/v1/me/offers?status=withdrawn')).json().items as Array<Record<string, any>>;
    assert.ok(withdrawn.some((i) => i.id === ids[2]), 'the withdrawn filter left out the one just withdrawn');
    assert.ok(withdrawn.every((i) => i.status === 'withdrawn'), 'the withdrawn filter returned another status');
    // And the customer, who has no offers, sees an empty page rather than somebody's.
    assert.deepEqual((await get(app, customer, '/api/v1/me/offers')).json(), { items: [], nextCursor: null,
      counts: { all: 0, active: 0, open: 0, accepted: 0, done: 0, notPicked: 0, notAccepted: 0, withdrawn: 0, cancelled: 0, closed: 0 } });
    } finally { await app.close(); }
  });
  test('core answers the same, called as the website calls it, and the shapes agree by type', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
    const req = await openProject(app); const a = await quote(app, contractor, req, 12000);
    const session = async (who: Who) => ({ role: 'user' as const, accountId: who.id,
      sessionId: (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string });
    const shape = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null ? 'null' : typeof v]));
    const fromCore = (await withActor(pool!, await session(customer), (tx) => listQuotes(tx, req)))!.items[0];
    const overHttp = (await get(app, customer, `/api/v1/requests/${req}/applications`)).json().items[0];
    assert.deepEqual(shape(overHttp), shape(fromCore as unknown as Record<string, unknown>));
    const one = await withActor(pool!, await session(contractor), (tx) => quoteWithRounds(tx, req, a));
    assert.equal(one?.quote.id, a);
    const offers = await withActor(pool!, await session(contractor), (tx) => myOffers(tx, { limit: 5 }));
    assert.ok(offers.items.some((o) => o.id === a));
    assert.equal(shape(offers.items[0].request as Record<string, unknown>).slug, 'string');
    } finally { await app.close(); }
  });
  // WHAT THE CUSTOMER DID IS ON THE CARD (the owner, 18 Nov 2026, first-hand: «if the user did anything like modify offer
  // price or the offer set a time for the contractor to come you have to display this in the outer offer card»): D19
  // carries each offer's negotiation inline, as D11 does, so «عروضي» draws the price on the table and whose turn it is.
  test('each offer carries its negotiation inline, oldest first, by role: none, a customer\'s counter, and a counter answered and agreed', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
    const round = async (who: Who, req: string, a: string, payload: Record<string, unknown>) => {
      const r = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${a}/rounds`, headers: who.headers, payload });
      assert.equal(r.statusCode, 200, r.body);
    };
    const [r1, r2, r3] = [await openProject(app), await openProject(app), await openProject(app)];
    const quiet = await quote(app, contractor, r1, 30000);
    const countered = await quote(app, contractor, r2, 50000);
    // 0489: every counter carries a message.
    await round(customer, r2, countered, { kind: 'counter', price: 45000, durationDays: 20, note: 'ممكن أقل؟' });
    const agreed = await quote(app, contractor, r3, 60000);
    await round(customer, r3, agreed, { kind: 'counter', price: 52000, note: 'ميزانيتي محدودة' });
    await round(contractor, r3, agreed, { kind: 'counter', price: 56000, note: 'نلتقي في المنتصف' });
    await round(customer, r3, agreed, { kind: 'accepted' });
    // Explicit moments ahead of every other offer this file filed (the test above puts its own up to three hours on),
    // so the page order below is a fact of the fixture.
    for (const [id, h] of [[quiet, 10], [countered, 11], [agreed, 12]] as const) {
      await owner!.query('UPDATE applications SET filed_at = now() + make_interval(hours => $2) WHERE id = $1', [id, h]);
    }
    const items = (await get(app, contractor, '/api/v1/me/offers?limit=50')).json().items as Array<Record<string, any>>;
    const of = (id: string) => items.find((i) => i.id === id)!;
    const brief = (id: string) => (of(id).thread as any[]).map((x) => [x.byRole, x.kind, x.price, x.durationDays]);
    assert.deepEqual(of(quiet).thread, [], 'an offer with no rounds carries an empty thread, not none');
    // 0512 (case 2.6): the round was sent durationDays 20 and the door writes no days: the row carries 0.
    assert.deepEqual(brief(countered), [['customer', 'counter', 45000, 0]]);
    assert.equal(of(countered).negotiation, 'countered');
    assert.deepEqual(brief(agreed).map(([by, kind]) => [by, kind]),
      [['customer', 'counter'], ['contractor', 'counter'], ['customer', 'accepted']], 'not oldest first, or a round missing');
    assert.deepEqual(brief(agreed).slice(0, 2).map((x) => x[2]), [52000, 56000]);
    assert.equal(of(agreed).negotiation, 'agreed');
    // The rounds are numbered as the thread holds them, so a client may order them itself.
    assert.deepEqual((of(agreed).thread as any[]).map((x) => x.ordinal), [1, 2, 3]);
    // A second page carries its own offers' threads too: the threads are read for the page, not only the first.
    const p1 = (await get(app, contractor, '/api/v1/me/offers?limit=1')).json();
    const p2 = (await get(app, contractor, `/api/v1/me/offers?limit=1&cursor=${encodeURIComponent(p1.nextCursor)}`)).json();
    assert.deepEqual([p1.items[0].id, p2.items[0].id], [agreed, countered], 'the fixture is not the newest two');
    assert.equal(p2.items[0].thread.length, 1, 'a later page lost its thread');
    } finally { await app.close(); }
  });
});

// «عروضي»'s chips, their counts and its orders (the owner, 16 Nov 2026, first-hand: «add a lof of filters like all, open,
// closed , acccepted , done … with each filter add the number of the offers there and the add sorting too and the default
// should be the latest»), and their names and «ملغي» (the owner, 17 Nov 2026, first-hand: «1-the user applies and the
// contractor did not pick any so the offer should be active only … check more cases», then «go on and do your picks»).
// Every expectation is written out here, from the states the fixture puts each offer in: never read back from the
// route's own SQL.
describe("«عروضي»'s chips, their counts and its orders (16 Nov 2026)", () => {
  const CHIPS = ['all', 'active', 'open', 'accepted', 'done', 'notPicked', 'notAccepted', 'withdrawn', 'cancelled', 'closed'] as const;
  type Chip = typeof CHIPS[number];
  type Offer = { id: string; filedAt: string; price: number };
  const counts = async (app: Server): Promise<Record<Chip, number>> => {
    const res = await get(app, contractor, '/api/v1/me/offers?limit=1');
    assert.equal(res.statusCode, 200, JSON.stringify(res.json()));
    return res.json().counts;
  };
  /** Every offer under [query], walking every page [limit] at a time: the first page with the counts, later ones none,
   *  and no offer on two pages. */
  const walk = async (app: Server, query: string, limit: number): Promise<Offer[]> => {
    const out: Offer[] = []; let cursor: string | null = null; let first = true; let pages = 0;
    do {
      assert.ok(++pages <= 400, `${query}: the pages never ended`);
      const res = await get(app, contractor, `/api/v1/me/offers?limit=${limit}${query ? `&${query}` : ''}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      assert.equal(res.statusCode, 200, `${query}: ${JSON.stringify(res.json())}`);
      const page = res.json();
      if (first) assert.ok(page.counts, `${query}: the first page carries the counts`);
      else assert.equal(page.counts, null, `${query}: a later page carries none`);
      first = false; out.push(...page.items); cursor = page.nextCursor;
    } while (cursor);
    const ids = out.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length, `${query}: an offer appeared on two pages`);
    return out;
  };
  const decide = async (app: Server, req: string, q: string, decision: 'approved' | 'rejected') => {
    const r = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/decision`, headers: customer.headers, payload: { decision } });
    assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
  };

  test('EACH OFFER IS UNDER ITS OWN CHIPS, each chip counts every offer in it, and the eight that partition add up to «الكل»', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const before = await counts(app);
      // «نشط»: waiting for the customer, on a project still open.
      const open = await openProject(app); const qOpen = await quote(app, contractor, open);
      // «مقبول - جارٍ»: the customer accepted it; the work is under way.
      const acc = await openProject(app); const qAcc = await quote(app, contractor, acc); await decide(app, acc, qAcc, 'approved');
      // «مقبول - مكتمل»: accepted, and the project finished.
      const fin = await openProject(app); const qDone = await quote(app, contractor, fin); await decide(app, fin, qDone, 'approved');
      await owner!.query("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [fin]);
      // «لم يُختر»: the customer hired the rival, which turns this one out in the same breath (0479's mark); and «مرفوض»:
      // one turned down alone.
      const lost = await openProject(app); const qLost = await quote(app, contractor, lost);
      const qRival = await quote(app, rival, lost); await decide(app, lost, qRival, 'approved');
      const no = await openProject(app); const qNo = await quote(app, contractor, no); await decide(app, no, qNo, 'rejected');
      // «مغلق» three times: still waiting, on a project the customer closed, one deleted, and one a moderator took down.
      const shut = await openProject(app); const qShut = await quote(app, contractor, shut);
      await owner!.query("UPDATE requests SET status = 'closed' WHERE id = $1", [shut]);
      const gone = await openProject(app); const qGone = await quote(app, contractor, gone);
      await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);
      const down = await openProject(app); const qDown = await quote(app, contractor, down);
      await owner!.query("UPDATE requests SET status = 'rejected' WHERE id = $1", [down]);
      // «مسحوب»: the contractor took it back.
      const wd = await openProject(app); const qWd = await quote(app, contractor, wd);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${wd}/applications/me`, headers: contractor.headers })).statusCode, 204);
      // «ملغي»: accepted, then the customer cancelled the project through the app's own door («إلغاء المشروع», 0390),
      // which leaves it `closed` and in the hired contractor's sight. Before 17 Nov it read «مقبولة».
      const off = await openProject(app); const qOff = await quote(app, contractor, off); await decide(app, off, qOff, 'approved');
      const cancel = await app.inject({ method: 'POST', url: `/api/v1/requests/${off}/cancel`, headers: customer.headers });
      assert.equal(cancel.statusCode, 200, cancel.body);
      const offRow = (await owner!.query('SELECT status::text, cancelled_at FROM requests WHERE id = $1', [off])).rows[0];
      assert.ok(offRow.status === 'closed' && offRow.cancelled_at instanceof Date, 'the fixture is not a real cancel');
      // «مغلق» once more: accepted, then the project taken from everyone's sight (a report's takedown sets `deleted_at`),
      // so its end cannot be read from here: not «مقبول - جارٍ», whose work nobody can see going on.
      const lostHire = await openProject(app); const qLostHire = await quote(app, contractor, lostHire);
      await decide(app, lostHire, qLostHire, 'approved');
      await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [lostHire]);

      const after = await counts(app);
      assert.deepEqual(Object.fromEntries(CHIPS.map((c) => [c, after[c] - before[c]])),
        { all: 11, active: 2, open: 1, accepted: 1, done: 1, notPicked: 1, notAccepted: 1, withdrawn: 1, cancelled: 1, closed: 4 },
        'what the eleven offers added to each chip');
      assert.equal(after.open + after.accepted + after.done + after.notPicked + after.notAccepted + after.withdrawn + after.cancelled
        + after.closed, after.all, 'the eight chips partition every offer of the caller\'s, these eleven and the earlier tests\'');
      assert.equal(after.active, after.open + after.accepted, 'an older build\'s «نشطة» is `open` and `accepted`');

      const where: Record<string, readonly Chip[]> = {
        [qOpen]: ['all', 'active', 'open'], [qAcc]: ['all', 'active', 'accepted'], [qDone]: ['all', 'done'],
        [qLost]: ['all', 'notPicked'], [qNo]: ['all', 'notAccepted'],
        [qShut]: ['all', 'closed'], [qGone]: ['all', 'closed'], [qDown]: ['all', 'closed'], [qWd]: ['all', 'withdrawn'],
        [qOff]: ['all', 'cancelled'], [qLostHire]: ['all', 'closed'],
      };
      for (const chip of CHIPS) {
        // Whichever chip is shown, the counts are every chip's over every offer: never narrowed to the chip.
        assert.deepEqual((await get(app, contractor, `/api/v1/me/offers?limit=1&filter=${chip}`)).json().counts, after,
          `the counts read under «${chip}»`);
        const listed = await walk(app, `filter=${chip}`, 50);
        assert.equal(listed.length, after[chip], `«${chip}»: its list and its count disagree`);
        const ids = new Set(listed.map((o) => o.id));
        for (const [q, chips] of Object.entries(where)) assert.equal(ids.has(q), chips.includes(chip), `${q} under «${chip}»`);
        assert.ok(!ids.has(qRival), `the rival's offer under the caller's «${chip}»`);
      }
      // No filter at all is «الكل», as D19 was before the chips. And each offer carries its own chip of the six, the one
      // its card says: written out, the chip of `where` that is neither «الكل» nor «نشطة».
      const everything = await walk(app, '', 50);
      assert.equal(everything.length, after.all);
      const chipOf = new Map(everything.map((o) => [o.id, (o as unknown as { chip: string | null }).chip]));
      for (const [q, chips] of Object.entries(where)) {
        assert.equal(chipOf.get(q), chips.find((c) => c !== 'all' && c !== 'active'), `${q}'s own chip`);
      }
      assert.ok([...chipOf.values()].every((c) => c !== null), 'an offer under no chip');
      // «لم يُختر» on the wire (0479): the offer the hire turned out says so to its contractor (D19, D12) and to the
      // customer (D11); the one refused alone, the hire itself and the hired rival do not.
      const lostOf = new Map(everything.map((o) => [o.id, (o as unknown as { lostToHire: boolean }).lostToHire]));
      assert.deepEqual([lostOf.get(qLost), lostOf.get(qNo), lostOf.get(qAcc)], [true, false, false]);
      const mineOn = async (req: string) => (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json().lostToHire;
      assert.deepEqual([await mineOn(lost), await mineOn(no)], [true, false]);
      const onLost = (await get(app, customer, `/api/v1/requests/${lost}/applications`)).json().items as Array<{ id: string; lostToHire: boolean }>;
      assert.deepEqual(Object.fromEntries(onLost.map((i) => [i.id, i.lostToHire])), { [qLost]: true, [qRival]: false });
      // The cancelled project stays in its hired contractor's sight (`requests_board` shows a `closed` one): that is what
      // tells «ملغي» from «مغلق». The one taken down does not.
      const requestOf = new Map(everything.map((o) => [o.id, (o as unknown as { request: { status: string } | null }).request]));
      assert.equal(requestOf.get(qOff)?.status, 'closed', 'the cancelled project left its hired contractor\'s sight');
      assert.equal(requestOf.get(qLostHire), null, 'the project taken down is still in sight');
      // `status`, D19's one filter until the chips, still narrows as it did, and with a chip both hold.
      const pending = new Set((await walk(app, 'status=pending', 50)).map((o) => o.id));
      for (const q of [qOpen, qShut, qGone, qDown]) assert.ok(pending.has(q), `${q} is pending`);
      assert.ok(!pending.has(qAcc) && !pending.has(qWd), 'status=pending holds only pending offers');
      assert.deepEqual((await walk(app, 'status=pending&filter=open', 50)).map((o) => o.id).filter((id) => id in where), [qOpen]);
      // A chip the route does not know is the caller's 400, never a silent «الكل».
      assert.equal((await get(app, contractor, '/api/v1/me/offers?filter=everything')).statusCode, 400);
    } finally { await app.close(); }
  });

  test('THE ORDERS: the newest filed first by default, the oldest first, the dearest and the cheapest first with the unpriced last under both; every order pages each offer once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Seven offers with known moments (far in the future, so they lead "newest first" past every other quote of the
      // caller's, and end "oldest first") and known prices: two unpriced, two sharing a price.
      const mk = async (price: number, hours: number): Promise<string> => {
        const r = await openProject(app); const id = await quote(app, contractor, r, price);
        await owner!.query('UPDATE applications SET filed_at = now() + make_interval(hours => $2) WHERE id = $1', [id, 1000 + hours]);
        return id;
      };
      const top = await mk(90000000, 1), cheap = await mk(1, 2), none1 = await mk(0, 3), tieA = await mk(45000000, 4);
      const tieB = await mk(45000000, 5), none2 = await mk(0, 6), mid = await mk(30000000, 7);
      const mine = [top, cheap, none1, tieA, tieB, none2, mid];
      const all = (await counts(app)).all;
      const [hiTie, loTie] = [tieA, tieB].sort().reverse();   // a shared price breaks on the id, highest first
      const [hiNone, loNone] = [none1, none2].sort().reverse();

      for (const limit of [1, 3, 50]) {
        const latest = await walk(app, '', limit);
        assert.equal(latest.length, all, `newest first, ${limit} a page: every offer once`);
        assert.deepEqual(latest.slice(0, 7).map((o) => o.id), [mid, none2, tieB, tieA, none1, cheap, top], `the default is the newest filed first (${limit} a page)`);
        assert.deepEqual((await walk(app, 'sort=latest', limit)).map((o) => o.id), latest.map((o) => o.id), '«latest» is the default');

        const oldest = await walk(app, 'sort=oldest', limit);
        assert.deepEqual(oldest.map((o) => o.id), [...latest.map((o) => o.id)].reverse(), `oldest first is newest first reversed (${limit} a page)`);

        const high = await walk(app, 'sort=priceHigh', limit);
        assert.equal(high.length, all, `dearest first, ${limit} a page: every offer once`);
        assert.deepEqual(high.slice(0, 4).map((o) => o.id), [top, hiTie, loTie, mid], `dearest first, a shared price on the id (${limit} a page)`);
        const highTail = high.filter((o) => o.price === 0);
        assert.deepEqual(high.slice(high.length - highTail.length).map((o) => o.price).filter((p) => p !== 0), [], 'the unpriced are last');
        assert.ok(highTail.length >= 2 && [hiNone, loNone].every((id) => highTail.some((o) => o.id === id)));
        assert.ok(highTail.findIndex((o) => o.id === hiNone) < highTail.findIndex((o) => o.id === loNone), 'the unpriced tail pages on the id');
        const priced = high.filter((o) => o.price > 0).map((o) => o.price);
        assert.deepEqual(priced, [...priced].sort((a, b) => b - a), 'dearest first all the way down');
        assert.equal(high.filter((o) => o.price > 0).at(-1)?.id, cheap, 'the cheapest priced offer is the last priced one');

        const low = await walk(app, 'sort=priceLow', limit);
        assert.equal(low.length, all, `cheapest first, ${limit} a page: every offer once`);
        assert.equal(low[0].id, cheap, 'cheapest first');
        const lowPriced = low.filter((o) => o.price > 0);
        assert.deepEqual(lowPriced.map((o) => o.price), [...lowPriced.map((o) => o.price)].sort((a, b) => a - b), 'cheapest first all the way up');
        assert.deepEqual(lowPriced.slice(-4).map((o) => o.id), [mid, hiTie, loTie, top], `the dearest last of the priced, a shared price on the id (${limit} a page)`);
        assert.deepEqual(low.slice(lowPriced.length).map((o) => o.price).filter((p) => p !== 0), [], 'the unpriced are last here too');
      }
      // A chip and an order together: «مفتوحة», dearest first, holds the seven open ones in that order.
      assert.deepEqual((await walk(app, 'filter=open&sort=priceHigh', 2)).map((o) => o.id).filter((id) => mine.includes(id)),
        [top, hiTie, loTie, mid, cheap, hiNone, loNone]);
      // A cursor is its order's: replayed under another order it is the caller's 400, never a silent first page.
      const cursorOf = async (q: string) => (await get(app, contractor, `/api/v1/me/offers?limit=1&${q}`)).json().nextCursor as string;
      for (const [from, to] of [['sort=latest', 'sort=oldest'], ['sort=oldest', 'sort=latest'], ['sort=latest', 'sort=priceHigh'],
                                ['sort=priceHigh', 'sort=priceLow'], ['sort=priceLow', 'sort=latest']]) {
        const c = await cursorOf(from); assert.ok(c, `${from} minted no cursor`);
        assert.equal((await get(app, contractor, `/api/v1/me/offers?limit=1&${to}&cursor=${encodeURIComponent(c)}`)).statusCode, 400, `${from}'s cursor under ${to}`);
      }
      assert.equal((await get(app, contractor, '/api/v1/me/offers?sort=cheapest')).statusCode, 400, 'an order the route does not know');
    } finally { await app.close(); }
  });
});
