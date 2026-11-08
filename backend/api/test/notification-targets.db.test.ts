// منصة مقاولون — NOTIFICATION TAPS (owner, 6 Nov): where an inbox row's target stands for its reader, so the site's inbox
// links the page that will answer — the public page for what is shown, the reader's own page for what is theirs and
// not shown, nothing (or a listed moderator's queue) for what is neither. Core's targetStandings, against rows that
// exist, read AS each caller: row security, not the query, decides what someone else's pending row looks like.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { withActor } from '../../core/src/actor.ts';
import { describeRejection } from '../../core/src/errors.ts';
import type { Queryer } from '../../core/src/properties.ts';
import { myNotifications, notificationById, standingOf, targetStandings } from '../../core/src/notifications.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { a: '+966552183663', b: '+966552183664' };
const who: Record<string, { id: string; session: string }> = {};
const T: Record<string, string> = {};
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';

async function clean(): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM sponsored_ads WHERE publisher_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
    await owner!.query('DELETE FROM requests WHERE customer_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    for (const [k, phone] of Object.entries(PH)) {
      const id = (await owner.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id as string;
      const session = (await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
        VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [id])).rows[0].id as string;
      who[k] = { id, session };
    }
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role', 'etl', true)");
    const req = async (key: string, status: string) => {
      T[key] = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, posted_at, published_at, reviewed_at)
        VALUES ($1, $2, 'مشروع لاختبار الإشعارات', $3::request_status, now(), CASE WHEN $3 = 'open' THEN now() END,
                CASE WHEN $3 IN ('open', 'rejected') THEN now() END) RETURNING id`,
        [who.a.id, `taps-${process.pid}-${key}`, status])).rows[0].id as string;
    };
    await req('reqOpen', 'open');
    await req('reqPending', 'pending');
    await req('reqRejected', 'rejected');
    const ad = async (key: string, live: boolean) => {
      T[key] = (await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, price_text, status, reviewed_at, is_active, expires_at)
        VALUES ($1, $2, 'إعلان لاختبار الإشعارات', 'تفاصيل', 'offering', '1000 ريال', $3::moderation_status,
                CASE WHEN $4 THEN now() END, $4, CASE WHEN $4 THEN now() + interval '30 days' END) RETURNING id`,
        [who.a.id, `taps-${process.pid}-${key}`, live ? 'approved' : 'pending', live])).rows[0].id as string;
    };
    await ad('adLive', true);
    await ad('adPending', false);
    await owner.query('COMMIT');
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const ROWS = () => [
  { targetType: 'request', targetId: T.reqOpen }, { targetType: 'request', targetId: T.reqPending },
  { targetType: 'request', targetId: T.reqRejected }, { targetType: 'sponsoredAd', targetId: T.adLive },
  { targetType: 'sponsoredAd', targetId: T.adPending }, { targetType: 'request', targetId: NOWHERE },
  { targetType: 'good', targetId: NOWHERE }, { targetType: 'worker', targetId: NOWHERE }, { targetType: 'request', targetId: 'not-a-uuid' },
];
/** Each row's standing as [k] reads it, and how many statements the read took. */
async function standingsAs(k: string) {
  let calls = 0;
  const out = await withActor(pool!, { role: 'user', accountId: who[k].id, sessionId: who[k].session }, async (tx) => {
    const counted: Queryer = { query: (sql: string, params?: readonly unknown[]) => { calls++; return tx.query(sql, params); } } as Queryer;
    const map = await targetStandings(counted, ROWS());
    return ROWS().map((r) => standingOf(map, r));
  });
  return { out, calls };
}

describe('where an inbox target stands for its reader (NOTIFICATION TAPS)', () => {
  test('CONTROL: the fixture is what it says — the open request and the live advert shown, the others not', async (t) => {
    if (needDb(t)) return;
    const shown = async (view: string, id: string) => Number((await owner!.query(`SELECT count(*) FROM ${view} WHERE id = $1`, [id])).rows[0].count);
    assert.deepEqual([await shown('request_shown', T.reqOpen), await shown('request_shown', T.reqPending), await shown('request_shown', T.reqRejected),
      await shown('sponsored_ads_live', T.adLive), await shown('sponsored_ads_live', T.adPending)], [1, 0, 0, 1, 0]);
  });

  test('to its owner: what is shown is public, what is not is their own; a gone one unseen; a worker and a bad id not asked', async (t) => {
    if (needDb(t)) return;
    const { out, calls } = await standingsAs('a');
    assert.deepEqual(out, ['public', 'own', 'own', 'public', 'own', 'unseen', 'unseen', 'public', 'public']);
    assert.equal(calls, 1, 'one statement for the page');
  });

  test('to anyone else: what is shown is public, and someone else\'s pending or rejected row is unseen — row security hides it', async (t) => {
    if (needDb(t)) return;
    const { out } = await standingsAs('b');
    assert.deepEqual(out, ['public', 'unseen', 'unseen', 'public', 'unseen', 'unseen', 'unseen', 'public', 'public']);
  });

  test('a page with nothing to ask about asks nothing', async (t) => {
    if (needDb(t)) return;
    let calls = 0;
    const map = await targetStandings({ query: async () => { calls++; return { rows: [] }; } } as unknown as Queryer,
      [{ targetType: 'worker', targetId: NOWHERE }, { targetType: null, targetId: null }]);
    assert.deepEqual([map.size, calls], [0, 0]);
  });
});

