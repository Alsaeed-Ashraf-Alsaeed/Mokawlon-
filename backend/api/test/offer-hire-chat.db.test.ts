// منصة مقاولون — 0503 over HTTP: an accepted offer's milestones are laid on its own dates, moved together when it is accepted after
// its start, and listed in the pair's chat as one card (the owner, 20 Nov 2026: «these milstoones should be added to the chat»;
// .git/mokawlon-2a/phone/PLAN-offer-form.md §3.5 and §14.1, §14.4, §14.11).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The test the plan found missing, end to end over the real routes: the contractor files the offer through D13, the customer
// accepts it through D16, and both read what the hire made — the winner's notice and where it opens (K1), the chat and its card
// (J3), the chat's top card with the hire's period (J3's `about`), and the milestones page (GET /chats/:id/milestones).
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
const CUSTOMER = '+966552165009', CONTRACTOR = '+966552165010';
const PHONES = [CUSTOMER, CONTRACTOR];
const CUSTOMER_NAME = 'نوال';
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who;
let city = 0, trade = 0, today = '';
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
const inEtl = async (sql: string, params: unknown[] = []): Promise<void> => {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query(sql, params);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await inEtl('DELETE FROM conversations WHERE party_low IN (SELECT id FROM accounts WHERE phone = ANY($1)) OR party_high IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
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
    today = String((await owner.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date)::text AS d")).rows[0].d);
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
      customer = await signIn(CUSTOMER, CUSTOMER_NAME, false);
      contractor = await signIn(CONTRACTOR, 'مقاول المراحل', true);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['بناء ملحق خارجي مع دورة مياه ومطبخ صغير', 'ترميم شقة مع تغيير السباكة والكهرباء',
  'بناء سور خارجي للفيلا مع بوابة حديد'];
let n = 0;
async function openProject(app: Server): Promise<{ id: string; details: string }> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const id = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [id]);
  return { id, details };
}
const get = (app: Server, who: Who, url: string) => app.inject({ method: 'GET', url, headers: who.headers });
/** The day `k` days after today in Riyadh (negative: before). */
const day = (k: number): string => new Date(Date.parse(`${today}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
/** A day as a notice says it: «10 ديسمبر». */
const words = (d: string): string => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

/** The offer filed through D13 and accepted through D16; what the hire made, read back over HTTP. */
async function fileAndHire(app: Server, payload: Record<string, unknown>, before?: (req: string, quote: string) => Promise<void>) {
  const project = await openProject(app);
  const filed = await app.inject({ method: 'PUT', url: `/api/v1/requests/${project.id}/applications/me`, headers: contractor.headers, payload });
  assert.equal(filed.statusCode, 200, filed.body);
  const quote = (await get(app, contractor, `/api/v1/requests/${project.id}/applications/me`)).json().id as string;
  if (before) await before(project.id, quote);
  const decided = await app.inject({ method: 'POST', url: `/api/v1/requests/${project.id}/applications/${quote}/decision`,
    headers: customer.headers, payload: { decision: 'approved' } });
  assert.equal(decided.statusCode, 200, decided.body);
  const inbox = (await get(app, contractor, '/api/v1/notifications?limit=50')).json().items as Array<Record<string, unknown>>;
  const won = inbox.filter((x) => x.title === 'تم قبول عرضك' && String(x.body).includes(project.details));
  assert.equal(won.length, 1, 'one winner\'s notice for this project');
  assert.equal(won[0].targetType, 'chat', 'the winner\'s notice opens the chat');
  const chat = String(won[0].targetId);
  return { project, quote, chat, notice: String(won[0].body) };
}
/** The cards of the offer's milestones in a chat, as `who` reads the chat (J3). */
async function chatOf(app: Server, who: Who, chat: string) {
  const r = await get(app, who, `/api/v1/chats/${chat}`);
  assert.equal(r.statusCode, 200, r.body);
  const body = r.json() as { thread: { about: Record<string, unknown> }; messages: Array<Record<string, unknown>> };
  return { about: body.thread.about, cards: body.messages.filter((m) => m.offerMilestones !== null), all: body.messages };
}

describe('0503: an accepted offer\'s milestones over HTTP, filed, accepted and read back', () => {
  test('accepted before its start: the card in the chat, the page and the top card answer the offer\'s own dates', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const h = await fileAndHire(app, { message: 'عرض على ثلاث مراحل بتواريخها', price: 90000, priceMode: 'total',
        startsOn: day(2), endsOn: day(30),
        proposedStages: [
          { stageKey: 'finish', title: 'التشطيب', amount: 20000, endsOn: day(30) },
          { stageKey: 'dig', title: 'الحفر والقواعد', amount: 30000, endsOn: day(9) },
          { stageKey: 'frame', title: 'العظم', amount: 40000, endsOn: day(20) },
        ] });
      assert.equal(h.notice, `تم قبول عرضك من قبل ${CUSTOMER_NAME} على مشروع "${h.project.details}"، وأُضيفت مراحل عرضك إلى المحادثة، ابدأ المراسلة الآن`);

      const offered = [
        { title: 'الحفر والقواعد', amount: 30000, startsOn: day(2), endsOn: day(9), offeredEndsOn: null, state: 'active' },
        { title: 'العظم', amount: 40000, startsOn: day(10), endsOn: day(20), offeredEndsOn: null, state: 'active' },
        { title: 'التشطيب', amount: 20000, startsOn: day(21), endsOn: day(30), offeredEndsOn: null, state: 'active' },
      ];
      for (const who of [contractor, customer]) {
        const c = await chatOf(app, who, h.chat);
        assert.equal(c.cards.length, 1, 'one card');
        const card = c.cards[0];
        assert.equal(card.senderId, customer.id, 'sent by the customer, who accepted');
        assert.equal(card.mine, who === customer);
        assert.equal(card.ask, null, 'not a milestone ask\'s card');
        assert.equal(card.text, `مراحل المشروع من العرض المقبول، أولها "الحفر والقواعد" حتى ${words(day(9))}`);
        const live = card.offerMilestones as { hiredOn: string; milestones: Array<Record<string, unknown>> };
        assert.equal(live.hiredOn, today);
        assert.deepEqual(live.milestones.map(({ id: _id, ...rest }) => rest), offered, 'earliest first, as the plan runs');
        assert.deepEqual(c.about.agreedPeriod, { startsOn: day(2), endsOn: day(30), shiftDays: 0, hiredOn: today });
        // Every other message on the page carries no card of this kind.
        assert.ok(c.all.every((m) => m === card || m.offerMilestones === null));
      }
      const page = await get(app, contractor, `/api/v1/chats/${h.chat}/milestones`);
      assert.equal(page.statusCode, 200, page.body);
      const p = page.json() as { hiredOn: string; milestones: Array<Record<string, unknown>> };
      assert.equal(p.hiredOn, today);
      // The page lists the latest first (the owner, 18 Nov 2026).
      assert.deepEqual(p.milestones.map((m) => [m.title, m.startsOn, m.endsOn, m.offeredEndsOn, m.fromOffer]),
        [...offered].reverse().map((m) => [m.title, m.startsOn, m.endsOn, null, true]));
    } finally { await app.close(); }
  });

  test('accepted after its start: every date moved by the delay, each beside the end the offer had, and the period too', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Filed with a start ahead, then — as a quote that waited while its start passed — dated four days back (the owner's
      // write: D13 refuses a start that has passed, S1's start_in_past).
      const h = await fileAndHire(app, { message: 'عرض على مرحلتين بتواريخهما', price: 60000, priceMode: 'total',
        startsOn: day(1), endsOn: day(21),
        proposedStages: [
          { stageKey: 'one', title: 'الهدم والإزالة', amount: 25000, endsOn: day(6) },
          { stageKey: 'two', title: 'البناء والتشطيب', amount: 35000, endsOn: day(21) },
        ] }, async (_req, quote) => {
        await inEtl(`UPDATE applications SET starts_on = starts_on - 5, ends_on = ends_on - 5 WHERE id = $1`, [quote]);
        await inEtl(`UPDATE proposed_stages SET ends_on = ends_on - 5 WHERE application_id = $1`, [quote]);
      });
      assert.equal(h.notice, `تم قبول عرضك من قبل ${CUSTOMER_NAME} على مشروع "${h.project.details}"، وأُضيفت مراحل عرضك إلى المحادثة`
        + `، ونُقلت مواعيده لأن العرض قُبل في ${words(today)}، ابدأ المراسلة الآن`);
      const c = await chatOf(app, contractor, h.chat);
      const live = c.cards[0].offerMilestones as { hiredOn: string; milestones: Array<Record<string, unknown>> };
      assert.deepEqual(live.milestones.map((m) => [m.title, m.startsOn, m.endsOn, m.offeredEndsOn]), [
        ['الهدم والإزالة', day(0), day(5), day(1)],
        ['البناء والتشطيب', day(6), day(20), day(16)],
      ]);
      assert.deepEqual(c.about.agreedPeriod, { startsOn: day(0), endsOn: day(20), shiftDays: 4, hiredOn: today });
      const p = (await get(app, customer, `/api/v1/chats/${h.chat}/milestones`)).json() as { milestones: Array<Record<string, unknown>> };
      assert.deepEqual(p.milestones.map((m) => [m.title, m.offeredEndsOn]), [['البناء والتشطيب', day(16)], ['الهدم والإزالة', day(1)]]);
    } finally { await app.close(); }
  });

  test('the card is live: a milestone removed by agreement leaves it, a date change agreed shows on it and drops its hint, a '
    + 'milestone added later is not one of the offer\'s', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const h = await fileAndHire(app, { message: 'عرض على ثلاث مراحل بتواريخها', price: 90000, priceMode: 'total',
        startsOn: day(1), endsOn: day(31),
        proposedStages: [
          { stageKey: 'a', title: 'الأساسات', amount: 30000, endsOn: day(10) },
          { stageKey: 'b', title: 'الجدران', amount: 30000, endsOn: day(20) },
          { stageKey: 'c', title: 'السقف', amount: 30000, endsOn: day(31) },
        ] }, async (_req, quote) => {
        await inEtl(`UPDATE applications SET starts_on = starts_on - 3, ends_on = ends_on - 3 WHERE id = $1`, [quote]);
        await inEtl(`UPDATE proposed_stages SET ends_on = ends_on - 3 WHERE application_id = $1`, [quote]);
      });
      const page = async (who: Who) => (await get(app, who, `/api/v1/chats/${h.chat}/milestones`)).json() as
        { milestones: Array<{ id: string; title: string; ask: { id: string } | null }> };
      const idOf = async (title: string) => (await page(contractor)).milestones.find((m) => m.title === title)!;
      const post = (who: Who, url: string, payload: object) => app.inject({ method: 'POST', url, headers: who.headers, payload });

      // «السقف» removed: the contractor asks, the customer agrees.
      let r = await post(contractor, `/api/v1/milestones/${(await idOf('السقف')).id}/asks`, { kind: 'remove' });
      assert.equal(r.statusCode, 200, r.body);
      r = await post(customer, `/api/v1/project-asks/${(await idOf('السقف')).ask!.id}/answer`, { accept: true });
      assert.equal(r.statusCode, 200, r.body);
      // Dated two days back and hired today, every date moved two days. «الجدران» given two more days on its end: the customer
      // asks, the contractor agrees.
      r = await app.inject({ method: 'PATCH', url: `/api/v1/milestones/${(await idOf('الجدران')).id}`, headers: customer.headers,
        payload: { title: 'الجدران', details: '', startsOn: day(10), endsOn: day(21), amount: 30000 } });
      assert.equal(r.statusCode, 200, r.body);
      r = await post(contractor, `/api/v1/project-asks/${(await idOf('الجدران')).ask!.id}/answer`, { accept: true });
      assert.equal(r.statusCode, 200, r.body);
      // And one added in the chat, agreed: the project's, not the offer's.
      r = await post(contractor, `/api/v1/chats/${h.chat}/milestones`,
        { title: 'الدهان', details: '', startsOn: day(23), endsOn: day(28), amount: 5000 });
      assert.equal(r.statusCode, 200, r.body);
      r = await post(customer, `/api/v1/project-asks/${(await idOf('الدهان')).ask!.id}/answer`, { accept: true });
      assert.equal(r.statusCode, 200, r.body);

      const c = await chatOf(app, customer, h.chat);
      assert.equal(c.cards.length, 1);
      assert.equal(c.cards[0].text, `مراحل المشروع من العرض المقبول، أولها "الأساسات" حتى ${words(day(9))}`,
        'the sentence is what the hire said, written once');
      const live = c.cards[0].offerMilestones as { milestones: Array<Record<string, unknown>> };
      assert.deepEqual(live.milestones.map((m) => [m.title, m.startsOn, m.endsOn, m.offeredEndsOn, m.state]), [
        ['الأساسات', day(0), day(9), day(7), 'active'],
        ['الجدران', day(10), day(21), null, 'active'],
      ]);
    } finally { await app.close(); }
  });
});
