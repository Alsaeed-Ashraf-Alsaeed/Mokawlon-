// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0535_a_late_press_on_a_queue_item_a_colleague_decided_is_refused_before_it_writes.sql`.
//
// THE OWNER, 28 Nov 2026, option (a): a press on a queue item a colleague already decided is refused by the server; nothing is written and nobody is told. The helper
// `moderation_state_holds` is what each of the seven doors' core functions asks first. Every case asks THE FUNCTION as the app's login on a live elevation, on rows made
// the way their owners make them and moved by the real doors (never by an UPDATE of the status), and reads what it answered:
//   G  the guard: the app executes, the worker and the read-only login do not, a stranger is refused by name, and an unknown or NULL kind (the NULL member) or a NULL key RAISES
//   K  each of the seven kinds answers for ITS OWN table: holds, changed, no row, a withdrawn item, and the kind swap (an ad's id asked as a listing is no row)
//   N  `p_seen` NULL is «not asked»: holds, and no lock is taken
//   S  `same`: it moved to exactly what the caller asks for AND he decided it (a press whose answer was lost); a COLLEAGUE's equal decision is `changed`
//   D  `same` for a project the caller CANCELLED through the request door (a refusal of a published project): his own refusal again is `same`; a colleague's, his own approval, and a cancel the REPORT door made are `changed`
//   C  the complaint: a closed case passes through, an open one that moved is `changed`, `same` is the door's own «same decision twice» test plus the decider
//   L  the lock: a late press WAITS for the colleague's commit and then reads his status (the racing call itself is the waiter), on each of the seven kinds
//   W  it writes nothing, in any branch
//   M  file against file: one function, its volatility, its search path, its grants

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_late_press_on_a_queue_item_a_colleague_decided_is_refused_before_it_writes.sql'));
const KINDS = ['listing', 'property', 'ad', 'request', 'report', 'verification', 'complaint'];

let db, app, app2, worker, ro, riyadh;
const sessionOf = new Map();
let seq = 0;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); app2 = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL }); ro = new pg.Client({ connectionString: RO_URL });
  for (const c of [db, app, app2, worker, ro]) { await c.connect(); await bounded(c); }
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  riyadh = (await db.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'")).rows[0];
});
after(async () => { for (const c of [ro, worker, app2, app, db]) await c?.end(); });

/** Every client of this file gives up instead of waiting for ever: a lock a test holds must never hang its own teardown (pwR5-B3's lesson). */
const bounded = (c) => c.query("SET lock_timeout = '20s'; SET statement_timeout = '60s'; SET idle_in_transaction_session_timeout = '90s'");

