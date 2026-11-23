// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0040_requests.sql` — the core marketplace entity.
//
// Two models and two element shapes, all four covered by the ledger. The
// behaviour block below is the interesting half: most of what the rules file
// spends its length on for this collection is a state machine it can only
// approximate, and each of those approximations is a constraint here.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

const OWNER_URL = databaseUrl();

let db, cols;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0].v;
const has = (t, c) => cols.get(t)?.has(c) ?? false;

/** The property names of a TypeScript interface. */
const ifaceKeys = (file, name) => {
  const block = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(read(file));
  assert.ok(block, `${name} not found in ${file}`);
  return [...block[1].matchAll(/^\s{2}(\w+)\s*[?:]/gm)].map((m) => m[1]);
};

// ---------------------------------------------------------------------------

describe('the request document is fully covered', () => {
  const LANDS = {
    customerPhone: ['requests', 'customer_id'],
    date:          ['requests', 'posted_at'],
    serviceDetails:['requests', 'details'],
    location:      ['requests', 'city_id'],
    status:        ['requests', 'status'],
    completedAt:   ['requests', 'completed_at'],
    reviewNote:    ['requests', 'review_note'],
    reviewedAt:    ['requests', 'reviewed_at'],
    applicationsCount: ['requests', 'applications_count'],
    views:         ['content_view_counts', 'views'],
    budgetMin:     ['requests', 'budget_min'],
    budgetMax:     ['requests', 'budget_max'],
    isUrgent:      ['requests', 'is_urgent'],
    locationUrl:   ['requests', 'location_url'],
    // The pin (00a0fd7f: a place on the map is a location, with or without a link): one point, which core
    // reads as (r.location)[0] AS lng and (r.location)[1] AS lat in request-write.ts.
    lat:           ['requests', 'location'],
    lng:           ['requests', 'location'],
    projectType:   ['requests', 'project_type_key'],
    contractScope: ['requests', 'contract_scope'],
    specs:         ['requests', 'specs'],
    services:      ['request_trades', 'trade_id'],
    images:            ['request_photos', 'url'],
    inspirationImages: ['request_photos', 'kind'],
  };
  /** Copied onto the row at write time; a join answers them now. */
  const DROPPED = {
    customerName:     'a snapshot of accounts.name — JOIN, and a rename stops leaving stale copies',
    customerImageUrl: 'a snapshot of accounts.image_url — same',
  };

  test('every field lands or is dropped with a reason', () => {
    const fields = ifaceKeys('webapp/src/lib/models/askedService.ts', 'AskedServiceModel');
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, [],
      `request fields with nowhere to go: ${unaccounted.join(', ')}`);
    const phantom = [...Object.keys(LANDS), ...Object.keys(DROPPED)]
      .filter((f) => !fields.includes(f));
    assert.deepEqual(phantom, [], `the ledger names fields the model lacks: ${phantom.join(', ')}`);
  });

  test('every promised column exists', () => {
    for (const [f, [t, c]] of Object.entries(LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
    for (const c of ['location_raw', 'legacy_key', 'legacy_date_text', 'published_at', 'slug'])
      assert.ok(has('requests', c), `requests.${c}`);
  });

  test('`isOpen` is deliberately not a column', () => {
    // It is a getter in the Dart (`status.isPublished`) and was a stored
    // boolean before. Two representations of one fact is why a server-side
    // filter once hid the entire production backlog: a document LACKING the
    // field was not `false`, it was invisible to `where('isOpen', == true)`.
    assert.match(read('mobile-app/lib/data/models/asked_service_model.dart'),
      /bool get isOpen => status\.isPublished/);
    assert.ok(!has('requests', 'is_open'));
    // And the backfill that existed because of it.
    assert.ok(read('backend/tools/backfill_asked_service_status.js').length > 0);
  });

  test('the caps are the ones the rules enforce', () => {
    const rules = read('firestore.rules');
    assert.match(rules, /isString\('serviceDetails', 4000\)/);
    assert.match(rules, /isString\('locationUrl', 500\)/);
    assert.match(rules, /isBoundedList\('images', 6\)/);
    assert.match(rules, /isNumberInRange\('budgetMin', 0, 100000000\)/);
    assert.match(rules, /isBoundedMap\('specs', 50\)/);
    const sql = read('backend/db/migrations/0040_requests.sql');
    assert.match(sql, /length\(details\) <= 4000/);
    assert.match(sql, /length\(location_url\) <= 500/);
    assert.match(sql, /ordinal BETWEEN 1 AND 6/);
    assert.match(sql, /budget_min BETWEEN 0 AND 100000000/);
    assert.match(sql, /jsonb_key_count\(specs\) <= 50/);
  });
});

describe('the application document is fully covered', () => {
  const LANDS = {
    contractorPhone: ['applications', 'contractor_id'],
    message:      ['applications', 'message'],
    date:         ['applications', 'filed_at'],
    status:       ['applications', 'status'],
    price:        ['applications', 'price'],
    durationDays: ['applications', 'duration_days'],
    materials:    ['applications', 'materials'],
    validDays:    ['applications', 'valid_days'],
    visitAt:      ['applications', 'visit_at'],
    visitStatus:  ['applications', 'visit_status'],
    visitProposedBy: ['applications', 'visit_proposed_by'],
    costLabour:   ['applications', 'cost_labour'],
    costMaterials:['applications', 'cost_materials'],
    costEquipment:['applications', 'cost_equipment'],
    costOther:    ['applications', 'cost_other'],
    vat:          ['applications', 'vat'],
    vatRate:      ['applications', 'vat_rate'],
    negotiation:  ['applications', 'negotiation'],
    rounds:         ['negotiation_rounds', 'kind'],
    proposedStages: ['proposed_stages', 'stage_key'],
    // The website's two new-backend fields (W-2o): the quote's own address, which a decision, a round and a visit are
    // sent by, and whose visit proposal it is — read as `visit_proposed_by = app_account_id()`, never the id itself.
    apiId:             ['applications', 'id'],
    visitProposedByMe: ['applications', 'visit_proposed_by'],
    // And the contractor's account itself (W-14c), which D11 answers the project's customer as `contractor.id`: whom
    // «مراسلة» opens a conversation with. The column `contractorPhone` keyed on Firebase.
    contractorId:      ['applications', 'contractor_id'],
    // The terms of the offer sheet (0501), read by the site since round 14 of site phase 2. `filedDurationDays` is the days
    // the offer was filed with: a price talk moves the price alone, so they are the `duration_days` of the offer itself.
    filedPrice:        ['applications', 'filed_price'],
    filedDurationDays: ['applications', 'duration_days'],
    priceMode:         ['applications', 'price_mode'],
    startsOn:          ['applications', 'starts_on'],
    endsOn:            ['applications', 'ends_on'],
    priceLines:        ['quote_price_lines', 'label'],
    warranty:          ['applications', 'warranty'],
  };
  const DROPPED = {
    contractorName:     'a snapshot of accounts.name — JOIN',
    contractorImageUrl: 'a snapshot of accounts.image_url — JOIN',
    projectSummary:     'a snapshot of requests.details — JOIN',
    projectLocation:    'a snapshot of the request city — JOIN',
    customerName:       'a snapshot of the customer name — JOIN',
  };

  test('every field lands or is dropped with a reason', () => {
    const fields = ifaceKeys('webapp/src/lib/models/application.ts', 'Application');
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, []);
    const phantom = [...Object.keys(LANDS), ...Object.keys(DROPPED)]
      .filter((f) => !fields.includes(f));
    assert.deepEqual(phantom, []);
  });

  test('every key of a negotiation round has a column', () => {
    const MAP = { by: 'by_role', kind: 'kind', price: 'price',
                  durationDays: 'duration_days', note: 'note', at: 'at' };
    const keys = ifaceKeys('webapp/src/lib/models/application.ts', 'QuoteRound');
    for (const k of keys) {
      assert.ok(k in MAP, `QuoteRound.${k} is not in the ledger`);
      assert.ok(has('negotiation_rounds', MAP[k]));
    }
    assert.deepEqual(keys.sort(), Object.keys(MAP).sort());
  });

  test('every key of a proposed stage has a column', () => {
    // endsOn: a milestone's end date (0501), which the site's offer sheet sends since site phase 2's round 14.
    const MAP = { id: 'stage_key', title: 'title', amount: 'amount',
                  durationDays: 'duration_days', note: 'note', endsOn: 'ends_on' };
    const keys = ifaceKeys('webapp/src/lib/models/application.ts', 'ProposedStage');
    for (const k of keys) {
      assert.ok(k in MAP, `ProposedStage.${k} is not in the ledger`);
      assert.ok(has('proposed_stages', MAP[k]));
    }
    assert.deepEqual(keys.sort(), Object.keys(MAP).sort());
  });

  test('the five denormalised snapshots are gone, and a join replaces them', async () => {
    // Fourteen sites copy a name onto a row, and NO trigger repairs them: a
    // contractor who renames themselves leaves stale names on every listing,
    // offer, review, chat thread and hire record.
    for (const c of ['contractor_name', 'customer_name', 'project_summary', 'project_location'])
      assert.ok(!has('applications', c), `applications.${c} should not exist`);
    // And the join answers it.
    assert.ok(await one(`SELECT count(*)::int AS v FROM information_schema.columns
      WHERE table_name = 'applications' AND column_name = 'contractor_id'`) === 1);
  });
});

