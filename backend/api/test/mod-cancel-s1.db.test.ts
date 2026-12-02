// منصة مقاولون — MOD-CANCEL, batch MC-S1 (the READ side of a moderator's cancel of a project), over HTTP: the readers carry the two marks, the chips put a marked offer in «ملغي» and nowhere else, and one «may replace» answer is the same on every path that gives it.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// MC-S1 WRITES NOTHING: no door sets a mark yet (MC-S2's cancel definer is the only writer), so every marked row below is PLANTED, in ETL mode, in the state the cancel will leave
// (a project `closed` with `cancelled_at`, the mark and `deleted_at` one clock; a waiting offer `rejected` with the mark; the hire `approved` with the mark). What is under test is what every reader
// does WITH such a row; the doors a marked project meets are under test as the people who meet them: the contractor (D12, D19), the customer (D9, D10, D4), the moderator (his offer reader).
//
//   D19  «عروضي»'s chips PARTITION the offers: each in exactly one, the counts add up to `all`, the marked offers are in «ملغي» and in neither «مغلق» nor «مرفوض» (MC-18, MC-19; «مقبول - جارٍ» and «مكتمل» need no test of their own: a marked offer's project is hidden, so `r` is NULL there, review LOW-1);
//        a hidden project's row is `request: null`; the hired offer of a project a CUSTOMER cancelled and hid with no mark is «مغلق» as before (the lead's decision: keep).
//   D12  the contractor's own quote on a hidden marked project is still read, with the mark. D11, D18 and the moderator's reader carry the key too (named in their response schema).
//   D9/D10 carry `cancelledByModerator` and `replaceable` on every row, and AGREE with `editRequest` (D4's door) and `request_replace` on one fixture per state (MC-34, MC-35's server half).
//   MC-S1 changes nothing an old build draws: the same fixture with no row marked is the evidence run by tools (the hand-back); here, the keys' values when nothing is marked.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
// Accounts the way the loader writes them: a legacy tag tells them apart, never a phone.
const TAG = 'mcs1-api-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
let app: ReturnType<typeof buildServer> | null = null;
const who: Record<string, { id: string; session: string; headers: Record<string, string> }> = {};
const P: Record<string, string> = {};   // projects, by name
const O: Record<string, string> = {};   // offers, by name
let cityId = 0, tradeId = 0, seq = 0;