/** Every case starts from nothing: the moderators are global, and the register's numbers are counted from nothing. */
async function world() {
  await db.query('TRUNCATE accounts, legacy_slugs, complaints, complaint_counters CASCADE');
  sessionOf.clear();
}
const phone = () => `+9665534${String(++seq).padStart(5, '0')}`;
const account = async (name = 'خالد') => (await db.query('INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id', [phone(), name])).rows[0].id;
/** A listed moderator on a live sign-in who has stepped up for an hour: the only caller the helper answers. */
async function moderator() {
  const mod = await account('مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
}
/** `body` as `who` on their elevated sign-in, through the app's own login; committed, or (probe) rolled back. */
async function asMod(who, body, { commit = true, client = app } = {}) {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`,
      [who ?? '', (who && sessionOf.get(who)) ?? '']);
    const out = await body(client);
    await client.query(commit ? 'COMMIT' : 'ROLLBACK');
    return out;
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
}
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

// ---- the seven kinds: a pending item, the key the helper is asked with, what the colleague presses, the state that leaves, and what a stale press would ask for ----
const photos = async (table, fk, id, n) => { for (let i = 1; i <= n; i++) await db.query(`INSERT INTO ${table} (${fk}, ordinal, url) VALUES ($1, $2, $3)`, [id, i, `https://x/${i}.webp`]); };
const KIND = {
  listing: {
    seen: 'pending', moved: 'approved',
    async make(o) {
      await db.query('BEGIN');
      try {
        const id = (await db.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, city_id, region_id, price)
          VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', $3, $4, 22) RETURNING id`, [o, `l-${process.pid}-${++seq}`, riyadh.id, riyadh.region_id])).rows[0].id;
        await photos('listing_images', 'listing_id', id, 1);
        await db.query('COMMIT');
        return { key: id, id };
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    },
    press: (mod, it, status = 'approved') => asMod(mod, (c) => c.query('SELECT listing_review($1, $2::moderation_status, NULL, 30)', [it.id, status])),
    withdraw: (it) => db.query('UPDATE listings SET deleted_at = now() WHERE id = $1', [it.id]),
  },
  property: {
    seen: 'pending', moved: 'rejected',
    async make(o) {
      await db.query('BEGIN');
      try {
        const expiry = (await db.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'YYYY-MM-DD') AS v`)).rows[0].v;
        const id = (await db.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id, price, area, ad_license_number, ad_license_expiry)
          VALUES ($1, $2, 'فيلا للبيع بحي الملقا', 'villa', 'sale', 'sale', $3, $4, 2500000, 400, '7200012345', $5) RETURNING id`,
          [o, `p-${process.pid}-${++seq}`, riyadh.id, riyadh.region_id, expiry])).rows[0].id;
        await photos('property_images', 'property_id', id, 3);
        await db.query('COMMIT');
        return { key: id, id };
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    },
    press: (mod, it, status = 'rejected') => asMod(mod, (c) => c.query(`SELECT property_review($1, $2::moderation_status, 'الصور غير واضحة', 30)`, [it.id, status])),
    withdraw: (it) => db.query('UPDATE properties SET deleted_at = now() WHERE id = $1', [it.id]),
  },
  ad: {
    seen: 'pending', moved: 'approved',
    async make(o) {
      const id = (await db.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
        VALUES ($1, $2, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4) RETURNING id`, [o, `ad-${process.pid}-${++seq}`, riyadh.id, riyadh.region_id])).rows[0].id;
      return { key: id, id };
    },
    press: (mod, it, status = 'approved') => asMod(mod, (c) => c.query('SELECT ad_review($1, $2::moderation_status, NULL, 30)', [it.id, status])),
    withdraw: (it) => db.query('UPDATE sponsored_ads SET deleted_at = now() WHERE id = $1', [it.id]),
  },
  request: {
    seen: 'pending', moved: 'open',
    async make(o) {
      const id = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, city_id, budget_max)
        VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'pending', $3, 60000) RETURNING id`, [o, `rq-${process.pid}-${++seq}`, riyadh.id])).rows[0].id;
      return { key: id, id };
    },
    press: (mod, it, status = 'open') => asMod(mod, (c) => c.query('SELECT request_review($1, $2::request_status, $3)', [it.id, status, status === 'rejected' ? 'غير واضح' : null])),
    withdraw: (it) => db.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [it.id]),
  },
  report: {
    seen: 'pending', moved: 'resolved',
    async make(o, reported) {
      const id = (await db.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'بلاغ') RETURNING id`, [o, reported])).rows[0].id;
      return { key: id, id };
    },
    press: (mod, it, status = 'resolved') => asMod(mod, (c) => c.query(`SELECT report_resolve($1, $2::report_status, 'تم', false)`, [it.id, status])),
  },
  verification: {
    seen: 'pending', moved: 'verified',
    async make(o) {
      await db.query('INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 1, $2)', [o, `verification/${o}/cr.jpg`]);
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.account_id', $1, true)", [o]);
        await db.query(`INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal)
          VALUES ($1, 'مؤسسة البناء الحديث', 'commercialRegistration', '1010101010', 1)`, [o]);
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
      return { key: o, id: o };
    },
    press: async (mod, it, status = 'verified') => {
      const submissions = (await db.query('SELECT submissions FROM verification_requests WHERE account_id = $1', [it.id])).rows[0].submissions;
      return asMod(mod, (c) => c.query(`SELECT verification_decide($1, $2, $3::verification_status, NULL)`, [it.id, submissions, status]));
    },
  },
  complaint: {
    seen: 'received', moved: 'inReview', action: 'underStudy',
    async make() {
      const { case_number } = (await db.query(`SELECT * FROM complaint_register($1,$2,'ad'::complaint_category,$3,$4,'',NULL::bytea,'')`,
        ['مقدم الشكوى', phone(), 'موضوع الشكوى', 'تفاصيل كافية لوصف الشكوى المقدمة ضد الطرف الآخر.'])).rows[0];
      return { key: case_number, id: case_number };
    },
    press: (mod, it, status = 'inReview', action = 'underStudy', note = null) =>
      asMod(mod, (c) => c.query('SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, $4)', [it.id, status, action, note])),
  },
};
/** A pending item of `kind`, with the accounts around it. */
async function item(kind) {
  const owner = await account('صاحب'), other = await account('طرف');
  const it = await KIND[kind].make(owner, other);
  return { ...it, owner, kind };
}
/** What the helper says to `who` about `it`, asked as production asks (the app's login, a live elevation); rolled back, so a question moves nothing. */
const ask = (who, kind, key, seen, want = null, action = null, note = null, opts = {}) =>
  asMod(who, async (c) => (await c.query('SELECT moderation_state_holds($1,$2,$3,$4,$5,$6) AS v', [kind, key, seen, want, action, note])).rows[0].v, { commit: false, ...opts });
const stateOf = async (kind, it) => (await db.query(
  { listing: 'SELECT status::text AS s FROM listings WHERE id = $1', property: 'SELECT status::text AS s FROM properties WHERE id = $1', ad: 'SELECT status::text AS s FROM sponsored_ads WHERE id = $1',
    request: 'SELECT status::text AS s FROM requests WHERE id = $1', report: 'SELECT status::text AS s FROM reports WHERE id = $1', verification: 'SELECT status::text AS s FROM verification_requests WHERE account_id = $1',
    complaint: 'SELECT status::text AS s FROM complaints WHERE case_number = $1' }[kind], [it.id])).rows[0].s;

// ======================================================================================================================================
describe('G  the guard: who may ask, and what a mistake in the caller does', () => {
  test('the app executes; the worker and the read-only login do not; a stranger and a moderator who has not stepped up are refused BY NAME, before anything is read', async () => {
    await world();
    const M = await moderator(), stranger = await account('غريب');
    const k = await item('ad');
    assert.equal(await ask(M, 'ad', k.key, 'pending'), 'holds', 'CONTROL: an elevated moderator is answered');
    for (const client of [worker, ro]) {
      await client.query('BEGIN');
      try {
        const e = await refusalOf(() => client.query(`SELECT moderation_state_holds('ad', $1, 'pending')`, [k.key]));
        assert.equal(e?.code, '42501', 'the worker and the read-only login hold no EXECUTE');
      } finally { await client.query('ROLLBACK'); }
    }
    assert.deepEqual(await refusalOf(() => ask(stranger, 'ad', k.key, 'pending')), { code: '42501', constraint: 'moderator_elevated' });
    // A listed moderator who has not stepped up (no live elevation) is a stranger to this door.
    const lapsed = await moderator();
    await db.query('DELETE FROM moderator_elevations WHERE account_id = $1', [lapsed]);
    assert.deepEqual(await refusalOf(() => ask(lapsed, 'ad', k.key, 'pending')), { code: '42501', constraint: 'moderator_elevated' });
    // No session at all: the same refusal, never an answer.
    assert.deepEqual(await refusalOf(() => ask(null, 'ad', k.key, 'pending')), { code: '42501', constraint: 'moderator_elevated' });
  });

  test('an unknown kind, a NULL kind and a NULL key RAISE 22023 `moderation_kind`: a typo in one core call must never read as «no row» and switch that queue\'s guard off', async () => {
    await world();
    const M = await moderator();
    const k = await item('listing');
    for (const [kind, key, label] of [['listings', k.key, 'a plural'], ['Listing', k.key, 'a capital'], ['', k.key, 'empty'], [null, k.key, 'a NULL kind'], ['listing', null, 'a NULL key'], [null, null, 'both NULL']]) {
      assert.deepEqual(await refusalOf(() => ask(M, kind, key, 'pending')), { code: '22023', constraint: 'moderation_kind' }, label);
    }
    // And with `p_seen` NULL too: the kind is checked before «not asked», so the mistake is found on every call, asked or not.
    assert.deepEqual(await refusalOf(() => ask(M, 'listings', k.key, null)), { code: '22023', constraint: 'moderation_kind' }, 'a typo is found even when the press asked nothing');
    // CONTROL: each of the seven spellings is accepted (the refusal above is the kind, not the call).
    for (const kind of KINDS) assert.notDeepEqual(await refusalOf(() => ask(M, kind, randomUUID(), null)), { code: '22023', constraint: 'moderation_kind' }, `${kind} is one of the seven`);
  });
});

// ======================================================================================================================================
describe('K  each of the seven kinds answers for its own table', () => {
  for (const kind of KINDS) {
    test(`${kind}: holds while it holds what he saw; changed once a colleague moved it; no row for a key that is none; a stranger kind never answers for it`, async () => {
      await world();
      const M1 = await moderator(), M2 = await moderator();
      const k = await item(kind);
      const spec = KIND[kind];
      assert.equal(await ask(M1, kind, k.key, spec.seen), 'holds', 'CONTROL: the state he saw is the state it holds');
      assert.equal(await ask(M1, kind, k.key, spec.moved), 'changed', 'he saw it moved, and it is waiting: not what it holds');
      const noRow = kind === 'complaint' ? 'MK-2026-999999' : randomUUID();
      assert.equal(await ask(M1, kind, noRow, spec.seen), null, 'no such row is NULL, and core goes on to the door (its own unknown / 404)');
      await spec.press(M2, k);
      assert.equal(await ask(M1, kind, k.key, spec.seen), 'changed', 'M2 decided it since: his saw-it-waiting press is refused');
      assert.equal(await ask(M1, kind, k.key, await stateOf(kind, k)), 'holds', 'CONTROL: a press that saw the new state is let through (a takedown from «المنشورة»)');
    });
  }

  test('the kind swap is not vacuous: each kind\'s key asked as another kind is NO ROW (a wrong-table read would answer holds)', async () => {
    await world();
    const M = await moderator();
    const its = {};
    for (const kind of KINDS) its[kind] = await item(kind);
    for (const kind of KINDS) {
      for (const other of KINDS) {
        if (other === kind) continue;
        // A uuid key asked of another uuid-keyed table is no row; the complaint's case number is not a uuid, so it is asked only as itself and the uuid kinds are asked it as nothing.
        if (kind === 'complaint' || other === 'complaint') continue;
        assert.equal(await ask(M, other, its[kind].key, KIND[kind].seen), null, `${kind}'s key asked as ${other}`);
      }
    }
  });

  test('a withdrawn item is no row for the four content kinds (their doors answer 404 for it), and the report and the verification have no such state', async () => {
    await world();
    const M = await moderator();
    for (const kind of ['listing', 'property', 'ad', 'request']) {
      const k = await item(kind);
      assert.equal(await ask(M, kind, k.key, 'pending'), 'holds', `CONTROL ${kind}`);
      await KIND[kind].withdraw(k);
      assert.equal(await ask(M, kind, k.key, 'pending'), null, `${kind} withdrawn`);
    }
  });

  test('a project is compared on ANY live row, not only the three states its door admits: one that moved on to «inProgress» is `changed` (409 state_changed), where the door alone says 404', async () => {
    await world();
    const M = await moderator();
    const k = await item('request');
    await db.query("UPDATE requests SET status = 'open', published_at = now() WHERE id = $1", [k.id]);
    await db.query("UPDATE requests SET status = 'inProgress' WHERE id = $1", [k.id]);
    assert.equal(await ask(M, 'request', k.key, 'open'), 'changed');
    assert.equal(await ask(M, 'request', k.key, 'inProgress'), 'holds');
  });

  test('a project a MODERATOR CANCELLED (0533, MC-S2: closed, hidden by the cancel, marked) is a row and answers `changed`: the colleague who cancelled it acted. One its CUSTOMER withdrew is still no row', async () => {
    await world();
    const A = await moderator(), B = await moderator();
    const k = await item('request');
    await KIND.request.press(A, k, 'open');                                  // published
    assert.equal(await ask(B, 'request', k.key, 'open'), 'holds', 'CONTROL: published, as B saw it');
    await KIND.request.press(A, k, 'rejected');                              // a PUBLISHED project refused, with its reason: CANCELLED
    const row = (await db.query('SELECT status::text AS s, deleted_at IS NOT NULL AS hidden, cancelled_by_moderator_at IS NOT NULL AS marked FROM requests WHERE id = $1', [k.id])).rows[0];
    assert.deepEqual(row, { s: 'closed', hidden: true, marked: true }, 'CONTROL: the cancel made it closed, hidden and marked');
    assert.equal(await ask(B, 'request', k.key, 'open'), 'changed', 'B saw it open: a colleague cancelled it');
    assert.equal(await ask(B, 'request', k.key, 'pending'), 'changed', 'B saw it waiting (a project sent back to review): a colleague cancelled it');
    assert.equal(await ask(B, 'request', k.key, 'closed'), 'holds', 'a press that saw it closed holds: the door answers its own 404');
    assert.equal(await ask(B, 'request', k.key, 'rejected', 'rejected'), 'changed', 'and a decision of his own asks for a state a cancelled project never holds');
    const w = await item('request');
    await KIND.request.press(A, w, 'open');
    await KIND.request.withdraw(w);                                           // the customer's own withdrawal: deleted, not marked
    assert.equal(await ask(B, 'request', w.key, 'open'), null, 'a project its customer withdrew is no row: the door answers 404');
  });
});

