// منصة مقاولون — H12, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import {
  resolveTarget, TARGETS, TARGET_TYPES, REFUSED, RESOLVE_BODY_SCHEMA,
} from '../../core/src/resolve.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099e0001';
/** Phone-SHAPED and not dialable: the X's are not digits. */
const LEAK = '+9665XXXXXXXX';
const COMPOSITE = `${LEAK}/2026-01-02 10:00:00.000`;

function spy(...results: Record<string, unknown>[][]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => {
      seen.push({ sql, params });
      return { rows: results[seen.length - 1] ?? [] };
    },
  };
  return { db, seen };
}

const found = [{ id: ID }];
const live = [{ id: ID, slug: 'abu-khalid-x7k2qp' }];

describe('H12 takes the address in a body, and three of them are phones', () => {
  test('THE ROUTE IS A POST AND THERE IS NO GET, which is the whole design', async () => {
    // `worker` is a bare phone; `good` and `request` are `{ownerPhone}/{date}`.
    // A querystring reaches an access log exactly as a path does, and unlike H3
    // nothing points at this address, so a GET buys nothing to trade for it.
    const app = await buildServer({ probes: [], keys: [], db: spy().db });
    const get = await app.inject({ method: 'GET', url: '/api/v1/resolve?type=worker&id=x' });
    assert.equal(get.statusCode, 404,
      'a GET form exists, so a phone can be put in a querystring');
    await app.close();
  });

  test('THE REPLY NEVER ECHOES THE ADDRESS, not even in a 404', async () => {
    // A 404 repeating `+9665…/2026-01-02` puts the number into whatever the
    // client logs, which moves the exposure rather than closing it.
    const app = await buildServer({ probes: [], keys: [], db: spy([], []).db });
    const res = await app.inject({
      method: 'POST', url: '/api/v1/resolve',
      payload: { type: 'request', id: COMPOSITE },
    });
    assert.equal(res.statusCode, 404);
    const body = res.payload;
    assert.ok(!body.includes('XXXX'), 'the 404 repeated the phone it was given');
    assert.ok(!body.includes('2026-01-02'), 'the 404 repeated the address');
    assert.equal(res.json().error.details, undefined, 'a details bag carried it back');
    await app.close();
  });

  test('and a HIT does not echo it either', async () => {
    const app = await buildServer({ probes: [], keys: [], db: spy(found, live).db });
    const res = await app.inject({
      method: 'POST', url: '/api/v1/resolve',
      payload: { type: 'worker', id: LEAK },
    });
    assert.equal(res.statusCode, 200);
    assert.ok(!res.payload.includes('XXXX'), 'the reply carried the phone back');
    assert.deepEqual(res.json(), { kind: 'contractor', id: ID, slug: 'abu-khalid-x7k2qp' });
    await app.close();
  });
});

describe('H12 answers for the types it serves and refuses the one it does not', () => {
  test('CHAT IS REFUSED BY THE SCHEMA, not half-answered', async () => {
    // A thread is party-only. Resolving one here would answer "does this
    // conversation exist" to anybody who can guess a deterministic id, and J1-J7
    // do not exist yet — an endpoint resolving an address the API cannot serve
    // is worse than one that says so.
    assert.deepEqual([...REFUSED], ['chat']);
    for (const r of REFUSED) {
      assert.ok(!(TARGET_TYPES as string[]).includes(r), `${r} is answerable after all`);
    }
    const app = await buildServer({ probes: [], keys: [], db: spy().db });
    const res = await app.inject({
      method: 'POST', url: '/api/v1/resolve', payload: { type: 'chat', id: 'a_b' } });
    assert.equal(res.statusCode, 400, 'a chat target was accepted');
    await app.close();
  });

  test('GOOD RESOLVES THROUGH THE LISTING ENTITY, because that is where the ETL put it', async () => {
    // The old `goods` collection folded into `listings` and its legacy addresses
    // were written under the `listing` entity. A `good` target is a listing
    // target with an older name.
    const { db, seen } = spy(found, live);
    const hit = await resolveTarget(db, 'good', COMPOSITE);
    assert.equal(seen[0].params[0], 'listing', 'a good was looked up under its own entity');
    assert.equal(hit?.kind, 'listing', 'a good came back calling itself a good');
    assert.ok(seen[1].sql.includes('listings_live'));
  });

  test('every type maps to a real view and a stable outward name', async () => {
    for (const t of TARGET_TYPES) {
      const { db, seen } = spy(found, live);
      const hit = await resolveTarget(db, t, 'x');
      if (TARGETS[t].entity === 'worker') {
        // A contractor's old address goes through the caller's meter since 0582 (legal issue 31e), not slug_resolve.
        assert.ok(seen[0].sql.includes('slug_resolve_worker($1, $2)'), `${t} skipped the metered door`);
        assert.deepEqual(seen[0].params, ['x', 'unnamed']);
      } else {
        assert.ok(!seen[0].sql.includes('slug_resolve_worker'), `${t} was charged to the contractor meter`);
        assert.equal(seen[0].params[0], TARGETS[t].entity, `${t} used the wrong entity`);
      }
      assert.ok(seen[1].sql.includes(TARGETS[t].view), `${t} read the wrong view`);
      assert.equal(hit?.kind, TARGETS[t].kind);
    }
  });

  test('THE VIEW NAME IS NEVER SOMETHING A CALLER SENT', async () => {
    // It is interpolated, so this is the assertion that says why that is safe.
    const views = TARGET_TYPES.map((t) => TARGETS[t].view);
    for (const v of views) {
      assert.match(v, /^[a-z_]+$/, `${v} is not a bare identifier`);
    }
    const app = await buildServer({ probes: [], keys: [], db: spy().db });
    const res = await app.inject({
      method: 'POST', url: '/api/v1/resolve',
      payload: { type: 'accounts; DROP TABLE x', id: 'a' } });
    assert.equal(res.statusCode, 400, 'an arbitrary type reached the interpolation');
    await app.close();
  });
});