async function etl<R>(work: () => Promise<R>): Promise<R> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); const out = await work(); await owner!.query('COMMIT'); return out; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await etl(async () => {
    await owner!.query('DELETE FROM reports WHERE content_summary LIKE $1', [`${TAG}%`]);
    await owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}
const one = async (sql: string, params: unknown[]): Promise<string> => (await owner!.query(sql, params)).rows[0].id as string;
const slug = (k: string): string => `${TAG}${process.pid}-${k}-${++seq}`;
/** Descriptions UNLIKE one another (D4's duplicate check reads a day of one customer's projects). */
const WORDS = [
  'ترميم واجهة فيلا مع دهان خارجي للأسوار وتركيب مظلة للمدخل', 'تمديد شبكة سباكة جديدة لحمامين ومطبخ مع تركيب سخانات مركزية', 'تركيب نظام تكييف مركزي لمبنى تجاري من ثلاثة طوابق',
  'أعمال كهرباء كاملة لمعرض سيارات تشمل لوحات التوزيع والإنارة', 'بناء سور خرساني حول أرض سكنية بمساحة ستمائة متر مع بوابة حديدية', 'تركيب أرضيات رخام وبورسلين لصالة وغرفة معيشة وممرات',
  'عزل مائي وحراري لسطح عمارة سكنية قديمة وإصلاح التشققات', 'تصميم وتنفيذ حديقة منزلية مع نظام ري آلي وإضاءة جمالية', 'تركيب مصعد كهربائي لمبنى من أربعة أدوار مع أعمال الحفر',
  'دهان داخلي كامل لفيلا من دورين مع معالجة الرطوبة في الجدران', 'صيانة شبكة صرف صحي متهالكة في مجمع سكني صغير وتغيير المواسير', 'تنفيذ أسقف جبس بورد بتصاميم حديثة وإضاءة مخفية',
  'تركيب ألواح طاقة شمسية على سطح مستودع صغير مع نظام تخزين', 'تجديد مطبخ كامل بخزائن خشبية جديدة وأسطح رخامية وتمديدات سباكة', 'تركيب مظلات سيارات لمجمع تجاري مع أعمال الحديد والدهان',
  'تغيير نوافذ شقة بالكامل بنوافذ ألمنيوم عازلة للصوت والحرارة', 'بناء غرفة سطح خشبية مع تمديد كهرباء وتكييف منفصل', 'تأسيس حمام سباحة صغير في فناء منزل مع غرفة المضخات'];
let used = 0;
const words = (): string => WORDS[used++ % WORDS.length] ?? WORDS[0]!;

type PlantOpts = { status?: string; cancelled?: boolean; marked?: boolean; deleted?: boolean; note?: string; reported?: boolean };
/** A project of `by`, planted in the state `o` says. A marked one is what MC-S2's cancel will leave: one clock for `cancelled_at`, the mark and `deleted_at`. */
async function plant(by: string, k: string, o: PlantOpts = {}): Promise<string> {
  const status = o.status ?? 'open';
  const shown = ['open', 'closed', 'inProgress', 'completed'].includes(status);
  const id = await etl(async () => one(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, posted_at, published_at, reviewed_at, completed_at, cancelled_at, cancelled_by_moderator_at, deleted_at, review_note)
     VALUES ($1, $2, $3, $4::request_status, $5, now() - ($6::int * interval '1 minute'), ${shown ? 'now()' : 'NULL'}, CASE WHEN $4 = 'pending' THEN NULL ELSE now() END,
             ${status === 'completed' ? 'now()' : 'NULL'}, ${o.cancelled ? 'now()' : 'NULL'}, ${o.marked ? 'now()' : 'NULL'}, ${o.deleted ? 'now()' : 'NULL'}, $7) RETURNING id`,
    [who[by]!.id, slug(k), words(), status, cityId, seq, o.note ?? '']));
  await owner!.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 1)', [id, tradeId]);
  if (o.reported) {
    await etl(() => owner!.query(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id, content_summary, status, resolved_at, took_down, took_down_at)
       SELECT $1, $2, 'askedService', 'scam', r.id, $4, 'resolved', now(), true, r.deleted_at FROM requests r WHERE r.id = $3`, [(by === 'X' ? who.N! : who.X!).id, who[by]!.id, id, `${TAG}takedown`]));
  }
  return id;
}
type OfferOpts = { status?: string; marked?: boolean; lost?: boolean; block?: boolean };
async function offer(req: string, by: string, o: OfferOpts = {}): Promise<string> {
  const status = o.status ?? 'pending';
  return etl(async () => one(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, status, decided_at, withdrawn_at, cancelled_by_moderator_at, lost_to_hire_at, closed_by_block_at)
     VALUES ($1, $2, 'عرض', 250000, 250000, $3::application_status, CASE WHEN $3 IN ('approved', 'rejected') THEN now() END, CASE WHEN $3 = 'withdrawn' THEN now() END,
             ${o.marked ? 'now()' : 'NULL'}, ${o.lost ? 'now()' : 'NULL'}, ${o.block ? 'now()' : 'NULL'}) RETURNING id`, [req, who[by]!.id, status]));
}
const hire = (req: string, customer: string, contractor: string, cancelled: string | null, completed = false) => etl(() => owner!.query(
  `INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, completed_at, agreed_price)
   VALUES ($1, $2, $3, now() - interval '3 days', ${cancelled ?? 'NULL'}, ${completed ? 'now()' : 'NULL'}, 52000)`, [req, who[customer]!.id, who[contractor]!.id]));

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null, sender: { name: 'capture', send: async () => {} }, siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    ({ id: cityId } = (await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
    tradeId = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id;
    await etl(async () => {
      // V and R: customers (R replaces nothing: D4's meter is per account, so each state of the agreement test has an account of its own); X: a customer whose projects
      // the contractors read on the boards; Q, P, N: contractors; M: a moderator, elevated.
      for (const k of ['V', 'R', 'X', 'Q', 'P', 'N', 'M']) {
        const id = (await owner!.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id as string;
        const sid = (await owner!.query(
          `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`,
          [id, Buffer.from(TAG + k)])).rows[0].id as string;
        const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
        who[k] = { id, session: sid, headers: { ...APP, authorization: `Bearer ${token}` } };
        if (['Q', 'P', 'N'].includes(k)) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      }
      await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [who.M!.id]);
      const fam = (await owner!.query('SELECT family_id FROM sessions WHERE id = $1', [who.M!.session])).rows[0].family_id;
      await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [who.M!.id, who.M!.session, fam]);
    });

    // ---- the contractor's «عروضي»: twelve offers of Q's, each in the state that puts it in one chip -----------------------------------------------------------------
    P.open = await plant('X', 'c-open'); O.open = await offer(P.open, 'Q', { status: 'pending' });
    P.accepted = await plant('X', 'c-prog', { status: 'inProgress' }); O.accepted = await offer(P.accepted, 'Q', { status: 'approved' }); await hire(P.accepted, 'X', 'Q', null);
    P.done = await plant('X', 'c-done', { status: 'completed' }); O.done = await offer(P.done, 'Q', { status: 'approved' }); await hire(P.done, 'X', 'Q', null, true);
    P.notPicked = await plant('X', 'c-lost'); O.notPicked = await offer(P.notPicked, 'Q', { status: 'rejected', lost: true });
    P.notAccepted = await plant('X', 'c-refused'); O.notAccepted = await offer(P.notAccepted, 'Q', { status: 'rejected' });
    P.withdrawn = await plant('X', 'c-pulled'); O.withdrawn = await offer(P.withdrawn, 'Q', { status: 'withdrawn' });
    P.block = await plant('X', 'c-block'); O.block = await offer(P.block, 'Q', { status: 'rejected', block: true });
    P.custCancelled = await plant('X', 'c-cust', { status: 'closed', cancelled: true }); O.custCancelled = await offer(P.custCancelled, 'Q', { status: 'approved' }); await hire(P.custCancelled, 'X', 'Q', 'now()');
    P.closedByHand = await plant('X', 'c-closed', { status: 'closed' }); O.closedByHand = await offer(P.closedByHand, 'Q', { status: 'pending' });
    // A hired offer on a project the customer cancelled and a report then HID, with no mark: «مغلق», as before (the lead's decision, plan 2.2: keep).
    P.hiddenHired = await plant('X', 'c-hidden', { status: 'closed', cancelled: true, deleted: true, reported: true }); O.hiddenHired = await offer(P.hiddenHired, 'Q', { status: 'approved' }); await hire(P.hiddenHired, 'X', 'Q', 'now()');
    // THE TWO MARKED OFFERS: the hire on a project a moderator cancelled (approved + the mark), and a waiting offer the cancel closed (rejected + the mark).
    P.modHired = await plant('V', 'm-hired', { status: 'closed', cancelled: true, marked: true, deleted: true }); O.modHired = await offer(P.modHired, 'Q', { status: 'approved', marked: true }); await hire(P.modHired, 'V', 'Q', 'now()');
    P.modWaiting = await plant('V', 'm-wait', { status: 'closed', cancelled: true, marked: true, deleted: true }); O.modWaiting = await offer(P.modWaiting, 'Q', { status: 'rejected', marked: true });


    // ---- the customer's projects, one per state D9, D10 and D4 tell apart ---------------------------------------------------------------------------------------------
    // V's list is what D9/D10 read; R's states are the ones D4 will REPLACE (one account each: four replacements an hour).
    P.vOpen = await plant('V', 'v-open');
    P.vPending = await plant('V', 'v-pending', { status: 'pending' });
    P.vRefused = await plant('V', 'v-refused', { status: 'rejected', note: 'اذكر المدينة والمساحة' });
    P.vReported = await plant('V', 'v-reported', { status: 'open', deleted: true, reported: true });
    P.vCustCancelled = await plant('V', 'v-cust', { status: 'closed', cancelled: true });
    P.vCustReported = await plant('V', 'v-cust-rep', { status: 'closed', cancelled: true, deleted: true, reported: true });
    P.vModNoHire = await plant('V', 'v-mod', { status: 'closed', cancelled: true, marked: true, deleted: true });
    P.vModUnhired = await plant('V', 'v-mod-unhired', { status: 'closed', cancelled: true, marked: true, deleted: true });
    await offer(P.vModUnhired, 'P', { status: 'rejected', marked: true }); await hire(P.vModUnhired, 'V', 'P', "now() - interval '2 days'");
    // A marked offer on a project that is still visible (an impossible state for a cancel, a possible one for a reader): D11 and D18 name the key.
    P.visible = await plant('V', 'v-visible'); O.visible = await offer(P.visible, 'N', { status: 'rejected', marked: true });
    O.visibleControl = await offer(P.visible, 'P', { status: 'pending' });
    app = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool });
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await app?.close(); await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const get = async (k: string, url: string) => {
  const res = await app!.inject({ method: 'GET', url, headers: who[k]!.headers });
  assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
  return res.json() as Record<string, any>;
};

const CHIPS = ['open', 'accepted', 'done', 'notPicked', 'notAccepted', 'withdrawn', 'cancelled', 'closed'] as const;
describe('D19 «عروضي»: a marked offer is «ملغي», and the chips still partition', () => {
  const idsOf = (n: string) => O[n]!;
  test('every offer is in EXACTLY one chip, the counts add up to `all`, and the marked ones are in «ملغي» alone (MC-18, MC-19)', async (t) => {
    if (needDb(t)) return;
    const every = await get('Q', '/api/v1/me/offers?limit=50');
    const mineIds = new Set(Object.entries(O).filter(([k]) => !['visible', 'visibleControl'].includes(k)).map(([, v]) => v));
    assert.deepEqual(new Set(every.items.map((x: any) => x.id)), mineIds, 'CONTROL: «الكل» lists every offer of Q\'s and no other');
    assert.equal(mineIds.size, 12);
    const held = new Map<string, string[]>();
    for (const chip of CHIPS) {
      const page = await get('Q', `/api/v1/me/offers?filter=${chip}&limit=50`);
      for (const x of page.items) { held.set(x.id, [...(held.get(x.id) ?? []), chip]); assert.equal(x.chip, chip, `${chip}: an item whose own chip is ${x.chip}`); }
      assert.equal(every.counts[chip], page.items.length, `${chip}: the count is the list`);
    }
    for (const id of mineIds) assert.equal((held.get(id) ?? []).length, 1, `${id} is in ${JSON.stringify(held.get(id))}`);
    assert.equal(CHIPS.reduce((n, c) => n + every.counts[c], 0), every.counts.all, 'the eight add up to `all`');
    assert.deepEqual(Object.fromEntries(CHIPS.map((c) => [c, every.counts[c]])),
      { open: 1, accepted: 1, done: 1, notPicked: 1, notAccepted: 1, withdrawn: 1, cancelled: 4, closed: 2 });
    for (const n of ['modHired', 'modWaiting']) assert.deepEqual(held.get(idsOf(n)), ['cancelled'], `${n}: «ملغي» and nothing else`);
    // CONTROLS: the three that were «ملغي» and «مغلق» before this change are exactly where they were.
    assert.deepEqual(held.get(idsOf('block')), ['cancelled']);
    assert.deepEqual(held.get(idsOf('custCancelled')), ['cancelled']);
    assert.deepEqual(held.get(idsOf('hiddenHired')), ['closed'], 'a hired offer on a project a customer cancelled and a report hid, no mark: «مغلق», as before (the lead keeps it)');
    assert.deepEqual(held.get(idsOf('closedByHand')), ['closed']);
    assert.deepEqual(held.get(idsOf('notAccepted')), ['notAccepted'], 'an ordinary refusal is «مرفوض»');
  });

  test('each item carries `cancelledByModerator` (true for the two marked, false for the rest), and a hidden project\'s row has `request: null` while a visible one has its project', async (t) => {
    if (needDb(t)) return;
    const page = await get('Q', '/api/v1/me/offers?limit=50');
    const byId = new Map<string, any>(page.items.map((x: any) => [x.id, x]));
    for (const [n, id] of Object.entries(O)) {
      if (['visible', 'visibleControl'].includes(n)) continue;
      assert.equal(typeof byId.get(id).cancelledByModerator, 'boolean', `${n}: the key is on the wire`);
      assert.equal(byId.get(id).cancelledByModerator, n === 'modHired' || n === 'modWaiting', n);
    }
    assert.equal(byId.get(O.modHired).request, null, 'the hidden project is not read: request null (4 above of the plan)');
    assert.equal(byId.get(O.modWaiting).request, null);
    assert.equal(byId.get(O.modHired).status, 'approved', 'the hire stays approved');
    assert.equal(byId.get(O.modWaiting).status, 'rejected');
    assert.ok(byId.get(O.open).request, 'a visible project is read');
    assert.equal(byId.get(O.open).cancelledByModerator, false);
  });
});

describe('D12, D11, D18 and the moderator\'s reader name the key', () => {
  test('D12: the contractor reads his own quote on a project a moderator cancelled and hid: the hire stays approved WITH the mark, the waiting one is rejected WITH it; an ordinary one carries false', async (t) => {
    if (needDb(t)) return;
    const hired = await get('Q', `/api/v1/requests/${P.modHired}/applications/me`);
    const waiting = await get('Q', `/api/v1/requests/${P.modWaiting}/applications/me`);
    const plain = await get('Q', `/api/v1/requests/${P.open}/applications/me`);
    assert.deepEqual([hired.status, hired.cancelledByModerator, hired.closedByBlock, hired.lostToHire], ['approved', true, false, false]);
    assert.deepEqual([waiting.status, waiting.cancelledByModerator], ['rejected', true]);
    assert.deepEqual([plain.status, plain.cancelledByModerator], ['pending', false]);
  });

  test('D11 (the customer\'s list of quotes) and D18 (one quote, either party) carry it, true for the marked offer and false beside it', async (t) => {
    if (needDb(t)) return;
    const list = await get('V', `/api/v1/requests/${P.visible}/applications?limit=50`);
    assert.deepEqual(Object.fromEntries(list.items.map((x: any) => [x.id, x.cancelledByModerator])), { [O.visible!]: true, [O.visibleControl!]: false });
    const one = await get('N', `/api/v1/requests/${P.visible}/applications/${O.visible}`);
    assert.equal(one.quote.cancelledByModerator, true);
    assert.equal((await get('P', `/api/v1/requests/${P.visible}/applications/${O.visibleControl}`)).quote.cancelledByModerator, false);
  });

  test('the moderator\'s reader carries it on the offer a moderator\'s cancel ended, with the project hidden (the status line of W6 is the app\'s)', async (t) => {
    if (needDb(t)) return;
    const out = await get('M', `/api/v1/admin/applications/${O.modHired}`);
    assert.equal(out.quote.cancelledByModerator, true);
    assert.equal(out.quote.status, 'approved');
    assert.equal(out.request.deleted, true);
    assert.equal((await get('M', `/api/v1/admin/applications/${O.open}`)).quote.cancelledByModerator, false);
  });
});

describe('D9/D10: both keys on every row, and one answer to «may this be replaced?» on every path (MC-34)', () => {
  // Each state: the project, what D9 and D10 say, and the refusal D4's door gives (null: it replaces). The customer is the project's own; V reads the list, and
  // the replacements of the states that allow one are made by R's copies below, because a replacement deletes the old project.
  const STATES: [string, string, { takenDown: boolean; cancelledByModerator: boolean; replaceable: boolean }][] = [
    ['an open project', 'vOpen', { takenDown: false, cancelledByModerator: false, replaceable: false }],
    ['a project waiting for its first review', 'vPending', { takenDown: false, cancelledByModerator: false, replaceable: false }],
    ['a project a moderator refused', 'vRefused', { takenDown: false, cancelledByModerator: false, replaceable: true }],
    ['a project a report took down', 'vReported', { takenDown: true, cancelledByModerator: false, replaceable: true }],
    ['a project its customer cancelled', 'vCustCancelled', { takenDown: false, cancelledByModerator: false, replaceable: false }],
    ['a customer-cancelled project a report then hid', 'vCustReported', { takenDown: true, cancelledByModerator: false, replaceable: false }],
    ['a project a moderator CANCELLED, nobody hired (the owner\'s «عدّل وأعد الإرسال» stays)', 'vModNoHire', { takenDown: true, cancelledByModerator: true, replaceable: true }],
    ['a project a moderator cancelled after an un-hire (no approved offer carries the mark)', 'vModUnhired', { takenDown: true, cancelledByModerator: true, replaceable: true }],
    ['a project a moderator cancelled WITH its hire (an approved offer carries the mark)', 'modHired', { takenDown: true, cancelledByModerator: true, replaceable: false }],
  ];

  test('D9: every row carries both keys as booleans, with the value the state says', async (t) => {
    if (needDb(t)) return;
    const page = await get('V', '/api/v1/me/requests?limit=50');
    const byId = new Map<string, any>(page.items.map((x: any) => [x.id, x]));
    for (const x of page.items) assert.deepEqual([typeof x.cancelledByModerator, typeof x.replaceable], ['boolean', 'boolean'], `${x.id}: both keys on every row`);
    for (const [name, key, want] of STATES) {
      const x = byId.get(P[key]!);
      assert.ok(x, `${name}: D9 does not list it`);
      assert.deepEqual({ takenDown: x.takenDown, cancelledByModerator: x.cancelledByModerator, replaceable: x.replaceable }, want, name);
    }
    // The marked projects are what the app draws as a cancelled row: closed, with a cancelledAt (the app's `isCancelled`), and read-only.
    for (const k of ['vModNoHire', 'modHired']) assert.deepEqual([byId.get(P[k]!).status, byId.get(P[k]!).cancelledAt !== null], ['closed', true], k);
  });

  test('D10: the one row carries both keys too, true and false alike, for every state D10 reads (a takedown that stands is read by its owner)', async (t) => {
    if (needDb(t)) return;
    for (const [name, key, want] of STATES) {
      const x = await get('V', `/api/v1/me/requests/${P[key]}`);
      assert.deepEqual({ takenDown: x.takenDown, cancelledByModerator: x.cancelledByModerator, replaceable: x.replaceable },
        // D10 reads a project that is not hidden by `myRequestOrTakedownById`: `takenDown` is the hide there too.
        want, name);
    }
  });

  test('D10 carries the keys on a project that is not hidden and not refused: {false, false}, present as keys, not absent', async (t) => {
    if (needDb(t)) return;
    const res = await app!.inject({ method: 'GET', url: `/api/v1/me/requests/${P.vOpen}`, headers: who.V!.headers });
    const body = res.json();
    assert.ok('cancelledByModerator' in body && 'replaceable' in body);
    assert.deepEqual([body.cancelledByModerator, body.replaceable], [false, false]);
  });

  test('MC-34: `replaceable`, editRequest (D4) and request_replace agree by value, one fixture per state: where D9 says replaceable D4 replaces; where it says not, D4 refuses by the helper\'s own name', async (t) => {
    if (needDb(t)) return;
    const helper = async (customer: string, id: string) => {
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who[customer]!.id, who[customer]!.session]);
        const r = (await c.query('SELECT request_replace_refusal($1) AS r', [id])).rows[0].r as string | null;
        await c.query('COMMIT'); return r;
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    };
    const body = (details: string) => ({ details: `${details} وتم تعديل بعض البنود`, cityId, budgetMin: 20000, budgetMax: 60000, isUrgent: false, tradeIds: [tradeId], siteUploadIds: [], inspirationUploadIds: [] });
    // R's copy of each state (so a replacement deletes R's project, not the one D9 reads): same planting, other customer.
    const copies: [string, PlantOpts, string | null][] = [
      ['open', { status: 'open' }, 'edit_locked'],
      ['pending', { status: 'pending' }, 'edit_locked'],
      ['refused', { status: 'rejected', note: 'اذكر المدينة والمساحة' }, null],
      ['reported', { status: 'open', deleted: true, reported: true }, null],
      ['custCancelled', { status: 'closed', cancelled: true }, 'edit_hired'],
      ['custReported', { status: 'closed', cancelled: true, deleted: true, reported: true }, 'edit_hired'],
      ['modNoHire', { status: 'closed', cancelled: true, marked: true, deleted: true }, null],
      ['modUnhired', { status: 'closed', cancelled: true, marked: true, deleted: true }, null],
      ['modHired', { status: 'closed', cancelled: true, marked: true, deleted: true }, 'edit_hired'],
      // THE ORDER (review LOW-4): deleted by its owner is NOT THERE, so `unknown` (D4: 404) comes before `edit_hired`, for a completed project and for one cancelled after a hire.
      ['completedDeleted', { status: 'completed', deleted: true }, 'unknown'],
      ['custCancelledDeleted', { status: 'closed', cancelled: true, deleted: true }, 'unknown'],
    ];
    let replaced = 0;
    for (const [name, o, want] of copies) {
      const id = await plant('R', `r-${name}`, o);
      if (name === 'modHired') { await offer(id, 'Q', { status: 'approved', marked: true }); await hire(id, 'R', 'Q', 'now()'); }
      if (name === 'modUnhired') { await offer(id, 'P', { status: 'rejected', marked: true }); await hire(id, 'R', 'P', "now() - interval '2 days'"); }
      const asked = await helper('R', id);
      assert.equal(asked, want, `${name}: the helper says ${asked}`);
      const listed = ((await get('R', '/api/v1/me/requests?limit=50')).items as any[]).find((x) => x.id === id);
      if (want === 'unknown') assert.equal(listed, undefined, `${name}: a project its customer deleted is not in D9 at all`);
      // D9's own flag: for a row that is hidden or refused it IS the helper's NULL; for every other row it is false (no call made).
      else assert.equal(listed.replaceable, want === null, `${name}: D9 \`replaceable\``);
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'request_replace'");
      const res = await app!.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: who.R!.headers, payload: body((await owner!.query('SELECT details FROM requests WHERE id = $1', [id])).rows[0].details) });
      if (want === null) { assert.equal(res.statusCode, 200, `${name}: D4 replaces: ${res.body}`); replaced++; }
      else if (want === 'unknown') assert.equal(res.statusCode, 404, `${name}: D4 answers 404 (unknown), never 409 edit_hired: ${res.body}`);
      else assert.deepEqual([res.statusCode, res.json().error.reason], [409, want], `${name}: D4 refuses by the helper's name`);
    }
    assert.equal(replaced, 4, 'CONTROL: four of the eleven states replace: the refused, the reported, and the two a moderator cancelled with no hire standing');
  });

  test('D9\'s `replaceable` and the helper hold the carve-out in ONE place: neither core\'s editRequest nor D9\'s columns name a refusal of the helper\'s, and both call it (T-10)', async () => {
    const write = readFileSync(new URL('../../core/src/request-write.ts', import.meta.url), 'utf8');
    const code = write.split('\n').filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('//') && !l.trim().startsWith('/*')).join('\n');
    assert.equal((code.match(/request_replace_refusal\(r\.id\)/g) ?? []).length, 2, 'D9/D10\'s columns ask it, and editRequest asks it');
    assert.ok(!/status === 'inProgress' \|\| now\.status === 'completed'/.test(code), 'editRequest holds no copy of the hired test');
    assert.ok(!/cancelled_by_moderator_at IS NOT NULL AND EXISTS/.test(code), 'the carve-out lives in the migration\'s helper alone');
  });
});

describe('MC-S1 changes nothing an old build draws: with no row marked, every answer is what it was', () => {
  test('on the fixture\'s unmarked rows the new keys are the "off" values, and the old keys keep their values (the tool-run snapshot against the base is in the hand-back)', async (t) => {
    if (needDb(t)) return;
    const offers = await get('Q', '/api/v1/me/offers?limit=50');
    const fixed = new Set(Object.values(O));   // the fixture's own offers: the agreement test above plants more (and marks one), which this one does not read
    for (const x of offers.items) {
      if (!fixed.has(x.id) || x.id === O.modHired || x.id === O.modWaiting) continue;
      assert.equal(x.cancelledByModerator, false);
      assert.equal(x.closedByBlock, x.id === O.block, 'the block mark is as it was');
      assert.equal(x.lostToHire, x.id === O.notPicked, 'the hire mark is as it was');
    }
    const projects = await get('V', '/api/v1/me/requests?limit=50');
    for (const x of projects.items) {
      if ([P.vModNoHire, P.vModUnhired, P.modHired, P.modWaiting].includes(x.id)) continue;
      assert.equal(x.cancelledByModerator, false, `${x.id}: no mark, no cancel`);
    }
  });
});
