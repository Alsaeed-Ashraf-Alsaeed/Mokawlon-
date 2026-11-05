// منصة مقاولون — the saved lists' cards by id (W-2w), without a database.
//
// What could differ from the boards without anybody noticing: the view a card is read from (and so which saved
// things are drawn), the columns, the mapper, the order, and how many ids one call reads. Each view is named here
// as a literal, and the detail read of the same kind is held to the same literal by running it — the claim is that
// a saved thing is drawn exactly when its public page would show it, and that is a claim about two statements.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Queryer } from '../../core/src/contractors.ts';
import { CARD_COLUMNS as CONTRACTOR_COLUMNS, listContractors } from '../../core/src/contractors.ts';
import { cardColumns as requestColumns, listRequests } from '../../core/src/requests.ts';
import { CARD_COLUMNS as PROPERTY_COLUMNS, listProperties } from '../../core/src/properties.ts';
import { CARD_COLUMNS as LISTING_COLUMNS, listListings } from '../../core/src/listings.ts';
import { contractorById } from '../../core/src/contractor-detail.ts';
import { requestById } from '../../core/src/request-detail.ts';
import { propertyById } from '../../core/src/property-detail.ts';
import { listingById } from '../../core/src/listing-detail.ts';
import {
  cardIds, contractorCardsByIds, listingCardsByIds, propertyCardsByIds, requestCardsByIds, SAVED_CARDS_MAX,
} from '../../core/src/saved-cards.ts';

const A = '01890a5d-ac96-774b-bcce-b302099c0001';
const B = '01890a5d-ac96-774b-bcce-b302099c0002';
const C = '01890a5d-ac96-774b-bcce-b302099c0003';

function spy(rows: Record<string, unknown>[] = []) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

/** The relation a statement reads its rows from: its first FROM that is not inside a subquery's parentheses. */
function mainFrom(sql: string): string {
  // Comments carry prose with FROM in it; strip them first. Then drop every parenthesised group, innermost first, so
  // the lateral subqueries' FROMs go with them.
  let s = sql.replace(/--[^\n]*/g, '');
  for (let prev = ''; prev !== s;) { prev = s; s = s.replace(/\([^()]*\)/g, '_'); }
  const m = /\bFROM\s+([a-z_]+)/.exec(s);
  assert.ok(m, `no FROM in ${sql.slice(0, 80)}`);
  return m[1];
}

const KINDS = [
  { name: 'contractors', read: contractorCardsByIds, view: 'contractor_directory', detail: (db: Queryer) => contractorById(db, A, 'id') },
  { name: 'projects', read: requestCardsByIds, view: 'request_shown', detail: (db: Queryer) => requestById(db, A) },
  { name: 'properties', read: propertyCardsByIds, view: 'properties_live', detail: (db: Queryer) => propertyById(db, A) },
  { name: 'listings', read: listingCardsByIds, view: 'listings_live', detail: (db: Queryer) => listingById(db, A) },
] as const;

describe('each list is read from the view its public page reads', () => {
  for (const k of KINDS) {
    test(`${k.name}: ${k.view}, the detail read's own`, async () => {
      const saved = spy();
      await k.read(saved.db, [A]);
      assert.equal(saved.seen.length, 1, 'one statement for the whole list');
      assert.equal(mainFrom(saved.seen[0].sql), k.view);

      // The detail read of the same kind, run: its first statement's relation is the same literal. If the page moved
      // to another view, the saved list would draw a different set, and this is where that shows.
      const page = spy();
      await k.detail(page.db);
      assert.ok(page.seen.length >= 1, 'the detail read asked nothing');
      assert.equal(mainFrom(page.seen[0].sql), k.view, 'the detail read reads another relation');
    });
  }

  test('the control: mainFrom skips a FROM inside a subquery and inside a comment', () => {
    assert.equal(mainFrom(`SELECT (SELECT 1 FROM other_table o), x -- FROM comment_table c
      FROM the_view v WHERE v.id = $1`), 'the_view');
  });
});