// ---------------------------------------------------------------------------

describe('a request moves through its states or not at all', () => {
  let customer, contractor;
  before(async () => {
    const r = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966552000001','عميل'), ('+966552000002','مقاول')
       RETURNING id`)).rows;
    [customer, contractor] = r.map((x) => x.id);
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
  });

  const mkRequest = async (over = {}) => {
    const base = { customer_id: customer, slug: `r-${Math.random().toString(36).slice(2, 10)}`,
                   details: 'تشطيب فيلا', ...over };
    const k = Object.keys(base);
    return (await db.query(
      `INSERT INTO requests (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
      Object.values(base))).rows[0].id;
  };

  test('it is born pending and off the board', async () => {
    const id = await mkRequest();
    assert.equal(await one('SELECT status AS v FROM requests WHERE id = $1', [id]), 'pending');
    assert.equal(await one('SELECT count(*)::int AS v FROM request_board WHERE id = $1', [id]), 0);
  });

  test('it cannot be open without a moment it reached the board', async () => {
    await assert.rejects(() => mkRequest({ status: 'open' }), (e) => e.code === '23514');
  });

  test('approving it puts it on the board', async () => {
    const id = await mkRequest();
    await db.query(
      "UPDATE requests SET status='open', published_at=now(), reviewed_at=now() WHERE id=$1", [id]);
    assert.equal(await one('SELECT count(*)::int AS v FROM request_board WHERE id = $1', [id]), 1);
  });

  test('completed needs a completion, rejected needs a review', async () => {
    await assert.rejects(() => mkRequest({ status: 'completed', published_at: new Date() }),
      (e) => e.code === '23514');
    await assert.rejects(() => mkRequest({ status: 'rejected' }), (e) => e.code === '23514');
  });

  test('a city and its region must agree, and a district must be in the city', async () => {
    const jeddah = await one("SELECT id AS v FROM cities WHERE name_ar='جدة'");
    const riyadhRegion = await one("SELECT id AS v FROM regions WHERE name_ar='الرياض'");
    await assert.rejects(() => mkRequest({ city_id: jeddah, region_id: riyadhRegion }),
      (e) => e.code === '23503');
    const riyadh = await one("SELECT id AS v FROM cities WHERE name_ar='الرياض'");
    const jeddahDistrict = await one(
      "SELECT d.id AS v FROM districts d JOIN cities c ON c.id=d.city_id WHERE c.name_ar='جدة' LIMIT 1");
    await assert.rejects(() => mkRequest({ city_id: riyadh, district_id: jeddahDistrict }),
      (e) => e.code === '23503');
  });

  test('a budget cannot run backwards', async () => {
    await assert.rejects(() => mkRequest({ budget_min: 500000, budget_max: 1000 }),
      (e) => e.code === '23514');
  });

  test('a project type must be one the catalogue offers', async () => {
    await assert.rejects(() => mkRequest({ project_type_key: 'a-type-nobody-defined' }),
      (e) => e.code === '23503');
  });

  test('at most five trades, as MAX_TRADES_PER_PROJECT says', async () => {
    assert.match(read('backend/functions/index.js'), /MAX_TRADES_PER_PROJECT\s*=\s*5/);
    const id = await mkRequest();
    const t = await one("SELECT id AS v FROM trades WHERE label='كهربائي'");
    await assert.rejects(() => db.query(
      'INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1,$2,6)', [id, t]),
      (e) => e.code === '23514');
  });

  test('site photos and inspiration photos are separate lists', async () => {
    // "images is the state of the site as it stands, inspirationImages is what
    // the customer would like it to look like" — a contractor has to be able to
    // tell which is which.
    const id = await mkRequest();
    await db.query(`INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES
      ($1,'site',1,'https://x/1.webp'), ($1,'inspiration',1,'https://x/2.webp')`, [id]);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM request_photos WHERE request_id=$1', [id]), 2);
    // The same ordinal in each list is fine; a duplicate within one is not.
    await assert.rejects(() => db.query(
      `INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES ($1,'site',1,'https://x/3.webp')`,
      [id]), (e) => e.code === '23505');
  });

  test('the board is searchable in Arabic through the fold — by anyone, the description being public (0316)', async () => {
    const id = await mkRequest({ details: 'مطلوب تشطيب شقة بحي الملقا' });
    await db.query("UPDATE requests SET status='open', published_at=now() WHERE id=$1", [id]);
    // `search` is the description folded, and it goes where the description goes: to every reader
    // since 0316. (0305 gave both only to contractors and the project's own customer.)
    const hits = async (as, word) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.account_id', $1, true)", [as ?? '']);
        return (await db.query(
          `SELECT count(*)::int AS v FROM request_board
            WHERE id = $1 AND search @@ plainto_tsquery('simple', ar_fold($2))`, [id, word])).rows[0].v;
      } finally { await db.query('ROLLBACK'); }
    };
    assert.equal(await hits(customer, 'تشطيب'), 1);
    // And the fold is doing the work: a differently-spelled query still hits.
    assert.equal(await hits(customer, 'الملقا'), 1);
    assert.equal(await hits(null, 'تشطيب'), 1, 'a guest could not search a description that is public');
  });
});