// ======================================================================================================================================
describe('N  `p_seen` NULL is «not asked»: holds, and no lock is taken', () => {
  for (const kind of KINDS) {
    test(`${kind}: a press that said nothing is let through even on an item a colleague moved, and it does not wait for a lock another transaction holds`, async () => {
      await world();
      const M1 = await moderator(), M2 = await moderator();
      const k = await item(kind);
      await KIND[kind].press(M2, k);
      assert.equal(await ask(M1, kind, k.key, null), 'holds', 'not asked');
      // The row is locked by an owner transaction: a NULL `p_seen` must not wait for it (a lock taken before the NULL test would hang here to the 1 s timeout).
      const table = { listing: ['listings', 'id'], property: ['properties', 'id'], ad: ['sponsored_ads', 'id'], request: ['requests', 'id'], report: ['reports', 'id'], verification: ['verification_requests', 'account_id'], complaint: ['complaints', 'case_number'] }[kind];
      await db.query('BEGIN');
      try {
        await db.query(`SELECT 1 FROM ${table[0]} WHERE ${table[1]} = $1 FOR UPDATE`, [k.key]);
        const answered = await asMod(M1, async (c) => { await c.query("SET LOCAL lock_timeout = '1s'"); return (await c.query('SELECT moderation_state_holds($1,$2,NULL) AS v', [kind, k.key])).rows[0].v; }, { commit: false });
        assert.equal(answered, 'holds');
        const waited = await refusalOf(() => asMod(M1, async (c) => { await c.query("SET LOCAL lock_timeout = '1s'"); return c.query('SELECT moderation_state_holds($1,$2,$3)', [kind, k.key, KIND[kind].seen]); }, { commit: false }));
        assert.equal(waited?.code, '55P03', 'CONTROL: a press that DID say what it saw waits at the row, so the lock is real');
      } finally { await db.query('ROLLBACK'); }
    });
  }
});