describe('each list is read with its board\'s columns and in the order of the ids given', () => {
  const COLUMNS = [
    ['contractors', contractorCardsByIds, CONTRACTOR_COLUMNS],
    ['projects', requestCardsByIds, requestColumns('b.status::text')],
    ['properties', propertyCardsByIds, PROPERTY_COLUMNS],
    ['listings', listingCardsByIds, LISTING_COLUMNS],
  ] as const;
  for (const [name, read, columns] of COLUMNS) {
    test(`${name}: the board's column list, by primary key, ordered by the ids`, async () => {
      const { db, seen } = spy();
      await read(db, [B, A, C]);
      const { sql, params } = seen[0];
      assert.ok(sql.includes(columns), 'not the board\'s own column list');
      assert.match(sql, /WHERE [a-z]\.id = ANY\(\$1::uuid\[\]\)/);
      assert.match(sql, /ORDER BY array_position\(\$1::uuid\[\], [a-z]\.id\)/);
      assert.doesNotMatch(sql, /\bLIMIT\b(?![^(]*\))/i, 'the ids bound it, not a LIMIT');
      assert.deepEqual(params, [[B, A, C]]);
    });
  }

  test('the boards issue the same column lists: the constants are the ones they select', async () => {
    const c = spy(); await listContractors(c.db, {});
    assert.ok(c.seen.some((q) => q.sql.includes(CONTRACTOR_COLUMNS)), 'C1 selects another column list');
    const open = spy(); await listRequests(open.db, {});
    assert.ok(open.seen.some((q) => q.sql.includes(requestColumns("'open'"))), 'D1 selects another column list');
    const closed = spy(); await listRequests(closed.db, { status: 'closed' });
    assert.ok(closed.seen.some((q) => q.sql.includes(requestColumns('b.status::text'))),
      'D1\'s closed tab selects another column list');
    const p = spy(); await listProperties(p.db, {});
    assert.ok(p.seen.some((q) => q.sql.includes(PROPERTY_COLUMNS)), 'G1 selects another column list');
    const l = spy(); await listListings(l.db, {});
    assert.ok(l.seen.some((q) => q.sql.includes(LISTING_COLUMNS)), 'H1 selects another column list');
  });

  test('a project is read with its own state, not the open board\'s constant', async () => {
    const { db, seen } = spy([{ id: A, status: 'inProgress', details: 'ترميم', published_at: '2026-10-01T09:00:00Z' }]);
    const [card] = await requestCardsByIds(db, [A]);
    assert.match(seen[0].sql, /b\.status::text AS status/);
    assert.doesNotMatch(seen[0].sql, /'open' AS status/);
    assert.equal(card.status, 'inProgress');
  });

  test('rows are mapped by the board\'s card(): what a card withholds stays withheld', async () => {
    const { db } = spy([{ id: A, slug: 'mqawl-7h3k9q', name: 'مقاول', verification_status: 'pending', is_available: true,
      rating_count: '2', rating_avg: '4.5', trades: [3, 1], portfolio_count: '4', avg_response_minutes: null,
      joined_on: '2026-09-01', phone: '+966550000901' }]);
    const [card] = await contractorCardsByIds(db, [A]);
    assert.equal(card.verified, false, 'pending must not render as a badge');
    assert.deepEqual(card.trades, [3, 1]);
    assert.equal(card.portfolioCount, 4);
    assert.equal((card as unknown as Record<string, unknown>).phone, undefined, 'the card carried a column it never maps');
  });
});

describe('how many ids one call reads, and which', () => {
  test('uuid-shaped ids only, each once, the first SAVED_CARDS_MAX, in their order', () => {
    assert.deepEqual(cardIds([B, 'not-an-id', A, B, '966550000901|2026-01-01', C]), [B, A, C]);
    const many = Array.from({ length: SAVED_CARDS_MAX + 5 },
      (_, i) => `01890a5d-ac96-774b-bcce-${String(i).padStart(12, '0')}`);
    const kept = cardIds(many);
    assert.equal(kept.length, SAVED_CARDS_MAX);
    assert.deepEqual(kept, many.slice(0, SAVED_CARDS_MAX));
    assert.equal(SAVED_CARDS_MAX, 50, 'each board\'s own page ceiling');
  });

  test('nothing to read asks nothing', async () => {
    for (const k of KINDS) {
      const { db, seen } = spy();
      assert.deepEqual(await k.read(db, []), []);
      assert.deepEqual(await k.read(db, ['not-an-id', '']), []);
      assert.equal(seen.length, 0, `${k.name} asked the database for no ids`);
    }
  });

  test('the bound reaches the statement: 55 ids send 50', async () => {
    const { db, seen } = spy();
    const many = Array.from({ length: 55 }, (_, i) => `01890a5d-ac96-774b-bcce-${String(i).padStart(12, '0')}`);
    await propertyCardsByIds(db, many);
    assert.equal((seen[0].params[0] as string[]).length, 50);
  });
});

