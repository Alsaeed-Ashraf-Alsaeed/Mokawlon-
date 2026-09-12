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
        health: { onFailure: (n, m) => logged.push([n, m]) },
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
