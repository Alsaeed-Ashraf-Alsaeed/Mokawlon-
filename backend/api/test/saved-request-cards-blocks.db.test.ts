// منصة مقاولون — W-8h against the schema: the website's saved projects leave out a project whose customer the visitor
// blocked. The site reads the cards as nobody and hands core the visitor's blocked accounts (M1, read as the visitor), so
// what is tested is the statement the site issues, as the app role, with those accounts; and the column's premise —
// `customer_id` is NOT NULL, which is what lets `<> ALL` keep every project of a customer not named.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { requestCardsByIds } from '../../core/src/saved-cards.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: two customers.
const C = '+966552160369', D = '+966552160370';
const PHONES = [C, D];
const who: Record<'c' | 'd', string> = { c: '', d: '' };
/** C's project on the open board, C's on the closed tab, D's on the open board. */
const P: Record<'cOpen' | 'cClosed' | 'd', string> = { cOpen: '', cClosed: '', d: '' };

async function clean(): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    for (const [k, phone] of [['c', C], ['d', D]] as const) {
      who[k] = (await owner.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
        [phone, k === 'c' ? 'عميل محجوب' : 'عميل آخر'])).rows[0].id as string;
    }
    const project = async (by: string, status: string, key: string) => (await owner!.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
       VALUES ($1, $2, 'ترميم واجهة', $3, now(), now()) RETURNING id`, [by, `w8h-${key}-${process.pid}`, status])).rows[0].id as string;
    P.cOpen = await project(who.c, 'open', 'c-open');
    P.cClosed = await project(who.c, 'closed', 'c-closed');
    P.d = await project(who.d, 'open', 'd');
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

/** The cards, read as the site reads them: the app role, as nobody, in the ids' order. */
async function cards(blocked: string[]): Promise<string[]> {
  const db = { query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await pool!.query(sql, params as unknown[])).rows as Record<string, unknown>[] }) };
  const ids = [P.cOpen, P.d, P.cClosed];
  const got = (await requestCardsByIds(db, ids, blocked)).map((c) => c.id);
  return got.map((id) => (Object.keys(P) as (keyof typeof P)[]).find((k) => P[k] === id) ?? id);
}

describe('W-8h: a saved project whose customer the visitor blocked is not drawn', () => {
  test('C blocked: both of C\'s projects left out, D\'s drawn; D blocked: the other way round', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await cards([who.c]), ['d']);
    assert.deepEqual(await cards([who.d]), ['cOpen', 'cClosed']);
    assert.deepEqual(await cards([who.c, who.d]), []);
  });

  test('THE CONTROL: nobody blocked, or an account that posted none of them — all three, in the order saved', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await cards([]), ['cOpen', 'd', 'cClosed']);
    assert.deepEqual(await cards(['01890a5d-ac96-774b-bcce-ffffffffff09']), ['cOpen', 'd', 'cClosed']);
  });

  test('the premise of `<> ALL`: requests.customer_id is NOT NULL, so a project with no customer cannot fall out', async (t) => {
    if (needDb(t)) return;
    const { rows } = await owner!.query(
      "SELECT attnotnull FROM pg_attribute WHERE attrelid = 'requests'::regclass AND attname = 'customer_id'");
    assert.deepEqual(rows, [{ attnotnull: true }]);
  });
});
