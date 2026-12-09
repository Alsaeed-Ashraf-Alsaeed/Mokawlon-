// منصة مقاولون — the demo seed (seeds/demo/seed.mjs; owner, 12 Nov 2026: «seed about 50 of everything» on the shared test server).
//
// The seed writes as the loader writes (owner + app.role etl), which lets through what the app's own doors would refuse. So this file
// holds what the declaration skips, against the rows the seed actually made: every (type, offer) pair is the catalogue's own, every
// licence a published ad needs is there, every spec survives the product's own filter unchanged, no text holds a phone-shaped digit
// run, no phone can sign in, nothing told anybody, the product's own views list what was made, a dry run writes nothing, and `down`
// leaves every table exactly as it found it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { up, down, plan, takeTwoPublishers, countsOf, TAG, readSeedCatalogue, MAX_GUESTS, GOODS, ONLY, ONLY_PROJECTS } from '../seeds/demo/seed.mjs';
import { filterSpecs } from '../../core/src/property-detail.ts';
import { filterRequestSpecs } from '../../core/src/request-detail.ts';
import { filterListingSpecs } from '../../core/src/listing-detail.ts';
import { myDealTasks } from '../../core/src/deal-tasks.ts';
import { threadDeal } from '../../core/src/deals.ts';
import { openThreadByAdvert } from '../../core/src/chat.ts';

const OWNER_URL = databaseUrl();
// The guest reads through the app role, on a connection of its own (the owner is not a member of it).
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
let db, app;
/** A stand-in for the curated photo set: the pools and subjects the plan asks for, a few of each. */
const IMAGES = [];
const add = (pool, subject, trade, n) => { for (let i = 0; i < n; i++) IMAGES.push({ id: `demo-test-${subject}-${i}`, pool, subject, trade }); };
for (const t of ['concrete', 'gypsum', 'paint', 'tile', 'marble', 'plumbing', 'electric', 'hvac', 'carpentry', 'aluminium', 'shade', 'steel', 'waterproof', 'landscape', 'pool']) add('work', t, t, 5);
add('exterior', 'villa-exterior', null, 12); add('exterior', 'apartment-building', null, 8);
for (const s of ['living', 'majlis', 'kitchen', 'bedroom', 'bathroom', 'dining-room', 'stairs-hall']) add('interior', s, null, 8);
for (const s of ['vacant-land', 'shop', 'office', 'warehouse']) add('land', s, null, 4);
add('site', 'under-construction', 'concrete', 12);
// goods: every category the plan lists for sale or rent (prepare.mjs maps the curated set to exactly these keys)
for (const type of new Set(GOODS.filter(([, offer]) => !offer.startsWith('wanted')).map(([type]) => type))) add('goods', type, null, 3);
const BASE = 'https://files.seed-test.invalid';

/** Every table's row count, by name: the baseline `down` must return to. */
async function census() {
  const { rows } = await db.query(`SELECT relname FROM pg_stat_user_tables WHERE schemaname = 'public' ORDER BY relname`);
  const out = {};
  for (const { relname } of rows) out[relname] = Number((await db.query(`SELECT count(*) AS n FROM "${relname}"`)).rows[0].n);
  return out;
}

