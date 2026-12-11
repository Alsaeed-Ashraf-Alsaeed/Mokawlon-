// منصة مقاولون — a deal made through the platform is kept: no role the app or the worker signs in as can erase its record (legal issue 17).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The E-Commerce Regulation, Art. 18(2)(ح): a platform that acts as an intermediary keeps adequate data on the contracts
// made through it «لمدة لا تقل عن (ثلاث) سنوات من تاريخ إبرام العقد». The rule is written in docs/DEAL_RECORDS.md. Today
// it holds because nothing erases these rows (account deletion only marks, the owner's rule of 17 Sep 2026), and this
// file is what keeps that true when a later migration grants a delete, writes a sweep, or adds a door:
//
//   * THE SET IS COMPUTED, NOT LISTED. The deal tables are the four roots below and every table that hangs from them by a
//     foreign key, to any depth; the tables whose delete would CASCADE into one of those are held to the same rule. A new
//     child table joins on its own. A new kind of deal is a new root: add it to ROOTS.
//   * No role but the owner holds DELETE or TRUNCATE on any of them, with two exceptions the app needs before a deal is
//     made, each shown to refuse once it is: the app may withdraw its own UNDECIDED offer (`applications_decided_stay`),
//     and the trigger on `proposed_stages` refuses any change to a hired offer's milestones.
//   * As the app and as the worker, a DELETE on each of them, and through each view over them that grants one, is refused.
//   * No function deletes from them except the two that replace an undecided offer's price lines and milestones, and both
//     answer `already_approved` and leave the rows when the offer was accepted. No function builds a DELETE at run time.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');

// A contractor's accepted offer (and the hire it makes), a sale of goods, a property deal.
const ROOTS = ['applications', 'engagements', 'listing_deals', 'property_deals'];
// Where the app role holds DELETE on a deal table, and what refuses it once the deal is made. Each is shown below.
const APP_MAY_DELETE = { applications: 'applications_decided_stay', proposed_stages: 'trg_proposed_stages_offer' };
// The only functions that delete from a deal table, and the table each one deletes from.
const DELETING_FUNCTIONS = { quote_price_lines_set: ['quote_price_lines'], quote_stages_set: ['proposed_stages'] };

// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966590017101', contractor: '+966590017102' };

let db, app, worker, ids = {}, dealTables = [], cascadeParents = [];

const fkClosure = `
  WITH RECURSIVE fk AS (
    SELECT conrelid::regclass::text AS child, confrelid::regclass::text AS parent, confdeltype AS del
      FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace AND conrelid <> confrelid),
  d(t) AS (SELECT unnest($1::text[]) UNION SELECT fk.child FROM fk JOIN d ON fk.parent = d.t),
  p(t) AS (SELECT t FROM d UNION SELECT fk.parent FROM fk JOIN p ON fk.child = p.t AND fk.del = 'c')
  SELECT (SELECT array_agg(t ORDER BY t) FROM d) AS deals,
         (SELECT array_agg(t ORDER BY t) FROM p WHERE t NOT IN (SELECT t FROM d)) AS parents`;

/** The fixture's accounts and everything hanging from them. A hire writes chat messages, and a message cannot be deleted
 *  outside the loader (`trg_messages_immutable`), so the cleanup runs as the loader, on the owner's connection. */
const erase = async () => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  const { rows: [c] } = await db.query(fkClosure, [ROOTS]);
  dealTables = c.deals ?? []; cascadeParents = c.parents ?? [];

  await erase();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, k === 'customer' ? 'سالم العتيبي' : 'مقاول الصفقات'])).rows[0].id;
  }
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.contractor]);
});
after(async () => {
  if (db) await erase();
  await db?.end(); await app?.end(); await worker?.end();
});

/** As a signed-in person on the app's connection, in one transaction that commits. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** The SQLSTATE a statement is refused with on this client, or null when it ran. Always rolled back. */
const refusal = async (client, sql) => {
  await client.query('BEGIN');
  try { await client.query(sql); return null; } catch (e) { return e.code; } finally { await client.query('ROLLBACK'); }
};
let n = 0;
const project = async () => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه', 'open', now(), now()) RETURNING id`,
  [ids.customer, `deal-kept-${++n}-${Date.now()}`])).rows[0].id;
const quote = async (req) => (await db.query(
  `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 42000) RETURNING id`,
  [req, ids.contractor])).rows[0].id;
const count = async (table, appId) => Number((await db.query(
  `SELECT count(*)::int AS c FROM ${table} WHERE application_id = $1`, [appId])).rows[0].c);
