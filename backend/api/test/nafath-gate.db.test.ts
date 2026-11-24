// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// 0498 over HTTP: nobody publishes anything or contacts anyone without Nafath (the owner, 20 Nov 2026, first-hand: «no one can
// publish a project or a good or contacting anyone without nafath verficatIon», «so to publish a good or a project or to message
// anyone you have to verify through nafath first», «1- yes anythng should require nafath»).
//
//   R  every door that publishes or contacts answers an unverified caller 403 {code: 'forbidden', reason: 'nafath_required'}
//      while the switch is on: projects, goods, property adverts and sponsored ads (create, edit, switch back on, reopen,
//      renew), chats (by account, by advert, by hire), messages, quotes, price rounds, site visits, hires, invitations,
//      «تواصل», and the offer card's three doors («حدد السعر», «تحديث التفاصيل», the one re-split: each tells the customer, 0513).
//      The same answer when it is the database's guard that refuses (a good taken back from sold, which core
//      cannot tell from a plain «available»), so no route has to remember it.
//   D  the same three offer doors called straight at the database by an unverified contractor, the switch on: 42501 nafath_required
//      from `offer_edit_lock`, before the offer is read, whatever core did (the review's MEDIUM-4).
//   M  a chat by advert refused for Nafath spends nothing of the caller's daily walk (its meter is taken after the question).
//   V  a verified caller is not refused for Nafath at any of those doors.
//   T  taking something down is never asked: closing a project, switching a good off, declining a visit, turning a quote down.
//   O  with the switch off, nobody is asked.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '', hadSwitch: unknown = null;
// Declared in backend/etl/fixtures/known-numbers.txt.
const P = '+966552194970', S = '+966552194971', C = '+966552194972', K = '+966552194973', O = '+966552194974';
const PHONES = [P, S, C, K, O];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
/** plain: an unverified customer; sure: a verified one; builder: an unverified contractor; sureBuilder: a verified one the
 *  directory shows; advertiser: a verified owner of live adverts. */
let plain: Who, sure: Who, builder: Who, sureBuilder: Who, advertiser: Who;
let city = 0, trades: number[] = [];
/** This file's fixtures, made with the switch off. */
const F: Record<string, string> = {};
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const ON = '{"requiredForPublishers": true}';
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Server = ReturnType<typeof buildServer>;
type Res = { statusCode: number; body: string; json(): { error?: { code?: string; reason?: string } } };
const NAFATH = { status: 403, code: 'forbidden', reason: 'nafath_required' };
const answer = (res: Res) => ({ status: res.statusCode, code: res.json().error?.code, reason: res.json().error?.reason });
const isNafath = (res: Res) => res.statusCode === 403 && res.json().error?.reason === 'nafath_required';
const switchTo = async (value: string | null) => {
  await owner!.query("DELETE FROM app_config WHERE key = 'nafath'");
  if (value !== null) await owner!.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1::jsonb)", [value]);
};
const mineSql = 'SELECT id FROM accounts WHERE phone = ANY($1)';