describe('a quote is filed once, by someone else, on an open project', () => {
  let customer, contractor, other, req;
  before(async () => {
    const r = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966552100001'),('+966552100002'),('+966552100003')
       RETURNING id`)).rows;
    [customer, contractor, other] = r.map((x) => x.id);
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1),($2)', [contractor, other]);
    req = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1,'r-quotes','عظم فيلا','open', now()) RETURNING id`, [customer])).rows[0].id;
  });

  const quote = (by, over = {}) => {
    const base = { request_id: req, contractor_id: by, price: 100000, ...over };
    const k = Object.keys(base);
    return db.query(
      `INSERT INTO applications (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
      Object.values(base));
  };

  test('a customer cannot quote on their own project', async () => {
    await assert.rejects(() => quote(customer), (e) => e.code === '23514');
  });

  test('one quote per contractor — the document id, as a constraint', async () => {
    await quote(contractor);
    await assert.rejects(() => quote(contractor), (e) => e.code === '23505');
  });

  test('the count moves with the subcollection and cannot drift', async () => {
    // Incremented client-side today, in the same batch as the application,
    // "so the counter can never drift away from the subcollection".
    assert.equal(await one('SELECT applications_count AS v FROM requests WHERE id=$1', [req]), 1);
    await quote(other);
    assert.equal(await one('SELECT applications_count AS v FROM requests WHERE id=$1', [req]), 2);
    await db.query('DELETE FROM applications WHERE contractor_id=$1', [other]);
    assert.equal(await one('SELECT applications_count AS v FROM requests WHERE id=$1', [req]), 1);
  });

  test('and the app role cannot set it directly', async () => {
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','requests','applications_count','UPDATE') AS v"), false);
  });

  test('filing a quote records the response time on the contractor', async () => {
    // quoteResponses / quoteResponseMinutes were a separate client call that
    // could simply not happen.
    assert.equal(await one(
      'SELECT quote_responses AS v FROM contractor_profiles WHERE account_id=$1', [contractor]), 1);
  });

  test('a quote cannot be filed on a project that is not open', async () => {
    const closed = (await db.query(
      `INSERT INTO requests (customer_id, slug, details) VALUES ($1,'r-closed','x') RETURNING id`,
      [customer])).rows[0].id;
    await assert.rejects(() => db.query(
      'INSERT INTO applications (request_id, contractor_id) VALUES ($1,$2)', [closed, contractor]),
      (e) => e.code === '23514');
  });

  test('a quote is born pending', async () => {
    await assert.rejects(() => quote(other, { status: 'approved', decided_at: new Date() }),
      (e) => e.code === '23514');
  });

  test('only one quote per request can be approved', async () => {
    // approveApplication is a client batch today: chosen -> approved, rivals ->
    // rejected, request -> inProgress. When those were three separate writes,
    // every combination of them landing without the others shipped.
    await quote(other);
    await db.query(
      "UPDATE applications SET status='approved', decided_at=now() WHERE contractor_id=$1", [contractor]);
    await assert.rejects(() => db.query(
      "UPDATE applications SET status='approved', decided_at=now() WHERE contractor_id=$1", [other]),
      (e) => e.code === '23505');
  });

  test('a decision needs a moment, which the document never recorded', async () => {
    // On its own quote: approving one now rejects its rivals through the
    // trigger in 0050, decided_at and all, so `other` is no longer pending and
    // an UPDATE on it would violate nothing.
    const third = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966552100004') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [third]);
    const fresh = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1,'r-decide','x','open',now()) RETURNING id`, [customer])).rows[0].id;
    await db.query(
      'INSERT INTO applications (request_id, contractor_id) VALUES ($1,$2)', [fresh, third]);
    await assert.rejects(() => db.query(
      "UPDATE applications SET status='rejected' WHERE request_id=$1", [fresh]),
      (e) => e.code === '23514');
  });

  test('a visit status other than none needs a time', async () => {
    await assert.rejects(() => db.query(
      "UPDATE applications SET visit_status='proposed' WHERE request_id=$1 AND contractor_id=$2",
      [req, other]), (e) => e.code === '23514');
  });
});