const LINES = JSON.stringify([{ label: 'الأعمال الإنشائية', amount: 30000 }, { label: 'التشطيبات', amount: 12000 }]);
const STAGES = JSON.stringify([{ stageKey: 'foundation', title: 'الأساسات', amount: 20000, durationDays: 10 },
                               { stageKey: 'finishing', title: 'التشطيب', amount: 22000, durationDays: 20 }]);

/** An offer with its price lines and milestones, written through the contractor's own doors; hired when `hire`. */
async function offer({ hire }) {
  const req = await project(), id = await quote(req);
  assert.equal((await asApp(ids.contractor, 'SELECT outcome FROM quote_price_lines_set($1, $2::jsonb)', [req, LINES])).rows[0].outcome, 'set');
  assert.equal((await asApp(ids.contractor, 'SELECT outcome FROM quote_stages_set($1, $2::jsonb)', [req, STAGES])).rows[0].outcome, 'set');
  assert.equal(await count('quote_price_lines', id), 2, 'the price lines were not written: the fixture did not run');
  assert.equal(await count('proposed_stages', id), 2, 'the milestones were not written: the fixture did not run');
  if (hire) {
    await asApp(ids.customer, "SELECT application_decide($1, 'approved'::application_status)", [id]);
    const s = (await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [id])).rows[0].s;
    assert.equal(s, 'approved', 'the offer was not accepted: the fixture did not run');
  }
  return { req, id };
}

describe('the set of deal tables is the one the schema has', () => {
  test('every root exists, and the closure reaches the deal records each kind of deal leaves', () => {
    for (const t of ROOTS) assert.ok(dealTables.includes(t), `${t} is not a table any more: a renamed root makes this file test nothing`);
    // One record of each kind, reached only by walking the foreign keys: if the walk stopped, these are missing.
    for (const t of ['engagement_parties', 'milestones', 'reviews', 'listing_reviews', 'property_reviews', 'quote_price_lines', 'proposed_stages', 'messages']) {
      assert.ok(dealTables.includes(t), `${t} was not reached from the roots`);
    }
    for (const t of ['accounts', 'requests', 'listings', 'properties']) {
      assert.ok(cascadeParents.includes(t), `${t}, whose delete would cascade into a deal, was not reached`);
    }
  });
});

describe('no role but the owner may erase a deal record', () => {
  test('DELETE and TRUNCATE are held by nobody else, except the app on two tables that refuse a made deal', async () => {
    const { rows } = await db.query(
      `SELECT t, r, p FROM unnest($1::text[]) AS t,
              (SELECT rolname AS r FROM pg_roles r
                WHERE rolname NOT LIKE 'pg\\_%' AND NOT rolsuper
                  AND rolname <> (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public.accounts'::regclass)
               UNION ALL SELECT 'public') AS roles,
              unnest(ARRAY['DELETE', 'TRUNCATE']) AS p
        WHERE has_table_privilege(r, ('public.' || t)::regclass, p)
        ORDER BY 1, 2, 3`, [[...dealTables, ...cascadeParents]]);
    const held = rows.map((x) => `${x.r} ${x.p} ${x.t}`);
    const allowed = Object.keys(APP_MAY_DELETE).map((t) => `mokawlon_app DELETE ${t}`);
    assert.deepEqual(held.filter((h) => !allowed.includes(h)), [],
      'a role other than the owner may erase a deal record: read docs/DEAL_RECORDS.md before granting it');
    // The exceptions are still needed; one that is no longer granted is taken off the list.
    assert.deepEqual(held.filter((h) => allowed.includes(h)).sort(), allowed.sort());
  });

  test('as the app and as the worker, a DELETE on each deal table and each table that cascades into one is refused', async () => {
    let tried = 0;
    for (const [who, client] of [['mokawlon_app', app], ['mokawlon_worker', worker]]) {
      for (const t of [...dealTables, ...cascadeParents]) {
        if (who === 'mokawlon_app' && t in APP_MAY_DELETE) continue;
        assert.equal(await refusal(client, `DELETE FROM ${t} WHERE false`), '42501', `${who} may DELETE FROM ${t}`);
        tried++;
      }
    }
    assert.ok(tried >= 2 * 25, `only ${tried} deletes were tried`);
  });

  test('and through every view over them that grants a DELETE', async () => {
    const { rows } = await db.query(
      `SELECT DISTINCT v.relname AS view, r.role
         FROM pg_rewrite w JOIN pg_class v ON v.oid = w.ev_class AND v.relkind = 'v' AND v.relnamespace = 'public'::regnamespace
         JOIN pg_depend dep ON dep.classid = 'pg_rewrite'::regclass AND dep.objid = w.oid AND dep.refclassid = 'pg_class'::regclass
         JOIN pg_class b ON b.oid = dep.refobjid AND b.relname = ANY($1) AND b.relnamespace = 'public'::regnamespace,
              unnest(ARRAY['mokawlon_app', 'mokawlon_worker']) AS r(role)
        WHERE has_table_privilege(r.role, v.oid, 'DELETE')
        ORDER BY 1, 2`, [[...dealTables, ...cascadeParents]]);
    assert.ok(rows.length > 0, 'no view over a deal table grants a DELETE: the check below ran over nothing');
    for (const { view, role } of rows) {
      // 42501: the base table's DELETE is not granted (a security_invoker view); 55000: the view cannot be deleted from at all.
      const code = await refusal(role === 'mokawlon_app' ? app : worker, `DELETE FROM ${view} WHERE false`);
      assert.ok(code === '42501' || code === '55000', `${role} may DELETE through the view ${view} (${code})`);
    }
  });
});

