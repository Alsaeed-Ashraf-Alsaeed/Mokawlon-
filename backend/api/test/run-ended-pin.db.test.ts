// منصة مقاولون — the three switches an owner's list draws refuse ON over exactly the run their sweep and their board
// call over (rev11's weak point 2 and S-a on SWITCH-RUN).
//
// `RUN_ENDED_SQL` (core/src/listing-write.ts) is a SPELLING of three things nothing else held equal to it:
// `retire_expired_listings`' WHERE (0090) and `retire_expired_ads`' (0349), each less `is_active`, and the complement
// of the board views' `expires_at IS NULL OR expires_at > now()` (listings_live, properties_live, sponsored_ads_live).
// So this is held by VALUE, not by text: over a grid of states — status × run (never ending, ended, just ended, ending
// soon, going) × switched on or off — the rows each sweep would switch off (run as the worker, in a transaction rolled back) are the rows its
// door refuses ON that are switched on, and among approved rows switched on the door refuses exactly what the board
// hides. Properties have no run sweep (the worker's reads the licence), so theirs is held to the board alone.
//
// And all three are held to the grid's own definition, written out below and not read from any of them: an approved
// row whose run has ended, switched on or off. Four per table.
//
// THE LINE HAS A CELL ON EACH SIDE OF IT, five minutes away (rev11's PP-b). With cells only years and a month from now,
// a sweep given a day's grace still agreed with the door and the board on every cell, and the pin passed 3/3. Five
// minutes is closer than a day-granular comparison or a time zone's hours, the drifts that would matter, and far
// enough that a slow run does not carry `soon` across the line before its door is asked.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { setAvailability } from '../../core/src/listing-write.ts';
import { setPropertyFlags } from '../../core/src/property-write.ts';
import { setAdActive } from '../../core/src/ad-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let worker: pg.Pool | null = null, app: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170352';
const CITY = 14, REGION = 1;
let A = { id: '', sessionId: '' };