// ======================================================================================================================================
describe('S  `same`: it holds exactly what he asks for AND he decided it: a press that landed, its answer lost', () => {
  for (const kind of ['listing', 'property', 'ad', 'request', 'report', 'verification']) {
    test(`${kind}: his own decision stored, the same press again from the row he still sees: same; a COLLEAGUE's equal decision, or a different one of his own, is changed`, async () => {
      await world();
      const M1 = await moderator(), M2 = await moderator();
      const spec = KIND[kind];
      const a = await item(kind);
      await spec.press(M1, a);
      const stored = await stateOf(kind, a);
      assert.equal(stored, spec.moved);
      assert.equal(await ask(M1, kind, a.key, spec.seen, stored), 'same', 'his earlier press landed: same');
      assert.equal(await ask(M2, kind, a.key, spec.seen, stored), 'changed', 'WRONG PICK: the same words, decided by M1: for M2 somebody else decided');
      const other = { listing: 'rejected', property: 'approved', ad: 'rejected', request: 'rejected', report: 'dismissed', verification: 'rejected' }[kind];
      assert.equal(await ask(M1, kind, a.key, spec.seen, other), 'changed', 'he asks for something other than what he stored');
      assert.equal(await ask(M1, kind, a.key, spec.seen, null), 'changed', 'asking for nothing is not asking for what he stored');
      assert.equal(await ask(M1, kind, a.key, stored, stored), 'holds', 'CONTROL: holds comes before same');
    });
  }

  test('a verdict the SYSTEM gave (a registry answer, no decider) is nobody\'s: not `same` for any moderator', async () => {
    await world();
    const M = await moderator();
    const a = await item('verification');
    await KIND.verification.press(M, a);
    await db.query('UPDATE verification_requests SET decided_by = NULL WHERE account_id = $1', [a.id]);
    assert.equal(await ask(M, 'verification', a.key, 'pending', 'verified'), 'changed');
  });
});

