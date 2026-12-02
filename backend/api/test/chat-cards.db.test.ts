// منصة مقاولون — the chat card's details on the wire (B3b of the closed-chats plan; the owner, 13 Nov 2026: «all these details
// should appear in the chats page in the cards», ~17:42; «3-no photos neede the card is compact but has more detaisl», ~18:10; and
// «الأشخاص», ~18:38: «… they have to have a normal chat like any normal chat»).
//
// Every J1 and J3 thread carries `about` (the advert it is about, as the caller reads it) and `person` (on a people chat, the other
// person as their own public profile shows them to this caller). What this holds:
//  - `about` PER KIND, FIELD BY FIELD, for the advertiser and for the other party: a property, a good, a project and a sponsored ad
//    in every state the card names (live, reserved, closed or sold, paused, expired, under review, withdrawn, removed; a project open,
//    in progress, completed, closed, cancelled, withdrawn), with the pair's deal (its state as the strip reads it, voided by time
//    included) and a project's quote, hire and the hire's figure (the price the customer accepted, the pair's own: owner, 17 Nov 2026);
//  - THE DISCLOSURE ARMS: a withdrawn or removed advert sends no fact and no price, a closed, sold, expired or paused one sends them
//    (the owner, Q1: «1-yes»); an advert under review, or rejected, or whose owner is suspended, read by anyone but its owner, is
//    {kind, status: 'removed'} and nothing else; a deleted advert read by anyone but its owner is 'removed', its owner reads
//    'withdrawn', or 'removed' while a takedown stands;
//  - `person` EQUAL TO THE PROFILE, field by field, for the same caller: a contractor with trades (their first three, in their order),
//    verified and Nafath, rated; a customer, unrated; a contractor whose profile the directory does not show reads as a customer, with
//    no trades; a person who has left, or is suspended, is null; a chat about a listing has none; and the keys are the six named;
//  - J3 carries the same card as J1 for the same thread.
//  - MOD-CANCEL (0532, MC-S1; the owner, 30 Nov 2026, B-1 (b) and B-2 (a)): a project a MODERATOR'S takedown cancelled (the mark) is read by
//    every account (the board's view has no `deleted_at` arm), so its card is STRIPPED to exactly {kind, title, status: 'cancelled', mine,
//    takenDown: true} plus `hire` exactly as the SQL computes it (a holder never hired has no `hire` key), read through the route so the
//    response schema's stripping is part of what is pinned. No door sets the mark yet (MC-S2): the rows are PLANTED, in the state the cancel will leave.
// The fixture's adverts are written in their final states, as the loader writes rows, and its chats after them, so 0447's insert
// trigger marks the closed ones as it marks a chat opened through the door.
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
import { withActor } from '../../core/src/actor.ts';
import { publicProfile } from '../../core/src/profiles.ts';
import { contractorById } from '../../core/src/contractor-detail.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
// Accounts the way the loader writes them: a legacy tag tells them apart, never a phone.
const TAG = 'b3-cards-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
let app: ReturnType<typeof buildServer> | null = null;
const who: Record<string, { id: string; session: string; headers: Record<string, string> }> = {};
/** The adverts, by name, and the thread about each (and the people chats), by the same name. */
const AD: Record<string, string> = {};
const T: Record<string, string> = {};
/** MOD-CANCEL's projects, by name (kept apart from AD: each has its own other party), and their threads (in T, `md…`). */
const MD: Record<string, string> = {};
let cityName = '';

async function etl<R>(work: () => Promise<R>): Promise<R> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); const out = await work(); await owner!.query('COMMIT'); return out; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await etl(async () => {
    await owner!.query("DELETE FROM reports WHERE content_summary LIKE $1", [`${TAG}%`]);
    await owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}
async function one(sql: string, params: unknown[]): Promise<string> { return (await owner!.query(sql, params)).rows[0].id as string; }
const slug = (k: string): string => `${TAG}${process.pid}-${k}`;

/** A property, in its final state, with the facts the card shows. `sale` carries a licence and the photo floor's three pictures. */
async function property(by: string, k: string, title: string, o: { type?: string; status?: string; deal?: string; active?: boolean; expired?: boolean; deleted?: boolean } = {}): Promise<string> {
  const id = await one(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, is_active, reviewed_at, deal_status,
                             price, price_negotiable, area, city_id, district_id, specs,
                             ad_license_number, ad_license_expiry, expires_at, deleted_at)
     VALUES ($1, $2, $3, $4, 'sale', 'sale', $5::moderation_status, $6, CASE WHEN $5 = 'pending' THEN NULL ELSE now() END, $7::property_deal_status,
             900000, true, 250, 3, 250, '{"bedrooms": 3, "bathrooms": 2}'::jsonb, '7200012345', (now() AT TIME ZONE 'Asia/Riyadh')::date + 400,
             CASE WHEN $8 THEN now() - interval '1 day' ELSE now() + interval '60 days' END, CASE WHEN $9 THEN now() END) RETURNING id`,
    [by, slug(k), title, o.type ?? 'chalet', o.status ?? 'approved', o.active ?? true, o.deal ?? 'available', o.expired === true, o.deleted === true]);
  await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
  return id;
}
/** A good, migrated (the photo floor skips those), with the facts the card shows. */
const listing = (by: string, k: string, title: string, o: { deal?: string; active?: boolean; deleted?: boolean } = {}): Promise<string> => one(
  `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, condition, price, price_text, price_unit, price_negotiable,
                         city_id, district_id, unit_key, status, is_active, reviewed_at, migrated, deal_status, expires_at, deleted_at)
   VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 'isNew', 50, '50 ريال للكيس', 'perUnit', false, 3, 251, 'طن', 'approved', $4, now(), true,
           $5::listing_deal_status, now() + interval '90 days', CASE WHEN $6 THEN now() END) RETURNING id`,
  [by, slug(k), title, o.active ?? true, o.deal ?? 'available', o.deleted === true]);
/** A project of `by`'s, in its final state, with its two trades (4 then 2). */
async function request(by: string, k: string, details: string, status: string, o: { cancelled?: boolean; deleted?: boolean } = {}): Promise<string> {
  const id = await one(
    `INSERT INTO requests (customer_id, slug, details, status, project_type_key, budget_min, budget_max, is_urgent, city_id, district_id,
                           posted_at, published_at, updated_at, reviewed_at, completed_at, cancelled_at, deleted_at)
     VALUES ($1, $2, $3, $4::request_status, 'bathroom', 50000, 80000, true, 3, 250, now(), now(), now(), now(),
             CASE WHEN $4 = 'completed' THEN now() END, CASE WHEN $5 THEN now() END, CASE WHEN $6 THEN now() END) RETURNING id`,
    [by, slug(k), details, status, o.cancelled === true, o.deleted === true]);
  await owner!.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, 4, 1), ($1, 2, 2)', [id]);
  return id;
}
const sponsored = (by: string, k: string, title: string, o: { active?: boolean; expired?: boolean; deleted?: boolean } = {}): Promise<string> => one(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority, status, reviewed_at, is_active,
                              owner_visible, expires_at, deleted_at)
   VALUES ($1, $2, $3, 'تفاصيل الإعلان', 'offering', 3, '1000 ريال', 100, 'approved', now(), $4, true,
           CASE WHEN $5 THEN now() - interval '1 day' ELSE now() + interval '30 days' END, CASE WHEN $6 THEN now() END) RETURNING id`,
  [by, slug(k), title, o.active ?? true, o.expired === true, o.deleted === true]);