describe('no function erases a deal record', () => {
  // Comments are taken out first: a body that says what it does not do must not count as doing it.
  const bodies = async () => (await db.query(
    `SELECT p.proname AS name, regexp_replace(p.prosrc, '--[^\\n]*', '', 'g') AS body
       FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prolang IN
            (SELECT oid FROM pg_language WHERE lanname IN ('plpgsql', 'sql'))`)).rows;

  test('only the two doors that replace an undecided offer delete from a deal table', async () => {
    const all = new Set([...dealTables, ...cascadeParents]);
    const found = {};
    let scanned = 0;
    for (const { name, body } of await bodies()) {
      scanned++;
      for (const m of body.matchAll(/\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:ONLY\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)/gi)) {
        if (all.has(m[1].toLowerCase())) (found[name] ??= new Set()).add(m[1].toLowerCase());
      }
    }
    assert.ok(scanned > 100, `only ${scanned} function bodies were read`);
    const seen = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, [...v].sort()]).sort());
    assert.deepEqual(seen, DELETING_FUNCTIONS,
      'a function deletes from a deal table: read docs/DEAL_RECORDS.md, and show it refuses a made deal before adding it here');
  });

  test('no function builds a DELETE or a TRUNCATE at run time', async () => {
    const dynamic = (await bodies())
      .filter(({ body }) => /\bEXECUTE\b/i.test(body) && /\b(?:DELETE|TRUNCATE)\b/i.test(body))
      .map(({ name }) => name);
    assert.deepEqual(dynamic, []);
  });
});

describe('the exceptions refuse a deal once it is made', () => {
  test('the contractor may withdraw an undecided offer, and cannot delete an accepted one', async () => {
    const open = await offer({ hire: false });
    const made = await offer({ hire: true });
    // The arm that shows the door is real: the undecided offer goes, its lines and milestones with it.
    assert.equal((await asApp(ids.contractor, 'DELETE FROM applications WHERE id = $1', [open.id])).rowCount, 1);
    assert.equal(await count('quote_price_lines', open.id), 0);
    // The accepted one stays, whole.
    assert.equal((await asApp(ids.contractor, 'DELETE FROM applications WHERE id = $1', [made.id])).rowCount, 0);
    assert.equal((await asApp(ids.customer, 'DELETE FROM applications WHERE id = $1', [made.id])).rowCount, 0);
    assert.equal((await db.query('SELECT count(*)::int AS c FROM applications WHERE id = $1', [made.id])).rows[0].c, 1);
    assert.equal(await count('quote_price_lines', made.id), 2);
    assert.equal(await count('proposed_stages', made.id), 2);
  });

  test("an accepted offer's milestones cannot be deleted, and its doors answer already_approved and keep its lines", async () => {
    const made = await offer({ hire: true });
    await assert.rejects(asApp(ids.contractor, 'DELETE FROM proposed_stages WHERE application_id = $1', [made.id]),
      (e) => e.code === '23514' || e.code === '42501');
    await assert.rejects(asApp(ids.customer, 'DELETE FROM proposed_stages WHERE application_id = $1', [made.id]),
      (e) => e.code === '23514' || e.code === '42501');
    assert.equal(await count('proposed_stages', made.id), 2);
    for (const [door, arg] of [['quote_price_lines_set', '[]'], ['quote_stages_set', '[]']]) {
      const r = (await asApp(ids.contractor, `SELECT outcome FROM ${door}($1, $2::jsonb)`, [made.req, arg])).rows[0];
      assert.equal(r.outcome, 'already_approved', `${door} on an accepted offer`);
    }
    assert.equal(await count('quote_price_lines', made.id), 2);
    assert.equal(await count('proposed_stages', made.id), 2);
  });
});