// ======================================================================================================================================
describe('D  a published project the caller CANCELLED through the request door, refused again: `same` only for that moderator, through that door, with that decision', () => {
  // The lead, 5 Dec 2026 (step 3 of Q3-a, decision 2). The request door's cancel (0533) writes `reviewed_by = me, reviewed_at = now()` and, in the same transaction, `project_cancel_by_moderator` writes
  // `cancelled_by_moderator_at = now()`: ONE clock. So a cancelled row whose mark equals its `reviewed_at` AND whose `reviewed_by` is the caller is the caller's own refusal through THIS door. The report door's
  // takedown never writes `reviewed_at`, so there it is the earlier approval's, and the pair does not meet.
  const reportTakedown = async (mod, k) => {
    const reporter = await account('مبلّغ');
    const rid = (await db.query(`INSERT INTO reports (reporter_id, reported_id, kind, content_id, reason, content_summary) VALUES ($1, $2, 'askedService', $3, 'offensive', 'محتوى مسيء') RETURNING id`, [reporter, k.owner, k.id])).rows[0].id;
    await asMod(mod, (c) => c.query(`SELECT report_resolve($1, 'resolved'::report_status, 'مسيء', true)`, [rid]));
  };
  const cancelRow = async (k) => (await db.query(
    `SELECT status::text AS s, cancelled_by_moderator_at IS NOT NULL AS marked, reviewed_by AS by, reviewed_at = cancelled_by_moderator_at AS one_clock FROM requests WHERE id = $1`, [k.id])).rows[0];

  test('A approves and then refuses (the cancel): the refusal again, as he saw it open or waiting, is `same`; B\'s equal refusal is `changed`; A\'s own APPROVAL is `changed`; asking for nothing is `changed`', async () => {
    await world();
    const A = await moderator(), B = await moderator();
    const k = await item('request');
    await KIND.request.press(A, k, 'open');
    await KIND.request.press(A, k, 'rejected');
    assert.deepEqual(await cancelRow(k), { s: 'closed', marked: true, by: A, one_clock: true }, 'CONTROL: the cancel is A\'s, through the request door, from one clock');
    assert.equal(await ask(A, 'request', k.key, 'open', 'rejected'), 'same', 'his refusal landed and its answer was lost');
    assert.equal(await ask(A, 'request', k.key, 'pending', 'rejected'), 'same', 'the same, from the row of a project that was sent back to waiting');
    assert.equal(await ask(B, 'request', k.key, 'open', 'rejected'), 'changed', 'WRONG PICK (b): the same words from a colleague: somebody else cancelled it');
    assert.equal(await ask(B, 'request', k.key, 'pending', 'rejected'), 'changed');
    assert.equal(await ask(A, 'request', k.key, 'open', 'open'), 'changed', 'WRONG PICK (d): A cancelled it and now presses APPROVE: not the decision he made');
    assert.equal(await ask(A, 'request', k.key, 'pending', 'open'), 'changed');
    assert.equal(await ask(A, 'request', k.key, 'open', null), 'changed', 'asking for nothing is not asking for what he did');
    assert.equal(await ask(A, 'request', k.key, 'closed', 'rejected'), 'holds', 'CONTROL: a press that saw it closed holds (the door then answers its own 404): the order is unchanged');
  });

  test('a cancel the REPORT door made is nobody\'s refusal in this queue: `changed` for the moderator who approved the project, for the one who resolved the report, and for the one who is both', async () => {
    await world();
    const A = await moderator(), B = await moderator();
    // (c) A approved it; B resolved the report with a takedown.
    const k1 = await item('request');
    await KIND.request.press(A, k1, 'open');
    await reportTakedown(B, k1);
    assert.deepEqual(await cancelRow(k1), { s: 'closed', marked: true, by: A, one_clock: false }, 'CONTROL: the report door cancelled it and left A\'s approval as the last review: the pair does not meet');
    assert.equal(await ask(A, 'request', k1.key, 'open', 'rejected'), 'changed', 'WRONG PICK (c): A, whose name is on the row, never refused it here');
    assert.equal(await ask(B, 'request', k1.key, 'open', 'rejected'), 'changed', 'B resolved the report, not the request');
    // A approved it AND resolved the report: even then it is not a refusal he pressed in the request queue.
    const k2 = await item('request');
    await KIND.request.press(A, k2, 'open');
    await reportTakedown(A, k2);
    assert.deepEqual(await cancelRow(k2), { s: 'closed', marked: true, by: A, one_clock: false });
    assert.equal(await ask(A, 'request', k2.key, 'open', 'rejected'), 'changed', 'WRONG PICK (c): approver AND resolver is still not the cancel\'s author through this door');
    // B approved it; A resolved the report.
    const k3 = await item('request');
    await KIND.request.press(B, k3, 'open');
    await reportTakedown(A, k3);
    assert.equal(await ask(A, 'request', k3.key, 'open', 'rejected'), 'changed');
    assert.equal(await ask(B, 'request', k3.key, 'open', 'rejected'), 'changed');
  });

  test('each leg of the key is needed: with the row\'s pair broken (the review time off the mark, gone, or another decider) the refusal is `changed`', async () => {
    await world();
    const A = await moderator(), B = await moderator();
    const k = await item('request');
    await KIND.request.press(A, k, 'open');
    await KIND.request.press(A, k, 'rejected');
    assert.equal(await ask(A, 'request', k.key, 'open', 'rejected'), 'same', 'CONTROL: unbroken');
    await db.query("UPDATE requests SET reviewed_at = reviewed_at - interval '1 second' WHERE id = $1", [k.id]);
    assert.equal(await ask(A, 'request', k.key, 'open', 'rejected'), 'changed', 'the review time one second off the mark');
    await db.query('UPDATE requests SET reviewed_at = NULL WHERE id = $1', [k.id]);
    assert.equal(await ask(A, 'request', k.key, 'open', 'rejected'), 'changed', 'no review time at all: NULL is not the mark');
    await db.query('UPDATE requests SET reviewed_at = cancelled_by_moderator_at, reviewed_by = $2 WHERE id = $1', [k.id, B]);
    assert.equal(await ask(A, 'request', k.key, 'open', 'rejected'), 'changed', 'the pair meets but the decider is B');
    await db.query('UPDATE requests SET reviewed_by = NULL WHERE id = $1', [k.id]);
    assert.equal(await ask(A, 'request', k.key, 'open', 'rejected'), 'changed', 'no decider at all');
  });
});

