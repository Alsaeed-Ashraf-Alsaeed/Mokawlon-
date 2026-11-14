// منصة مقاولون — the chat card is read for the page, never for every thread (B3b of the closed-chats plan, §5 criterion 4, §6.1;
// LESSONS «A join added to a keyset page can turn the index's order into a sort: decorate the page per row, in the SELECT list»).
//
// J1 reads ALL of a caller's threads on every page: the row policy's `IN (party_low, party_high)` is an OR, so the plan takes the
// caller's threads as a BitmapOr over conversations_of_low/_high and sorts them (0348). A card that cost a few index probes per
// thread, read before the page is cut, would multiply that by every thread the caller has. So core's J1 has two levels: the inner
// query filters, keysets and cuts; the outer one reads the card for the rows the page sends. This holds it in the PLAN, as the app
// role with the actor set, for one account in 3,000 threads of every kind (60% property, 20% project, 10% good, 5% sponsored ad,
// 5% general, about 15% closed), on the call with no tab and on every tab: each node that reads the card (an advert's table, its
// deal, its trades, the spec catalogue, the person's profile) runs at most once per row of the page (limit + 1), and it ran. As
// the plan as core issues it (a custom plan, the parameters known), and as a generic one, where the planner does not know the
// limit. A CONTROL shows the count follows the page: 51 at a page of 50.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { describeRejection } from '../../core/src/errors.ts';
import { myThreads, CHAT_TAB_KINDS, CHAT_TAB_STATES, type ChatTabKind, type ChatTabState } from '../../core/src/chat.ts';
import type { Queryer } from '../../core/src/properties.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const TAG = 'b3-plan-';
const N = 3000;
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', me = '';

async function etl<R>(work: () => Promise<R>): Promise<R> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); const out = await work(); await owner!.query('COMMIT'); return out; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const clean = () => etl(() => owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]));

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    await etl(async () => {
      me = (await owner!.query("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'كثير المحادثات', true) RETURNING id", [`${TAG}me`])).rows[0].id as string;
      // One other party per thread. Thread g's kind is g mod 20: 0-11 a property, 12-15 a project, 16-17 a good, 18 a sponsored
      // ad, 19 general; every sixth advert is closed (deal closed, sold, project closed): 450 of the 3,000 threads, 15%.
      await owner!.query(`INSERT INTO accounts (legacy_phone, name, is_canary)
                          SELECT $1 || g, 'طرف ' || g, true FROM generate_series(1, ${N}) g`, [TAG]);
      const others = `FROM generate_series(1, ${N}) g JOIN accounts a ON a.legacy_phone = $1 || g`;
      await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, is_active, reviewed_at,
                                                  deal_status, price, area, city_id, specs, expires_at)
                          SELECT a.id, $1 || 'p-' || g, 'عقار ' || g, 'chalet', 'wantedBuy', 'wanted', 'approved', true, now(),
                                 CASE WHEN g % 6 = 0 THEN 'closed' ELSE 'available' END::property_deal_status, 1000 * g, 100 + g % 50, 3,
                                 '{"bedrooms": 2, "bathrooms": 1}'::jsonb, now() + interval '60 days'
                            ${others} WHERE g % 20 < 12`, [TAG]);
      await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, project_type_key, budget_min, budget_max, city_id,
                                                posted_at, published_at, updated_at, reviewed_at)
                          SELECT CASE WHEN g % 2 = 0 THEN $2::uuid ELSE a.id END, $1 || 'r-' || g, 'مشروع ' || g,
                                 CASE WHEN g % 6 = 0 THEN 'closed' ELSE 'open' END::request_status, 'bathroom', 1000, 2000, 3,
                                 now(), now(), now(), now()
                            ${others} WHERE g % 20 BETWEEN 12 AND 15`, [TAG, me]);
      await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, is_active, reviewed_at,
                                                migrated, deal_status, price, city_id, expires_at)
                          SELECT a.id, $1 || 'l-' || g, 'سلعة ' || g, 'cement', 'sale', 'sale', 'approved', true, now(), true,
                                 CASE WHEN g % 6 = 0 THEN 'sold' ELSE 'available' END::listing_deal_status, 10 + g, 3, now() + interval '90 days'
                            ${others} WHERE g % 20 IN (16, 17)`, [TAG]);
      // The pair who agreed, for «مكتملة» (14 Nov): every other closed property (g % 12 = 0, 150 of the 300) and every other sold
      // good (g % 120 = 36, 25 of the 50) closed by a confirmed deal with me, so the conversation's own trigger marks it 'agreed';
      // the rest of the closed are read-only, «مغلقة». No project here has a hire, so none of them is agreed.
      await owner!.query(`INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, answered_at)
                          SELECT p.id, a.id, $2::uuid, p.title, 'confirmed', now()
                            ${others} JOIN properties p ON p.slug = $1 || 'p-' || g WHERE g % 12 = 0`, [TAG, me]);
      await owner!.query(`INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, state, answered_at)
                          SELECT l.id, a.id, $2::uuid, l.title, 'confirmed', now()
                            ${others} JOIN listings l ON l.slug = $1 || 'l-' || g WHERE g % 120 = 36`, [TAG, me]);
      await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority, status, reviewed_at,
                                                     is_active, owner_visible, expires_at)
                          SELECT a.id, $1 || 's-' || g, 'إعلان ' || g, 'تفاصيل', 'offering', 3, '1000 ريال', 100, 'approved', now(), true, true,
                                 now() + interval '30 days'
                            ${others} WHERE g % 20 = 18`, [TAG]);
      // The threads, each with its own minute of activity, the kinds interleaved so every page holds several.
      await owner!.query(`INSERT INTO conversations (party_low, party_high, advert_kind, advert_id, request_id, created_at, last_message_at, unread_low, unread_high)
                          SELECT least($2::uuid, a.id), greatest($2::uuid, a.id), x.kind, x.id, CASE WHEN x.kind = 'request' THEN x.id END,
                                 now() - g * interval '1 minute', now() - g * interval '1 minute', g % 3, g % 3
                            ${others}
                            LEFT JOIN LATERAL (
                              SELECT 'property' AS kind, p.id FROM properties p WHERE p.slug = $1 || 'p-' || g
                              UNION ALL SELECT 'request', q.id FROM requests q WHERE q.slug = $1 || 'r-' || g
                              UNION ALL SELECT 'listing', l.id FROM listings l WHERE l.slug = $1 || 'l-' || g
                              UNION ALL SELECT 'sponsoredAd', s.id FROM sponsored_ads s WHERE s.slug = $1 || 's-' || g) x ON true`, [TAG, me]);
    });
    for (const t of ['accounts', 'conversations', 'properties', 'listings', 'requests', 'sponsored_ads']) await owner.query(`ANALYZE ${t}`);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Node = Record<string, unknown> & { Plans?: Node[] };
