// منصة مقاولون — core/src/me.ts called directly, as the website's server code will call it (14).
//
// The routes roll a refusal back; a caller that does not must still find nothing written.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { withActor } from '../../core/src/actor.ts';
import { LIMITS, readMe, setServices, updateMe } from '../../core/src/me.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = '+966552170040';
const NEIGHBOUR = '+966552170041';
let id = '', sid = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await owner.query('DELETE FROM accounts WHERE phone = ANY($1)', [[PHONE, NEIGHBOUR]]);
    // A canary contractor: out of the directory other test files are paging at the same time.
    id = (await owner.query(`INSERT INTO accounts (phone, name, slug, signed_up_as, is_canary)
      VALUES ($1, 'الأصل', 'core-me-x7k2m9', 'contractor', true) RETURNING id`, [PHONE])).rows[0].id;
    await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    sid = (await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() + interval '1 day') RETURNING id`, [id])).rows[0].id;
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await owner.query('DELETE FROM accounts WHERE phone = ANY($1)', [[PHONE, NEIGHBOUR]]); } finally { await pool?.end(); await owner?.end(); } });

function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}
const as = <T>(work: Parameters<typeof withActor<T>>[2]) => withActor(pool!, { role: 'user', accountId: id, sessionId: sid }, work);
const nameNow = async () => (await owner!.query('SELECT name FROM accounts WHERE id = $1', [id])).rows[0].name;

describe('me.ts without a route to roll it back', () => {
  test('a refused patch writes NOTHING, though its transaction commits', async (t) => {
    if (needDb(t)) return;
    for (const [patch, field] of [
      [{ name: 'لا', contractor: { website: 'ftp://example.com' } }, 'website'],
      [{ name: 'لا', aboutMe: 'لا', contractor: { contactPhone: 'x' } }, 'contactPhone'],
      [{ name: 'لا', cityId: 32000 }, 'cityId'],
    ] as const) {
      assert.deepEqual(await as((tx) => updateMe(tx, patch)), { outcome: 'invalid', field }, JSON.stringify(patch));
      assert.equal(await nameNow(), 'الأصل', `${field}: the valid half was written`);
    }
    assert.deepEqual(await as((tx) => updateMe(tx, { name: 'الجديد', contractor: { teamSize: 3 } })), { outcome: 'updated' });
    assert.equal(await nameNow(), 'الجديد');
  });

  test("a region's own entry is a city: «الرياض», the region and its seat city in one row, is taken with its region", async (t) => {
    if (needDb(t)) return;
    // The owner, 22 October 2026: both apps' pickers offer it as a city and the old data holds it; this very
    // case (cityId 1) was the refusal above until then.
    const { rows: [riyadh] } = await owner!.query("SELECT id, region_id, is_region FROM cities WHERE name_ar = 'الرياض'");
    assert.equal(riyadh.is_region, true, 'the row is not a region entry, so this measures nothing'); // CONTROL
    assert.deepEqual(await as((tx) => updateMe(tx, { cityId: Number(riyadh.id) })), { outcome: 'updated' });
    const me = await as((tx) => readMe(tx));
    assert.deepEqual([me?.city, me?.regionId], [{ id: Number(riyadh.id), name: 'الرياض' }, Number(riyadh.region_id)]);
  });

  test('trades replace whole, the first leads, and an unknown one leaves the list as it was', async (t) => {
    if (needDb(t)) return;
    const ids = (await owner!.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows.map((r) => Number(r.id));
    assert.deepEqual(await as((tx) => setServices(tx, ids)), { outcome: 'updated' });
    assert.deepEqual(await as((tx) => setServices(tx, [ids[0], 9999])), { outcome: 'unknown_trade' });
    // 0575 (legal issue 19): «عامل», known and retired, is refused by its own name, after an unknown one.
    const { rows: [labourer] } = await owner!.query("SELECT id FROM trades WHERE label = 'عامل' AND retired");
    assert.deepEqual(await as((tx) => setServices(tx, [ids[0], Number(labourer.id)])), { outcome: 'trade_retired' });
    assert.deepEqual(await as((tx) => setServices(tx, [Number(labourer.id), 9999])), { outcome: 'unknown_trade' });
    const me = await as((tx) => readMe(tx));
    assert.deepEqual(me?.contractor?.trades.map((x) => [x.id, x.primary]), [[ids[0], true], [ids[1], false]]);
    assert.equal(me?.contractor?.teamSize, 3);
  });

  test('EVERY LIMIT IS THE COLUMN\'S: each maximum saves, one past it is invalid — never a constraint error', async (t) => {
    if (needDb(t)) return;
    // The table in core, held to the database by saving each maximum: a limit raised past
    // what the column holds would throw here (team_size is a smallint; 0030's CHECK is not).
    for (const [field, [lo, hi]] of Object.entries(LIMITS.int)) {
      if (field === 'maxProjectValue' || field === 'minProjectValue') continue;
      for (const [value, want] of [[hi, 'updated'], [hi + 1, 'invalid'], [lo, 'updated'], [lo - 1, 'invalid']] as const) {
        const out = await as((tx) => updateMe(tx, { contractor: { [field]: value } }));
        assert.equal(out.outcome, want, `${field} = ${value}`);
      }
    }
    for (const [field, max] of Object.entries(LIMITS.text)) {
      const at = field === 'website' ? `https://example.com/${'a'.repeat(max - 20)}` : 'م'.repeat(max);
      const patch = (v: string) => (field === 'hourlyRateText' || field === 'website' ? { contractor: { [field]: v } } : { [field]: v });
      assert.equal((await as((tx) => updateMe(tx, patch(at)))).outcome, 'updated', `${field} at its maximum`);
      assert.equal((await as((tx) => updateMe(tx, patch(at + 'a')))).outcome, 'invalid', `${field} one past it`);
    }
    await as((tx) => updateMe(tx, { name: 'الجديد' }));
  });

  test('min and max are checked as a PAIR against the row, whichever one a patch carries', async (t) => {
    if (needDb(t)) return;
    assert.equal((await as((tx) => updateMe(tx, { contractor: { minProjectValue: 100, maxProjectValue: null } }))).outcome, 'updated');
    assert.deepEqual(await as((tx) => updateMe(tx, { contractor: { maxProjectValue: 5 } })), { outcome: 'invalid', field: 'maxProjectValue' });
    assert.equal((await as((tx) => updateMe(tx, { contractor: { maxProjectValue: 500 } }))).outcome, 'updated');
    assert.deepEqual(await as((tx) => updateMe(tx, { contractor: { minProjectValue: 600 } })), { outcome: 'invalid', field: 'minProjectValue' });
    assert.deepEqual(await as((tx) => updateMe(tx, { contractor: { minProjectValue: 10, maxProjectValue: 1 } })), { outcome: 'invalid', field: 'maxProjectValue' });
  });

  test('a website is stored as it parsed, a name must show something, a city clears a typed place', async (t) => {
    if (needDb(t)) return;
    const website = async (v: string) => {
      const out = await as((tx) => updateMe(tx, { contractor: { website: v } }));
      return out.outcome === 'updated' ? (await as((tx) => readMe(tx)))!.contractor!.website : out.outcome;
    };
    assert.equal(await website('https://example.com/\nx'), 'https://example.com/x', 'the raw string was stored');
    assert.equal(await website('https://bücher.example'), 'https://xn--bcher-kva.example/');
    for (const bad of ['http://./', 'https://localhost', 'https://a..b', 'ftp://example.com', 'https://u:p@example.com']) {
      assert.equal(await website(bad), 'invalid', bad);
    }
    for (const bad of ['\u200b\u200b', '\u200f', ' ', '...']) {
      assert.deepEqual(await as((tx) => updateMe(tx, { name: bad })), { outcome: 'invalid', field: 'name' }, JSON.stringify(bad));
    }
    // Its length by code point, as the column counts it (Y3): a letter and 119 emoji is 120 characters, which `.length`
    // read as 239 and refused.
    const was = (await owner!.query('SELECT name FROM accounts WHERE id = $1', [id])).rows[0].name;
    const long = 'ع' + '😀'.repeat(119);
    assert.equal((await as((tx) => updateMe(tx, { name: long }))).outcome, 'updated');
    assert.equal((await owner!.query('SELECT char_length(name) AS n FROM accounts WHERE id = $1', [id])).rows[0].n, 120);
    assert.deepEqual(await as((tx) => updateMe(tx, { name: long + '😀' })), { outcome: 'invalid', field: 'name' });
    assert.equal((await as((tx) => updateMe(tx, { name: was }))).outcome, 'updated');
    await owner!.query(`UPDATE accounts SET city_id = NULL, region_id = NULL, location_raw = 'حي قديم' WHERE id = $1`, [id]);
    assert.equal((await as((tx) => updateMe(tx, { cityId: 14 }))).outcome, 'updated');
    assert.deepEqual((await owner!.query('SELECT city_id, location_raw FROM accounts WHERE id = $1', [id])).rows[0], { city_id: 14, location_raw: null });
  });

  test('readMe shows the caller\'s trades only, and a live elevation', async (t) => {
    if (needDb(t)) return;
    // Another contractor holding a trade: contractor_trades_read is USING (true), so only
    // readMe's own WHERE keeps it out.
    const other = (await owner!.query(`INSERT INTO accounts (phone, name, signed_up_as, is_canary)
      VALUES ($1, 'جار', 'contractor', true) RETURNING id`, [NEIGHBOUR])).rows[0].id;
    await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [other]);
    const ids = (await owner!.query('SELECT id FROM trades ORDER BY id DESC LIMIT 1')).rows.map((r) => Number(r.id));
    await owner!.query('INSERT INTO contractor_trades (account_id, trade_id, ordinal) VALUES ($1, $2, 1)', [other, ids[0]]);
    const mine = (await as((tx) => readMe(tx)))!.contractor!.trades.map((x) => x.id);
    assert.ok(!mine.includes(ids[0]), 'another contractor\'s trade is in /me');
    assert.equal((await as((tx) => readMe(tx)))!.isModerator, false);
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
    await owner!.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [id, sid]);
    assert.equal((await as((tx) => readMe(tx)))!.isModerator, true);
    await owner!.query('DELETE FROM moderators WHERE account_id = $1', [id]);
  });

  test('two saves of one list at once both succeed: the second waits for the first', async (t) => {
    if (needDb(t)) return;
    const ids = (await owner!.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows.map((r) => Number(r.id));
    let secondStarted = 0, firstDone = 0;
    const first = as(async (tx) => {
      const out = await setServices(tx, [ids[0]]);
      await tx.query('SELECT pg_sleep(0.6)');
      firstDone = Date.now();
      return out;
    });
    await new Promise((r) => setTimeout(r, 150));
    secondStarted = Date.now();
    const second = as((tx) => setServices(tx, [ids[1]]));
    const [a, b] = await Promise.all([first, second]);
    assert.deepEqual([a, b], [{ outcome: 'updated' }, { outcome: 'updated' }]);
    // It really overlapped: the second began before the first finished.
    assert.ok(secondStarted < firstDone, 'the two saves never overlapped');
    assert.deepEqual((await as((tx) => readMe(tx)))!.contractor!.trades.map((x) => x.id), [ids[1]]);
  });

  test('the min/max pair holds under a race: a max sent while another save sets min waits, then is refused', async (t) => {
    if (needDb(t)) return;
    // FOR UPDATE on the pair's read is behavioural, with no single-connection shadow: without
    // it the second save reads the OLD min, passes, and hits the table's CHECK — a 500
    // (mokawlon-a0 measured 29 of 30 racing pairs on the mutant, 0 on the fix).
    await owner!.query('UPDATE contractor_profiles SET min_project_value = NULL, max_project_value = NULL WHERE account_id = $1', [id]);
    let secondStarted = 0, firstDone = 0;
    const first = as(async (tx) => {
      const out = await updateMe(tx, { contractor: { minProjectValue: 100 } });
      await tx.query('SELECT pg_sleep(0.6)');
      firstDone = Date.now();
      return out;
    });
    await new Promise((r) => setTimeout(r, 150));
    secondStarted = Date.now();
    const second = as((tx) => updateMe(tx, { contractor: { maxProjectValue: 5 } }));
    const [a, b] = await Promise.all([first, second]);
    assert.ok(secondStarted < firstDone, 'the two saves never overlapped');
    assert.deepEqual([a, b], [{ outcome: 'updated' }, { outcome: 'invalid', field: 'maxProjectValue' }]);
  });
});