// ======================================================================================================================================
describe('C  the complaint: a closed case passes through, an open one that moved is changed, same is the door\'s own test plus the decider', () => {
  test('an open case moved by a colleague is changed; by himself, with the same action and note, same; with another action or another note, changed', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const c = await item('complaint');
    assert.equal(await ask(M1, 'complaint', c.key, 'received'), 'holds', 'CONTROL');
    await KIND.complaint.press(M1, c, 'inReview', 'underStudy', 'قيد الدراسة');
    assert.equal(await ask(M1, 'complaint', c.key, 'received', 'inReview', 'underStudy', 'قيد الدراسة'), 'same', 'his own move landed');
    assert.equal(await ask(M1, 'complaint', c.key, 'received', 'inReview', 'underStudy', null), 'same', 'no note sent keeps the note the complainant reads: the door\'s own equality');
    assert.equal(await ask(M2, 'complaint', c.key, 'received', 'inReview', 'underStudy', 'قيد الدراسة'), 'changed', 'WRONG PICK: a colleague\'s equal move is somebody else\'s');
    assert.equal(await ask(M1, 'complaint', c.key, 'received', 'inReview', 'clarificationRequested', 'قيد الدراسة'), 'changed', 'another action on the same status is a new stage, not a replay');
    assert.equal(await ask(M1, 'complaint', c.key, 'received', 'inReview', 'underStudy', 'ملاحظة أخرى'), 'changed', 'another note is a new stage, not a replay');
    assert.equal(await ask(M1, 'complaint', c.key, 'received', 'awaitingComplainant', 'clarificationRequested', 'سؤال'), 'changed', 'another status');
    assert.equal(await ask(M1, 'complaint', c.key, 'inReview', 'inReview', 'underStudy', 'قيد الدراسة'), 'holds', 'CONTROL: the row he saw');
  });

  test('a CLOSED case passes through whatever it was seen as (holds), so the door\'s own case_closed and its quiet no-op keep their order and their sentence', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const c = await item('complaint');
    // Closed «دون إجراء»: «لم يثبت وجود مخالفة» is why nothing was done, the one closure it fits (0581).
    await KIND.complaint.press(M1, c, 'rejected', 'noViolationFound', 'لا مخالفة');
    assert.equal(await stateOf('complaint', c), 'rejected');
    for (const seen of ['received', 'inReview', 'rejected']) {
      assert.equal(await ask(M2, 'complaint', c.key, seen, 'inReview', 'underStudy'), 'holds', `closed, seen ${seen}`);
      assert.equal(await ask(M1, 'complaint', c.key, seen, 'rejected', 'noViolationFound', 'لا مخالفة'), 'holds', `closed, his own closure again, seen ${seen}: the door's no-op, not same`);
    }
  });

  test('the case number is read as the door reads it: trimmed and upper-cased', async () => {
    await world();
    const M = await moderator();
    const c = await item('complaint');
    assert.equal(await ask(M, 'complaint', `  ${c.key.toLowerCase()} `, 'received'), 'holds');
  });

  test('the decider of an open case is the latest PUBLIC platform stage: the tie\'s internal admission and the complainant\'s own stages do not take it', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const c = await item('complaint');
    await KIND.complaint.press(M1, c, 'inReview', 'underStudy', 'قيد الدراسة');
    // A later internal stage written by M2 (the register's admission of a tie is `public = false`): it does not make M2 the decider.
    const id = (await db.query('SELECT id FROM complaints WHERE case_number = $1', [c.key])).rows[0].id;
    await db.query(`SELECT complaint_stage($1, 'inReview'::complaint_status, 'none'::complaint_action, 'platform'::complaint_actor, 'داخلي', false, $2)`, [id, M2]);
    assert.equal(await ask(M1, 'complaint', c.key, 'received', 'inReview', 'underStudy', 'قيد الدراسة'), 'same');
    assert.equal(await ask(M2, 'complaint', c.key, 'received', 'inReview', 'underStudy', 'قيد الدراسة'), 'changed');
  });
});

