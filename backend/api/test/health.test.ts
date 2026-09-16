// منصة مقاولون — `/health`, and the three answers it must be able to give.
//
// A health check that cannot go red and one that is passing look identical from
// outside, so every test here is a REFUSAL case except the one that is not.
// (`mokawlon-3a`, on what to measure in this file before it existed.)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { healthReport, databaseProbe } from '../src/health.ts';

const ok = { name: 'db', run: async () => {} };
const bad = { name: 'db', run: async () => { throw new Error('connection refused'); } };

describe('/health cannot be green before the things it reports on exist', () => {
  test('no probes registered is 503 unconfigured, not 200', async () => {
    // THE ONE THAT MATTERS. A first commit wires the endpoint and nothing
    // behind it; answering ok there is a check that never ran wearing the face
    // of one that did, and it stays green through every deploy that forgets a
    // dependency rather than breaking one.
    const app = buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().status, 'unconfigured');
    await app.close();
  });

  test('a failing dependency is 503, names WHICH, and publishes no address',
    async () => {
      // The response said `connect ECONNREFUSED <host>:<port>` — no credentials,
      // and the topology, on an endpoint that is unauthenticated by design.
      // (`mokawlon-2f`, who measured a real `pg` failure rather than reasoning
      // about the message.)
      const logged: Array<[string, string]> = [];
      const app = buildServer({
        probes: [bad], keys: [],
        health: { onFailure: (n, m) => { logged.push([n, m]); } },
      });
      const res = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(res.statusCode, 503);
      const body = res.json();
      assert.equal(body.status, 'degraded');
      assert.equal(body.probes.db.ok, false, 'the answer must still name which is down');
      assert.equal(body.probes.db.detail, undefined, 'the failure text reached the body');
      assert.equal(JSON.stringify(body).includes('connection refused'), false);

      // AND IT WENT SOMEWHERE. Without this, "redacted" and "never captured"
      // are the same test — the shape this whole suite is written against.
      assert.deepEqual(logged, [['db', 'connection refused']],
        'the reason was dropped rather than logged');
      await app.close();
    });

  test('a healthy dependency is 200, and the answer says WHICH was checked',
    async () => {
      // `{"db":"ok"}` from a build with no database probe and one that queried
      // it read the same. `checked` is what lets a reader tell them apart.
      const app = buildServer({ probes: [ok], keys: [] });
      const res = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.json().checked, ['db']);
      await app.close();
    });

  test('a probe that rejects with something other than an Error still degrades',
    async () => {
      // THE SUITE WAS GREEN BECAUSE EVERY FIXTURE THREW AN `Error`. Nothing
      // requires a probe to, and `(err as Error).message` on a rejection that
      // is not one reads `undefined` at best and throws at worst — inside the
      // catch, so `Promise.all` rejects, the route's await throws, and the
      // degraded report this endpoint exists to produce is lost. The 500 that
      // replaces it is rendered by Fastify's default handler, which does none
      // of the redaction above. (`mokawlon-3a`, measured at the endpoint.)
      // A SINK IS REGISTERED, and that is what makes this test able to see the
      // class at all. `sink.onFailure?.()` short-circuits when none is passed,
      // so the argument is never evaluated and every rejection shape looked
      // fine — the same contingent sensitivity as a fixture that happens to
      // take the one working path. Measured with a sink: `undefined` and `null`
      // were 500, the rest 503.
      for (const thrown of ['a string', undefined, null, { code: 'ECONNREFUSED' }, 42]) {
        const logged: string[] = [];
        const app = buildServer({
          probes: [{ name: 'db', run: async () => { throw thrown; } }], keys: [],
          health: { onFailure: (_n, m) => { logged.push(m); } },
        });
        const res = await app.inject({ method: 'GET', url: '/health' });
        assert.equal(res.statusCode, 503,
          `rejecting with ${String(thrown)} gave ${res.statusCode}`);
        assert.equal(res.json().probes.db.ok, false);
        assert.equal(logged.length, 1, `no reason recorded for ${String(thrown)}`);
        // NOT `typeof logged[0] === 'string'`, which is what this line said and
        // which THE EMPTY STRING SATISFIES. That is not a small looseness: the
        // shape pinned two tests below produced exactly the empty string, and
        // this assertion stayed green through it. An oracle met by the failure
        // it exists to catch is the defect, not the wording.
        assert.ok(logged[0].length > 0,
          `an empty reason was recorded for ${String(thrown)}`);
        await app.close();
      }
    });

  test('a rejection that fights being described still degrades', async () => {
    // The property is that the catch cannot throw for ANY value, which a case
    // list cannot establish — but these are the cases that break the obvious
    // implementations, so they are the ones worth pinning. The Proxy is the one
    // that mattered: `JSON.stringify` throws on it, and the recovery
    // `String(err)` throws again, so the 500 returns by a second route.
    // (`mokawlon-2f`.)
    const hostile: unknown[] = [
      Object.create(null),
      { get toString() { throw new Error('no'); } },
      new Proxy({}, { get() { throw new Error('no'); } }),
      // THE UNIQUE WITNESS IN THIS LIST — do not delete it. It throws at
      // `err instanceof Error`, the earliest EVALUATED read, so a fix that
      // wrapped only the recovery tail would leave it outside the try and it
      // would still be a 500. `mokawlon-2f` measured the four arms: with this
      // case, a mutant moving `instanceof` outside the try reds; without it,
      // that mutant and a surgical variant BOTH survive. Nothing else here
      // carries it.
      //
      // And the reason is short-circuiting, which is worth knowing because it
      // tells you how to find such a case rather than guess at one.
      // `err instanceof Error && typeof err.message === 'string'` never reads
      // `.message` for a non-Error, so the get-throwing Proxy above throws at
      // `JSON.stringify` instead — inside the try under every candidate fix.
      // Only a `getPrototypeOf` trap throws at `instanceof` itself. Reading the
      // guard's evaluation order produces the discriminating value; lengthening
      // the list does not, however long it gets.
      new Proxy({}, { getPrototypeOf() { throw new Error('no'); } }),
      Symbol('nope'),
      10n,
      (() => { const c: Record<string, unknown> = {}; c.self = c; return c; })(),
    ];
    for (const thrown of hostile) {
      const logged: string[] = [];
      const app = buildServer({
        probes: [{ name: 'db', run: async () => { throw thrown; } }], keys: [],
        health: { onFailure: (_n, m) => { logged.push(m); } },
      });
      const res = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(res.statusCode, 503, 'a hostile rejection escaped as a 500');
      assert.equal(res.json().probes.db.ok, false);
      assert.equal(logged.length, 1, 'no reason recorded');
      // NO `${String(thrown)}` IN THIS MESSAGE, though the sibling loop above
      // has one. Every value in this list was chosen because it fights being
      // read, and three of them make `String()` throw — so naming the case in
      // the failure text throws from the assertion and reports a TypeError
      // instead of the assertion that failed. I wrote it that way and the
      // suite caught me: the fixture is hostile to the test's own reporting,
      // not only to the code under test.
      assert.ok(logged[0].length > 0, 'an empty reason was recorded');
      await app.close();
    }
  });

  test('an unreachable database says why, and says which address refused',
    async () => {
      // THE SHAPE THAT ACTUALLY HAPPENS, and neither list above could see it.
      // `pg` rejects a refused connection with an AggregateError — one Error
      // per address it tried — whose own `.message` is the EMPTY STRING. An
      // AggregateError IS an Error and '' IS a string, so
      // `err instanceof Error && typeof err.message === 'string'` accepted it
      // and returned nothing: `/health` reported a dead database and recorded
      // no reason for it. The single most likely failure this endpoint exists
      // to describe was the one it described worst.
      //
      // `mokawlon-3a` found it in the sibling banner in
      // `contractors.db.test.ts`. It is the same expression, and this is the
      // copy that runs in production.
      //
      // Measured against a dead port, not assumed: `.message` '',
      // `String(err)` "AggregateError", and `.errors` two entries reading
      // "connect ECONNREFUSED ::1:59999" and "connect ECONNREFUSED
      // 127.0.0.1:59999".
      // AND THIS TEST IS THE WHOLE OF THE COVERAGE — do not delete it thinking
      // the strengthened loops above have it. They do not. `mokawlon-3a`
      // measured the mutation: reverting `describeRejection` to the old
      // expression reds EXACTLY ONE test, this one; both loops stay green,
      // because no value either of them holds produces an empty reason, so
      // `logged[0].length > 0` is satisfied by everything they contain and
      // distinguishes nothing there.
      //
      // Which is worth being exact about, since the commit that added them
      // said otherwise: the loop assertions are a guard against a FUTURE
      // fixture drifting into emptiness, not the fix for the defect below.
      // An exhaustive hostile-input list proves nothing about a property the
      // assertion never consults — the fixtures were never the weak part, the
      // oracle was.
      // CHECKED AGAINST THE REAL DRIVER, so keep it synthetic. `pg` produces
      // exactly this shape — empty own message, one inner error per address —
      // but only for a HOSTNAME resolving to more than one address: `localhost`
      // gives ::1 and 127.0.0.1. An IP literal gives a plain Error instead. So
      // a "real" version of this test pointed at localhost would depend on how
      // the runner resolves it, and on a host resolving it once would quietly
      // test the plain branch while reading as this one. (`mokawlon-2f`.)
      const refused = new AggregateError([
        new Error('connect ECONNREFUSED ::1:5432'),
        new Error('connect ECONNREFUSED 127.0.0.1:5432'),
      ]);
      assert.equal(refused.message, '',
        'the fixture lost the empty message that is the whole point of it');
      const logged: string[] = [];
      const app = buildServer({
        probes: [{ name: 'db', run: async () => { throw refused; } }], keys: [],
        health: { onFailure: (_n, m) => { logged.push(m); } },
      });
      const res = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(res.statusCode, 503);
      assert.equal(logged.length, 1, 'no reason recorded at all');
      // BOTH ADDRESSES, not `.errors[0]`. The entries are one address family
      // each and they differ in the case worth reading: a server listening on
      // IPv4 only refuses ::1 and answers 127.0.0.1, so a reason quoting the
      // first arm alone sends the reader after the wrong stack.
      for (const want of ['ECONNREFUSED', '::1:5432', '127.0.0.1:5432']) {
        assert.ok(logged[0].includes(want),
          `the reason does not mention ${want}: ${JSON.stringify(logged[0])}`);
      }
      // AND IT STILL MUST NOT REACH THE CALLER. The address is the thing this
      // endpoint was cleaned of; a fix that restores the reason must restore it
      // to the sink only.
      assert.ok(!JSON.stringify(res.json()).includes('ECONNREFUSED'),
        'the connection reason came back in the response body');
      await app.close();
    });

  test('a sink that throws does not become the failure, or publish itself',
    async () => {
      // The reporter's own failure was arriving as a 500 WITH ITS MESSAGE IN
      // THE BODY — the disclosure the probe path had just been cleaned of,
      // through the logger instead. Measured at 500/leaks=true on both
      // endpoints before this. (`mokawlon-3a`.)
      const SECRET = 'secret-host:5432 unreachable';
      const app = buildServer({
        probes: [{ name: 'db', run: async () => { throw new Error('down'); } }],
        keys: [],
        health: { onFailure: () => { throw new Error(SECRET); } },
      });
      const res = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(res.statusCode, 503, 'a throwing sink took the endpoint with it');
      assert.equal(res.body.includes(SECRET), false, "the sink's own message leaked");
      await app.close();
    });

  test('an async sink that rejects does not take the process down', async () => {
    // `onFailure?(name, message): void` ACCEPTS an async function — no compiler
    // objects — and the rejection then goes unhandled, which ends the process
    // after the 503 has already been delivered. On an endpoint a load balancer
    // polls, that is a crash loop keyed to the log service being down.
    //
    // The assertion is partly the test runner itself: an unhandled rejection
    // fails the run, so this passing is the evidence. The wait is what gives it
    // time to be unhandled.
    const app = buildServer({
      probes: [{ name: 'db', run: async () => { throw new Error('down'); } }], keys: [],
      health: { onFailure: async () => { throw new Error('log service down'); } },
    });
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 503);
    await app.close();
    await new Promise((r) => setTimeout(r, 200));
  });

  test('a probe whose NAME throws does not leak it', async () => {
    // `reportFailure(sink, p.name, …)` sat inside the catch, and a throw in a
    // catch block is not caught by that block's own try. Measured at
    // 500/leaks=true before the fix. (`mokawlon-2f`.)
    const SECRET = 'secret-host:5432 unreachable';
    const probe = {
      get name(): string { throw new Error(SECRET); },
      run: async () => { throw new Error('down'); },
    };
    const app = buildServer({ probes: [probe], keys: [], health: { onFailure: () => {} } });
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 503, 'a throwing name getter took the endpoint out');
    assert.equal(res.body.includes(SECRET), false, 'the name getter leaked');
    assert.equal(res.json().probes['unnamed probe'].ok, false);
    await app.close();
  });

  test('a thenable whose .catch rejects does not take the process down', async () => {
    // The rejection is handled and the DERIVED promise is not. Same crash as
    // the async sink, one layer out: 503 delivered, then exit 1. The runner's
    // unhandled-rejection failure is the assertion. (`mokawlon-2f`.)
    const hostile = { then: () => {}, catch: () => Promise.reject(new Error('derived')) };
    const app = buildServer({
      probes: [{ name: 'db', run: async () => { throw new Error('down'); } }], keys: [],
      health: { onFailure: (() => hostile) as () => void },
    });
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 503);
    await app.close();
    await new Promise((r) => setTimeout(r, 200));
  });

  test('one failure does not hide another', async () => {
    // Not fail-fast: whoever reads this wants everything that is wrong.
    const report = await healthReport([
      { name: 'db', run: async () => { throw new Error('a'); } },
      { name: 'store', run: async () => { throw new Error('b'); } },
    ]);
    assert.deepEqual(report.checked, ['db', 'store']);
    assert.equal(report.probes.db.ok, false);
    assert.equal(report.probes.store.ok, false);
  });

  test('the database probe asks the database, and reds when it throws', async () => {
    // A probe that never issues a query is the same absence one layer down.
    const asked: string[] = [];
    const good = databaseProbe(async (sql) => { asked.push(sql); });
    await good.run();
    assert.deepEqual(asked, ['SELECT 1'], 'the probe did not query anything');

    const dead = databaseProbe(async () => { throw new Error('ECONNREFUSED'); });
    await assert.rejects(() => Promise.resolve(dead.run()));
  });
});
