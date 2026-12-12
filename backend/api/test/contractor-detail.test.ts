// منصة مقاولون — C2, without a database.
//
// These hand the query a fabricated row, so they say nothing about whether the
// SQL is valid against the schema — `contractors.db.test.ts` is the only thing
// that does. What they cover is the part a schema cannot: which of three
// addresses was used, what the route answers for each, and that a phone number
// which goes IN never comes back OUT.
//
// NO PHONE LITERALS. Every phone-shaped string here is built at runtime from
// parts, because a literal in a test file is a literal in the repository and
// the scanner in the push gate is right to refuse them.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Fastify from 'fastify';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/contractors.ts';
import {
  resolveContractor, contractorById, CONTRACTOR_DETAIL_SCHEMA,
} from '../../core/src/contractor-detail.ts';

/**
 * Fixture numbers, written out and declared in
 * `backend/etl/fixtures/known-numbers.txt`, never assembled at runtime — an
 * assembled phone is invisible to the push gate's detector, which is worse than
 * either a declared literal or no fixture at all. The measurement and the
 * argument are at the top of `contractors.db.test.ts`; they are not repeated
 * here, because a second copy of that note is a second place for its own
 * example numbers to live.
 */
const legacyAddress = () => '+966590012345';

/** Phone-SHAPED and deliberately not a number: the X's cannot be dialled. */
const LEAK = '+9665XXXXXXXX';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const OTHER = '01890a5d-ac96-774b-bcce-b302099a8058';

/**
 * A queryer that answers each statement from a table of matchers, and records
 * every statement it was given. Canned rows keyed by a fragment rather than one
 * `rows` for everything, because this route issues up to three DIFFERENT
 * statements and a single canned answer would make all three look alike — the
 * fixture would then satisfy any resolution order, including a wrong one.
 */
function fake(answers: [RegExp, Record<string, unknown>[]][]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => {
      seen.push({ sql, params });
      for (const [pattern, rows] of answers) if (pattern.test(sql)) return { rows };
      return { rows: [] };
    },
  };
  return { db, seen };
}

const directoryRow = (over: Record<string, unknown> = {}) => ({
  id: ID, slug: 'nassar-riyadh-4k7m2p', name: 'مؤسسة النصر',
  image_url: '', about_me: '', city_id: 3, region_id: 1,
  verification_status: 'verified', nafath_verified_at: new Date('2026-02-01T00:00:00Z'),
  joined_on: '2026-01-15',
  is_available: true, rating_count: 4, rating_avg: '4.250',
  avg_response_minutes: '12.5', hourly_rate_minor: 15000, hourly_rate_text: '',
  trades: [], service_areas: [], portfolio: [],
  portfolio_total: 0, jobs_done_count: 0, ...over,
});

