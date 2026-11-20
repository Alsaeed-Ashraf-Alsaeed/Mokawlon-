// منصة مقاولون — G5: the history page's edges, against a stand-in for the database (the order, the indexes and the
// tabs over a real one are admin-history.db.test.ts's and admin-lists.db.test.ts's). A page is full at `limit`, and
// only a row past it says there is a next one; each tab writes its own status as a literal, «الكل» none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { historyPage } from '../../core/src/queue-history.ts';

const ID = (n: number) => `0192f4c1-7b3e-7cde-8a11-${String(n).padStart(12, '0')}`;
const fake = (n: number) => {
  const asked: string[] = [];
  return { asked, tx: { query: async (sql: string) => { asked.push(sql); return { rows: Array.from({ length: n }, (_, i) => ({ id: ID(i), sort_key: '2099-03-01 00:00:00+00' })) }; } } };
};

test('exactly a page is the last page; one row more is a next page, from the page\'s last row', async () => {
  const full = fake(2);
  assert.deepEqual(await historyPage(full.tx as never, 'listings', 'rejected', { limit: 2 }), { ids: [ID(0), ID(1)], nextCursor: null });
  const more = fake(3);
  const page = await historyPage(more.tx as never, 'listings', 'rejected', { limit: 2 });
  assert.deepEqual(page.ids, [ID(0), ID(1)]);
  assert.ok(page.nextCursor, 'a row past the page gave no next');
  const after = fake(0);
  await historyPage(after.tx as never, 'listings', 'rejected', { limit: 2, cursor: page.nextCursor });
  assert.equal(after.asked.length, 1, 'CONTROL: the next page was asked');
});

test('each tab\'s status is written as a literal from the table, «الكل» names none; requests\' «المنشورة» is open', async () => {
  const seen = async (table: 'listings' | 'requests', tab: 'published' | 'rejected' | 'all') => { const f = fake(0); await historyPage(f.tx as never, table, tab); return f.asked[0]; };
  assert.match(await seen('listings', 'published'), /x\.status = 'approved'::moderation_status/);
  assert.match(await seen('requests', 'published'), /x\.status = 'open'::request_status/);
  assert.match(await seen('requests', 'rejected'), /x\.status = 'rejected'::request_status/);
  assert.doesNotMatch(await seen('listings', 'all'), /x\.status/);
  for (const t of ['published', 'rejected', 'all'] as const) assert.match(await seen('listings', t), /WHERE x\.deleted_at IS NULL/);
});

test('«المكتملة» (0425): a deal done, as literals from the table; «المنشورة» names the deals still open (0492) where adverts have a deal; none elsewhere', async () => {
  const seen = async (table: 'listings' | 'properties' | 'sponsored_ads' | 'requests', tab: 'published' | 'completed' | 'rejected' | 'all') => {
    const f = fake(0); await historyPage(f.tx as never, table, tab); return f.asked[0];
  };
  assert.match(await seen('properties', 'completed'), /x\.status = 'approved'::moderation_status AND x\.deal_status = 'closed'::property_deal_status/);
  assert.match(await seen('listings', 'completed'), /x\.status = 'approved'::moderation_status AND x\.deal_status = 'sold'::listing_deal_status/);
  assert.match(await seen('properties', 'published'),
    /x\.status = 'approved'::moderation_status AND x\.deal_status IN \('available'::property_deal_status, 'reserved'::property_deal_status\)/);
  assert.match(await seen('listings', 'published'),
    /x\.deal_status IN \('available'::listing_deal_status, 'reserved'::listing_deal_status\)/);
  // Never «not the done one» (0492): under row security a `<>` on a one-valued column is estimated at no rows, and the
  // published index then looked free to every board.
  for (const table of ['properties', 'listings'] as const) assert.doesNotMatch(await seen(table, 'published'), /<>/);
  for (const table of ['sponsored_ads', 'requests'] as const) {
    assert.doesNotMatch(await seen(table, 'published'), /deal_status/, `${table} has no deal`);
    await assert.rejects(seen(table, 'completed'), /has no «المكتملة» tab/);
  }
  for (const t of ['rejected', 'all'] as const) assert.doesNotMatch(await seen('properties', t), /deal_status/);
});