/** Every node of a plan, SubPlans included. */
const nodes = (n: Node): Node[] => [n, ...(n.Plans ?? []).flatMap(nodes)];
/** A node that reads the card: an advert's table, its deal, a project's trades, the spec catalogue, a contractor's trades, or the
 *  person's profile. None of them is read anywhere else in J1 (the threads, their names and the row policies read conversations,
 *  accounts, blocks, engagements and applications), so a count here is the card's. A project is the one advert J1's policies also
 *  read, so it is known by the card's own alias. */
const CARD = new Set(['properties', 'listings', 'sponsored_ads', 'property_deals', 'listing_deals', 'request_trades', 'contractor_trades', 'spec_fields']);
const isCard = (n: Node): boolean => CARD.has(String(n['Relation Name'])) || n['Function Name'] === 'public_profile'
  || (n['Relation Name'] === 'requests' && n.Alias === 'rq');

/** core's J1 statement, EXPLAINed (ANALYZE, FORMAT JSON) as the app login with the actor set: as issued, or as a generic plan. */
async function planOf(q: { state?: ChatTabState; kind?: ChatTabKind; limit?: number }, generic = false): Promise<Node> {
  const client = await pool!.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [me]);
    let plan: Node | null = null;
    const tx: Queryer = { query: async (sql: string, params: unknown[] = []) => {
      if (!generic) {
        plan = (await client.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan as Node;
      } else {
        // EXECUTE takes no bound parameters of its own: core's values go in as literals (a uuid, an instant, a kind, the limit).
        await client.query('SET LOCAL plan_cache_mode = force_generic_plan');
        await client.query(`PREPARE j1 AS ${sql}`);
        const args = params.map((v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : client.escapeLiteral(String(v)))).join(', ');
        plan = (await client.query(`EXPLAIN (ANALYZE, FORMAT JSON) EXECUTE j1${args ? `(${args})` : ''}`)).rows[0]['QUERY PLAN'][0].Plan as Node;
        await client.query('DEALLOCATE j1');
      }
      return { rows: [] };
    } };
    await myThreads(tx, q);
    assert.ok(plan, 'core issued no statement');
    return plan;
  } finally { await client.query('ROLLBACK'); client.release(); }
}