describe('an address becomes an account, by the cheapest route that answers', () => {
  test('a uuid is matched as one, and never reaches a cast as a string', async () => {
    const { db, seen } = fake([[/WHERE id = \$1::uuid/, [{ id: ID, slug: 's' }]]]);
    const hit = await resolveContractor(db, ID);
    assert.deepEqual(hit, { id: ID, slug: 's', matchedBy: 'id' });
    assert.equal(seen.length, 1, 'a uuid should be answered by one statement');
  });

  test('A MALFORMED UUID IS NEVER CAST, so a typo is a 404 and not a 500', async () => {
    // `SELECT … WHERE id = 'not-a-uuid'::uuid` is Postgres 22P02, which arrives
    // as a 500 unless something maps it. Nothing here maps it, so the shape of
    // the fix is to not make the query — tested by asserting no statement this
    // route issues contains the cast.
    const { db, seen } = fake([]);
    await resolveContractor(db, 'nassar-riyadh-4k7m2p');
    const cast = seen.filter((s) => s.sql.includes('::uuid'));
    assert.deepEqual(cast, [], 'a non-uuid address reached a ::uuid cast');
  });

  test('a canonical slug is matched without ever consulting the redirect table',
    async () => {
      // The ordering is the whole of the mitigation available today: the door
      // that takes a phone is opened only when the cheap lookups have missed.
      const { db, seen } = fake([[/WHERE slug = \$1/, [{ id: ID, slug: 'nassar-riyadh-4k7m2p' }]]]);
      const hit = await resolveContractor(db, 'nassar-riyadh-4k7m2p');
      assert.equal(hit?.matchedBy, 'slug');
      const resolved = seen.filter((s) => s.sql.includes('slug_resolve'));
      assert.deepEqual(resolved, [],
        'a canonical address consulted the legacy table, widening the one surface '
        + 'that takes a phone number');
    });

  test('a legacy address resolves, and the destination is checked again',
    async () => {
      const address = legacyAddress();
      const { db, seen } = fake([
        [/slug_resolve/, [{ id: ID }]],
        [/WHERE id = \$1$/m, [{ id: ID, slug: 'nassar-riyadh-4k7m2p' }]],
      ]);
      const hit = await resolveContractor(db, address);
      assert.deepEqual(hit, { id: ID, slug: 'nassar-riyadh-4k7m2p', matchedBy: 'legacy' });
      // The address went to the door as a parameter and not as text spliced
      // into a statement.
      const door = seen.find((s) => s.sql.includes('slug_resolve'));
      // Through the metered door since 0582 (legal issue 31e), charged to a caller: here none was named, so the shared
      // 'unnamed' meter, never no meter.
      assert.ok(door?.sql.includes('slug_resolve_worker($1, $2)'), door?.sql);
      assert.deepEqual(door?.params, [address, 'unnamed']);
      assert.ok(!door?.sql.includes(address), 'the address was interpolated into SQL');
    });

  test('the legacy door is charged to the caller it is given', async () => {
    const address = legacyAddress();
    const { db, seen } = fake([[/slug_resolve/, [{ id: null }]]]);
    assert.equal(await resolveContractor(db, address, '203.0.113.7'), null);
    const door = seen.find((s) => s.sql.includes('slug_resolve'));
    assert.deepEqual(door?.params, [address, '203.0.113.7']);
  });

  test('A LEGACY ADDRESS FOR A HIDDEN CONTRACTOR IS A 404, NOT A REDIRECT TO ONE',
    async () => {
      // `legacy_slugs` records where an address WENT and outlives the row's
      // visibility. A contractor suspended since the link was published still
      // resolves to an id, and redirecting there would send the caller to a
      // page that 404s — two round trips to reach the same answer, and a
      // redirect is itself a disclosure that the address once meant something.
      const { db } = fake([
        [/slug_resolve/, [{ id: ID }]],
        // the directory declines
      ]);
      assert.equal(await resolveContractor(db, legacyAddress()), null);
    });

  test('an address that matches nothing is null, having tried all three',
    async () => {
      const { db, seen } = fake([[/slug_resolve/, [{ id: null }]]]);
      assert.equal(await resolveContractor(db, 'no-such-slug-000000'), null);
      assert.ok(seen.some((s) => s.sql.includes('slug_resolve')),
        'gave up before trying the legacy form');
    });
});

describe('the detail body', () => {
  test('the join date is the Riyadh day, and the statement never selects the instant', async () => {
    const { db, seen } = fake([[/portfolio_total/, [directoryRow()]]]);
    const body = await contractorById(db, ID, 'id');
    assert.equal(body?.joinedAt, '2026-01-15');
    const sql = seen.find((s) => /portfolio_total/.test(s.sql))!.sql;
    assert.match(sql, /to_char\(d\.created_at AT TIME ZONE 'Asia\/Riyadh', 'YYYY-MM-DD'\) AS joined_on/);
    assert.ok(!/d\.created_at,/.test(sql), 'the exact creation instant is selected for the page');
  });

  test('nafath is a yes or no, and never a date', async () => {
    const { db } = fake([[/portfolio_total/, [directoryRow()]]]);
    const body = await contractorById(db, ID, 'id');
    assert.equal(body?.nafathVerified, true);
    assert.ok(!Object.keys(body ?? {}).some((k) => /nafath.*at/i.test(k)),
      'the WHEN of a Nafath check reached the response');
  });

  test('only `verified` earns the badge', async () => {
    for (const [status, expected] of [
      ['verified', true], ['pending', false], ['rejected', false], ['unverified', false],
    ] as const) {
      const { db } = fake([[/portfolio_total/, [directoryRow({ verification_status: status })]]]);
      const body = await contractorById(db, ID, 'id');
      assert.equal(body?.verified, expected, `${status} produced verified=${body?.verified}`);
    }
  });

  test('an empty collection is an array, not null', async () => {
    // `json_agg` over no rows is NULL rather than `[]`, and a client reading
    // `.length` off the declared array type would throw on it.
    const { db } = fake([[/portfolio_total/, [directoryRow({
      trades: null, service_areas: null, portfolio: null,
    })]]]);
    const body = await contractorById(db, ID, 'id');
    assert.deepEqual(body?.trades, []);
    assert.deepEqual(body?.serviceAreas, []);
    assert.deepEqual(body?.portfolio, []);
  });
});