describe('H12 resolves against what is live, not against what once was', () => {
  test('A RESOLVED-BUT-GONE ADDRESS IS A MISS', async () => {
    // `legacy_slugs` outlives the row it names — that is what it is for — so a
    // hit there says an address once existed, never that the thing is still
    // there or still public. A three-month-old notification is exactly that case.
    const { db, seen } = spy(found, []);
    assert.equal(await resolveTarget(db, 'property', 'firestore-id'), null);
    assert.equal(seen.length, 2, 'the live view was not consulted');
  });

  test('an unknown address is a miss and costs one statement', async () => {
    const { db, seen } = spy([{ id: null }]);
    assert.equal(await resolveTarget(db, 'property', 'nope'), null);
    assert.equal(seen.length, 1, 'a miss still queried the view');
  });

  test('ALL THREE MISSES ANSWER THE SAME 404', async () => {
    // Unknown, resolved-but-deleted, and resolved-but-not-public. Telling them
    // apart would say which addresses once existed.
    const cases: Record<string, Record<string, unknown>[][]> = {
      unknown: [[{ id: null }]],
      gone: [found, []],
      empty: [[]],
    };
    for (const [name, rows] of Object.entries(cases)) {
      const app = await buildServer({ probes: [], keys: [], db: spy(...rows).db });
      const res = await app.inject({
        method: 'POST', url: '/api/v1/resolve', payload: { type: 'property', id: 'x' } });
      assert.equal(res.statusCode, 404, name);
      assert.deepEqual(res.json(), { error: { code: 'not_found' } }, `${name} said more`);
      await app.close();
    }
  });
});

describe('the route validates before it looks anything up', () => {
  const post = async (
    payload: Record<string, unknown>, ...rows: Record<string, unknown>[][]
  ) => {
    const app = await buildServer({ probes: [], keys: [], db: spy(...rows).db });
    const res = await app.inject({ method: 'POST', url: '/api/v1/resolve', payload });
    await app.close();
    return res;
  };

  test('a missing field, an empty id and an over-long id are all 400', async () => {
    assert.equal((await post({ type: 'worker' })).statusCode, 400);
    assert.equal((await post({ id: 'x' })).statusCode, 400);
    assert.equal((await post({ type: 'worker', id: '' })).statusCode, 400);
    assert.equal((await post({ type: 'worker', id: 'x'.repeat(201) })).statusCode, 400);
  });

  test('AN UNKNOWN FIELD IS REFUSED, not stripped', async () => {
    // On a body a stripped field is worse than on a querystring: a 200 having
    // ignored a misspelled key is indistinguishable from one that did what was
    // asked.
    assert.equal((await post({ type: 'worker', id: 'x', scope: 'all' })).statusCode, 400);
  });

  test('the enum in the body schema is exactly the answerable set', async () => {
    assert.deepEqual([...RESOLVE_BODY_SCHEMA.properties.type.enum], TARGET_TYPES,
      'the schema and the table disagree about what can be asked for');
  });

  test('without a database it is 503', async () => {
    const app = await buildServer({ probes: [], keys: [] });
    const res = await app.inject({
      method: 'POST', url: '/api/v1/resolve', payload: { type: 'worker', id: 'x' } });
    assert.equal(res.statusCode, 503);
    await app.close();
  });
});

describe("H12 and a contractor's old address (0582, legal issue 31e)", () => {
  test("a `worker` target is charged to the request's address, and a refused caller gets 429 and nothing else", async () => {
    const seen: { sql: string; params: readonly unknown[] }[] = [];
    const db: Queryer = {
      query: async (sql, params = []) => {
        seen.push({ sql, params });
        if (sql.includes('slug_resolve_worker')) {
          throw Object.assign(new Error('too many'), { code: 'P0001', constraint: 'rate_limited' });
        }
        return { rows: [] };
      },
    };
    const app = await buildServer({ probes: [], keys: [], db });
    const res = await app.inject({
      method: 'POST', url: '/api/v1/resolve', payload: { type: 'worker', id: LEAK }, remoteAddress: '198.51.100.32' });
    assert.equal(res.statusCode, 429);
    assert.equal(res.headers['retry-after'], '3600');
    assert.deepEqual(res.json(), { error: { code: 'rate_limited' } });
    assert.deepEqual(seen.map((s) => s.params), [[LEAK, '198.51.100.32']], 'the meter was not the first and only thing asked');
    await app.close();
  });

  test('every other type never touches that meter', async () => {
    const { db, seen } = spy(found, live);
    await resolveTarget(db, 'property', 'x', '198.51.100.32');
    assert.ok(!seen.some((s) => s.sql.includes('slug_resolve_worker')));
  });
});