const TABS: { state?: ChatTabState; kind?: ChatTabKind }[] = [
  {}, ...CHAT_TAB_KINDS.map((kind) => ({ kind })),
  ...CHAT_TAB_STATES.flatMap((state) => [{ state }, ...CHAT_TAB_KINDS.map((kind) => ({ state, kind }))]),
];
/** The tabs the fixture leaves empty: «الأشخاص» under every closing (the CHECK), and «مكتملة» «المشاريع» (no project in it was
 *  agreed: none has a hire). */
const EMPTY = (q: { state?: ChatTabState; kind?: ChatTabKind }): boolean =>
  (q.kind === 'people' && q.state !== undefined && q.state !== 'open') || (q.state === 'agreed' && q.kind === 'request');

describe('J1 reads the card for the page it sends, never for every thread', () => {
  test('CONTROL: the fixture is one account in 3,000 threads of every kind, 15% closed, each at its own minute', async (t) => {
    if (needDb(t)) return;
    const { rows: [r] } = await owner!.query(
      `SELECT count(*)::int AS n, count(DISTINCT last_message_at)::int AS at, count(*) FILTER (WHERE closed_at IS NOT NULL)::int AS closed,
              count(*) FILTER (WHERE closed_as = 'agreed')::int AS agreed, count(*) FILTER (WHERE closed_as = 'readOnly')::int AS ro,
              count(*) FILTER (WHERE advert_kind = 'property')::int AS p, count(*) FILTER (WHERE advert_kind = 'request')::int AS r,
              count(*) FILTER (WHERE advert_kind = 'listing')::int AS l, count(*) FILTER (WHERE advert_kind = 'sponsoredAd')::int AS s,
              count(*) FILTER (WHERE advert_kind IS NULL)::int AS g
         FROM conversations WHERE $1 IN (party_low, party_high)`, [me]);
    assert.deepEqual(r, { n: N, at: N, closed: 450, agreed: 175, ro: 275, p: 1800, r: 600, l: 300, s: 150, g: 150 });
  });

  for (const generic of [false, true]) {
    test(`every tab, ${generic ? 'as a GENERIC plan (the limit unknown to the planner)' : 'as core issues it'}: each node of the card runs at most once per row of the page, and the card ran`, async (t) => {
      if (needDb(t)) return;
      for (const q of TABS) {
        const name = `${q.state ?? 'all'}/${q.kind ?? 'all'}`;
        const plan = await planOf({ ...q, limit: 20 }, generic);
        const all = nodes(plan);
        const card = all.filter(isCard);
        const rows = Number(plan['Actual Rows']);
        // An empty tab: no card to read, and nothing read.
        if (EMPTY(q)) { assert.equal(rows, 0, name); continue; }
        assert.equal(rows, 21, `${name}: the page is a page of twenty and one more`);
        assert.ok(card.length > 0 && card.some((n) => Number(n['Actual Loops']) > 0), `${name}: CONTROL: the card was read`);
        for (const n of card) {
          assert.ok(Number(n['Actual Loops']) <= 21,
            `${name}: ${String(n['Relation Name'] ?? n['Function Name'])} ran ${String(n['Actual Loops'])} times for a page of 21`);
        }
      }
    });
  }

  test('CONTROL: the count is the page\'s: a page of fifty reads the profile and the property up to 51 times, more than a page of twenty does', async (t) => {
    if (needDb(t)) return;
    const loops = (p: Node, f: (n: Node) => boolean) => Math.max(0, ...nodes(p).filter(f).map((n) => Number(n['Actual Loops'])));
    const isProfile = (n: Node) => n['Function Name'] === 'public_profile';
    const isProperty = (n: Node) => n['Relation Name'] === 'properties' && n.Alias === 'p';
    const twenty = await planOf({ limit: 20 }), fifty = await planOf({ limit: 50 });
    const people20 = await planOf({ kind: 'people', limit: 20 }), people50 = await planOf({ kind: 'people', limit: 50 });
    assert.ok(loops(fifty, isProperty) > loops(twenty, isProperty) && loops(fifty, isProperty) <= 51, `${loops(twenty, isProperty)} / ${loops(fifty, isProperty)}`);
    assert.deepEqual([loops(people20, isProfile), loops(people50, isProfile)], [21, 51], 'the people tab reads one profile per row');
  });
});