// ======================================================================================================================================
describe('L  the lock: a late press WAITS for the colleague\'s commit, then reads his status; the check and the door\'s write are one step', () => {
  for (const kind of KINDS) {
    test(`${kind}: M2's helper call (the racing call itself) is blocked while M1's transaction holds the row, and answers changed after M1 commits`, async () => {
      await world();
      const M1 = await moderator(), M2 = await moderator();
      const spec = KIND[kind];
      const k = await item(kind);
      // M1's transaction: the helper (taking the row), then the door that decides, NOT yet committed.
      await app.query('BEGIN');
      await app.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`, [M1, sessionOf.get(M1)]);
      assert.equal((await app.query('SELECT moderation_state_holds($1,$2,$3) AS v', [kind, k.key, spec.seen])).rows[0].v, 'holds');
      const door = {
        listing: ['SELECT listing_review($1, $2::moderation_status, NULL, 30)', [k.id, 'approved']], property: [`SELECT property_review($1, $2::moderation_status, 'x', 30)`, [k.id, 'rejected']],
        ad: ['SELECT ad_review($1, $2::moderation_status, NULL, 30)', [k.id, 'approved']], request: ['SELECT request_review($1, $2::request_status, NULL)', [k.id, 'open']],
        report: [`SELECT report_resolve($1, $2::report_status, 'تم', false)`, [k.id, 'resolved']],
        verification: ['SELECT verification_decide($1, 1, $2::verification_status, NULL)', [k.id, 'verified']],
        complaint: ['SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, NULL)', [k.id, 'inReview', 'underStudy']],
      }[kind];
      await app.query(door[0], door[1]);
      // M2 asks on the other connection: the call must NOT answer while M1 holds the row.
      await app2.query('BEGIN');
      await app2.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`, [M2, sessionOf.get(M2)]);
      let answered = null;
      const late = app2.query('SELECT moderation_state_holds($1,$2,$3) AS v', [kind, k.key, spec.seen]).then((r) => { answered = r.rows[0].v; return answered; });
      // Wait until the database itself says a lock request is waiting (pg_locks, not pg_stat_activity: another role's wait_event is hidden from a non-superuser).
      let blocked = false;
      for (let i = 0; i < 50 && !blocked; i++) {
        blocked = Number((await db.query("SELECT count(*) AS n FROM pg_locks WHERE NOT granted")).rows[0].n) > 0;
        if (!blocked) await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(blocked, 'M2\'s call was never seen waiting for a lock: it did not take the row (a helper without FOR UPDATE passes the check at once and the DOOR waits instead)');
      assert.equal(answered, null, 'it answered before M1 committed');
      await app.query('COMMIT');
      assert.equal(await late, 'changed', 'after the colleague\'s commit M2 reads HIS status, not the one he saw');
      await app2.query('ROLLBACK');
    });
  }
});

