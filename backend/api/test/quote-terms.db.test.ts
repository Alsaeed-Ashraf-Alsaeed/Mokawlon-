// منصة مقاولون — 0501 over HTTP: an offer's price mode, its own price lines, its period, its warranty and the price it was
// sent at (the owner, 20-21 Nov 2026: the offer sheet «تقديم عرض سعر»; .git/mokawlon-2a/phone/PLAN-offer-form.md §3, §14, §15).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// These drive the real routes: the contractor files and re-files through D13 and reads D12 and D19, the customer compares on
// D11, either reads D18, and a round goes through D15. They hold what the plan promises the app (A1) before it is built:
//   * the new shape is filed and EVERY reader answers it, the period's length as the days;
//   * the old shape, which the site still sends, re-files WITHOUT wiping a single new term (§14.6);
//   * every refusal reaches the wire by its own code, status and field, and moves nothing;
//   * while a price round waits, the price and the amounts are the talk's (round_open), and the rest stays editable;
//   * the re-file notice says the price, read in the customer's inbox after a save made the way production makes it;
//   * a round's re-split keeps the milestones' end dates and is held to the period.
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
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const CUSTOMER = '+966552165006', CONTRACTOR = '+966552165007', RIVAL = '+966552165008';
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
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      customer = await signIn(CUSTOMER, 'عميل', false);
      contractor = await signIn(CONTRACTOR, 'مقاول البنود', true);
      rival = await signIn(RIVAL, 'مقاول منافس', true);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['ترميم واجهة فيلا من دورين مع عزل السطح', 'تركيب مظلات سيارات حديد مع الدهان الكامل', 'تجديد مطبخ كامل مع الخزائن والرخام',
  'بناء غرفة سائق مع دورة مياه ومدخل مستقل', 'عزل مائي وحراري لسطح عمارة من ثلاثة أدوار', 'تمديد كهرباء لملحق خارجي مع لوحة جديدة',
  'تبليط حوش المنزل مع ممرات وتصريف للمطر', 'تركيب أبواب خشب داخلية لكامل الفيلا', 'صيانة شاملة لشقة قبل التسليم للمستأجر',
  'دهان داخلي لفيلا كاملة مع معالجة الشروخ', 'تركيب سلم حديد خارجي للسطح مع درابزين'];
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
const file = (app: Server, req: string, payload: object, who: Who = contractor) =>
  app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers, payload });
const get = (app: Server, who: Who, url: string) => app.inject({ method: 'GET', url, headers: who.headers });
const refusal = (res: { statusCode: number; json(): { error: { code: string; field?: string; reason?: string } } }) =>
  ({ status: res.statusCode, ...res.json().error });
/** A Riyadh day `k` days from today, as the database counts it. */
const day = async (k: number): Promise<string> =>
  String((await owner!.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [k])).rows[0].d);
/** The new terms as every reader answers them. */
const termsOf = (q: Record<string, unknown>) => ({
  priceMode: q.priceMode, startsOn: q.startsOn, endsOn: q.endsOn, priceLines: q.priceLines, filedPrice: q.filedPrice,
  warranty: q.warranty, price: q.price, durationDays: q.durationDays,
  stages: (q.proposedStages as Array<Record<string, unknown>>).map((s) => [s.stageKey, s.amount, s.endsOn]),
});