describe('a notice about no one row reports its place (TAP GAP, 0374)', () => {
  test('K1 and K3, as the app reads them: a queue or the profile as targetType with no id, a case with its id; asked no standing', async (t) => {
    if (needDb(t)) return;
    const put = async (opens: string, targetId: string | null) => (await owner!.query(
      'INSERT INTO notifications (account_id, type, title, by_system, opens, target_id) VALUES ($1, \'system\', $2, true, $3::notification_place, $4) RETURNING id',
      [who.a.id, `مكان ${opens}`, opens, targetId])).rows[0].id as string;
    const q = await put('adQueue', null);
    await put('account', null);
    await put('complaint', NOWHERE);
    const { items, one } = await withActor(pool!, { role: 'user', accountId: who.a.id, sessionId: who.a.session }, async (tx) => ({
      items: (await myNotifications(tx, { limit: 50 })).items.filter((n) => n.title.startsWith('مكان ')),
      one: await notificationById(tx, q),
    }));
    assert.deepEqual(items.map((n) => [n.targetType, n.targetId]).sort(),
      [['account', null], ['adQueue', null], ['complaint', NOWHERE]]);
    assert.deepEqual([one?.targetType, one?.targetId], ['adQueue', null]);
    assert.deepEqual(items.map((n) => standingOf(new Map(), n)), ['public', 'public', 'public'], 'a place was asked a standing');
    await owner!.query("DELETE FROM notifications WHERE account_id = $1 AND title LIKE 'مكان %'", [who.a.id]);
  });
});

describe('G9: a Firebase-era notice whose item never loaded', () => {
  test('K1 and K3 report its kind with no id — never the Firebase string — and it is asked no standing', async (t) => {
    if (needDb(t)) return;
    // As the loader writes one (backend/etl/src/load/notifications.mjs): the kind, the original string, no row.
    const legacy = (await owner!.query(
      `INSERT INTO notifications (account_id, type, title, by_system, target_type, target_id, legacy_target)
       VALUES ($1, 'propertyUpdate', 'قديم G9', false, 'property', NULL, 'Abc123FirestoreDocId') RETURNING id`, [who.a.id])).rows[0].id as string;
    const loaded = (await owner!.query(
      `INSERT INTO notifications (account_id, type, title, by_system, target_type, target_id, legacy_target)
       VALUES ($1, 'propertyUpdate', 'قديم G9 محلول', false, 'property', $2, 'Def456FirestoreDocId') RETURNING id`, [who.a.id, NOWHERE])).rows[0].id as string;
    const { items, one } = await withActor(pool!, { role: 'user', accountId: who.a.id, sessionId: who.a.session }, async (tx) => ({
      items: (await myNotifications(tx, { limit: 50 })).items.filter((n) => n.title.startsWith('قديم G9')),
      one: await notificationById(tx, legacy),
    }));
    assert.deepEqual(items.map((n) => [n.id === legacy ? 'legacy' : n.id === loaded ? 'loaded' : '?', n.targetType, n.targetId]).sort(),
      [['legacy', 'property', null], ['loaded', 'property', NOWHERE]]);
    assert.deepEqual([one?.targetType, one?.targetId], ['property', null]);
    assert.ok(!JSON.stringify(items).includes('FirestoreDocId'), 'the Firebase string reached the reader');
    const map = await withActor(pool!, { role: 'user', accountId: who.a.id, sessionId: who.a.session }, (tx) => targetStandings(tx, items));
    assert.ok(![...map.keys()].some((k) => k.includes('null')), 'a gone notice was asked a standing');
    await owner!.query("DELETE FROM notifications WHERE account_id = $1 AND title LIKE 'قديم G9%'", [who.a.id]);
  });
});