describe('what the route answers', () => {
  const serve = (answers: [RegExp, Record<string, unknown>[]][]) => {
    const { db, seen } = fake(answers);
    return { app: buildServer({ probes: [], keys: [], db }), seen };
  };

  test('A LEGACY ADDRESS GETS A REDIRECT AND NO PROFILE', async () => {
    const address = legacyAddress();
    const { app, seen } = serve([
      [/slug_resolve/, [{ id: ID }]],
      [/WHERE id = \$1$/m, [{ id: ID, slug: 'nassar-riyadh-4k7m2p' }]],
      [/portfolio_total/, [directoryRow()]],
    ]);
    const res = await app.inject({
      method: 'GET', url: `/api/v1/contractors/${encodeURIComponent(address)}`,
    });
    assert.equal(res.statusCode, 301);
    assert.equal(res.headers.location, '/api/v1/contractors/nassar-riyadh-4k7m2p');

    // The point of the redirect, asserted rather than assumed: the body query
    // never ran, so no profile was assembled in answer to a phone number.
    assert.deepEqual(seen.filter((s) => s.sql.includes('portfolio_total')), [],
      'the profile was assembled for a legacy address, which the redirect exists to avoid');

    // And the address itself is not in what comes back — not in the body, and
    // not echoed into the Location header.
    const whole = JSON.stringify(res.json()) + String(res.headers.location);
    assert.ok(!whole.includes(address), 'the address came back in the response');
    await app.close();
  });

  test('a canonical address serves the body', async () => {
    const { app } = serve([
      [/WHERE slug = \$1/, [{ id: ID, slug: 'nassar-riyadh-4k7m2p' }]],
      [/portfolio_total/, [directoryRow()]],
    ]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/nassar-riyadh-4k7m2p' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().matchedBy, 'slug');
    assert.equal(res.json().id, ID);
    await app.close();
  });

  test('DEFENCE ONE: the shaping drops a column the row happens to carry', async () => {
    // Tested with the schema out of the way, because `detail()` builds its
    // result field by field and never copies an unknown column. That is the
    // defence actually doing the work here.
    //
    // THIS TEST USED TO CLAIM THE SCHEMA DID IT, and a mutation caught the lie:
    // deleting `200: CONTRACTOR_DETAIL_SCHEMA` from the route left it green,
    // because the phone had never reached the serialiser to be dropped. One
    // test named after two mechanisms tests whichever runs first and reports
    // the other as covered. C1 already had this split, with the reason in its
    // own comment — "without this the schema is asserted about a value that was
    // never there" — and I wrote the merged version anyway.
    //
    // THE LIST IS ALL THE NUMBERS NOW. Until 10 November 2026 (owner: «contact through the
    // app only», everywhere a user contacts another user) `phone` and `whatsapp` were
    // declared fields, YOUR-STEPS AQ having made a contractor's phone public, and this test
    // asserted exactly one of the numbers on the row survived. None does. The row below
    // carries every number the query ever read: the raw profile columns, the login number
    // and both proved copies, and the shaping must not build any of them into the body.
    const { db, seen } = fake([[/portfolio_total/, [directoryRow({
      contact_phone: LEAK, whatsapp_phone: LEAK, login_phone: LEAK, proved_contact: LEAK,
      proved_whatsapp: LEAK, phone: LEAK, whatsapp: LEAK,
      email: 'x@y.z', suspension_reason: 'fraud', name_folded: 'x', search: 'x',
    })]]]);
    const body = await contractorById(db, ID, 'id') as unknown as Record<string, unknown>;
    for (const leaked of ['contact_phone', 'whatsapp_phone', 'login_phone', 'proved_contact',
                          'proved_whatsapp', 'phone', 'whatsapp', 'email',
                          'suspension_reason', 'name_folded', 'search']) {
      assert.equal(body[leaked], undefined, `the shaping passed ${leaked} through`);
    }
    assert.ok(!JSON.stringify(body).includes('XXXX'), 'a number reached the body');
    // And the query no longer READS them, which is the better defence than dropping them.
    const sql = seen.map((q) => q.sql).join('\n');
    for (const column of ['contact_phone', 'whatsapp_phone', 'a.phone']) {
      assert.ok(!sql.includes(column), `the contractor query reads ${column}`);
    }
    // The control: it did not simply return nothing.
    assert.equal(body.name, 'مؤسسة النصر');
    assert.equal(body.verified, true);
  });

  test('DEFENCE TWO: the response schema drops one the shaping let through',
    async () => {
      // Tested with the shaping out of the way — a handler that returns both
      // kinds of number directly — so this asserts the schema and not `detail()`.
      //
      // Nothing phone-shaped is declared (10 November 2026), so a handler that returns
      // every spelling of a number must come out with none of them, and with the name:
      // a schema that dropped everything would pass the first half alone.
      const app = Fastify({ logger: false });
      app.get('/x', { schema: { response: { 200: CONTRACTOR_DETAIL_SCHEMA } } },
        async () => ({ id: 'a', matchedBy: 'id', name: 'n', verified: false,
                       contactPhone: LEAK, whatsappPhone: LEAK, phone: LEAK, whatsapp: LEAK }));
      const res = await app.inject({ method: 'GET', url: '/x' });
      assert.equal(res.body.includes('XXXX'), false,
        'the response schema kept a number');
      for (const gone of ['phone', 'whatsapp', 'contactPhone', 'whatsappPhone']) {
        assert.equal(res.json()[gone], undefined, `the schema declares ${gone}`);
      }
      assert.equal(res.json().name, 'n', 'the schema dropped everything');
      await app.close();
    });

  test('AND THE ROUTES ACTUALLY DECLARE THEM — no behavioural test can say so',
    async () => {
      // A MUTATION FOUND THIS GAP AND NOTHING ELSE WOULD HAVE. Deleting
      // `200: CONTRACTOR_DETAIL_SCHEMA` from the route left every test green,
      // including the one above: that one builds its OWN Fastify app with the
      // schema attached, so it proves the schema is right and says nothing
      // about whether the route uses it. C1 has the same gap for the same
      // reason.
      //
      // There is no behavioural shadow to catch it, and that is a property of
      // the situation rather than a gap in imagination. `detail()` builds its
      // result field by field, so nothing undeclared ever reaches the
      // serialiser through the real route, so removing the serialiser changes
      // no response. The two defences are in series and the outer one is
      // invisible while the inner one holds — which is exactly when it matters,
      // because the inner one is a hand-written column list and the outer one
      // is what catches the day somebody adds a field to it.
      //
      // So this reads the source. Crude, and the honest instrument available:
      // Fastify does not expose a registered route's schema after the fact, and
      // `db-gate.test.ts` reads a manifest for the same reason.
      const src = readFileSync(new URL('../src/server.ts', import.meta.url), 'utf8');
      for (const [route, schema] of [
        ['/api/v1/contractors', 'CONTRACTOR_PAGE_SCHEMA'],
        ['/api/v1/contractors/:slugOrId', 'CONTRACTOR_DETAIL_SCHEMA'],
      ] as const) {
        const at = src.indexOf(`app.get('${route}'`);
        assert.ok(at > 0, `${route} is no longer registered under that path`);
        // To the end of this route's own options object: the next `app.get(`,
        // or the end of the file for the last one.
        const next = src.indexOf('app.get(', at + 1);
        const block = src.slice(at, next === -1 ? undefined : next);
        assert.ok(new RegExp(`200:\\s*${schema}`).test(block),
          `${route} no longer declares ${schema} for its 200, so a property the `
          + `shaping let through would be serialised by no schema at all`);
      }
    });

  test('nothing found is 404, and says nothing about which reason', async () => {
    const { app } = serve([[/slug_resolve/, [{ id: null }]]]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/no-such-slug' });
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json(), { error: { code: 'not_found' } });
    await app.close();
  });

  test('an unknown address is a 404 — and this says nothing about customers',
    async () => {
      // NAMED FOR WHAT IT DRIVES. It used to be called "a customer is the same
      // 404 as a stranger" and it drove `serve([])`, where every statement
      // returns no rows — so the route 404s because NOTHING resolves, and the
      // test passes identically for a customer, a stranger, a typo, or a route
      // that lost its handler. `mokawlon-3a` measured the consequence: with the
      // destination re-check DELETED, this test stayed green. It is
      // for-all-over-empty, and the name pointed a reader at coverage it did
      // not have — its old comment even claimed to show that the exclusion is
      // "the view's shape rather than a check somebody has to remember", while
      // driving a fixture in which the view is never consulted.
      //
      // The customer case cannot be driven here at all, and that is the useful
      // part: a customer has a slug and no contractor profile, so the view
      // returns nothing for it — which against a FAKE database is the same
      // empty answer as everything else. Only a real view can tell them apart,
      // so that assertion lives in `contractor-detail.db.test.ts` against a
      // customer row that actually exists.
      const { app } = serve([[/slug_resolve/, [{ id: null }]]]);
      const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/no-such-slug' });
      assert.equal(res.statusCode, 404);
      assert.deepEqual(res.json(), { error: { code: 'not_found' } });
      await app.close();
    });

  test('no database is 503, not an invented 404', async () => {
    const app = buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: `/api/v1/contractors/${OTHER}` });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'not_configured');
    await app.close();
  });
});