async function clean(): Promise<void> {
  await owner!.query(`DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1)
                         OR key = '127.0.0.1'`, [PHONES]);
  await owner!.query(`DELETE FROM rate_limits WHERE scope = 'request_flip'
                         AND key IN (SELECT id::text FROM requests WHERE customer_id IN (${mineSql}))`, [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    for (const sql of [
      `DELETE FROM notifications WHERE account_id IN (${mineSql}) OR actor_id IN (${mineSql})`,
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE phone = ANY($1))`,
      `DELETE FROM conversations WHERE party_low IN (${mineSql}) OR party_high IN (${mineSql})`,
      `DELETE FROM requests WHERE customer_id IN (${mineSql})`,
      `DELETE FROM listings WHERE owner_id IN (${mineSql})`,
      `DELETE FROM properties WHERE owner_id IN (${mineSql})`,
      `DELETE FROM sponsored_ads WHERE publisher_id IN (${mineSql})`,
      'DELETE FROM accounts WHERE phone = ANY($1)',
    ]) await owner!.query(sql, [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

let made = 0;
const openProject = async (customer: Who): Promise<string> => (await owner!.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'تشطيب شقة من ثلاث غرف', 'open', now(), now()) RETURNING id`,
  [customer.id, `nafath-gate-${process.pid}-${++made}`])).rows[0].id as string;
const quoteRow = async (contractor: Who, requestId: string): Promise<string> => (await owner!.query(
  `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 10000) RETURNING id`,
  [requestId, contractor.id])).rows[0].id as string;
/** An approved listing of `by`'s, with its photo; `sold` and `off` set the way its owner's buttons do. */
async function listing(by: Who, opts: { sold?: boolean; off?: boolean } = {}): Promise<string> {
  await owner!.query('BEGIN');
  let id: string;
  try {
    id = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
       VALUES ($1, $2, 'أسمنت مقاوم', 'cement', 'sale', 'sale', 1) RETURNING id`, [by.id, `nafath-gate-${process.pid}-${++made}`])).rows[0].id as string;
    await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  await owner!.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '90 days' WHERE id = $1`, [id]);
  if (opts.sold) await owner!.query(`UPDATE listings SET deal_status = 'sold' WHERE id = $1`, [id]);
  if (opts.off) await owner!.query('UPDATE listings SET is_active = false WHERE id = $1', [id]);
  return id;
}
/** A property advert of `by`'s, approved (live) unless `pending`, switched off when `off`. */
async function property(by: Who, off = false, pending = false): Promise<string> {
  await owner!.query('BEGIN');
  let id: string;
  try {
    id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                               ad_license_number, ad_license_expiry, contact_phone, expires_at)
       VALUES ($1, $2, 'شقة للبيع في الملقا', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb,
               '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400), NULL, now() + interval '60 days') RETURNING id`,
      [by.id, `nafath-gate-${process.pid}-${++made}`, city])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  if (!pending) await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [id]);
  if (off) await owner!.query('UPDATE properties SET is_active = false WHERE id = $1', [id]);
  return id;
}
/** An approved sponsored ad of `by`'s, switched off when `off`. */
const ad = async (by: Who, off = false): Promise<string> => {
  const region = (await owner!.query('SELECT region_id FROM cities WHERE id = $1', [city])).rows[0].region_id;
  const id = (await owner!.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id) VALUES ($1, $2, 'إعلان للاختبار', $3, $4) RETURNING id`,
    [by.id, `nafath-gate-${process.pid}-${++made}`, city, region])).rows[0].id as string;
  await owner!.query(`UPDATE sponsored_ads SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days',
                             is_active = $2 WHERE id = $1`, [id, !off]);
  return id;
};

before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, c) => { sent.set(p, c); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    hadSwitch = (await owner.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows[0]?.value ?? null;
    await clean();
    await switchTo(null);
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    trades = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows.map((r) => Number(r.id));
    const first = serve();
    const signIn = async (phone: string, name: string, o: { verified?: boolean; contractor?: boolean; canary?: boolean } = {}): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary, nafath_verified_at) VALUES ($1, $2, $3, $4) RETURNING id',
        [phone, name, o.canary ?? true, o.verified ? new Date() : null])).rows[0].id as string;
      if (o.contractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      plain = await signIn(P, 'عميل');
      sure = await signIn(S, 'عميل موثّق', { verified: true });
      builder = await signIn(C, 'مقاول', { contractor: true });
      sureBuilder = await signIn(K, 'مقاول موثّق', { contractor: true, verified: true, canary: false });
      advertiser = await signIn(O, 'معلن موثّق', { verified: true });
      // Everything the doors stand on, made while the switch is off.
      F.plainProject = await openProject(plain);
      F.plainClosed = await openProject(plain);
      await owner.query("UPDATE requests SET status = 'closed' WHERE id = $1", [F.plainClosed]);
      F.sureProject = await openProject(sure);
      F.sureHiring = await openProject(sure);
      F.quoteOnPlain = await quoteRow(sureBuilder, F.plainProject);
      F.builderQuote = await quoteRow(builder, F.sureHiring);
      // The offer card's three doors (0513): each contractor's own PENDING offer, sent with no price, on a project that is open, so that a refusal that is not
      // Nafath's would be a state's, and a pass is the door's.
      F.offerProject = await openProject(sure);
      F.builderOffer = await quoteRow(builder, F.offerProject);
      F.sureOffer = await quoteRow(sureBuilder, F.offerProject);
      await owner.query('UPDATE applications SET price = 0, filed_price = 0 WHERE id = ANY($1)', [[F.builderOffer, F.sureOffer]]);
      const hired = await first.inject({ method: 'POST', url: `/api/v1/requests/${F.sureHiring}/applications/${F.builderQuote}/decision`,
        headers: sure.headers, payload: { decision: 'approved' } });
      assert.equal(hired.statusCode, 200, `the fixture hire: ${hired.body}`);
      const thread = await first.inject({ method: 'POST', url: '/api/v1/chats', headers: sure.headers, payload: { otherUserId: plain.id } });
      assert.equal(thread.statusCode, 200, `the fixture thread: ${thread.body}`);
      F.thread = thread.json().id;
      F.plainGood = await listing(plain);
      F.plainGoodOff = await listing(plain, { off: true });
      F.plainGoodSold = await listing(plain, { sold: true });
      F.plainAdvert = await property(plain);
      F.plainAdvertOff = await property(plain, true);
      F.plainAd = await ad(plain);
      F.plainAdOff = await ad(plain, true);
      F.advert = await property(advertiser);
      F.pendingAdvert = await property(advertiser, false, true);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => {
  try {
    if (owner && pool) {
      await switchTo(hadSwitch === null ? null : JSON.stringify(hadSwitch));
      await clean();
    }
  } finally { await pool?.end(); await owner?.end(); }
});
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const projectDraft = () => ({ details: 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', cityId: city, isUrgent: false,
  tradeIds: [trades[0]], siteUploadIds: [], inspirationUploadIds: [] });
const goodDraft = () => ({ title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [] });
const advertDraft = () => ({ title: 'فيلا واسعة في حي النرجس', description: 'أربع غرف ومجلس', propertyType: 'villa',
  offerType: 'sale', advertiserRole: 'owner', cityId: city, area: 400, price: 1800000, adLicenseNumber: '7200012345',
  contactPhone: '+966552170093', uploadIds: [] });
const adDraft = () => ({ title: 'مؤسسة الإنشاءات الحديثة', details: 'خدمات مقاولات عامة في الرياض', kind: 'offering',
  contactPhone: '+966552170098', cityId: city, priceText: '١٢٥٠ ريال', tradeIds: trades, uploadIds: [] });
const soon = () => new Date(Date.now() + 3 * 86400e3).toISOString();
/** A calendar day `k` days from today, `YYYY-MM-DD` (a start three days away is never «in the past» in Riyadh, east of UTC). */
const isoDay = (k: number) => new Date(Date.now() + k * 86400e3).toISOString().slice(0, 10);

/** Every door, as [what, who knocks, the call]. `who` is the unverified side; `twin` the verified one, at the twin's own row. */
type Door = { what: string; call: (app: Server, who: Who) => Promise<Res>; twin: Who; twinCall?: (app: Server, who: Who) => Promise<Res> };
const doors = (): Door[] => [
  { what: 'a project posted', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: '/api/v1/requests', headers: who.headers, payload: projectDraft() }) },
  { what: 'a project edited', twin: sure,
    call: (app, who) => app.inject({ method: 'PATCH', url: `/api/v1/requests/${F.plainProject}`, headers: who.headers, payload: projectDraft() }),
    twinCall: (app, who) => app.inject({ method: 'PATCH', url: `/api/v1/requests/${F.sureProject}`, headers: who.headers, payload: projectDraft() }) },
  { what: 'a project reopened', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.plainClosed}/status`, headers: who.headers, payload: { status: 'open' } }) },
  { what: 'a contractor invited', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.plainProject}/invitations`, headers: who.headers,
      payload: { contractorId: sureBuilder.id } }),
    twinCall: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.sureProject}/invitations`, headers: who.headers,
      payload: { contractorId: sureBuilder.id } }) },
  { what: 'a good posted', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: '/api/v1/listings', headers: who.headers, payload: goodDraft() }) },
  { what: 'a good edited', twin: sure,
    call: (app, who) => app.inject({ method: 'PUT', url: `/api/v1/listings/${F.plainGood}`, headers: who.headers, payload: goodDraft() }) },
  { what: 'a good switched back on', twin: sure,
    call: (app, who) => app.inject({ method: 'PATCH', url: `/api/v1/listings/${F.plainGoodOff}/availability`, headers: who.headers,
      payload: { isActive: true } }) },
  { what: 'a good taken back from sold (the database\'s guard)', twin: sure,
    call: (app, who) => app.inject({ method: 'PATCH', url: `/api/v1/listings/${F.plainGoodSold}/availability`, headers: who.headers,
      payload: { dealStatus: 'available' } }) },
  { what: 'a property advert posted', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: '/api/v1/properties', headers: who.headers, payload: advertDraft() }) },
  { what: 'a property advert edited', twin: sure,
    call: (app, who) => app.inject({ method: 'PUT', url: `/api/v1/properties/${F.plainAdvert}`, headers: who.headers, payload: advertDraft() }) },
  { what: 'a property advert switched back on', twin: sure,
    call: (app, who) => app.inject({ method: 'PATCH', url: `/api/v1/properties/${F.plainAdvertOff}/flags`, headers: who.headers,
      payload: { isActive: true } }) },
  { what: 'a sponsored ad posted', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: '/api/v1/ads', headers: who.headers, payload: adDraft() }) },
  { what: 'a sponsored ad edited', twin: sure,
    call: (app, who) => app.inject({ method: 'PUT', url: `/api/v1/ads/${F.plainAd}`, headers: who.headers, payload: adDraft() }) },
  { what: 'a sponsored ad switched back on', twin: sure,
    call: (app, who) => app.inject({ method: 'PATCH', url: `/api/v1/ads/${F.plainAdOff}/active`, headers: who.headers, payload: { isActive: true } }) },
  { what: 'a sponsored ad renewed', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/ads/${F.plainAd}/renew`, headers: who.headers, payload: {} }) },
  { what: 'a chat opened with an account', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { otherUserId: advertiser.id } }) },
  { what: 'a chat opened from an advert', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { propertyId: F.advert } }) },
  { what: 'a chat opened by the hired contractor', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.sureHiring}/chat`, headers: who.headers, payload: {} }) },
  { what: 'a message', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/chats/${F.thread}/messages`, headers: who.headers, payload: { text: 'مرحبا' } }) },
  { what: 'a quote filed', twin: sureBuilder,
    call: (app, who) => app.inject({ method: 'PUT', url: `/api/v1/requests/${F.sureProject}/applications/me`, headers: who.headers,
      payload: { message: 'عرض سعر', price: 15000 } }) },
  { what: 'a price round', twin: sureBuilder,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.plainProject}/applications/${F.quoteOnPlain}/rounds`,
      headers: who.headers, payload: { kind: 'counter', price: 9000, note: 'سعر آخر' } }) },
  { what: 'a site visit proposed', twin: sureBuilder,
    call: (app, who) => app.inject({ method: 'PUT', url: `/api/v1/requests/${F.plainProject}/applications/${F.quoteOnPlain}/visit`,
      headers: who.headers, payload: { status: 'proposed', visitAt: soon() } }) },
  { what: 'an offer\'s price set («حدد السعر»)', twin: sureBuilder,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.offerProject}/applications/me/price`, headers: who.headers,
      payload: { price: 15000, startsOn: isoDay(3), endsOn: isoDay(30) } }) },
  { what: 'an offer\'s details updated («تحديث التفاصيل»)', twin: sureBuilder,
    call: (app, who) => app.inject({ method: 'PATCH', url: `/api/v1/requests/${F.offerProject}/applications/me/details`, headers: who.headers,
      payload: { message: 'رسالة محدثة للعميل عن العرض', warranty: 'ضمان سنة' } }) },
  { what: 'an offer\'s amounts re-split', twin: sureBuilder,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.offerProject}/applications/me/amounts`, headers: who.headers,
      payload: { stageAmounts: [{ stageKey: 's1', amount: 1000 }] } }) },
  // 0514: «موعد جديد», the schedule talk: every move writes to the other side, so every move asks. The twin's own offer has no dates, so the verified call
  // is answered `schedule_needs_terms` (a 409): past the gate, which is all this list asks.
  { what: 'a schedule move («موعد جديد»)', twin: sureBuilder,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.offerProject}/applications/${F.sureOffer}/schedule`, headers: who.headers,
      payload: { kind: 'proposed', startsOn: isoDay(5), endsOn: isoDay(35), note: 'أحتاج هذا الموعد' } }) },
  { what: 'a hire', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/requests/${F.plainProject}/applications/${F.quoteOnPlain}/decision`,
      headers: who.headers, payload: { decision: 'approved' } }) },
  { what: '«تواصل» with a contractor', twin: sure,
    call: (app, who) => app.inject({ method: 'POST', url: `/api/v1/contractors/${sureBuilder.id}/contacted`, headers: who.headers }) },
];
/** The unverified caller each door belongs to: the contractor for a quote, the hired contractor's chat; the customer else. */
const knocker = (d: Door): Who => (d.what === 'a quote filed' || d.what === 'a chat opened by the hired contractor' || d.what.startsWith('an offer\'s ')) ? builder : plain;