describe('0501: the offer sheet\'s terms over HTTP', () => {
  test('the new shape is filed, and D12, D11, D18 and D19 all answer it, the period\'s length as the days', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const from = await day(3), mid = await day(12), to = await day(33);
      const r = await file(app, req, { message: 'عرض بالبنود مع المراحل', price: 150000, priceMode: 'parts',
        priceLines: [{ label: 'المصنعية', amount: 90000 }, { label: 'المواد', amount: 60000 }],
        startsOn: from, endsOn: to, warranty: 'سنتان على العزل، وسنة على السباكة',
        proposedStages: [{ stageKey: 'b', title: 'التشطيب', amount: 50000, endsOn: to }, { stageKey: 'a', title: 'العزل', amount: 100000, endsOn: mid }] });
      assert.equal(r.statusCode, 200, r.body);
      const want = { priceMode: 'parts', startsOn: from, endsOn: to,
        priceLines: [{ label: 'المصنعية', amount: 90000 }, { label: 'المواد', amount: 60000 }], filedPrice: 150000,
        warranty: 'سنتان على العزل، وسنة على السباكة', price: 150000, durationDays: 31,
        stages: [['a', 100000, mid], ['b', 50000, to]] };
      const d12 = await get(app, contractor, `/api/v1/requests/${req}/applications/me`);
      assert.deepEqual(termsOf(d12.json()), want, 'D12, the contractor');
      const id = d12.json().id as string;
      const d11 = (await get(app, customer, `/api/v1/requests/${req}/applications`)).json().items as Array<Record<string, unknown>>;
      assert.deepEqual(termsOf(d11.find((q) => q.id === id)!), want, 'D11, the customer comparing');
      const d18 = await get(app, customer, `/api/v1/requests/${req}/applications/${id}`);
      assert.deepEqual(termsOf(d18.json().quote), want, 'D18, one quote');
      const d19 = (await get(app, contractor, '/api/v1/me/offers?limit=50')).json().items as Array<Record<string, unknown>>;
      assert.deepEqual(termsOf(d19.find((q) => q.id === id)!), want, 'D19, «عروضي»');
      // A rival on the same project reads none of it: D18 is the quote's parties' alone.
      await file(app, req, { message: 'عرضي', price: 140000 }, rival);
      assert.equal((await get(app, rival, `/api/v1/requests/${req}/applications/${id}`)).statusCode, 404);
    } finally { await app.close(); }
  });

  test('the OLD shape, which the site still sends, re-files without wiping a single new term', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const from = await day(5), to = await day(24);
      assert.equal((await file(app, req, { message: 'عرض', price: 20000, priceMode: 'parts', startsOn: from, endsOn: to,
        priceLines: [{ label: 'المصنعية', amount: 20000 }], warranty: 'سنة على الدهان',
        proposedStages: [{ stageKey: 'x', title: 'الدهان', amount: 20000, endsOn: to }] })).statusCode, 200);
      // Today's body: every old key, none of the new ones, the milestone without its end date.
      const old = await file(app, req, { message: 'عرض معدل من الموقع', price: 20000, durationDays: 5, validDays: 0,
        materials: 'unspecified', vat: 'unspecified', vatRate: 0, costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0,
        proposedStages: [{ stageKey: 'x', title: 'الدهان', amount: 20000, durationDays: 5, note: '' }] });
      assert.equal(old.statusCode, 200, old.body);
      const q = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual(termsOf(q), { priceMode: 'parts', startsOn: from, endsOn: to, priceLines: [{ label: 'المصنعية', amount: 20000 }],
        filedPrice: 20000, warranty: 'سنة على الدهان', price: 20000, durationDays: 20, stages: [['x', 20000, to]] });
      assert.equal(q.message, 'عرض معدل من الموقع');
    } finally { await app.close(); }
  });

  test('a quote filed in the old shape reads as today\'s: a total, no period, its cost_* as lines, the price as sent', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      assert.equal((await file(app, req, { message: 'عرض', price: 9000, durationDays: 12, costLabour: 6000, costMaterials: 3000 })).statusCode, 200);
      const q = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      // 0513 (case 2.7): the old four-way columns read as lines carry `legacy: true`, so a sheet draws them read only and sends nothing for them.
      assert.deepEqual(termsOf(q), { priceMode: 'total', startsOn: null, endsOn: null,
        priceLines: [{ label: 'المصنعية', amount: 6000, legacy: true }, { label: 'المواد', amount: 3000, legacy: true }], filedPrice: 9000, warranty: '',
        price: 9000, durationDays: 12, stages: [] });
    } finally { await app.close(); }
  });

  test('every refusal reaches the wire by its code, status and field, and files nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const from = await day(2), to = await day(20), past = await day(-1), far = await day(400);
      const base = { message: 'عرض', price: 1000 };
      const cases: Array<[string, object, object]> = [
        ['a line with a blank name', { ...base, priceLines: [{ label: '   ', amount: 10 }] }, { status: 422, code: 'line_unnamed', field: 'priceLines' }],
        ['a line that rounds to no halala', { ...base, priceLines: [{ label: 'المواد', amount: 0.001 }] }, { status: 422, code: 'line_amount', field: 'priceLines' }],
        ['parts with no line', { ...base, priceMode: 'parts', priceLines: [] }, { status: 422, code: 'lines_required', field: 'priceLines' }],
        ['parts that do not add up', { ...base, priceMode: 'parts', priceLines: [{ label: 'المواد', amount: 900 }] }, { status: 422, code: 'lines_mismatch', field: 'priceLines' }],
        ['lines and no total', { message: 'عرض', price: 0, priceLines: [{ label: 'المواد', amount: 900 }] }, { status: 422, code: 'total_required', field: 'price' }],
        ['a start with no end', { ...base, startsOn: from }, { status: 422, code: 'period_incomplete', field: 'startsOn' }],
        ['an end before the start', { ...base, startsOn: to, endsOn: from }, { status: 422, code: 'period_backwards', field: 'startsOn' }],
        ['ten years', { ...base, startsOn: from, endsOn: await day(2 + 3650) }, { status: 422, code: 'period_too_long', field: 'startsOn' }],
        ['a start that has passed', { ...base, startsOn: past, endsOn: to }, { status: 422, code: 'start_in_past', field: 'startsOn' }],
        ['a start past a year', { ...base, startsOn: far, endsOn: await day(410) }, { status: 422, code: 'start_too_far', field: 'startsOn' }],
        ['a period with an undated milestone', { ...base, startsOn: from, endsOn: to, proposedStages: [{ stageKey: 'a', title: 'أ', amount: 1000 }] },
          { status: 422, code: 'stages_undated', field: 'proposedStages' }],
        ['dated milestones and no period', { ...base, proposedStages: [{ stageKey: 'a', title: 'أ', amount: 1000, endsOn: to }] },
          { status: 422, code: 'period_required', field: 'proposedStages' }],
        ['a milestone with no price', { ...base, startsOn: from, endsOn: to, proposedStages: [{ stageKey: 'a', title: 'أ', amount: 1000, endsOn: to },
          { stageKey: 'b', title: 'ب', amount: 0, endsOn: from }] }, { status: 422, code: 'stage_unpriced', field: 'proposedStages' }],
        ['a milestone after the end', { ...base, startsOn: from, endsOn: to, proposedStages: [{ stageKey: 'a', title: 'أ', amount: 1000, endsOn: await day(21) }] },
          { status: 422, code: 'stage_outside_period', field: 'proposedStages' }],
        ['two milestones on one day', { ...base, startsOn: from, endsOn: to, proposedStages: [{ stageKey: 'a', title: 'أ', amount: 500, endsOn: to },
          { stageKey: 'b', title: 'ب', amount: 500, endsOn: to }] }, { status: 422, code: 'stage_same_end', field: 'proposedStages' }],
        ['milestones that do not add up', { ...base, startsOn: from, endsOn: to, proposedStages: [{ stageKey: 'a', title: 'أ', amount: 900, endsOn: to }] },
          { status: 409, code: 'conflict', reason: 'stages_mismatch', field: 'proposedStages' }],
      ];
      for (const [what, body, want] of cases) {
        const res = await file(app, req, body);
        assert.deepEqual(refusal(res), want, what);
      }
      assert.equal((await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).statusCode, 404, 'not one of them filed a quote');
      // The schema's own: a day that is not on the calendar, a warranty past 120, a key it does not know.
      for (const body of [{ ...base, startsOn: '2031-02-30', endsOn: '2031-03-01' }, { ...base, warranty: 'ض'.repeat(121) },
        { ...base, priceMode: 'lines' }, { ...base, priceLines: [{ label: 'المواد', amount: 5, note: 'x' }] }]) {
        assert.equal((await file(app, req, body)).statusCode, 400, JSON.stringify(body).slice(0, 60));
      }
      assert.equal((await file(app, req, { ...base, warranty: 'ض'.repeat(120) })).statusCode, 200, '120 is the limit, not past it');
    } finally { await app.close(); }
  });

  test('while a round waits the price and the amounts are the talk\'s; the message, the names, the dates and the warranty stay editable', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const from = await day(4), to = await day(30);
      const offer = { message: 'عرض', price: 50000, priceMode: 'parts', startsOn: from, endsOn: to,
        priceLines: [{ label: 'المصنعية', amount: 30000 }, { label: 'المواد', amount: 20000 }],
        proposedStages: [{ stageKey: 'a', title: 'أ', amount: 50000, endsOn: to }] };
      assert.equal((await file(app, req, offer)).statusCode, 200);
      const id = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json().id as string;
      const counter = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${id}/rounds`, headers: customer.headers,
        payload: { kind: 'counter', price: 45000, note: 'هل يمكن تخفيض السعر قليلا؟' } });
      assert.equal(counter.statusCode, 200, counter.body);
      const roundOpen = { status: 409, code: 'conflict', reason: 'round_open', field: 'price' };
      assert.deepEqual(refusal(await file(app, req, { ...offer, price: 48000, priceLines: [{ label: 'المصنعية', amount: 48000 }] })), roundOpen);
      assert.deepEqual(refusal(await file(app, req, { ...offer, priceLines: [{ label: 'المصنعية', amount: 25000 }, { label: 'المواد', amount: 25000 }] })),
        roundOpen, 'a line\'s amount');
      assert.deepEqual(refusal(await file(app, req, { ...offer, proposedStages: [{ stageKey: 'a', title: 'أ', amount: 20000, endsOn: from },
        { stageKey: 'b', title: 'ب', amount: 30000, endsOn: to }] })), roundOpen, 'a milestone\'s amount');
      const later = await day(31);
      const edit = await file(app, req, { ...offer, message: 'عرض بعد المراجعة', endsOn: later, warranty: 'سنة',
        priceLines: [{ label: 'المواد', amount: 20000 }, { label: 'مصنعية التركيب', amount: 30000 }],
        proposedStages: [{ stageKey: 'a', title: 'المرحلة الوحيدة', amount: 50000, endsOn: later }] });
      assert.equal(edit.statusCode, 200, edit.body);
      const q = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual([q.message, q.endsOn, q.warranty, q.price, q.priceLines.map((l: { label: string }) => l.label)],
        ['عرض بعد المراجعة', later, 'سنة', 50000, ['المواد', 'مصنعية التركيب']]);
    } finally { await app.close(); }
  });

  test('an offer whose start date has passed stays editable; a date moved in the save is held to today', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const from = await day(2), to = await day(15);
      assert.equal((await file(app, req, { message: 'عرض', price: 8000, startsOn: from, endsOn: to })).statusCode, 200);
      // Time passes: the start is now yesterday (the dates as filed, moved back by the owner, past every door).
      await owner!.query(`UPDATE applications SET starts_on = starts_on - 3, ends_on = ends_on - 3
                           WHERE request_id = $1 AND contractor_id = $2`, [req, contractor.id]);
      const was = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      const edit = await file(app, req, { message: 'عرض بعد اتصال العميل', price: 8000 });
      assert.equal(edit.statusCode, 200, edit.body);
      const q = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual([q.message, q.startsOn, q.endsOn], ['عرض بعد اتصال العميل', was.startsOn, was.endsOn]);
      assert.deepEqual(refusal(await file(app, req, { message: 'عرض', price: 8000, startsOn: was.startsOn, endsOn: await day(16) })),
        { status: 422, code: 'start_in_past', field: 'startsOn' }, 'moving the end re-asks the start');
    } finally { await app.close(); }
  });

  test('after a round moved a price in parts, lines re-split to the price this save sends are the price as sent', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const lines = [{ label: 'المصنعية', amount: 30000 }, { label: 'المواد', amount: 20000 }];
      assert.equal((await file(app, req, { message: 'عرض', price: 50000, priceMode: 'parts', priceLines: lines })).statusCode, 200);
      const id = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json().id as string;
      const round = (who: Who, payload: object) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${id}/rounds`,
        headers: who.headers, payload });
      assert.equal((await round(contractor, { kind: 'counter', price: 45000, note: 'خصم بعد مراجعة الكميات' })).statusCode, 200);
      assert.equal((await round(customer, { kind: 'declined', note: 'ما زال مرتفعًا' })).statusCode, 200);
      let q = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual([q.price, q.filedPrice, q.negotiation], [45000, 50000, 'declined'], 'the round moved the price, not the price as sent');
      // An edit that keeps the lines as sent keeps the price as sent.
      assert.equal((await file(app, req, { message: 'عرض معدل', price: 45000, priceMode: 'parts' })).statusCode, 200);
      assert.equal((await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json().filedPrice, 50000);
      // Lines re-split to the price on the table: a 'parts' price again, sent at 45,000.
      const resplit = await file(app, req, { message: 'عرض معدل', price: 45000, priceMode: 'parts',
        priceLines: [{ label: 'المصنعية', amount: 27000 }, { label: 'المواد', amount: 18000 }] });
      assert.equal(resplit.statusCode, 200, resplit.body);
      q = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual([q.price, q.filedPrice], [45000, 45000]);
    } finally { await app.close(); }
  });

  test('the re-file notice says the price, and a moved price is told again at once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      assert.equal((await file(app, req, { message: 'عرض', price: 0 })).statusCode, 200, 'the price after the visit');
      assert.equal((await file(app, req, { message: 'عرض بعد المعاينة', price: 150000 })).statusCode, 200);
      assert.equal((await file(app, req, { message: 'عرض بعد المعاينة', price: 140000 })).statusCode, 200);
      assert.equal((await file(app, req, { message: 'عرض بعد المعاينة.', price: 140000 })).statusCode, 200);
      const { rows } = await owner!.query(
        `SELECT body FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'تم تحديث عرض سعر على مشروعك'
          ORDER BY created_at, id`, [customer.id, req]);
      assert.deepEqual(rows.map((r) => r.body), ['حدّث مقاول البنود عرضه: 150,000 ريال', 'حدّث مقاول البنود عرضه: 140,000 ريال'],
        'each moved price is told; the same price again inside the quarter hour is not');
    } finally { await app.close(); }
  });

  test('a round\'s re-split keeps the milestones\' end dates, and is held to the period', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const from = await day(3), mid = await day(10), to = await day(20);
      assert.equal((await file(app, req, { message: 'عرض', price: 30000, startsOn: from, endsOn: to,
        proposedStages: [{ stageKey: 'a', title: 'أ', amount: 10000, endsOn: mid }, { stageKey: 'b', title: 'ب', amount: 20000, endsOn: to }] })).statusCode, 200);
      const id = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json().id as string;
      const round = (payload: object) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${id}/rounds`,
        headers: contractor.headers, payload });
      // 0512 (case 3.2): the old whole-list body is reduced to its AMOUNTS, so a date it carries (here one outside the period) is not
      // written and cannot refuse the round: the milestone keeps its own end date. (It was 422 stage_outside_period when the round wrote the
      // list's dates.) The period is still held, over what is STORED: a date that has drifted outside it refuses the next re-split.
      const asLoader = async (sql: string, params: unknown[]) => {
        await owner!.query('BEGIN');
        try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
        catch (e) { await owner!.query('ROLLBACK'); throw e; }
      };
      await asLoader("UPDATE proposed_stages SET ends_on = $2::date WHERE application_id = $1 AND stage_key = 'a'", [id, await day(21)]);
      assert.deepEqual(refusal(await round({ kind: 'counter', price: 27000, note: 'خصم على المواد',
        proposedStages: [{ stageKey: 'a', title: 'أ', amount: 9000 }, { stageKey: 'b', title: 'ب', amount: 18000 }] })),
      { status: 422, code: 'stage_outside_period', field: 'proposedStages' });
      await asLoader("UPDATE proposed_stages SET ends_on = $2::date WHERE application_id = $1 AND stage_key = 'a'", [id, mid]);
      const ok = await round({ kind: 'counter', price: 27000, note: 'خصم على المواد',
        proposedStages: [{ stageKey: 'a', title: 'أ', amount: 9000, endsOn: await day(21) }, { stageKey: 'b', title: 'ب', amount: 18000 }] });
      assert.equal(ok.statusCode, 200, ok.body);
      const q = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual(termsOf(q).stages, [['a', 9000, mid], ['b', 18000, to]]);
      assert.deepEqual([q.price, q.filedPrice, q.durationDays], [27000, 30000, 18], 'the round moves the price, never the price as sent or the days');
    } finally { await app.close(); }
  });
});