// W-8h: the website's saved list leaves out a project whose customer the visitor blocked, as the app leaves it out by
// D2's bit (W-8g). The card names no customer, so the blocked accounts reach the statement; it is still read as nobody.
describe('W-8h: the saved projects\' cards leave out the customers the visitor blocked — and nothing else changes', () => {
  const X = '01890a5d-ac96-774b-bcce-b302099c00aa', Y = '01890a5d-ac96-774b-bcce-b302099c00bb';
  test('with blocked accounts, one clause on the customer and every uuid-shaped account as its parameter', async () => {
    const { db, seen } = spy();
    await requestCardsByIds(db, [B, A], [X, 'not-an-id', Y, X]);
    const { sql, params } = seen[0];
    assert.match(sql, /WHERE b\.id = ANY\(\$1::uuid\[\]\)\s+AND b\.customer_id <> ALL\(\$2::uuid\[\]\)\s+ORDER BY/);
    assert.deepEqual(params, [[B, A], [X, Y]]);
    // Every account, not the first SAVED_CARDS_MAX: the cap bounds what is read, not what is skipped.
    const many = Array.from({ length: SAVED_CARDS_MAX + 5 }, (_, i) => `01890a5d-ac96-774b-bcce-${String(i).padStart(12, '0')}`);
    const m = spy(); await requestCardsByIds(m.db, [A], many);
    assert.equal((m.seen[0].params[1] as string[]).length, SAVED_CARDS_MAX + 5);
  });

  test('THE CONTROL: with nobody blocked — none given, or none uuid-shaped — the statement is the one it was', async () => {
    const before = spy(); await requestCardsByIds(before.db, [B, A]);
    for (const blocked of [[], ['not-an-id', '']]) {
      const s = spy(); await requestCardsByIds(s.db, [B, A], blocked);
      assert.equal(s.seen[0].sql, before.seen[0].sql);
      assert.deepEqual(s.seen[0].params, [[B, A]]);
    }
    assert.doesNotMatch(before.seen[0].sql, /customer_id/, 'a statement with nobody blocked reads the customer');
  });
});

// RBC-a (rev11's FEATURE REVIEW 15): a block made from an advert's page says «لن يظهر في محفوظاتك», so the saved
// properties' and listings' cards leave out the advertisers the visitor blocked, by the same accounts on `owner_id`.
describe('RBC-a: the saved properties\' and listings\' cards leave out the advertisers the visitor blocked', () => {
  const X = '01890a5d-ac96-774b-bcce-b302099c00aa', Y = '01890a5d-ac96-774b-bcce-b302099c00bb';
  for (const [name, read, alias] of [['properties', propertyCardsByIds, 'p'], ['listings', listingCardsByIds, 'l']] as const) {
    test(`${name}: with blocked accounts, one clause on the owner and every uuid-shaped account as its parameter`, async () => {
      const { db, seen } = spy();
      await read(db, [B, A], [X, 'not-an-id', Y, X]);
      const { sql, params } = seen[0];
      assert.match(sql, new RegExp(`WHERE ${alias}\\.id = ANY\\(\\$1::uuid\\[\\]\\)\\s+AND ${alias}\\.owner_id <> ALL\\(\\$2::uuid\\[\\]\\)\\s+ORDER BY`));
      assert.deepEqual(params, [[B, A], [X, Y]]);
      // The owner is read in the statement and never selected: the card publishes none.
      assert.doesNotMatch(sql.slice(0, sql.indexOf('FROM')), /owner_id/);
    });
    test(`${name}: THE CONTROL, with nobody blocked the statement is the one it was`, async () => {
      const before = spy(); await read(before.db, [B, A]);
      for (const blocked of [[], ['not-an-id', '']]) {
        const s = spy(); await read(s.db, [B, A], blocked);
        assert.equal(s.seen[0].sql, before.seen[0].sql);
        assert.deepEqual(s.seen[0].params, [[B, A]]);
      }
      assert.doesNotMatch(before.seen[0].sql, /owner_id/, 'a statement with nobody blocked reads the owner');
    });
  }
});
