// منصة مقاولون — W-8e: a project whose customer is deleted or suspended (`owner_visible` false) takes no quote, whoever
// files it (0341; the W-8d review's F1). D13 reads `requests` as the caller, where row security's moderator arm admits
// such a project, so an elevated moderator with a contractor profile filed on one. Held through the call the API makes
// (withActor, then core's fileQuote), for a new quote and for a refile of one filed before the project was hidden, and
// at the gate itself: an insert as that moderator, past core, is refused, and the loader still carries one.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { withActor } from '../../core/src/actor.ts';
import { fileQuote } from '../../core/src/application-write.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: the customer, the moderator who is a
// contractor, and another contractor.
const C = '+966552160357', M = '+966552160358', V = '+966552160359';
type Who = { id: string; session: string };
const who: Record<'c' | 'm' | 'v', Who> = { c: { id: '', session: '' }, m: { id: '', session: '' }, v: { id: '', session: '' } };

async function clean(): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[C, M, V]]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const one = async (sql: string, args: unknown[] = []) => (await owner!.query(sql, args)).rows[0];

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    for (const [k, phone, name] of [['c', C, 'عميل'], ['m', M, 'مشرف مقاول'], ['v', V, 'مقاول آخر']] as const) {
      const id = (await one('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).id;
      const session = (await one(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
        VALUES ($1, gen_random_uuid(), gen_random_bytes(32), now() + interval '1 hour') RETURNING id`, [id])).id;
      who[k] = { id: String(id), session: String(session) };
    }
    for (const k of ['m', 'v'] as const) await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who[k].id]);
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [who.m.id]);
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
      [who.m.id, who.m.session]);
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

/** A fresh open project of the customer's for each test, so no test meets another's quote; gone with the accounts. */
let made = 0;
const project = async (hidden = false): Promise<string> => {
  const id = String((await one(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [who.c.id, `w8e-${Date.now()}-${++made}`])).id);
  if (hidden) await hide(id, true);
  return id;
};
/** The state a suspension leaves, set as the owner on a customer who can still sign in. */
const hide = (id: string, hidden: boolean) => owner!.query('UPDATE requests SET owner_visible = $2 WHERE id = $1', [id, !hidden]);
/** D13 as the API calls it, and whether the caller is an elevated moderator in that same transaction. */
const quote = (w: Who, request: string, message: string, price: number) =>
  withActor(pool!, { role: 'user', accountId: w.id, sessionId: w.session }, async (tx) => ({
    moderator: (await tx.query('SELECT app_is_moderator() AS m')).rows[0].m as boolean,
    ...(await fileQuote(tx, request, { message, price })),
  }));
const stored = async (request: string, w: Who) => (await owner!.query(
  'SELECT message, price::text AS price FROM applications WHERE request_id = $1 AND contractor_id = $2', [request, w.id])).rows;

describe('W-8e: a hidden customer\'s project takes no quote', () => {
  test('CONTROL — the moderator files on a shown project, and another contractor finds the hidden one unknown', async (t) => {
    if (needDb(t)) return;
    const shown = await project(), hidden = await project(true);
    const filed = await quote(who.m, shown, 'عرض على مشروع ظاهر', 1000);
    assert.deepEqual([filed.moderator, filed.outcome], [true, 'filed'], 'the moderator is elevated and may file where everyone may');
    assert.deepEqual((await quote(who.v, hidden, 'عرض', 1000)).outcome, 'unknown_request', 'row security hides it from a contractor');
    assert.deepEqual(await stored(hidden, who.v), []);
  });

  test('a new quote on a hidden project, by an elevated moderator who is a contractor: unknown_request, nothing stored', async (t) => {
    if (needDb(t)) return;
    const hidden = await project(true);
    // CONTROL: row security admits the hidden project to this session, so what is refused, core refuses.
    const seen = await withActor(pool!, { role: 'user', accountId: who.m.id, sessionId: who.m.session }, async (tx) =>
      (await tx.query('SELECT count(*)::int AS n FROM requests WHERE id = $1', [hidden])).rows[0].n);
    assert.equal(seen, 1, 'control: the moderator cannot read the hidden project, so this proves nothing');
    const out = await quote(who.m, hidden, 'عرض على مشروع مخفي', 1000);
    assert.deepEqual([out.moderator, out.outcome], [true, 'unknown_request']);
    assert.deepEqual(await stored(hidden, who.m), []);
    assert.equal((await one('SELECT applications_count FROM requests WHERE id = $1', [hidden])).applications_count, 0);
  });

  test('a refile of a quote filed while the project was shown, after it is hidden: unknown_request, and the terms stand', async (t) => {
    if (needDb(t)) return;
    const later = await project();
    const first = await quote(who.m, later, 'العرض الأول', 1500);
    assert.equal(first.outcome, 'filed');
    await hide(later, true);
    const out = await quote(who.m, later, 'عرض معدل', 900);
    assert.deepEqual([out.moderator, out.outcome], [true, 'unknown_request']);
    assert.deepEqual(await stored(later, who.m), [{ message: 'العرض الأول', price: '1500.00' }], 'the refile changed the stored quote');
  });

  test('the gate: an insert as the moderator, past core, is refused; the loader still carries one', async (t) => {
    if (needDb(t)) return;
    const shown = await project(), hidden = await project(true);
    const insert = 'INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, $3, 100)';
    const err = await withActor(pool!, { role: 'user', accountId: who.m.id, sessionId: who.m.session }, (tx) =>
      tx.query(insert, [hidden, who.m.id, 'مباشر'])).then(() => null, (e: { code?: string; constraint?: string }) => e);
    assert.ok(err !== null, 'the insert landed');
    assert.deepEqual([err!.code, err!.constraint], ['23514', 'quote_project_shown'], 'refused, but not by the flag');
    assert.deepEqual(await stored(hidden, who.m), []);
    // The same insert on the shown project lands, so the refusal above is the flag's (the CONTROL).
    await withActor(pool!, { role: 'user', accountId: who.m.id, sessionId: who.m.session }, (tx) =>
      tx.query(insert, [shown, who.m.id, 'مباشر']));
    assert.equal((await stored(shown, who.m)).length, 1);
    // The loader, past the gate's ETL bypass: a quote filed before the suspension is carried.
    await owner!.query('BEGIN');
    try {
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      await owner!.query(insert, [hidden, who.v.id, 'من التحميل']);
      await owner!.query('COMMIT');
    } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    assert.deepEqual(await stored(hidden, who.v), [{ message: 'من التحميل', price: '100.00' }]);
  });
});