describe("past the caller's meter (0582, legal issue 31e)", () => {
  /** A database whose metered door refuses the way Postgres does: a raise carrying the constraint `rate_limited`. */
  const refusing = () => {
    const seen: { sql: string; params: readonly unknown[] }[] = [];
    const db: Queryer = {
      query: async (sql, params = []) => {
        seen.push({ sql, params });
        if (sql.includes('slug_resolve_worker')) {
          throw Object.assign(new Error('too many old contractor addresses asked by one caller'), { code: 'P0001', constraint: 'rate_limited' });
        }
        return { rows: [] };
      },
    };
    return { db, seen };
  };

  for (const path of ['', '/reviews', '/photos']) {
    test(`C2${path || ''}: a refused caller gets 429 with the hour to wait, and nothing about the address`, async () => {
      const { db, seen } = refusing();
      const app = buildServer({ probes: [], keys: [], db });
      const address = legacyAddress();
      const res = await app.inject({
        method: 'GET', url: `/api/v1/contractors/${encodeURIComponent(address)}${path}`, remoteAddress: '198.51.100.31' });
      assert.equal(res.statusCode, 429);
      assert.equal(res.headers['retry-after'], '3600');
      assert.deepEqual(res.json(), { error: { code: 'rate_limited' } });
      assert.ok(!res.payload.includes(address.slice(4)), 'the reply carried the address back');
      const door = seen.find((s) => s.sql.includes('slug_resolve_worker'));
      assert.deepEqual(door?.params, [address, '198.51.100.31'], 'the route charged someone other than the request\'s address');
      await app.close();
    });
  }

  test('a canonical slug never reaches the meter, so a spent caller still reads every current page', async () => {
    const { db, seen } = refusing();
    const answering: Queryer = {
      query: async (sql, params = []) => (/WHERE slug = \$1/.test(sql)
        ? (seen.push({ sql, params }), { rows: [{ id: ID, slug: 'nassar-riyadh-4k7m2p' }] })
        : /portfolio_total/.test(sql) ? { rows: [directoryRow()] } : db.query(sql, params)),
    };
    const app = buildServer({ probes: [], keys: [], db: answering });
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/nassar-riyadh-4k7m2p', remoteAddress: '198.51.100.31' });
    assert.equal(res.statusCode, 200);
    assert.ok(!seen.some((s) => s.sql.includes('slug_resolve_worker')), 'a canonical address was charged to the meter');
    await app.close();
  });

  test('any other failure at the door is still a failure, not a 429', async () => {
    const db: Queryer = {
      query: async (sql) => {
        if (sql.includes('slug_resolve_worker')) throw Object.assign(new Error('boom'), { code: '57014' });
        return { rows: [] };
      },
    };
    const app = buildServer({ probes: [], keys: [], db });
    const res = await app.inject({ method: 'GET', url: `/api/v1/contractors/${encodeURIComponent(legacyAddress())}` });
    assert.equal(res.statusCode, 500);
    await app.close();
  });
});