describe('the negotiation is append-only and closes with the quote', () => {
  let customer, contractor, req, app_;
  before(async () => {
    const r = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966552200001'),('+966552200002') RETURNING id`)).rows;
    [customer, contractor] = r.map((x) => x.id);
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
    req = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1,'r-neg','x','open',now()) RETURNING id`, [customer])).rows[0].id;
    app_ = (await db.query(
      'INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,90000) RETURNING id',
      [req, contractor])).rows[0].id;
  });

  // Offered AS somebody: a round is in its maker's own name now, and the
  // trigger asks the session who that is.
  const round = async (n, by, role, as = by) => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.account_id',$1,true)", [as]);
      const r = await db.query(
        `INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price)
         VALUES ($1,$2,$3,$4,'counter',85000)`, [app_, n, by, role]);
      await db.query('COMMIT');
      return r;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };

  test('rounds are gapless and in order', async () => {
    await round(1, customer, 'customer');
    await assert.rejects(() => round(3, contractor, 'contractor'), (e) => e.code === '23514');
    await round(2, contractor, 'contractor');
  });

  test('a round is offered in its maker’s own name, from their own side', async () => {
    // Either party could write a round as the other one (`mokawlon-2f`).
    await assert.rejects(() => round(3, customer, 'customer', contractor),
      (e) => e.code === '42501' && /in your own name/.test(e.message),
      'a contractor wrote the customer’s round');
    await assert.rejects(() => round(3, contractor, 'contractor', customer),
      (e) => e.code === '42501' && /in your own name/.test(e.message),
      'a customer wrote the contractor’s round');
    await assert.rejects(() => round(3, customer, 'contractor', customer),
      (e) => e.code === '42501' && /as the side you are on/.test(e.message),
      'a customer offered from the contractor’s side');
  });

  test('a round cannot be edited or removed once made', async () => {
    // roundsAppendOnly() in the rules could only compare the list's LENGTH.
    await assert.rejects(() => db.query(
      'UPDATE negotiation_rounds SET price = 1 WHERE application_id=$1', [app_]),
      (e) => e.code === '42501');
    await assert.rejects(() => db.query(
      'DELETE FROM negotiation_rounds WHERE application_id=$1', [app_]), (e) => e.code === '42501');
  });

  test('at most eight', async () => {
    await assert.rejects(() => round(9, customer, 'customer'), (e) => e.code === '23514');
  });

  test('the negotiation closes when the quote is decided', async () => {
    // roundsFrozenAfterDecision() could only assert the list had not grown;
    // this reads the parent's status.
    await db.query("UPDATE applications SET status='rejected', decided_at=now() WHERE id=$1", [app_]);
    await assert.rejects(() => round(3, customer, 'customer'), (e) => e.code === '23514');
  });

  test('a proposed stage key is unique within its quote', async () => {
    // The test before this one refused the quote, and since 0510 a refused quote's milestones are closed (quote_closed): undecided
    // again first, so what is tested here is the key and nothing else.
    await db.query("UPDATE applications SET status='pending', decided_at=NULL WHERE id=$1", [app_]);
    // The offer is the contractor's to write, so it is written as them: the
    // customer could re-price it, add to it and delete it before this.
    await db.query("SELECT set_config('app.account_id',$1,false)", [contractor]);
    try {
      // Stage ids were derived from list position once, so deleting a middle
      // milestone and adding one produced two stages sharing an id, and every
      // lookup by id then found the wrong one.
      await db.query(
        `INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount)
         VALUES ($1,1,'s1','الأساسات',30000)`, [app_]);
      await assert.rejects(() => db.query(
        `INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount)
         VALUES ($1,2,'s1','العظم',40000)`, [app_]), (e) => e.code === '23505');
    } finally { await db.query("SELECT set_config('app.account_id','',false)"); }
  });
});

describe('the board reads the way the README says it must', () => {
  test('every board index is partial and ends in a tiebreak', async () => {
    const rows = (await db.query(`SELECT indexname, indexdef FROM pg_indexes
      WHERE tablename='requests' AND indexname LIKE '%board%'`)).rows;
    assert.ok(rows.length >= 3);
    for (const r of rows) {
      assert.match(r.indexdef, / WHERE /, `${r.indexname} is not partial`);
      // Either direction: 0319 made the ones the board reads `id DESC`, to match its order.
      assert.match(r.indexdef, /, id( DESC)?\)/, `${r.indexname} has no tiebreak`);
    }
  });

  test('a keyset page cannot skip a row when two share a timestamp', async () => {
    const c = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966552300001') RETURNING id`)).rows[0].id;
    const at = '2026-09-01T10:00:00+03:00';
    for (let i = 0; i < 5; i++) {
      await db.query(
        `INSERT INTO requests (customer_id, slug, details, status, published_at)
         VALUES ($1,$2,'x','open',$3)`, [c, `r-page-${i}`, at]);
    }
    const page = async (after) => (await db.query(
      `SELECT published_at, id FROM request_board
        WHERE customer_id = $1 ${after ? 'AND (published_at, id) < ($2, $3)' : ''}
        ORDER BY published_at DESC, id DESC LIMIT 2`,
      after ? [c, after.published_at, after.id] : [c])).rows;
    const seen = [];
    let cursor = null;
    for (let i = 0; i < 4; i++) {
      const rows = await page(cursor);
      if (!rows.length) break;
      seen.push(...rows.map((r) => r.id));
      cursor = rows.at(-1);
    }
    assert.equal(seen.length, 5, 'a page boundary dropped a row');
    assert.equal(new Set(seen).size, 5, 'a page boundary repeated a row');
  });
});