/** As `who`, through the app role: what the product's own reads and doors give that account. */
async function asGuest(who, run) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who]);
    const out = await run(app); await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK').catch(() => {}); throw e; }
}
async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role', 'etl', true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
}
/** A real account, as somebody who signs up would have one: not the seed's, so the seed may hand it deals but never remove it. */
const GUEST_TAG = `seed-guest-${process.pid}`;
const makeGuest = async (k = 0) => (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [`${GUEST_TAG}-${k}`, `ضيف ${k}`])).rows[0].id;
const dropGuests = async () => {
  await inEtl(`DELETE FROM rate_limits r USING accounts a WHERE a.legacy_phone LIKE $1 AND r.key LIKE '%' || a.id::text || '%'`, [`${GUEST_TAG}-%`]);
  await inEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${GUEST_TAG}-%`]);
};

/**
 * The goods this run of the seed wrote, each with what the database's own rule of its mode says of it (0574, goods B12a:
 * `listing_mode_problem`, NULL when it fits; the seed writes in ETL mode, past the trigger that asks it of a person's write, so this
 * is what holds the seed to the four modes). `who`: the seeded accounts' goods (`seeded`) or the guests' own, tagged (`guests`).
 */
async function goodsModes(who) {
  const where = who === 'seeded' ? 'l.owner_id IN (SELECT id FROM accounts WHERE legacy_serial = $1)' : 'l.legacy_date_text = $1';
  return (await db.query(`SELECT l.title, l.offer_type, l.specs ->> 'withOperator' AS operator,
      listing_mode_problem(l.category_key, l.offer_type, l.unit_key, l.unit_raw, l.quantity, l.min_order, l.price, l.price_unit) AS problem
    FROM listings l WHERE ${where} ORDER BY l.id`, [TAG])).rows;
}
const misfits = (goods) => goods.filter((g) => g.problem !== null).map((g) => `${g.title} (${g.offer_type}): ${g.problem}`);

/** Every confirmed deal's pair chat is `agreed` (0447: closed, and still writable, with its «قيّم»), never `readOnly`. Returns how many. */
async function agreedPairs() {
  const { rows } = await db.query(`
    SELECT 'property' AS kind, d.id, c.closed_as FROM property_deals d
      JOIN conversations c ON c.advert_kind = 'property' AND c.advert_id = d.property_id
       AND c.party_low = least(d.owner_id, d.taker_id) AND c.party_high = greatest(d.owner_id, d.taker_id)
     WHERE d.state = 'confirmed'
    UNION ALL
    SELECT 'listing', d.id, c.closed_as FROM listing_deals d
      JOIN conversations c ON c.advert_kind = 'listing' AND c.advert_id = d.listing_id
       AND c.party_low = least(d.owner_id, d.taker_id) AND c.party_high = greatest(d.owner_id, d.taker_id)
     WHERE d.state = 'confirmed'`);
  assert.deepEqual(rows.filter((r) => r.closed_as !== 'agreed'), [], 'a confirmed deal\'s pair chat is not `agreed`');
  return rows.length;
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); await db.connect();
  app = new pg.Client({ connectionString: APP_URL }); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await down(db);
});
after(async () => { try { await down(db); await dropGuests(); } finally { await db?.end(); await app?.end(); } });

describe('the demo seed', () => {
  test('a dry run writes nothing; a run makes about fifty of each, as the product\'s own views count them, and tells nobody', async () => {
    const baseline = await census();
    const dry = await up(db, { images: IMAGES, base: BASE, dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.deepEqual(await census(), baseline, 'the dry run left a row behind');
    const notices = Number((await db.query('SELECT count(*) AS n FROM notifications')).rows[0].n);
    const made = await up(db, { images: IMAGES, base: BASE });
    assert.equal(Number((await db.query('SELECT count(*) AS n FROM notifications')).rows[0].n), notices, 'the seed told somebody');
    assert.deepEqual(made, await countsOf(db));
    assert.ok(await agreedPairs() >= 4, 'CONTROL: the taken ads have their pair chats');
    // Fifty contractors listed, about fifty of each other kind; the exact counts follow the plan, these are its floor.
    assert.equal(made.contractorsListed, 50);
    for (const [k, floor] of Object.entries({ accounts: 110, portfolio: 100, propertiesLive: 40, propertiesTaken: 4, propertyRatings: 4,
      projectsOpen: 50, projectsInProgress: 6, projectsCompleted: 24, quotes: 150, projectRatings: 48, listings: 45 })) {
      assert.ok(made[k] >= floor, `${k}: ${made[k]} < ${floor}`);
    }
    // The counters are the triggers' (never written by the seed): every rated account's counter equals its rows.
    const { rows: drift } = await db.query(`SELECT a.id FROM accounts a JOIN account_ratings r ON r.account_id = a.id
       WHERE a.legacy_serial = $1 AND (r.project_count <> (SELECT count(*) FROM reviews v WHERE v.subject_id = a.id AND v.deleted_at IS NULL)
          OR r.property_count <> (SELECT count(*) FROM property_reviews v WHERE v.subject_id = a.id AND v.deleted_at IS NULL))`, [TAG]);
    assert.deepEqual(drift, []);
  });

  test('what the declaration lets through is held by the seed: pairs, licences, specs through the product\'s filter, phones, digits', async () => {
    const cat = await readSeedCatalogue(db);
    const mine = 'SELECT id FROM accounts WHERE legacy_serial = $1';
    const props = (await db.query(`SELECT * FROM properties WHERE owner_id IN (${mine})`, [TAG])).rows;
    assert.ok(props.length >= 45);
    for (const p of props) {
      assert.ok(cat.propertyOffers.has(`${p.property_type}:${p.offer_type}`), `${p.property_type}:${p.offer_type} is no catalogue pair`);
      assert.equal(p.offer_group, cat.propertyOfferGroup.get(p.offer_type));
      assert.deepEqual(filterSpecs(cat.spec.property, p.property_type, p.offer_group, p.specs), p.specs, `${p.title}: a spec the product drops`);
      const photos = Number((await db.query('SELECT count(*) AS n FROM property_images WHERE property_id = $1', [p.id])).rows[0].n);
      if (p.offer_group === 'wanted') assert.equal(photos, 0);
      else {
        assert.ok(photos >= 3, `${p.title}: ${photos} photos`);
        assert.equal((await db.query('SELECT property_licence_complete($1, $2, $3, $4) AS v',
          [p.ad_license_number, p.ad_license_expiry, p.advertiser_role, p.fal_license_number])).rows[0].v, true, `${p.title}: licence`);
        // The mock's families (backend/api/src/rega-provider.ts: XX 10…99 is valid), never a number a real licence may carry.
        assert.match(p.ad_license_number, /^70000000[1-9][0-9]$/, `${p.title}: the ad licence is not the mock's`);
      }
      if (p.fal_license_number !== '') assert.match(p.fal_license_number, /^80000000[1-9][0-9]$/, `${p.title}: the FAL licence is not the mock's`);
    }
    assert.ok(props.some((p) => p.fal_license_number !== ''), 'CONTROL: a broker\'s ad, so the FAL family was read');
    for (const q of (await db.query(`SELECT * FROM requests WHERE customer_id IN (${mine})`, [TAG])).rows) {
      assert.deepEqual(filterRequestSpecs(cat.spec.project, cat.scopes, q.project_type_key, q.contract_scope, q.specs), q.specs, `${q.project_type_key}: a spec the product drops`);
    }
    const subjectOf = new Map(IMAGES.map((i) => [`${BASE}/public/images/t2_${i.id}.webp`, i]));
    for (const l of (await db.query(`SELECT * FROM listings WHERE owner_id IN (${mine})`, [TAG])).rows) {
      for (const { url } of (await db.query('SELECT url FROM listing_images WHERE listing_id = $1', [l.id])).rows) {
        assert.equal(subjectOf.get(url)?.subject, l.category_key, `${l.title}: a photo of another thing`);
      }
      assert.ok(cat.listingOffers.has(`${l.category_key}:${l.offer_type}`), `${l.category_key}:${l.offer_type} is no catalogue pair`);
      assert.deepEqual(filterListingSpecs(cat.spec.listing, cat.families, l.category_key, l.offer_group, l.specs), l.specs, `${l.title}: a spec the product drops`);
    }
    // Every good is in one of the app's four modes, by the database's own rule (0574), and all four were written, so the check reads
    // each of the rule's branches. No entry of the goods' list names a pair the app no longer offers (a retired one is skipped, so it
    // would be lost without a word), and every hire titled «مع مشغل» answers «التأجير مع مشغّل» so (the random specs may answer it
    // for any hire, so the title is what is held).
    for (const [t, o] of GOODS) assert.ok(cat.listingOffers.has(`${t}:${o}`), `${t}:${o}: the goods' list names a pair the app no longer offers`);
    const goods = await goodsModes('seeded');
    assert.deepEqual(misfits(goods), []);
    assert.deepEqual([...new Set(goods.map((g) => g.offer_type))].sort(), ['rent', 'sale', 'wantedBuy', 'wantedRent'], 'CONTROL: the four modes');
    const withOperator = goods.filter((g) => g.title.includes('مع مشغل'));
    assert.ok(withOperator.length >= 2, 'CONTROL: the hires with their operator were written');
    assert.deepEqual(withOperator.filter((g) => g.operator !== 'مع مشغل').map((g) => g.title), [], 'a hire «مع مشغل» that does not answer so');
    // No seeded phone is a Saudi mobile, so none can be signed into, and no code can be sent to anybody through one.
    const phones = (await db.query(`SELECT phone FROM accounts WHERE legacy_serial = $1`, [TAG])).rows.map((r) => r.phone);
    assert.ok(phones.length > 100 && phones.every((p) => /^\+9669[0-9]{8}$/.test(p)), 'a seeded phone that is not +9669…');
    // No text the seed wrote carries a phone-shaped run (nine digits from a 5, Latin or Arabic-Indic, with or without 966).
    const texts = (await db.query(`
      SELECT name || ' ' || about_me AS t FROM accounts WHERE legacy_serial = $1
      UNION ALL SELECT title || ' ' || description || ' ' || specs::text FROM properties WHERE owner_id IN (${mine})
      UNION ALL SELECT details || ' ' || specs::text FROM requests WHERE customer_id IN (${mine})
      UNION ALL SELECT title || ' ' || description FROM listings WHERE owner_id IN (${mine})
      UNION ALL SELECT message FROM applications WHERE contractor_id IN (${mine})
      UNION ALL SELECT body || ' ' || coalesce(reply, '') FROM reviews WHERE rater_id IN (${mine})`, [TAG])).rows.map((r) => r.t);
    const latin = (s) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    assert.deepEqual(texts.filter((t) => /(^|[^0-9])(966)?5[0-9]{8}([^0-9]|$)/.test(latin(t))), []);
  });

  test('a second run replaces the first, and `down` leaves every table exactly as it found it', async () => {
    await down(db);
    const baseline = await census();
    await up(db, { images: IMAGES, base: BASE });
    const once = await countsOf(db);
    await up(db, { images: IMAGES, base: BASE });
    assert.deepEqual(await countsOf(db), once, 'a second up added to the first');
    await down(db);
    assert.deepEqual(await census(), baseline);
    assert.equal(Number((await db.query('SELECT count(*) AS n FROM accounts WHERE legacy_serial = $1', [TAG])).rows[0].n), 0);
  });

  test('a guest — an account somebody signs into — gets a deal to answer and a deal to rate on its banner, the doors take both, and `down` leaves the guest as it was', async () => {
    await down(db);
    const [g1, g2] = [await makeGuest(1), await makeGuest(2)];
    try {
      const row = async (id) => (await db.query('SELECT * FROM accounts WHERE id = $1', [id])).rows[0];
      const before = [await row(g1), await row(g2)];
      const baseline = await census();
      const made = await up(db, { images: IMAGES, base: BASE, guests: [g1, g2] });
      assert.equal(made.dealsToAnswer, 2); assert.equal(made.dealsToRate, 2);
      // Every deal the seed made, the taken ads' and the guests', is shown in the chat its pair has about THAT ad (0436), the
      // thread dealThreadSql ranks first, and not in a general one that the ad's own «مراسلة» would then take the strip from.
      // Its label is the ad's title, as «مراسلة المعلن» writes it, so the card's «بخصوص العقار: …» names the ad.
      const { rows: dealt } = await db.query(`SELECT d.property_title AS title,
           (SELECT c.project_summary FROM conversations c
             WHERE c.party_low = least(d.owner_id, d.taker_id) AND c.party_high = greatest(d.owner_id, d.taker_id)
               AND c.advert_kind = 'property' AND c.advert_id = d.property_id) AS label
         FROM property_deals d JOIN accounts o ON o.id = d.owner_id WHERE o.legacy_serial = $1`, [TAG]);
      assert.ok(dealt.length >= 4 + 4, `${dealt.length} seeded deals`);
      assert.deepEqual(dealt.filter((d) => d.label === null).map((d) => d.title), [], 'a seeded deal whose chat is filed under no ad');
      assert.deepEqual(dealt.filter((d) => d.label !== d.title).map((d) => [d.title, d.label]), [], 'a seeded chat not labelled with its ad');
      for (const g of [g1, g2]) {
        // the banner's own read, as the guest
        const tasks = await asGuest(g, (tx) => myDealTasks(tx));
        assert.equal(tasks.toAnswer.length, 1, 'one proposal to answer'); assert.equal(tasks.toRate.length, 1, 'one deal to rate');
        // each task opens a thread the guest is in, with the chat in it, from a SEEDED publisher
        const threads = await asGuest(g, async (tx) => (await tx.query(
          'SELECT id, last_message_text, party_low, party_high FROM chat_threads_open WHERE $1 IN (party_low, party_high)', [g])).rows);
        assert.deepEqual(threads.map((t) => t.id).sort(), [tasks.toAnswer[0].threadId, tasks.toRate[0].threadId].sort());
        for (const t of threads) {
          assert.notEqual(t.last_message_text, '');
          // a conversation, not a notice board: both of them speak in it
          assert.equal(Number((await db.query('SELECT count(DISTINCT sender_id) AS n FROM messages WHERE conversation_id = $1', [t.id])).rows[0].n), 2);
          const other = t.party_low === g ? t.party_high : t.party_low;
          assert.equal((await db.query('SELECT legacy_serial FROM accounts WHERE id = $1', [other])).rows[0].legacy_serial, TAG);
        }
        // each deal is one the product's doors could have made: the guest contacted THAT ad (the proposal door's own precondition),
        // the ad still waiting is live and the confirmed one is closed, as the answer door leaves it
        for (const [t, status, live] of [[tasks.toAnswer[0], 'available', true], [tasks.toRate[0], 'closed', false]]) {
          const { rows: [d] } = await db.query(`SELECT p.deal_status, EXISTS (SELECT 1 FROM properties_live l WHERE l.id = p.id) AS live,
              EXISTS (SELECT 1 FROM advert_contacts c WHERE c.kind = 'property' AND c.advert_id = p.id AND c.owner_id = d.owner_id AND c.other_id = d.taker_id) AS contacted
              FROM property_deals d JOIN properties p ON p.id = d.property_id WHERE d.id = $1`, [t.dealId]);
          assert.deepEqual(d, { deal_status: status, live, contacted: true });
        }
        // and the thread's own deal strip, which the banner opens onto, shows each with its question
        const strip = async (t) => (await asGuest(g, (tx) => threadDeal(tx, t.threadId))).deal;
        assert.deepEqual((({ id, state, mine, canRate }) => ({ id, state, mine, canRate }))(await strip(tasks.toAnswer[0])),
          { id: tasks.toAnswer[0].dealId, state: 'proposed', mine: 'taker', canRate: false });
        assert.deepEqual((({ id, state, mine, canRate }) => ({ id, state, mine, canRate }))(await strip(tasks.toRate[0])),
          { id: tasks.toRate[0].dealId, state: 'confirmed', mine: 'taker', canRate: true });
        // «مراسلة المعلن» on the ad still waiting, through the door the app calls, finds the seeded chat and opens no second, empty
        // one: the chat is the ad's own (0436), so its deal strip stays where the guest's conversation is.
        const { rows: [{ property_id: waiting }] } = await db.query('SELECT property_id FROM property_deals WHERE id = $1', [tasks.toAnswer[0].dealId]);
        const again = await asGuest(g, (tx) => openThreadByAdvert(tx, { kind: 'property', id: waiting }));
        assert.deepEqual([again.outcome, again.id, again.created], ['opened', tasks.toAnswer[0].threadId, false]);
        // the product's own doors take them: yes to the proposal, then both rated
        const answered = await asGuest(g, async (tx) => (await tx.query('SELECT * FROM property_deal_answer($1, true)', [tasks.toAnswer[0].dealId])).rows[0]);
        assert.equal(answered.outcome, 'confirmed');
        for (const deal of [tasks.toRate[0].dealId, tasks.toAnswer[0].dealId]) {
          const rated = await asGuest(g, async (tx) => (await tx.query('SELECT * FROM property_review_write($1, 5, $2)', [deal, 'تعامل ممتاز'])).rows[0]);
          assert.equal(rated.outcome, 'written');
        }
        assert.deepEqual(await asGuest(g, (tx) => myDealTasks(tx)), { toAnswer: [], toRate: [] });
      }
      // What the guests did hangs off the seed's rows and leaves with them; the guests themselves are untouched. (A meter the
      // guest's own rating took is the guest's, not the seed's: it is cleared by the test that made the guest, not by `down`.)
      await down(db);
      await inEtl(`DELETE FROM rate_limits WHERE key LIKE '%' || $1 || '%' OR key LIKE '%' || $2 || '%'`, [g1, g2]);
      assert.deepEqual(await census(), baseline);
      assert.deepEqual([await row(g1), await row(g2)], before);
    } finally { await dropGuests(); }
  });

  test('the FULL pack (--full): each guest owns four published ads, one waiting and one refused, a customer guest projects in every state with quotes from seeded contractors (a contractor guest none), is told by the doors themselves, is pushed nothing, and `down` leaves every table and the guest as it was', async () => {
    await down(db);
    const [pro, cust] = [await makeGuest(3), await makeGuest(4)];
    try {
      // a contractor guest, as a sign-up makes one: a profile, two trades, an area
      const { rows: [city] } = await db.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'");
      await inEtl('UPDATE accounts SET signed_up_as = $2, city_id = $3, region_id = $4 WHERE id = $1', [pro, 'contractor', city.id, city.region_id]);
      await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [pro]);
      for (const [i, t] of (await db.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows.entries()) {
        await inEtl('INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1, $2, $3, $4)', [pro, t.id, i + 1, i === 0]);
      }
      await inEtl('INSERT INTO contractor_service_areas (account_id, city_id, is_primary) VALUES ($1, $2, true)', [pro, city.id]);
      const row = async (id) => (await db.query('SELECT * FROM accounts WHERE id = $1', [id])).rows[0];
      const before = [await row(pro), await row(cust)];
      const baseline = await census();
      const outboxBefore = Number((await db.query('SELECT count(*) AS n FROM outbox')).rows[0].n);
      const made = await up(db, { images: IMAGES, base: BASE, guests: [pro, cust], full: true });
      // the guests' own goods (a sale and a hire each) are in the four modes too (0574)
      const guestGoods = await goodsModes('guests');
      assert.deepEqual(misfits(guestGoods), []);
      assert.deepEqual([...new Set(guestGoods.map((g) => g.offer_type))].sort(), ['rent', 'sale'], 'CONTROL: the guests\' sale and hire');
      assert.equal(Number((await db.query('SELECT count(*) AS n FROM outbox')).rows[0].n), outboxBefore, 'the pack queued a push');
      for (const g of [pro, cust]) {
        const n = async (sql) => Number((await db.query(sql, [g])).rows[0].n);
        // what the guest owns, as the product's own views list it
        assert.equal(await n('SELECT count(*) AS n FROM properties_live WHERE owner_id = $1'), 4, 'four published properties');
        assert.equal(await n("SELECT count(*) AS n FROM properties WHERE owner_id = $1 AND status = 'pending'"), 1);
        assert.equal(await n("SELECT count(*) AS n FROM properties WHERE owner_id = $1 AND status = 'rejected' AND review_note <> ''"), 1);
        assert.equal(await n("SELECT count(*) AS n FROM listings WHERE owner_id = $1 AND status = 'approved'"), 1);
        const states = (await db.query('SELECT status::text AS s, applications_count AS q FROM requests WHERE customer_id = $1 ORDER BY 1', [g])).rows;
        if (g === cust) {
          assert.deepEqual(states.map((x) => x.s), ['completed', 'inProgress', 'open', 'pending', 'rejected']);
          assert.equal(states.find((x) => x.s === 'open').q, 3, 'three quotes to choose from');
        } else assert.deepEqual(states, [], 'a contractor\'s account holds no project request (0457)');
        // told by the doors: every notice in the inbox is the door's own, from a seeded person or about seeded content
        const types = (await db.query('SELECT type::text AS t, count(*)::int AS n FROM notifications WHERE account_id = $1 GROUP BY 1', [g])).rows;
        const has = Object.fromEntries(types.map((x) => [x.t, x.n]));
        if (g === cust) assert.equal(has.serviceRequested >= 5, true, 'quotes on the projects');
        assert.equal(has.newRating >= 1, true);
        assert.equal(has.propertyUpdate, 2, 'two of the ads saved'); assert.equal(has.goodInterest, 1); assert.equal(has.dealProposed, 1, 'a goods deal to answer');
        // people wrote about the guest's ads, in each ad's own chat
        assert.equal(await n(`SELECT count(DISTINCT c.id) AS n FROM conversations c JOIN properties p ON p.id = c.advert_id
            WHERE c.advert_kind = 'property' AND p.owner_id = $1 AND c.last_message_text <> ''`), 3);
        // what the guest saved
        assert.equal(await n('SELECT count(*) AS n FROM saved_all WHERE account_id = $1'), 5);
      }
      // the contractor guest's side: invited, a quote pending, one accepted and under way, one refused, one done and rated
      const mine = (await db.query('SELECT status::text AS s FROM applications WHERE contractor_id = $1 ORDER BY 1', [pro])).rows.map((x) => x.s);
      assert.deepEqual(mine, ['approved', 'approved', 'pending', 'rejected']);
      assert.equal(Number((await db.query('SELECT count(*) AS n FROM request_invitations WHERE contractor_id = $1', [pro])).rows[0].n), 1);
      assert.equal(Number((await db.query('SELECT count(*) AS n FROM reviews WHERE subject_id = $1', [pro])).rows[0].n), 1,
        'rated as a contractor (a contractor guest owns no project to be rated on as a customer, 0457)');
      assert.deepEqual(Object.keys(made.guestNotices).sort(), [pro, cust].sort());
      // and all of it leaves with `down`; the guests are as they were (their own meters are theirs, cleared by this test)
      await down(db);
      await inEtl(`DELETE FROM rate_limits WHERE key LIKE '%' || $1 || '%' OR key LIKE '%' || $2 || '%'`, [pro, cust]);
      const after = await census();
      // the contractor guest's profile rows were made by this test, after nothing: they go with the guest, as the baseline has them
      assert.deepEqual(after, baseline);
      assert.deepEqual([await row(pro), await row(cust)], before);
    } finally { await dropGuests(); }
  });

  test('the GUESTS-ONLY mode (--only): no seeded account; each guest owns twenty ads and twelve goods, a customer guest ten projects and a contractor guest none; every other party to anything is another guest; nobody is pushed, no meter moves, and `down` leaves every table and the guests as they were', async () => {
    await down(db);
    const [cust, proA, proB] = [await makeGuest(5), await makeGuest(6), await makeGuest(7)];
    const ids = [cust, proA, proB];
    try {
      const { rows: [city] } = await db.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'");
      for (const pro of [proA, proB]) {
        await inEtl('UPDATE accounts SET signed_up_as = $2, city_id = $3, region_id = $4 WHERE id = $1', [pro, 'contractor', city.id, city.region_id]);
        await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [pro]);
        for (const [i, t] of (await db.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows.entries()) {
          await inEtl('INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1, $2, $3, $4)', [pro, t.id, i + 1, i === 0]);
        }
        await inEtl('INSERT INTO contractor_service_areas (account_id, city_id, is_primary) VALUES ($1, $2, true)', [pro, city.id]);
      }
      const row = async (id) => (await db.query('SELECT * FROM accounts WHERE id = $1', [id])).rows[0];
      const before = []; for (const id of ids) before.push(await row(id));
      const baseline = await census();
      const meters = (await db.query('SELECT * FROM rate_limits ORDER BY scope, key')).rows;
      // refused, and nothing written: one guest is not a pair, and the two packs do not mix
      await assert.rejects(up(db, { images: IMAGES, base: BASE, guests: [cust], only: true }), /at least two guests/);
      await assert.rejects(up(db, { images: IMAGES, base: BASE, guests: ids, only: true, full: true }), /two different packs/);
      assert.deepEqual(await census(), baseline, 'a refused run wrote something');
      const parties = async () => (await db.query(`SELECT 'quote' AS what, id::text AS key, contractor_id AS who FROM applications
           UNION ALL SELECT 'chat', id::text, party_low FROM conversations UNION ALL SELECT 'chat', id::text || 'h', party_high FROM conversations
           UNION ALL SELECT 'message', id::text, sender_id FROM messages UNION ALL SELECT 'deal', id::text, taker_id FROM property_deals
           UNION ALL SELECT 'rating', id::text, rater_id FROM reviews UNION ALL SELECT 'rating', id::text || 's', subject_id FROM reviews
           UNION ALL SELECT 'rating', id::text, rater_id FROM property_reviews UNION ALL SELECT 'notice', id::text, account_id FROM notifications
           UNION ALL SELECT 'notice', id::text || 'a', actor_id FROM notifications WHERE actor_id IS NOT NULL
           UNION ALL SELECT 'save', account_id::text || kind::text || target_id::text, account_id FROM saved_all
           UNION ALL SELECT 'invite', request_id::text || contractor_id::text, contractor_id FROM request_invitations`)).rows;
      const partiesBefore = new Set((await parties()).map((x) => x.key));
      const made = await up(db, { images: IMAGES, base: BASE, guests: ids, only: true });
      // every guest's twelve goods are in the four modes (0574)
      const guestGoods = await goodsModes('guests');
      assert.equal(guestGoods.length, ids.length * ONLY.goods, 'CONTROL: every guest\'s goods were asked');
      assert.deepEqual(misfits(guestGoods), []);
      assert.ok(await agreedPairs() >= 1, 'CONTROL: the guests\' confirmed deals have their pair chats');
      if (process.env.SEED_SHOW) console.log(JSON.stringify(made));
      assert.equal(made.accountsSeeded, 0, 'a seeded account');
      assert.equal(Number((await db.query('SELECT count(*) AS n FROM accounts WHERE legacy_serial = $1', [TAG])).rows[0].n), 0);
      assert.equal(Number((await db.query('SELECT count(*) AS n FROM outbox')).rows[0].n), baseline.outbox, 'the pack queued a push');
      assert.deepEqual((await db.query('SELECT * FROM rate_limits ORDER BY scope, key')).rows, meters, 'the pack spent a guest\'s meter');
      for (const g of ids) {
        const n = async (sql) => Number((await db.query(sql, [g])).rows[0].n);
        const by = async (sql) => Object.fromEntries((await db.query(sql, [g])).rows.map((x) => [x.s, Number(x.n)]));
        assert.deepEqual(await by('SELECT status::text AS s, count(*) AS n FROM properties WHERE owner_id = $1 GROUP BY 1'),
          { approved: ONLY.properties - 2, pending: 1, rejected: 1 });
        assert.deepEqual(await by('SELECT status::text AS s, count(*) AS n FROM listings WHERE owner_id = $1 GROUP BY 1'),
          { approved: ONLY.goods - 2, pending: 1, rejected: 1 });
        if (g === cust) {
          assert.equal(await n('SELECT count(*) AS n FROM requests WHERE customer_id = $1'), ONLY_PROJECTS.length);
          assert.equal(await n("SELECT count(*) AS n FROM requests WHERE customer_id = $1 AND status = 'completed'"), 2, 'two finished');
          assert.ok(await n('SELECT count(*) AS n FROM request_board WHERE customer_id = $1') >= 3, 'open projects on the board');
        } else {
          assert.equal(await n('SELECT count(*) AS n FROM requests WHERE customer_id = $1'), 0, 'a contractor\'s account holds no project request (0457)');
        }
        assert.ok(await n('SELECT count(*) AS n FROM properties_live WHERE owner_id = $1') >= 10, 'ads on the board');
        // the deals: one to answer and one to rate, in each guest's own banner
        assert.equal(await n("SELECT count(*) AS n FROM property_deals WHERE taker_id = $1 AND state = 'proposed'"), 1, 'a deal to answer');
        assert.ok(await n(`SELECT count(*) AS n FROM property_deals d WHERE d.taker_id = $1 AND d.state = 'confirmed'
            AND NOT EXISTS (SELECT 1 FROM property_reviews v WHERE v.deal_id = d.id)`) >= 1, 'a deal to rate');
        assert.ok(await n('SELECT count(*) AS n FROM saved_all WHERE account_id = $1') >= 4, 'what the guest saved');
        assert.ok(await n('SELECT count(*) AS n FROM notifications WHERE account_id = $1') >= 3, 'told by the doors');
      }
      // every other party to anything the pack made is a guest (the rows this run added: other files leave theirs in a shared database)
      const strays = (await parties()).filter((x) => !partiesBefore.has(x.key) && !ids.includes(x.who));
      assert.deepEqual(strays, []);
      // a contractor guest: invited, hired, and quotes waiting
      for (const pro of [proA, proB]) {
        assert.equal(Number((await db.query('SELECT count(*) AS n FROM request_invitations WHERE contractor_id = $1', [pro])).rows[0].n), 1);
        assert.ok(Number((await db.query("SELECT count(*) AS n FROM applications WHERE contractor_id = $1 AND status = 'approved'", [pro])).rows[0].n) >= 2);
      }
      await down(db);
      assert.deepEqual(await census(), baseline);
      const after = []; for (const id of ids) after.push(await row(id));
      assert.deepEqual(after, before);
    } finally { await dropGuests(); }
  });

  test('a pack under its own tag (--tag) leaves the default pack as it is: its run removes only its own rows first, its `down` only its own; a tag outside demo-seed: is refused and nothing is written', async () => {
    await down(db);
    const OTHER = `demo-seed:t${process.pid}`;
    await down(db, { tag: OTHER });
    const [c1, p1, c2, p2] = [await makeGuest(20), await makeGuest(21), await makeGuest(22), await makeGuest(23)];
    try {
      const { rows: [city] } = await db.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'");
      for (const pro of [p1, p2]) {
        await inEtl('UPDATE accounts SET signed_up_as = $2, city_id = $3, region_id = $4 WHERE id = $1', [pro, 'contractor', city.id, city.region_id]);
        await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [pro]);
        for (const [i, t] of (await db.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows.entries()) {
          await inEtl('INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1, $2, $3, $4)', [pro, t.id, i + 1, i === 0]);
        }
        await inEtl('INSERT INTO contractor_service_areas (account_id, city_id, is_primary) VALUES ($1, $2, true)', [pro, city.id]);
      }
      const baseline = await census();
      // refused, and nothing written or removed: a tag outside the seed's family, an empty name, upper case, a quote, a semicolon, none
      for (const bad of ['v1', 'demo-seed:', 'other:x', 'demo-seed:V1', "demo-seed:x'", 'demo-seed:x;y', 'demo-seed:-x', '', null]) {
        await assert.rejects(up(db, { images: IMAGES, base: BASE, guests: [c1, p1], only: true, tag: bad }), /refusing: tag/, `up ${bad}`);
        await assert.rejects(down(db, { tag: bad }), /refusing: tag/, `down ${bad}`);
      }
      assert.deepEqual(await census(), baseline, 'a refused tag wrote or removed something');
      const tagged = async (tag) => Object.fromEntries((await db.query(`SELECT t, count(*) AS n FROM (
          SELECT 'requests' AS t FROM requests WHERE legacy_date_text = $1 UNION ALL SELECT 'properties' FROM properties WHERE legacy_date_text = $1
          UNION ALL SELECT 'listings' FROM listings WHERE legacy_date_text = $1
          UNION ALL SELECT 'notifications' FROM notifications WHERE legacy_date_text = $1) x GROUP BY t ORDER BY t`, [tag])).rows.map((r) => [r.t, Number(r.n)]));
      const whole = (t) => t.requests > 0 && t.properties > 0 && t.listings > 0 && t.notifications > 0;
      await up(db, { images: IMAGES, base: BASE, guests: [c1, p1], only: true });
      const mine = await tagged(TAG);
      assert.ok(whole(mine), `CONTROL: the default pack is there: ${JSON.stringify(mine)}`);
      const other = await up(db, { images: IMAGES, base: BASE, guests: [c2, p2], only: true, tag: OTHER });
      const theirs = await tagged(OTHER);
      assert.ok(whole(theirs), `the other pack is there, under its own tag: ${JSON.stringify(theirs)}`);
      assert.equal(other[c2].projects, theirs.requests, 'the run counts its own tag\'s rows');
      assert.deepEqual(await tagged(TAG), mine, 'the other pack\'s run removed or retagged the default pack');
      // its second run replaces only itself
      await up(db, { images: IMAGES, base: BASE, guests: [c2, p2], only: true, tag: OTHER });
      assert.deepEqual(await tagged(OTHER), theirs, 'the other pack\'s second run is not one pack');
      assert.deepEqual(await tagged(TAG), mine, 'the other pack\'s second run touched the default pack');
      await down(db, { tag: OTHER });
      assert.deepEqual(await tagged(OTHER), {}, 'the other pack\'s down left some of it');
      assert.deepEqual(await tagged(TAG), mine, 'the other pack\'s down removed the default pack');
      await down(db);
      assert.deepEqual(await tagged(TAG), {});
      assert.deepEqual(await census(), baseline);
    } finally { await down(db, { tag: OTHER }); await dropGuests(); }
  });

  test('the plan hands each of the most guests it takes two different publishers\' ads, and no ad to two guests or to a seeded deal', async () => {
    const cat = await readSeedCatalogue(db);
    const guests = Array.from({ length: MAX_GUESTS }, (_, k) => ({ id: `0199ffff-0000-7000-8000-${String(k).padStart(12, '0')}` }));
    const { tables: T } = plan({ cat, images: IMAGES, base: BASE, now: Date.now(), guests });
    const isGuest = (id) => guests.some((g) => g.id === id);
    const handed = T.property_deals.filter((d) => isGuest(d.taker_id));
    assert.equal(handed.length, 2 * MAX_GUESTS);
    for (const g of guests) {
      const two = handed.filter((d) => d.taker_id === g.id);
      assert.deepEqual(two.map((d) => d.state).sort(), ['confirmed', 'proposed']);
      assert.equal(new Set(two.map((d) => d.owner_id)).size, 2, 'one publisher for both: the guest is to meet two people');
    }
    const ads = T.property_deals.map((d) => d.property_id);
    assert.equal(new Set(ads).size, ads.length, 'an ad in two deals');
    // The key the database holds since 0436 (conversations_pair_advert): one conversation per pair and advert.
    const keys = T.conversations.map((c) => `${c.party_low}:${c.party_high}:${c.advert_kind}:${c.advert_id}`);
    assert.equal(new Set(keys).size, keys.length, 'a pair with two conversations about one ad');
    // And each is filed under the ad its pair contacted, the one its advert_contacts row names.
    const contacted = new Set(T.advert_contacts.map((c) => `${[c.owner_id, c.other_id].sort().join(':')}:${c.kind}:${c.advert_id}`));
    assert.ok(T.conversations.length >= 4 + 2 * MAX_GUESTS);
    assert.deepEqual(keys.filter((k) => !contacted.has(k)), [], 'a chat filed under no ad its pair contacted');
    // The pick itself, on the list the generated ads never make: one publisher's ads side by side.
    const open = [{ id: 1, owner_id: 'a' }, { id: 2, owner_id: 'a' }, { id: 3, owner_id: 'b' }, { id: 4, owner_id: 'a' }];
    assert.deepEqual(takeTwoPublishers(open).map((p) => p.id), [1, 3]);
    assert.deepEqual(open.map((p) => p.id), [2, 4], 'what was handed out is out of the list');
    assert.equal(takeTwoPublishers(open), null, 'two ads of one publisher are not two publishers');
    assert.deepEqual(open.map((p) => p.id), [2, 4], 'a refused pick takes nothing');
    assert.equal(takeTwoPublishers([]), null);
  });

  test('a guest is refused, and nothing written, when it is a seeded account, unknown, gone, not an id, named twice, or one too many', async () => {
    await down(db);
    await up(db, { images: IMAGES, base: BASE });
    const seeded = (await db.query('SELECT id FROM accounts WHERE legacy_serial = $1 LIMIT 1', [TAG])).rows[0].id;
    const g = await makeGuest(3);
    const gone = await makeGuest(4);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
    try {
      const once = await countsOf(db);
      const many = [g];
      for (let k = 0; k < MAX_GUESTS; k++) many.push(await makeGuest(10 + k));
      const refusals = {
        seeded: [seeded], unknown: ['01990000-0000-7000-8000-000000000000'], gone: [gone], notAnId: ['x'], twice: [g, g.toUpperCase()], tooMany: many,
      };
      const baselineWithMany = await census();
      for (const [why, guests] of Object.entries(refusals)) {
        await assert.rejects(up(db, { images: IMAGES, base: BASE, guests }), /refusing/, why);
        assert.deepEqual(await census(), baselineWithMany, `${why}: a refused run wrote something`);
      }
      // seeded by the default pack, named as a guest of another: that pack's `down` would never take it, the default one's would
      await assert.rejects(up(db, { images: IMAGES, base: BASE, guests: [seeded], tag: `demo-seed:t${process.pid}` }), /is a seeded account/, 'seeded by another pack');
      assert.deepEqual(await census(), baselineWithMany, 'seeded by another pack: a refused run wrote something');
      await assert.rejects(up(db, { images: IMAGES, base: BASE, full: true }), /refusing/, 'the full pack with no guest');
      assert.deepEqual(await census(), baselineWithMany, 'a full pack with no guest wrote something');
      // and the other way round: seeded by ANOTHER pack (planted under its tag), named as a guest of the default one
      const otherSeeded = await makeGuest(30);
      await inEtl('UPDATE accounts SET legacy_serial = $2 WHERE id = $1', [otherSeeded, `demo-seed:t${process.pid}`]);
      const baselineWithOther = await census();
      await assert.rejects(up(db, { images: IMAGES, base: BASE, guests: [otherSeeded] }), /is a seeded account/, 'seeded by another pack, named to the default one');
      assert.deepEqual(await census(), baselineWithOther, 'seeded by another pack, named to the default one: a refused run wrote something');
      assert.deepEqual(await countsOf(db), once, 'a refused run replaced the seed');
    } finally { await dropGuests(); }
  });
});