const thread = (a: string, b: string, kind: string | null, advert: string | null): Promise<string> => one(
  `INSERT INTO conversations (party_low, party_high, advert_kind, advert_id, request_id)
   VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3, $4, CASE WHEN $3 = 'request' THEN $4::uuid END) RETURNING id`,
  [a, b, kind, advert]);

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
    cityName = (await owner.query('SELECT name_ar FROM cities WHERE id = 3')).rows[0].name_ar as string;
    await etl(async () => {
      // V reads; O advertises; Q is a contractor on V's projects; S publishes sponsored ads; K a contractor in the directory, U a
      // customer, H a contractor the directory does not show, D a person who has left, X a suspended one: the people chats' five.
      // C is the OTHER person beside a pair, where the card must pick the pair's own row: a second taker of a property and of a good,
      // a second contractor's quote on a project, and the contractor un-hired from another.
      for (const k of ['V', 'O', 'Q', 'S', 'K', 'U', 'H', 'D', 'X', 'C']) {
        const id = (await owner!.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id as string;
        const sid = (await owner!.query(
          `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
           VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(TAG + k)])).rows[0].id as string;
        const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
        who[k] = { id, session: sid, headers: { ...APP, authorization: `Bearer ${token}` } };
      }
      const { V, O, Q, S, K, U, H, D, X, C } = Object.fromEntries(Object.entries(who).map(([k, w]) => [k, w.id]));
      // K: in the directory (the directory lists no canary), verified, Nafath, rated 4.5 on two projects and 4 on a property (13 over
      // 3: 4.3), four trades of which the card shows the first three by their order; an email that must never reach a card.
      await owner!.query(`UPDATE accounts SET is_canary = false, slug = $2, city_id = 3, verification_status = 'verified', verified_at = now(),
                                              nafath_verified_at = now(), email = $3 WHERE id = $1`, [K, slug('k'), `${TAG}k@example.invalid`]);
      await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [K]);
      await owner!.query(`INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES
                          ($1, 5, 3, false), ($1, 1, 1, true), ($1, 6, 4, false), ($1, 3, 2, false)`, [K]);
      await owner!.query(`INSERT INTO account_ratings (account_id, project_count, project_sum, property_count, property_sum)
                          VALUES ($1, 2, 9, 1, 4)`, [K]);
      // H: a contractor whose profile the directory does not show (its flag down, as a suspension leaves it until the sweep), with
      // trades of its own: a customer on its card, with none.
      await owner!.query('UPDATE accounts SET is_canary = false, slug = $2 WHERE id = $1', [H, slug('h')]);
      await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [H]);
      await owner!.query('UPDATE contractor_profiles SET owner_visible = false WHERE account_id = $1', [H]);
      await owner!.query('INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1, 2, 1, true)', [H]);

      AD.pLive = await property(O, 'p-live', 'شاليه للبيع في الملقا');
      AD.pReserved = await property(O, 'p-reserved', 'شاليه محجوز', { deal: 'reserved' });
      AD.pClosed = await property(O, 'p-closed', 'شاليه بيع', { deal: 'closed' });
      AD.pPaused = await property(O, 'p-paused', 'شاليه موقوف', { active: false });
      AD.pExpired = await property(O, 'p-expired', 'شاليه انتهى عرضه', { expired: true });
      AD.pReview = await property(O, 'p-review', 'شاليه ينتظر المراجعة', { status: 'pending' });
      AD.pRejected = await property(O, 'p-rejected', 'شاليه مرفوض', { status: 'rejected' });
      AD.pWithdrawn = await property(O, 'p-withdrawn', 'شاليه حذفه صاحبه', { deleted: true });
      AD.pTaken = await property(O, 'p-taken', 'شاليه أخفاه مشرف', { deleted: true });
      AD.pApartment = await property(O, 'p-apartment', 'شقة لا تنشر غرف نومها', { type: 'apartment' });
      AD.pSuspended = await property(X, 'p-suspended', 'شاليه صاحبه موقوف');
      // The deals: proposed on the live one, confirmed on the closed one, and proposed on the expired one (voided by time: no row moved).
      for (const [ad, state] of [[AD.pLive, 'proposed'], [AD.pClosed, 'confirmed'], [AD.pExpired, 'proposed']]) {
        await owner!.query(`INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, answered_at)
                            VALUES ($1, $2, $3, 'عقار', $4::property_deal_state, CASE WHEN $4 = 'proposed' THEN NULL ELSE now() END)`, [ad, O, V, state]);
      }
      // THE PAIR'S OWN DEAL, beside another's: O asked V, who said no, and an hour later asked C, who has not answered. The property's
      // newest deal is C's, in another state, so a card that read «the owner's newest deal» would show V the question put to C.
      AD.pTwo = await property(O, 'p-two', 'شاليه سأل عنه اثنان');
      await owner!.query(`INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, proposed_at, answered_at)
                          VALUES ($1, $2, $3, 'عقار', 'declined', now() - interval '2 hours', now() - interval '90 minutes'),
                                 ($1, $2, $4, 'عقار', 'proposed', now() - interval '1 hour', NULL)`, [AD.pTwo, O, V, C]);
      // The takedown that hid p-taken, standing (its time is the row's deleted_at).
      await owner!.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id, content_summary, status, resolved_at, took_down, took_down_at)
                          SELECT $1, $2, 'property', 'scam', p.id, $4, 'resolved', now(), true, p.deleted_at FROM properties p WHERE p.id = $3`,
        [V, O, AD.pTaken, `${TAG}takedown`]);

      AD.lLive = await listing(O, 'l-live', 'أسمنت مقاوم');
      AD.lSold = await listing(O, 'l-sold', 'حديد بيع', { deal: 'sold' });
      AD.lPaused = await listing(O, 'l-paused', 'رمل موقوف', { active: false });
      AD.lWithdrawn = await listing(O, 'l-withdrawn', 'بلوك محذوف', { deleted: true });
      await owner!.query(`INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, state, answered_at)
                          VALUES ($1, $2, $3, 'سلعة', 'confirmed', now())`, [AD.lSold, O, V]);
      // The same for a good: V said no, then C was asked and has not answered.
      AD.lTwo = await listing(O, 'l-two', 'حديد سأل عنه اثنان');
      await owner!.query(`INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, state, proposed_at, answered_at)
                          VALUES ($1, $2, $3, 'سلعة', 'declined', now() - interval '2 hours', now() - interval '90 minutes'),
                                 ($1, $2, $4, 'سلعة', 'proposed', now() - interval '1 hour', NULL)`, [AD.lTwo, O, V, C]);

      AD.rOpen = await request(V, 'r-open', 'ترميم حمام كامل مع تبديل السباكة', 'open');
      AD.rProgress = await request(V, 'r-progress', 'تشطيب شقة', 'inProgress');
      AD.rDone = await request(V, 'r-done', 'دهان فيلا', 'completed');
      AD.rCancelled = await request(V, 'r-cancelled', 'بناء سور', 'closed', { cancelled: true });
      AD.rClosed = await request(V, 'r-closed', 'تركيب مطبخ', 'closed');
      AD.rWithdrawn = await request(V, 'r-withdrawn', 'صيانة مكيفات', 'open', { deleted: true });
      await owner!.query('INSERT INTO applications (request_id, contractor_id) VALUES ($1, $2)', [AD.rOpen, Q]);
      // Each hire at its own figure: in progress at 52,000, done «بعد المعاينة» (0, no figure), cancelled at 40,000.
      await owner!.query(`INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, completed_at, cancelled_at, agreed_price)
                          SELECT q.id, q.customer_id, $2, now() - interval '1 day', CASE WHEN q.status = 'completed' THEN q.completed_at END,
                                 q.cancelled_at, CASE q.id WHEN $3::uuid THEN 52000 WHEN $4::uuid THEN 0 ELSE 40000 END
                            FROM requests q WHERE q.id = ANY($1)`, [[AD.rProgress, AD.rDone, AD.rCancelled], Q, AD.rProgress, AD.rDone]);
      // THE PAIR'S OWN QUOTE AND HIRE, beside another contractor's: C's quote on the open project was turned down (Q's still waits),
      // and C was hired on the project in progress and un-hired by V before Q was hired (one hire in force, engagements_one_live).
      await owner!.query(`INSERT INTO applications (request_id, contractor_id, status, decided_at) VALUES ($1, $2, 'rejected', now())`, [AD.rOpen, C]);
      await owner!.query(`INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, cancelled_by, agreed_price)
                          VALUES ($1, $2, $3, now() - interval '3 days', now() - interval '2 days', $2, 31000)`, [AD.rProgress, V, C]);

      AD.sLive = await sponsored(S, 's-live', 'إعلان ممول متاح');
      AD.sPaused = await sponsored(S, 's-paused', 'إعلان موقوف', { active: false });
      AD.sExpired = await sponsored(S, 's-expired', 'إعلان انتهى', { expired: true });
      AD.sWithdrawn = await sponsored(S, 's-withdrawn', 'إعلان محذوف', { deleted: true });

      for (const [n, ad] of Object.entries(AD)) {
        const kind = n[0] === 'p' ? 'property' : n[0] === 'l' ? 'listing' : n[0] === 'r' ? 'request' : 'sponsoredAd';
        const other = n === 'pSuspended' ? X : kind === 'request' ? Q : kind === 'sponsoredAd' ? S : O;
        T[n] = await thread(V, other, kind, ad);
      }
      for (const [n, other] of [['K', K], ['U', U], ['H', H], ['D', D], ['X', X]] as const) T[`g${n}`] = await thread(V, other, null, null);
      // C's own chats about the same four: with O about the property and the good, with V about the two projects.
      T.pTwoC = await thread(C, O, 'property', AD.pTwo);
      T.lTwoC = await thread(C, O, 'listing', AD.lTwo);
      T.rOpenC = await thread(C, V, 'request', AD.rOpen);
      T.rProgressC = await thread(C, V, 'request', AD.rProgress);
      // MOD-CANCEL (0532, MC-S1): projects a moderator's takedown CANCELLED, planted as MC-S2's cancel will leave them: `closed` with `cancelled_at`, the mark and
      // `deleted_at` all one clock (this transaction's), two trades, and a title that is the project's own words. Five readers' worth: the hired pair (the engagement
      // cancelled with the project's own stamp) by the review door (no report) and by the report door (a report's takedown stands beside the mark); a holder NEVER hired
      // (U, whose waiting offer the cancel closed); a holder UN-HIRED earlier (Q: an engagement cancelled two days before, at another stamp, his offer closed by the cancel).
      const marked = async (k: string, details: string): Promise<string> => {
        const r = await one(
          `INSERT INTO requests (customer_id, slug, details, status, project_type_key, budget_min, budget_max, is_urgent, city_id, district_id,
                                 posted_at, published_at, updated_at, reviewed_at, cancelled_at, cancelled_by_moderator_at, deleted_at)
           VALUES ($1, $2, $3, 'closed', 'bathroom', 50000, 80000, true, 3, 250, now(), now(), now(), now(), now(), now(), now()) RETURNING id`,
          [V, slug(k), details]);
        await owner!.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, 4, 1), ($1, 2, 2)', [r]);
        return r;
      };
      const markedOffer = (req: string, by: string, status: 'approved' | 'rejected') => owner!.query(
        `INSERT INTO applications (request_id, contractor_id, status, decided_at, cancelled_by_moderator_at) VALUES ($1, $2, $3::application_status, now(), now())`, [req, by, status]);
      const hiredAt = (req: string, by: string, cancelled: string, price: number) => owner!.query(
        `INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, agreed_price) VALUES ($1, $2, $3, now() - interval '5 days', ${cancelled}, $4)`, [req, V, by, price]);
      const takedown = (req: string) => owner!.query(
        `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id, content_summary, status, resolved_at, took_down, took_down_at)
         SELECT $1, $2, 'askedService', 'scam', p.id, $4, 'resolved', now(), true, p.deleted_at FROM requests p WHERE p.id = $3`, [Q, V, req, `${TAG}takedown`]);
      MD.hiredReview = await marked('md-hired-review', 'ترميم فيلا ألغاه مشرف بعد المراجعة');
      await markedOffer(MD.hiredReview, Q, 'approved'); await hiredAt(MD.hiredReview, Q, 'now()', 52000);
      MD.hiredReport = await marked('md-hired-report', 'تشطيب مكتب ألغاه مشرف بعد بلاغ');
      await markedOffer(MD.hiredReport, C, 'approved'); await hiredAt(MD.hiredReport, C, 'now()', 48000); await takedown(MD.hiredReport);
      MD.neverHired = await marked('md-never-hired', 'دهان عمارة ألغاه مشرف قبل أي تعاقد');
      await markedOffer(MD.neverHired, U, 'rejected');
      MD.unhired = await marked('md-unhired', 'تمديد كهرباء ألغاه مشرف بعد فسخ سابق');
      await markedOffer(MD.unhired, Q, 'rejected'); await hiredAt(MD.unhired, Q, "now() - interval '2 days'", 31000);
      // THE HIDE-ONLY TAKEDOWN (no mark): a finished project a report hid. Its card is today's, title included, with NO takenDown key.
      MD.doneTaken = await one(
        `INSERT INTO requests (customer_id, slug, details, status, project_type_key, budget_min, budget_max, is_urgent, city_id, district_id,
                               posted_at, published_at, updated_at, reviewed_at, completed_at, deleted_at)
         VALUES ($1, $2, 'سباكة منزل أخفاها مشرف بعد بلاغ', 'completed', 'bathroom', 50000, 80000, true, 3, 250, now(), now(), now(), now(), now(), now()) RETURNING id`, [V, slug('md-done-taken')]);
      await owner!.query(`INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, completed_at, agreed_price) VALUES ($1, $2, $3, now() - interval '5 days', now(), 40000)`, [MD.doneTaken, V, Q]);
      await takedown(MD.doneTaken);
      T.mdHiredReview = await thread(V, Q, 'request', MD.hiredReview);
      T.mdHiredReport = await thread(V, C, 'request', MD.hiredReport);
      T.mdNeverHired = await thread(V, U, 'request', MD.neverHired);
      T.mdUnhired = await thread(V, Q, 'request', MD.unhired);
      T.mdDoneTaken = await thread(V, Q, 'request', MD.doneTaken);
      // D leaves and X is suspended after their chats exist, as it happens.
      await owner!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [D]);
      await owner!.query("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [X]);
    });
    app = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool });
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await app?.close(); await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Thread = { id: string; about: Record<string, unknown> | null; person: Record<string, unknown> | null; closedAs: string | null; otherGone: boolean };
/** One J1 page of `k`'s, 50 a page. */
async function pageOf(k: string, cursor: string | null): Promise<{ items: Thread[]; nextCursor: string | null }> {
  const res = await app!.inject({ method: 'GET', url: `/api/v1/chats?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, headers: who[k].headers });
  assert.equal(res.statusCode, 200, res.body);
  return res.json() as { items: Thread[]; nextCursor: string | null };
}
/** Every one of `k`'s threads, through J1. */
async function listed(k: string): Promise<Map<string, Thread>> {
  const out = new Map<string, Thread>();
  let cursor: string | null = null;
  for (let n = 0; n < 10; n++) {
    const page = await pageOf(k, cursor);
    for (const t of page.items) out.set(t.id, t);
    if (!page.nextCursor) return out;
    cursor = page.nextCursor;
  }
  throw new Error('the list did not end');
}
const aboutOf = async (k: string, n: string) => {
  const t = (await listed(k)).get(T[n]);
  assert.ok(t, `${k} does not list ${n}`);
  return t.about;
};
/** The facts each kind's card carries, from the fixture (written out, never read from the code). */
const PROPERTY = { propertyType: 'chalet', offerType: 'sale', offerGroup: 'sale', price: 900000, priceNegotiable: true, area: 250,
  bedrooms: 3, bathrooms: 2, cityId: 3, districtId: 250 };
const LISTING = { categoryKey: 'cement', condition: 'isNew', price: 50, priceText: '50 ريال للكيس', priceUnit: 'perUnit', unitKey: 'طن', unitRaw: null,
  offerType: 'sale', offerGroup: 'sale', priceNegotiable: false, cityId: 3, districtId: 251 };
const REQUEST = { projectTypeKey: 'bathroom', trades: [4, 2], budgetMin: 50000, budgetMax: 80000, isUrgent: true, cityId: 3, districtId: 250 };
const SPONSORED = { price: 1000, priceText: '1000 ريال', cityId: 3 };

describe('`about`: the advert a chat is about, as its card shows it', () => {
  test('CONTROL: the chats are marked as the doors would mark them: the closed property\'s and the sold good\'s pair agreed, the withdrawn ones read-only, a takedown closes nothing', async (t) => {
    if (needDb(t)) return;
    const rows = (await owner!.query('SELECT id, closed_as FROM conversations WHERE id = ANY($1)', [Object.values(T)])).rows;
    const as = Object.fromEntries(rows.map((r) => [r.id as string, r.closed_as as string | null]));
    const mark = (n: string) => as[T[n]];
    assert.deepEqual([mark('pClosed'), mark('lSold'), mark('pWithdrawn'), mark('lWithdrawn'), mark('rWithdrawn'), mark('pTaken'), mark('pLive'),
      mark('rDone'), mark('rCancelled'), mark('rClosed'), mark('sWithdrawn')],
    ['agreed', 'agreed', 'readOnly', 'readOnly', 'readOnly', null, null, 'agreed', 'agreed', 'readOnly', null]);
  });

  test('a property, read by the other party: live, reserved, closed (with the deal that closed it), paused and expired carry every fact and the price; the deal is the strip\'s', async (t) => {
    if (needDb(t)) return;
    const all = await listed('V');
    const about = (n: string) => all.get(T[n])?.about;
    const base = { kind: 'property', mine: false, ...PROPERTY };
    assert.deepEqual(about('pLive'), { ...base, title: 'شاليه للبيع في الملقا', status: 'live', deal: { state: 'proposed', mine: false } });
    assert.deepEqual(about('pReserved'), { ...base, title: 'شاليه محجوز', status: 'reserved', deal: null });
    assert.deepEqual(about('pClosed'), { ...base, title: 'شاليه بيع', status: 'closed', deal: { state: 'confirmed', mine: false } });
    assert.deepEqual(about('pPaused'), { ...base, title: 'شاليه موقوف', status: 'paused', deal: null });
    // A proposal still `proposed` on an advert whose run ended: the strip reads it voided (deals.ts), and so does the card.
    assert.deepEqual(about('pExpired'), { ...base, title: 'شاليه انتهى عرضه', status: 'expired', deal: { state: 'voided', mine: false } });
    // A type that publishes no bedroom count sends none (the board's own rule, publishedCount).
    assert.deepEqual(about('pApartment'), { ...base, propertyType: 'apartment', bedrooms: null, title: 'شقة لا تنشر غرف نومها', status: 'live', deal: null });
  });

  test('a property, read by the other party: withdrawn and taken down are «removed» with no fact and no price; under review, rejected, or its owner suspended, it is not even named', async (t) => {
    if (needDb(t)) return;
    const all = await listed('V');
    const about = (n: string) => all.get(T[n])?.about;
    // Deleted: readable (approved, its owner live), so its title and whose it is; the reason is the moderators' to know.
    assert.deepEqual(about('pWithdrawn'), { kind: 'property', title: 'شاليه حذفه صاحبه', status: 'removed', mine: false });
    assert.deepEqual(about('pTaken'), { kind: 'property', title: 'شاليه أخفاه مشرف', status: 'removed', mine: false });
    // Not readable at all by this caller: its kind and 'removed', nothing else.
    for (const n of ['pReview', 'pRejected', 'pSuspended']) assert.deepEqual(about(n), { kind: 'property', status: 'removed' }, n);
  });

  test('a property, read by its owner: under review it is «review» with its facts; withdrawn «withdrawn», taken down and rejected «removed», none with a fact or a price', async (t) => {
    if (needDb(t)) return;
    const all = await listed('O');
    const about = (n: string) => all.get(T[n])?.about;
    const base = { kind: 'property', mine: true, ...PROPERTY };
    assert.deepEqual(about('pReview'), { ...base, title: 'شاليه ينتظر المراجعة', status: 'review', deal: null });
    assert.deepEqual(about('pLive'), { ...base, title: 'شاليه للبيع في الملقا', status: 'live', deal: { state: 'proposed', mine: true } });
    assert.deepEqual(about('pWithdrawn'), { kind: 'property', title: 'شاليه حذفه صاحبه', status: 'withdrawn', mine: true });
    assert.deepEqual(about('pTaken'), { kind: 'property', title: 'شاليه أخفاه مشرف', status: 'removed', mine: true });
    assert.deepEqual(about('pRejected'), { kind: 'property', title: 'شاليه مرفوض', status: 'removed', mine: true });
  });

  test('a good: live, sold (with its deal) and paused carry every fact and the price; withdrawn has none, «removed» to the other party and «withdrawn» to its owner', async (t) => {
    if (needDb(t)) return;
    const v = await listed('V'), o = await listed('O');
    const base = { kind: 'listing', mine: false, ...LISTING };
    assert.deepEqual(v.get(T.lLive)?.about, { ...base, title: 'أسمنت مقاوم', status: 'live', deal: null });
    assert.deepEqual(v.get(T.lSold)?.about, { ...base, title: 'حديد بيع', status: 'sold', deal: { state: 'confirmed', mine: false } });
    assert.deepEqual(v.get(T.lPaused)?.about, { ...base, title: 'رمل موقوف', status: 'paused', deal: null });
    assert.deepEqual(v.get(T.lWithdrawn)?.about, { kind: 'listing', title: 'بلوك محذوف', status: 'removed', mine: false });
    assert.deepEqual(o.get(T.lWithdrawn)?.about, { kind: 'listing', title: 'بلوك محذوف', status: 'withdrawn', mine: true });
    assert.deepEqual(o.get(T.lSold)?.about, { ...base, mine: true, title: 'حديد بيع', status: 'sold', deal: { state: 'confirmed', mine: true } });
  });

  // pathwalk item 29: a per-unit price said nothing of its unit on the card («2,990 ريال» for «2,990 ريال / طن»). The unit is two columns of the
  // row the about-query already reads, named as the board's card names them; a seller's own words (unit_raw) ride the same way.
  test('a good priced per a unit carries the unit the board uses: the catalogue\'s (unitKey), or the seller\'s own words (unitRaw) — one of the two, never both', async (t) => {
    if (needDb(t)) return;
    const own = async () => (await listed('V')).get(T.lLive)?.about as Record<string, unknown>;
    // A change to a good's words sends it back for review (`trg_listings_publish`), and a card of one under review carries no facts: so each
    // change is followed by the decision that approved it, as the moderator's would.
    const set = async (key: string | null, raw: string | null) => {
      await owner!.query('UPDATE listings SET unit_key = $2, unit_raw = $3 WHERE id = $1', [AD.lLive, key, raw]);
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [AD.lLive]);
    };
    const before = await own();
    assert.deepEqual([before.status, before.unitKey, before.unitRaw], ['live', 'طن', null], 'the fixture\'s good is live and sold per طن');
    try {
      await set(null, 'رول');
      const raw = await own();
      assert.deepEqual([raw.status, raw.unitKey, raw.unitRaw], ['live', null, 'رول']);
      await set(null, null);
      const none = await own();
      assert.deepEqual([none.status, none.unitKey, none.unitRaw], ['live', null, null], 'a good that names no unit sends none');
    } finally {
      await set('طن', null);
    }
  });

  // Goods P3 follow-up (R1): the app drew a good's price line and its sold word from its offer, and a server that named none left it to
  // guess «a period price unit = a rent», which misread two kinds of real row: a SALE that keeps a time unit (every good migrated with a
  // «يومي» in its price text, and a sale saved so before the create-time refusal, kept through edits) and a WISH to rent priced per a
  // period. The about now names the offer the way the property's does: both keys, each read from the good's own row. Written the way the
  // doors leave the rows (an owner's UPDATE, then the decision that approved it, as the unit test above does), read through the route.
  test('a good names its offer: a sale that keeps a time unit is still a sale, a wish to rent priced per a day is still a wish, and a rent, and an old daily rent, carry theirs', async (t) => {
    if (needDb(t)) return;
    const own = async () => (await listed('V')).get(T.lLive)?.about as Record<string, unknown>;
    const set = async (offer: string, group: string, unit: string, key: string | null) => {
      await owner!.query('UPDATE listings SET offer_type = $2, offer_group = $3, price_unit = $4::price_unit, unit_key = $5 WHERE id = $1',
        [AD.lLive, offer, group, unit, key]);
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [AD.lLive]);
    };
    const read = async () => { const a = await own(); return [a.status, a.offerType, a.offerGroup, a.priceUnit]; };
    const before = await read();
    assert.deepEqual(before, ['live', 'sale', 'sale', 'perUnit'], 'the fixture\'s good is a live sale priced per a unit');
    try {
      await set('sale', 'sale', 'perHour', null);
      assert.deepEqual(await read(), ['live', 'sale', 'sale', 'perHour'], 'a sale that keeps an hourly price unit says it is a sale');
      await set('rent', 'rent', 'perDay', null);
      assert.deepEqual(await read(), ['live', 'rent', 'rent', 'perDay'], 'a rent says it is a rent');
      await set('wantedRent', 'wanted', 'perDay', null);
      assert.deepEqual(await read(), ['live', 'wantedRent', 'wanted', 'perDay'], 'a wish to rent priced per a day says it is a wish');
      await set('dailyRent', 'rent', 'perDay', null);
      assert.deepEqual(await read(), ['live', 'dailyRent', 'rent', 'perDay'], 'an old daily rent keeps its own key');
    } finally {
      await set('sale', 'sale', 'perUnit', 'طن');
    }
    assert.deepEqual(await read(), before, 'the fixture is put back as it was');
  });

  test('a project: open with the contractor\'s quote, in progress, completed and cancelled with their hire, closed by hand; withdrawn has no fact, «withdrawn» to the customer', async (t) => {
    if (needDb(t)) return;
    const v = await listed('V'), q = await listed('Q');
    const base = { kind: 'request', mine: true, ...REQUEST };
    // `agreedPeriod` (0503): the hire's period, from an offer that had one; none of these offers had a period.
    assert.deepEqual(v.get(T.rOpen)?.about, { ...base, title: 'ترميم حمام كامل مع تبديل السباكة', status: 'open', applicationsCount: 2, quote: 'pending', hire: null, agreedPrice: null, milestones: null, agreedPeriod: null });
    assert.deepEqual(v.get(T.rProgress)?.about, { ...base, title: 'تشطيب شقة', status: 'inProgress', applicationsCount: 0, quote: null, hire: 'hired', agreedPrice: 52000,
      // A hire carries its milestones row (0481), none here: nothing at hand, nothing done, nobody waiting.
      milestones: { current: null, allDone: false, waitsForMe: false }, agreedPeriod: null });
    assert.deepEqual(v.get(T.rDone)?.about, { ...base, title: 'دهان فيلا', status: 'completed', applicationsCount: 0, quote: null, hire: 'done', agreedPrice: null, milestones: { current: null, allDone: false, waitsForMe: false }, agreedPeriod: null });
    assert.deepEqual(v.get(T.rCancelled)?.about, { ...base, title: 'بناء سور', status: 'cancelled', applicationsCount: 0, quote: null, hire: 'cancelled', agreedPrice: 40000, milestones: { current: null, allDone: false, waitsForMe: false }, agreedPeriod: null });
    assert.deepEqual(v.get(T.rClosed)?.about, { ...base, title: 'تركيب مطبخ', status: 'closed', applicationsCount: 0, quote: null, hire: null, agreedPrice: null, milestones: null, agreedPeriod: null });
    assert.deepEqual(v.get(T.rWithdrawn)?.about, { kind: 'request', title: 'صيانة مكيفات', status: 'withdrawn', mine: true });
    // The contractor reads the same project, not theirs; its withdrawal «removed».
    assert.deepEqual(q.get(T.rOpen)?.about, { ...base, mine: false, title: 'ترميم حمام كامل مع تبديل السباكة', status: 'open', applicationsCount: 2, quote: 'pending', hire: null, agreedPrice: null, milestones: null, agreedPeriod: null });
    assert.deepEqual(q.get(T.rWithdrawn)?.about, { kind: 'request', title: 'صيانة مكيفات', status: 'removed', mine: false });
  });

  test('THE PAIR\'S OWN, where another\'s exists and differs: a property\'s and a good\'s deal beside a newer one with another taker, a project\'s quote beside another contractor\'s, its hire beside another\'s cancelled one; from both sides of the pair\'s chat and from the other\'s own', async (t) => {
    if (needDb(t)) return;
    // CONTROL: the wrong pick is there and is not the right one. Each advert's newest row with ANY other person is someone else's,
    // in another state than the pair's.
    const newestDeal = async (table: string, col: string, id: string) => (await owner!.query(
      `SELECT taker_id, state::text FROM ${table} WHERE ${col} = $1 ORDER BY proposed_at DESC, id DESC LIMIT 1`, [id])).rows[0];
    assert.deepEqual(await newestDeal('property_deals', 'property_id', AD.pTwo), { taker_id: who.C.id, state: 'proposed' });
    assert.deepEqual(await newestDeal('listing_deals', 'listing_id', AD.lTwo), { taker_id: who.C.id, state: 'proposed' });
    const rows = async (sql: string, id: string) => (await owner!.query(sql, [id])).rows.map((r) => `${r.who === who.Q.id ? 'Q' : 'C'}:${r.s}`).sort();
    assert.deepEqual(await rows('SELECT contractor_id AS who, status::text AS s FROM applications WHERE request_id = $1', AD.rOpen), ['C:rejected', 'Q:pending']);
    assert.deepEqual(await rows(`SELECT contractor_id AS who, CASE WHEN cancelled_at IS NULL THEN 'live' ELSE 'cancelled' END AS s
                                   FROM engagements WHERE request_id = $1`, AD.rProgress), ['C:cancelled', 'Q:live']);
    assert.deepEqual(await rows('SELECT contractor_id AS who, agreed_price::int AS s FROM engagements WHERE request_id = $1', AD.rProgress),
      ['C:31000', 'Q:52000']);
    const v = await listed('V'), o = await listed('O'), q = await listed('Q'), c = await listed('C');
    const about = (m: Map<string, Thread>, n: string) => m.get(T[n])?.about as Record<string, unknown> | undefined;
    // The property: the pair's own declined deal, read by V and by O; C's own question, read by C and by O.
    assert.deepEqual(about(v, 'pTwo')?.deal, { state: 'declined', mine: false });
    assert.deepEqual(about(o, 'pTwo')?.deal, { state: 'declined', mine: true });
    assert.deepEqual(about(c, 'pTwoC')?.deal, { state: 'proposed', mine: false });
    assert.deepEqual(about(o, 'pTwoC')?.deal, { state: 'proposed', mine: true });
    assert.deepEqual([about(c, 'pTwoC')?.title, about(c, 'pTwoC')?.status, about(c, 'pTwoC')?.mine], ['شاليه سأل عنه اثنان', 'live', false]);
    // The good: the same.
    assert.deepEqual(about(v, 'lTwo')?.deal, { state: 'declined', mine: false });
    assert.deepEqual(about(o, 'lTwo')?.deal, { state: 'declined', mine: true });
    assert.deepEqual(about(c, 'lTwoC')?.deal, { state: 'proposed', mine: false });
    assert.deepEqual(about(o, 'lTwoC')?.deal, { state: 'proposed', mine: true });
    // The open project: Q's quote waits on V's and Q's card of their chat; C's was turned down, on C's and V's card of theirs.
    for (const [m, n, quote, hire] of [[v, 'rOpen', 'pending', null], [q, 'rOpen', 'pending', null],
      [c, 'rOpenC', 'rejected', null], [v, 'rOpenC', 'rejected', null]] as const) {
      assert.deepEqual([about(m, n)?.quote, about(m, n)?.hire], [quote, hire], `${n}`);
    }
    // The project in progress: Q is hired, on both sides of their chat; C, un-hired, reads «cancelled» on both sides of theirs.
    // Each pair's figure: Q's 52,000 on both sides of their chat, C's own 31,000 on both sides of theirs.
    for (const [m, n, hire, agreed] of [[v, 'rProgress', 'hired', 52000], [q, 'rProgress', 'hired', 52000],
      [c, 'rProgressC', 'cancelled', 31000], [v, 'rProgressC', 'cancelled', 31000]] as const) {
      assert.deepEqual([about(m, n)?.status, about(m, n)?.hire, about(m, n)?.quote, about(m, n)?.agreedPrice],
        ['inProgress', hire, null, agreed], `${n}`);
    }
  });

  test('a sponsored ad: live, paused and expired carry its price; withdrawn has none, «removed» to the other party and «withdrawn» to its publisher', async (t) => {
    if (needDb(t)) return;
    const v = await listed('V'), s = await listed('S');
    const base = { kind: 'sponsoredAd', mine: false, ...SPONSORED };
    assert.deepEqual(v.get(T.sLive)?.about, { ...base, title: 'إعلان ممول متاح', status: 'live' });
    assert.deepEqual(v.get(T.sPaused)?.about, { ...base, title: 'إعلان موقوف', status: 'paused' });
    assert.deepEqual(v.get(T.sExpired)?.about, { ...base, title: 'إعلان انتهى', status: 'expired' });
    assert.deepEqual(v.get(T.sWithdrawn)?.about, { kind: 'sponsoredAd', title: 'إعلان محذوف', status: 'removed', mine: false });
    assert.deepEqual(s.get(T.sWithdrawn)?.about, { kind: 'sponsoredAd', title: 'إعلان محذوف', status: 'withdrawn', mine: true });
  });

  test('THE DISCLOSURE ARMS, over every card the fixture draws: a gone advert carries kind, title, status and whose it is at most; every other carries its price; no card carries a licence or a photograph', async (t) => {
    if (needDb(t)) return;
    let gone = 0, shown = 0, stripped = 0;
    for (const k of ['V', 'O', 'Q', 'S', 'C', 'U']) {
      for (const th of (await listed(k)).values()) {
        const a = th.about;
        if (a === null) continue;
        const keys = Object.keys(a).sort();
        if (a.takenDown === true) {
          // MOD-CANCEL: a project a moderator cancelled sends its title, whose it is, the status, the flag and at most `hire`: never a fact, never a price.
          stripped++;
          assert.deepEqual(keys.filter((x) => x !== 'hire'), ['kind', 'mine', 'status', 'takenDown', 'title'], `${k}: a stripped card carries ${keys.join(',')}`);
          assert.equal(a.status, 'cancelled');
          continue;
        }
        if (a.status === 'withdrawn' || a.status === 'removed') {
          gone++;
          assert.ok(JSON.stringify(keys) === JSON.stringify(['kind', 'mine', 'status', 'title']) || JSON.stringify(keys) === JSON.stringify(['kind', 'status']),
            `${k}: a gone card carries ${keys.join(',')}`);
        } else {
          shown++;
          assert.ok('price' in a || 'budgetMin' in a, `${k}: a ${String(a.status)} card has no price`);
        }
        assert.ok(!/licen|image|photo|cover|phone|email/i.test(JSON.stringify(keys)), `${k}: ${keys.join(',')}`);
        assert.ok(!JSON.stringify(a).includes('7200012345'), 'a licence number reached a card');
      }
    }
    assert.ok(gone >= 10 && shown >= 15 && stripped >= 8, `CONTROL: the sweep read ${gone} gone, ${shown} shown and ${stripped} stripped cards`);
  });

  test('a general chat has no `about`; every chat about a listing has no `person`', async (t) => {
    if (needDb(t)) return;
    const v = await listed('V');
    for (const n of ['gK', 'gU', 'gH']) assert.equal(v.get(T[n])?.about, null, n);
    for (const n of Object.keys(AD).filter((x) => x[0] !== 's')) assert.equal(v.get(T[n])?.person, null, n);
  });
});

describe('`person`: the other person on a people chat, as their own profile shows them', () => {
  const profileOf = (k: string, id: string) =>
    withActor(pool!, { role: 'user', accountId: who[k].id, sessionId: who[k].session }, (tx) => publicProfile(tx, 'thread', id));

  test('a contractor: their profile\'s kind, city, both marks and overall rating, and their first three trades in their order, field by field', async (t) => {
    if (needDb(t)) return;
    // K's FAL is current (0488, the owner: «yes»): the card says «مرخّص من فال», as their profile does; never the number.
    await owner!.query("UPDATE accounts SET fal_number = '1100012345', fal_verified_at = now(), fal_expires_on = (now() AT TIME ZONE 'Asia/Riyadh')::date + 365, fal_lapsed_at = NULL WHERE id = $1", [who.K.id]);
    const person = (await listed('V')).get(T.gK)?.person;
    assert.deepEqual(person, {
      kind: 'contractor', city: cityName, verified: true, nafathVerified: true, falVerified: true, rating: { avg: 4.3, count: 3 },
      trades: [{ tradeId: 1, ordinal: 1, isPrimary: true }, { tradeId: 3, ordinal: 2, isPrimary: false }, { tradeId: 5, ordinal: 3, isPrimary: false }],
    });
    // The same person through the room header's door, for the same caller.
    const profile = await profileOf('V', T.gK);
    assert.ok(profile);
    assert.deepEqual([person!.kind, person!.city, person!.verified, person!.nafathVerified, person!.falVerified, person!.rating],
      [profile.kind, profile.city, profile.verified, profile.nafathVerified, profile.falVerified, { avg: profile.ratings.overall.avg, count: profile.ratings.overall.count }]);
    // And the trades as their page (C2) lists them: the first three.
    const page = await withActor(pool!, { role: 'user', accountId: who.V.id, sessionId: who.V.session }, (tx) => contractorById(tx, who.K.id, 'id'));
    assert.deepEqual(person!.trades, page!.trades.slice(0, 3));
    // The FAL lapses (the sweep), Nafath stays: the card drops «مرخّص من فال» alone, and comes back with the FAL.
    await owner!.query('UPDATE accounts SET fal_lapsed_at = now() WHERE id = $1', [who.K.id]);
    const lapsed = (await listed('V')).get(T.gK)?.person;
    assert.deepEqual([lapsed?.nafathVerified, lapsed?.falVerified], [true, false], 'the badge did not follow the FAL');
    await owner!.query('UPDATE accounts SET fal_lapsed_at = NULL WHERE id = $1', [who.K.id]);
    assert.equal((await listed('V')).get(T.gK)?.person?.falVerified, true, 'CONTROL: renewed');
  });

  test('a customer, unrated and unmarked: kind, no city, no marks, rating null, no trades; and a contractor the directory does not show is a customer with none', async (t) => {
    if (needDb(t)) return;
    const v = await listed('V');
    const customer = { kind: 'customer', city: null, verified: false, nafathVerified: false, falVerified: false, rating: null, trades: [] };
    assert.deepEqual(v.get(T.gU)?.person, customer);
    assert.deepEqual(v.get(T.gH)?.person, customer, 'a hidden contractor\'s card');
    for (const n of ['gU', 'gH']) {
      const p = await profileOf('V', T[n]);
      assert.deepEqual([p?.kind, p?.ratings.overall.count], ['customer', 0], `CONTROL: the profile agrees (${n})`);
    }
    // H has a trade of its own: the card leaves it out because the directory does, not because there is none.
    assert.equal(Number((await owner!.query('SELECT count(*) FROM contractor_trades WHERE account_id = $1', [who.H.id])).rows[0].count), 1);
  });

  test('a person who has left, or is suspended, has no card person (the profile has none either); the controls are listed, and the gone one says so', async (t) => {
    if (needDb(t)) return;
    const v = await listed('V');
    for (const n of ['gD', 'gX']) {
      const th = v.get(T[n]);
      assert.ok(th, `CONTROL: ${n} is listed`);
      assert.equal(th.person, null, n);
      assert.equal(await profileOf('V', T[n]), null, `the profile names ${n}`);
    }
    assert.equal(v.get(T.gD)?.otherGone, true);
  });

  test('a sponsored ad\'s chat is a people chat: the publisher\'s profile beside the ad', async (t) => {
    if (needDb(t)) return;
    const th = (await listed('V')).get(T.sLive);
    assert.deepEqual(th?.person, { kind: 'customer', city: null, verified: false, nafathVerified: false, falVerified: false, rating: null, trades: [] });
    const p = await profileOf('V', T.sLive);
    assert.equal(p?.kind, 'customer');
  });

  test('THE KEYS ARE AN ALLOWLIST: seven on a person, three on a trade; the contractor\'s id, email and address are in none', async (t) => {
    if (needDb(t)) return;
    const person = (await listed('V')).get(T.gK)?.person as Record<string, unknown>;
    assert.deepEqual(Object.keys(person).sort(), ['city', 'falVerified', 'kind', 'nafathVerified', 'rating', 'trades', 'verified']);
    for (const tr of person.trades as Record<string, unknown>[]) assert.deepEqual(Object.keys(tr).sort(), ['isPrimary', 'ordinal', 'tradeId']);
    assert.deepEqual(Object.keys(person.rating as object).sort(), ['avg', 'count']);
    const text = JSON.stringify(person);
    for (const secret of [who.K.id, `${TAG}k@example.invalid`, slug('k'), TAG, '1100012345']) assert.ok(!text.includes(secret), `${secret} reached the card`);
  });
});

describe('MOD-CANCEL (0532, MC-S1): the card of a project a moderator cancelled is stripped to the exact shape, through the route', () => {
  const read = async (k: string, name: string) => {
    const t = (await listed(k)).get(T[name]);
    assert.ok(t, `${k} does not list ${name}`);
    return t.about as Record<string, unknown>;
  };
  const SHAPE = { kind: 'request', status: 'cancelled', takenDown: true };

  test('(1) the HIRED pair, by the review door and by the report door: both sides read {kind, title, status: cancelled, mine, takenDown: true, hire: cancelled} and nothing else (MC-32, MC-44, MC-23)', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await read('V', 'mdHiredReview'), { ...SHAPE, title: 'ترميم فيلا ألغاه مشرف بعد المراجعة', mine: true, hire: 'cancelled' });
    assert.deepEqual(await read('Q', 'mdHiredReview'), { ...SHAPE, title: 'ترميم فيلا ألغاه مشرف بعد المراجعة', mine: false, hire: 'cancelled' });
    assert.deepEqual(await read('V', 'mdHiredReport'), { ...SHAPE, title: 'تشطيب مكتب ألغاه مشرف بعد بلاغ', mine: true, hire: 'cancelled' });
    assert.deepEqual(await read('C', 'mdHiredReport'), { ...SHAPE, title: 'تشطيب مكتب ألغاه مشرف بعد بلاغ', mine: false, hire: 'cancelled' });
  });

  test('(2) a holder NEVER hired: both sides read the same five keys and NO `hire` key at all (not null: absent), and not a word of the project\'s facts', async (t) => {
    if (needDb(t)) return;
    const title = 'دهان عمارة ألغاه مشرف قبل أي تعاقد';
    for (const [k, mine] of [['V', true], ['U', false]] as const) {
      const a = await read(k, 'mdNeverHired');
      assert.deepEqual(a, { ...SHAPE, title, mine }, k);
      assert.ok(!('hire' in a), `${k}: a hire key on a holder never hired`);
    }
  });

  test('(2b, MC-46) a holder UN-HIRED earlier (an engagement cancelled two days before the project\'s cancel, at another stamp): `hire: cancelled` exactly as the card shows it on a visible project, on both sides', async (t) => {
    if (needDb(t)) return;
    const stamps = (await owner!.query(
      `SELECT e.cancelled_at = r.cancelled_at AS same FROM engagements e JOIN requests r ON r.id = e.request_id WHERE r.id = $1`, [MD.unhired])).rows[0];
    assert.equal(stamps.same, false, 'CONTROL: the engagement\'s stamp is NOT the project\'s, so a card that restricted `hire` to the cancel\'s own engagement would lose it');
    const title = 'تمديد كهرباء ألغاه مشرف بعد فسخ سابق';
    assert.deepEqual(await read('V', 'mdUnhired'), { ...SHAPE, title, mine: true, hire: 'cancelled' });
    assert.deepEqual(await read('Q', 'mdUnhired'), { ...SHAPE, title, mine: false, hire: 'cancelled' });
  });

  test('(3) the controls: the customer-cancelled VISIBLE card keeps its whole shape and has NO takenDown key; so has a withdrawn project and a hide-only takedown (a finished project a report hid): today\'s cards, unmoved', async (t) => {
    if (needDb(t)) return;
    const v = await read('V', 'rCancelled'), q = await read('Q', 'rCancelled');
    for (const a of [v, q]) {
      assert.ok(!('takenDown' in a), 'a customer-cancelled visible card carries no takenDown');
      assert.equal(a.status, 'cancelled'); assert.equal(a.hire, 'cancelled'); assert.equal(a.budgetMin, 50000);
      assert.deepEqual(a.trades, [4, 2]);
    }
    assert.ok(!('takenDown' in await read('V', 'rWithdrawn')) && !('takenDown' in await read('Q', 'rWithdrawn')));
    // The hide-only takedown: no mark, so today's gone card, title included (B-2 (a)), to the other party and to the owner whose takedown stands.
    assert.deepEqual(await read('Q', 'mdDoneTaken'), { kind: 'request', title: 'سباكة منزل أخفاها مشرف بعد بلاغ', status: 'removed', mine: false });
    assert.deepEqual(await read('V', 'mdDoneTaken'), { kind: 'request', title: 'سباكة منزل أخفاها مشرف بعد بلاغ', status: 'removed', mine: true });
    // And an ordinary open project, which no flag touches.
    assert.ok(!('takenDown' in await read('V', 'rOpen')));
  });

  test('THE STRIP FAILS CLOSED (review LOW-2): the card\'s SQL reads a marked project GONE like every deleted one, never as a listed status, so a lost strip falls back to {status: removed, title}, not to a card with every fact', async () => {
    const src = readFileSync(new URL('../../core/src/chat.ts', import.meta.url), 'utf8');
    const at = src.indexOf("const request = `(SELECT jsonb_build_object(");
    assert.ok(at > 0, 'the project\'s card SQL is where it was');
    const status = src.slice(at, src.indexOf("'taken_down'", at));
    assert.match(status, /'status', CASE WHEN rq\.deleted_at IS NOT NULL THEN \$\{goneSql\('rq', 'rq\.customer_id', 'askedService'\)\}/, 'the first arm of the status is the gone arm');
    assert.ok(!/cancelled_by_moderator_at/.test(status), 'no arm of the status reads the mark');
    assert.match(src.slice(at), /'taken_down', rq\.cancelled_by_moderator_at IS NOT NULL,/, 'the mark is read once, for the flag');
  });

  test('J3 carries the same stripped card as J1, for each side', async (t) => {
    if (needDb(t)) return;
    for (const [k, n] of [['V', 'mdHiredReview'], ['Q', 'mdHiredReview'], ['U', 'mdNeverHired'], ['Q', 'mdUnhired']] as const) {
      const res = await app!.inject({ method: 'GET', url: `/api/v1/chats/${T[n]}`, headers: who[k].headers });
      assert.equal(res.statusCode, 200, res.body);
      assert.deepEqual((res.json().thread as Record<string, unknown>).about, await read(k, n), `${k} ${n}`);
    }
  });
});

describe('J3 carries the same card as J1', () => {
  test('a property, a project, a contractor and a sponsored ad: closedAt, closedAs, about and person equal the list\'s row, for each side', async (t) => {
    if (needDb(t)) return;
    for (const [k, names] of [['V', ['pLive', 'pClosed', 'pReview', 'rOpen', 'gK', 'gX', 'sLive', 'lWithdrawn']], ['O', ['pReview', 'pWithdrawn']]] as const) {
      const all = await listed(k);
      for (const n of names) {
        const res = await app!.inject({ method: 'GET', url: `/api/v1/chats/${T[n]}`, headers: who[k].headers });
        assert.equal(res.statusCode, 200, res.body);
        const room = res.json().thread as Record<string, unknown>;
        const row = all.get(T[n]) as unknown as Record<string, unknown>;
        for (const f of ['closedAt', 'closedAs', 'about', 'person']) assert.deepEqual(room[f], row[f], `${k} ${n} ${f}`);
      }
    }
  });
});