// ======================================================================================================================================
describe('W  it writes nothing, in any branch', () => {
  test('holds, changed, same, no row and not asked leave every notice, outbox row and item column as they were', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const rows = {};
    for (const kind of KINDS) { rows[kind] = await item(kind); await KIND[kind].press(M1, rows[kind]); }
    const snapshot = async () => JSON.stringify({
      n: (await db.query('SELECT count(*)::int AS n FROM notifications')).rows[0].n, o: (await db.query('SELECT count(*)::int AS n FROM outbox')).rows[0].n,
      t: (await db.query(`SELECT (SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM listings l) AS l, (SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM reports r) AS r,
                                 (SELECT jsonb_agg(to_jsonb(v) ORDER BY account_id) FROM verification_requests v) AS v, (SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM complaints c) AS c,
                                 (SELECT count(*)::int FROM complaint_timeline) AS tl`)).rows[0] });
    const before = await snapshot();
    for (const kind of KINDS) {
      const k = rows[kind], spec = KIND[kind];
      await ask(M1, kind, k.key, spec.seen, spec.moved, spec.action ?? null);     // same
      await ask(M2, kind, k.key, spec.seen, spec.moved, spec.action ?? null);     // changed
      await ask(M2, kind, k.key, null);                                          // not asked
      await ask(M2, kind, kind === 'complaint' ? 'MK-2026-999999' : randomUUID(), spec.seen);   // no row
    }
    assert.equal(await snapshot(), before);
  });
});

// ======================================================================================================================================
describe('M  file against file: one function, its volatility, its search path, its grants', () => {
  test('exactly one overload; a VOLATILE definer with its search path pinned; EXECUTE for the app and nobody else; the migration says it writes nothing and names its caller', async () => {
    const fn = (await db.query(`SELECT p.oid, p.prosecdef, p.provolatile, p.proconfig, pg_get_function_arguments(p.oid) AS args, p.prorettype::regtype::text AS ret,
        has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app_exec, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker_exec,
        has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro_exec, has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec
      FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'moderation_state_holds'`)).rows;
    assert.equal(fn.length, 1, 'one overload');
    const [f] = fn;
    assert.deepEqual([f.prosecdef, f.provolatile, f.ret], [true, 'v', 'text'], 'a definer, VOLATILE (it takes a row lock), answering text');
    assert.deepEqual(f.proconfig, ['search_path=public']);
    assert.deepEqual([f.app_exec, f.worker_exec, f.ro_exec, f.public_exec], [true, false, false, false]);
    assert.equal(f.args, 'p_kind text, p_key text, p_seen text, p_want text DEFAULT NULL::text, p_action text DEFAULT NULL::text, p_note text DEFAULT NULL::text');
    // The code, not its comments (the header names FOR UPDATE and the doors it explains).
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n');
    assert.equal((sql.match(/FOR UPDATE;/g) ?? []).length, 7, 'every one of the seven branches takes the row the door locks first');
    // The body only (the COMMENT and the header name what it does not do), with each line's trailing comment cut.
    const body = sql.slice(sql.indexOf('AS $$'), sql.indexOf('END $$;')).split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
    assert.ok(body.length > 500, 'the body was found');
    assert.ok(!/\b(INSERT|UPDATE|DELETE|TRUNCATE|PERFORM|EXECUTE)\b/.test(body.replace(/FOR UPDATE;/g, ';')), 'it writes nothing, calls nothing and runs no dynamic SQL');
    // The doors it sits in front of are not restated here: this migration creates one function and replaces none.
    assert.equal((sql.match(/CREATE (OR REPLACE )?FUNCTION/g) ?? []).length, 1);
    assert.ok(!/CREATE OR REPLACE/.test(sql), 'a replaced definer loses its grants; this one is new');
  });
});