const clean = () => owner!.query('DELETE FROM accounts WHERE phone = $1', [SELLER]);
before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    app = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await worker.query('SELECT 1');
    await clean();
    const id = (await owner.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع', true) RETURNING id`, [SELLER])).rows[0].id as string;
    const sessionId = (await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() + interval '1 day') RETURNING id`, [id])).rows[0].id as string;
    A = { id, sessionId };
  } catch (err) {
    worker = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && worker) await clean(); } finally { await worker?.end(); await app?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (worker) return false;
  t.skip(`no database: ${why}`); return true;
}

const asSeller = <T>(f: (tx: never) => Promise<T>) =>
  withActor(app!, { role: 'user', accountId: A.id, sessionId: A.sessionId }, f as never) as Promise<T>;

// THE GRID. `ended` is far in the past so that each sweep, which takes its oldest first under a limit, reaches it;
// `just` ended five minutes ago and `soon` ends in five, so the threshold itself is held (see `swept` for the limit).
const STATUSES = ['pending', 'approved', 'rejected'] as const;
const RUNS = { never: null, ended: '2000-01-01T00:00:00Z', just: 'five minutes ago', soon: 'in five minutes', going: 'in a month' } as const;
type Cell = { id: string; status: string; run: keyof typeof RUNS; active: boolean };
const grid = () => STATUSES.flatMap((status) => (Object.keys(RUNS) as (keyof typeof RUNS)[])
  .flatMap((run) => [true, false].map((active) => ({ status, run, active }))));
/** The grid's own answer, not any of the three's: approved, and its run over. */
const overByDefinition = (c: Cell) => c.status === 'approved' && (c.run === 'ended' || c.run === 'just');
const name = (c: Cell) => `${c.status}/${c.run}/${c.active ? 'on' : 'off'}`;

/** Each cell's state, written as the owner after the row exists. */
async function setState(table: string, c: Omit<Cell, 'id'>, id: string): Promise<void> {
  await owner!.query(
    `UPDATE ${table} SET status = $2::moderation_status, reviewed_at = now(), is_active = $4,
            expires_at = CASE $3::text WHEN 'never' THEN NULL WHEN 'ended' THEN $5::timestamptz
                                       WHEN 'just' THEN now() - interval '5 minutes' WHEN 'soon' THEN now() + interval '5 minutes'
                                       ELSE now() + interval '30 days' END
      WHERE id = $1`, [id, c.status, c.run, c.active, RUNS.ended]);
}

async function listings(): Promise<Cell[]> {
  const cells: Cell[] = [];
  for (const c of grid()) {
    const t = `pin-l-${Date.now()}-${cells.length}`;
    await owner!.query('BEGIN');
    const id = (await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
      VALUES ($1, $2, 'خلاطة خرسانة', 'cement', 'sale', 'sale', 1) RETURNING id`, [A.id, t])).rows[0].id as string;
    await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)`, [id, `https://x/${t}.webp`]);
    await owner!.query('COMMIT');
    await setState('listings', c, id);
    cells.push({ id, ...c });
  }
  return cells;
}
async function properties(): Promise<Cell[]> {
  const cells: Cell[] = [];
  for (const c of grid()) {
    const t = `pin-p-${Date.now()}-${cells.length}`;
    await owner!.query('BEGIN');
    const id = (await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id,
        price, area, ad_license_number, ad_license_expiry)
      VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', $3, $4, 2500000, 400, '7200012345', (now() AT TIME ZONE 'Asia/Riyadh')::date + 365)
      RETURNING id`, [A.id, t, CITY, REGION])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, 1, $2), ($1, 2, $3), ($1, 3, $4)`,
      [id, `https://x/${t}1.webp`, `https://x/${t}2.webp`, `https://x/${t}3.webp`]);
    await owner!.query('COMMIT');
    await setState('properties', c, id);
    cells.push({ id, ...c });
  }
  return cells;
}
async function ads(): Promise<Cell[]> {
  const cells: Cell[] = [];
  for (const c of grid()) {
    const id = (await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, is_active)
      VALUES ($1, $2, 'مؤسسة الإنشاءات', 'تفاصيل', 'offering', true) RETURNING id`, [A.id, `pin-a-${Date.now()}-${cells.length}`])).rows[0].id as string;
    await setState('sponsored_ads', c, id);
    cells.push({ id, ...c });
  }
  return cells;
}

/** What a sweep would switch off of these rows, as the worker, undone. */
async function swept(sweep: string, cells: Cell[]): Promise<Set<string>> {
  const c = await worker!.connect();
  try {
    await c.query('BEGIN');
    const rows = (await c.query(`SELECT id FROM ${sweep}(200)`)).rows;
    // CONTROL: the sweep took fewer than its limit, so a `just` cell it left was not left by the limit. It takes its
    // oldest first, and `just` is the newest run it may take.
    assert.ok(rows.length < 200, `${sweep} reached its limit (${rows.length}): this database holds too many ended runs to read the line`);
    const ids = new Set(rows.map((r) => String(r.id)));
    await c.query('ROLLBACK');
    return new Set(cells.filter((x) => ids.has(x.id)).map(name));
  } finally { c.release(); }
}
/** Which of these rows the board shows. */
async function onBoard(view: string, cells: Cell[]): Promise<Set<string>> {
  const ids = new Set((await owner!.query(`SELECT id FROM ${view} WHERE id = ANY($1::uuid[])`, [cells.map((x) => x.id)])).rows.map((r) => String(r.id)));
  return new Set(cells.filter((x) => ids.has(x.id)).map(name));
}
/** Which of these rows the door refuses ON (`run_ended`), each asked as their owner. Run LAST: what it lets on, it writes. */
async function refusedOn(cells: Cell[], door: (tx: never, id: string) => Promise<{ outcome: string }>): Promise<Set<string>> {
  const out = new Set<string>();
  for (const c of cells) {
    const r = await asSeller((tx) => door(tx, c.id));
    assert.ok(r.outcome === 'run_ended' || r.outcome === 'saved', `${name(c)} answered ${r.outcome}`);
    if (r.outcome === 'run_ended') out.add(name(c));
  }
  return out;
}
const sorted = (s: Set<string>) => [...s].sort();
const where = (cells: Cell[], f: (c: Cell) => boolean) => cells.filter(f).map(name).sort();

describe('the door refuses ON over exactly the run its sweep and its board call over (by value)', () => {
  test('goods listings: setAvailability ≡ retire_expired_listings ≡ listings_live', async (t) => {
    if (needDb(t)) return;
    const cells = await listings();
    const sweep = await swept('retire_expired_listings', cells), board = await onBoard('listings_live', cells);
    const refused = await refusedOn(cells, (tx, id) => setAvailability(tx, id, { isActive: true }));
    // The grid's definition, written out: four cells, ended long ago and just now, each on and off.
    assert.deepEqual(sorted(refused), where(cells, overByDefinition));
    assert.equal(refused.size, 4);
    // The sweep switches off exactly the refused cells that are switched on.
    assert.deepEqual(sorted(sweep), where(cells, (c) => overByDefinition(c) && c.active));
    // Among approved cells switched on, the board hides exactly what the door refuses (CONTROL: it shows the rest).
    assert.deepEqual(where(cells, (c) => c.status === 'approved' && c.active && !board.has(name(c))), where(cells, (c) => overByDefinition(c) && c.active));
    assert.equal(where(cells, (c) => board.has(name(c))).length, 3);
  });

  test('sponsored announcements: setAdActive ≡ retire_expired_ads ≡ sponsored_ads_live (rev11\'s S-a)', async (t) => {
    if (needDb(t)) return;
    const cells = await ads();
    const sweep = await swept('retire_expired_ads', cells), board = await onBoard('sponsored_ads_live', cells);
    const refused = await refusedOn(cells, (tx, id) => setAdActive(tx, id, true));
    assert.deepEqual(sorted(refused), where(cells, overByDefinition));
    assert.equal(refused.size, 4);
    assert.deepEqual(sorted(sweep), where(cells, (c) => overByDefinition(c) && c.active));
    assert.deepEqual(where(cells, (c) => c.status === 'approved' && c.active && !board.has(name(c))), where(cells, (c) => overByDefinition(c) && c.active));
    assert.equal(where(cells, (c) => board.has(name(c))).length, 3);
  });

  test('property advertisements: setPropertyFlags ≡ properties_live (no sweep reads their run)', async (t) => {
    if (needDb(t)) return;
    const cells = await properties();
    const board = await onBoard('properties_live', cells);
    const refused = await refusedOn(cells, (tx, id) => setPropertyFlags(tx, id, { isActive: true }));
    assert.deepEqual(sorted(refused), where(cells, overByDefinition));
    assert.equal(refused.size, 4);
    assert.deepEqual(where(cells, (c) => c.status === 'approved' && c.active && !board.has(name(c))), where(cells, (c) => overByDefinition(c) && c.active));
    assert.equal(where(cells, (c) => board.has(name(c))).length, 3);
  });
});