describe('0498 over HTTP: nobody publishes anything or contacts anyone without Nafath', () => {
  test('R: every door answers an unverified caller 403 forbidden, nafath_required, and changes nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await switchTo(ON);
      const before_ = (await owner!.query(
        `SELECT (SELECT count(*) FROM requests WHERE customer_id = $1)::int AS projects,
                (SELECT count(*) FROM listings WHERE owner_id = $1)::int AS goods,
                (SELECT count(*) FROM conversations WHERE $1 IN (party_low, party_high))::int AS chats,
                (SELECT count(*) FROM messages WHERE sender_id = $1)::int AS messages,
                (SELECT status::text FROM requests WHERE id = $2) AS closed`, [plain.id, F.plainClosed])).rows[0];
      for (const d of doors()) {
        const res = await d.call(app, knocker(d));
        assert.deepEqual(answer(res), NAFATH, `${d.what}: ${res.statusCode} ${res.body}`);
      }
      // Asked before anything is read: a contractor hired on nothing knocks on the hire's door and hears the same, not «no
      // such hire» (each door asks first, not only the chat it would reach).
      const notHired = await app.inject({ method: 'POST', url: `/api/v1/requests/${F.sureProject}/chat`, headers: builder.headers, payload: {} });
      assert.deepEqual(answer(notHired), NAFATH, `a contractor hired on nothing: ${notHired.body}`);
      assert.deepEqual((await owner!.query(
        `SELECT (SELECT count(*) FROM requests WHERE customer_id = $1)::int AS projects,
                (SELECT count(*) FROM listings WHERE owner_id = $1)::int AS goods,
                (SELECT count(*) FROM conversations WHERE $1 IN (party_low, party_high))::int AS chats,
                (SELECT count(*) FROM messages WHERE sender_id = $1)::int AS messages,
                (SELECT status::text FROM requests WHERE id = $2) AS closed`, [plain.id, F.plainClosed])).rows[0], before_,
        'a refused door wrote something');
      assert.deepEqual((await owner!.query(
        'SELECT is_active, deal_status::text AS deal FROM listings WHERE id = ANY($1) ORDER BY id', [[F.plainGoodOff, F.plainGoodSold]])).rows
        .map((r) => [r.is_active, r.deal]).sort(), [[false, 'available'], [true, 'sold']].sort());
      // The offer card's three doors wrote nothing and told nobody: the offer is as it was sent (no price), no step, no notice to its customer, nothing charged.
      assert.deepEqual((await owner!.query(
        `SELECT (SELECT price::float FROM applications WHERE id = $1) AS price,
                (SELECT count(*) FROM offer_changes WHERE application_id = $1)::int AS steps,
                (SELECT count(*) FROM offer_message_log WHERE application_id = $1)::int AS said,
                (SELECT count(*) FROM notifications WHERE application_id = $1)::int AS told,
                (SELECT count(*) FROM rate_limits WHERE scope = 'offer_details' AND key = $1::text)::int AS meter`, [F.builderOffer])).rows[0],
        { price: 0, steps: 0, said: 0, told: 0, meter: 0 }, 'a refused offer door wrote something');
    } finally { await app.close(); }
  });

  test('D: the database says it too — each offer door, called straight at the database by an unverified contractor with the switch on, is 42501 nafath_required before the offer is read; a verified one gets past it', async (t) => {
    if (needDb(t)) return;
    await switchTo(ON);
    const asDb = async (who: Who, sql: string, params: unknown[]): Promise<{ code?: string; constraint?: string } | null> => {
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id;
        await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who.id, session]);
        try { await c.query(sql, params); return null; } catch (e) { const x = e as { code?: string; constraint?: string }; return { code: x.code, constraint: x.constraint }; }
      } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); }
    };
    const calls: [string, string, unknown[]][] = [
      ['«حدد السعر»', "SELECT quote_price_set($1, 100000, 'total', NULL, $2::date, $3::date, NULL)", [F.offerProject, isoDay(3), isoDay(30)]],
      ['«تحديث التفاصيل»', 'SELECT quote_details_set($1, $2, NULL, NULL, NULL)', [F.offerProject, 'رسالة محدثة للعميل عن العرض']],
      ['the re-split', "SELECT quote_amounts_resplit($1, '[{\"stageKey\": \"s1\", \"amount\": 1000}]'::jsonb, NULL)", [F.offerProject]],
    ];
    for (const [what, sql, params] of calls) {
      assert.deepEqual(await asDb(builder, sql, params), { code: '42501', constraint: 'nafath_required' }, `${what}: an unverified contractor, straight at the database`);
      const verified = await asDb(sureBuilder, sql, params);
      assert.notEqual(verified?.constraint, 'nafath_required', `${what}: a verified contractor was refused for Nafath`);
    }
    // 0514: the schedule door asks Nafath first, whichever way it is reached, and before it reads the quote (so it tells a stranger nothing about it).
    for (const kind of ['proposed', 'accepted', 'refused']) {
      const sql = `SELECT application_schedule($1, '${kind}', $2::date, $3::date, NULL, 'x')`;
      assert.deepEqual(await asDb(builder, sql, [F.builderOffer, isoDay(5), isoDay(35)]), { code: '42501', constraint: 'nafath_required' }, `a schedule ${kind}: an unverified contractor, straight at the database`);
      assert.notEqual((await asDb(sureBuilder, sql, [F.sureOffer, isoDay(5), isoDay(35)]))?.constraint, 'nafath_required', `a schedule ${kind}: a verified contractor was refused for Nafath`);
    }
    // And with the switch off nobody is asked, the unverified contractor included.
    await switchTo(null);
    assert.notEqual((await asDb(builder, calls[1][1], calls[1][2]))?.constraint, 'nafath_required', 'the switch is off');
    assert.deepEqual((await owner!.query('SELECT count(*)::int AS n FROM offer_changes WHERE application_id = ANY($1)', [[F.builderOffer, F.sureOffer]])).rows[0], { n: 0 },
      'every call above was rolled back');
  });

  test('M: a chat by advert refused for Nafath spends nothing of the daily walk', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await switchTo(ON);
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'chat_by_advert' AND key = $1", [plain.id]);
      for (let i = 0; i < 3; i++) {
        const res = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: plain.headers, payload: { propertyId: F.advert } });
        assert.deepEqual(answer(res), NAFATH);
      }
      // A pending advert too: the question comes before the advert is read, so the answer says nothing about it.
      const pending = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: plain.headers, payload: { propertyId: F.pendingAdvert } });
      assert.deepEqual(answer(pending), NAFATH, `a pending advert: ${pending.body}`);
      assert.equal((await owner!.query("SELECT count(*)::int AS n FROM rate_limits WHERE scope = 'chat_by_advert' AND key = $1",
        [plain.id])).rows[0].n, 0, 'a refusal took from the meter');
    } finally { await app.close(); }
  });

  test('V: a verified caller is not refused for Nafath at any of those doors', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await switchTo(ON);
      for (const d of doors()) {
        const res = await (d.twinCall ?? d.call)(app, d.twin);
        assert.ok(!isNafath(res), `${d.what}: a verified caller was refused for Nafath`);
      }
      // And the plain doors, through: a chat with an account, a message in it, «تواصل».
      const opened = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: sure.headers, payload: { otherUserId: sureBuilder.id } });
      assert.equal(opened.statusCode, 200, opened.body);
      const said = await app.inject({ method: 'POST', url: `/api/v1/chats/${opened.json().id}/messages`, headers: sure.headers,
        payload: { text: 'السلام عليكم' } });
      assert.equal(said.statusCode, 200, said.body);
    } finally { await app.close(); }
  });

  test('T: taking something down is never asked', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await switchTo(ON);
      const closed = await app.inject({ method: 'POST', url: `/api/v1/requests/${F.plainProject}/status`, headers: plain.headers,
        payload: { status: 'closed' } });
      assert.equal(closed.statusCode, 200, `closing a project: ${closed.body}`);
      const off = await app.inject({ method: 'PATCH', url: `/api/v1/listings/${F.plainGood}/availability`, headers: plain.headers,
        payload: { isActive: false } });
      assert.equal(off.statusCode, 200, `switching a good off: ${off.body}`);
      const reserved = await app.inject({ method: 'PATCH', url: `/api/v1/properties/${F.plainAdvert}/flags`, headers: plain.headers,
        payload: { isActive: false } });
      assert.equal(reserved.statusCode, 200, `switching an advert off: ${reserved.body}`);
      const declined = await app.inject({ method: 'PUT', url: `/api/v1/requests/${F.plainProject}/applications/${F.quoteOnPlain}/visit`,
        headers: plain.headers, payload: { status: 'declined' } });
      assert.ok(!isNafath(declined), `declining a visit was asked: ${declined.body}`);
      const turned = await app.inject({ method: 'POST', url: `/api/v1/requests/${F.plainProject}/applications/${F.quoteOnPlain}/decision`,
        headers: plain.headers, payload: { decision: 'rejected' } });
      assert.ok(!isNafath(turned), `turning a quote down was asked: ${turned.body}`);
    } finally { await app.close(); }
  });

  test('O: with the switch off, nobody is asked', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await switchTo(null);
      const opened = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: plain.headers, payload: { otherUserId: advertiser.id } });
      assert.equal(opened.statusCode, 200, opened.body);
      const said = await app.inject({ method: 'POST', url: `/api/v1/chats/${F.thread}/messages`, headers: plain.headers, payload: { text: 'مرحبا' } });
      assert.equal(said.statusCode, 200, said.body);
      const posted = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: plain.headers, payload: projectDraft() });
      assert.ok(!isNafath(posted), `a project with the switch off: ${posted.body}`);
    } finally { await app.close(); }
  });
});
