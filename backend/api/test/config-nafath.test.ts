// منصة مقاولون — the نفاذ gate's config route, without a database. Its reading of what is stored is
// core's `nafathGate`, measured against a real database in nafath.db.test.ts ("the gate").
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import { nafathGate, NAFATH_GATE_SCHEMA } from '../../core/src/nafath.ts';

function spy(required: unknown) {
  const seen: string[] = [];
  const db: Queryer = { query: async (sql) => { seen.push(sql); return { rows: [{ required }] }; } };
  return { db, seen };
}

const URL = '/api/v1/config/nafath';

describe('GET /api/v1/config/nafath words the app\'s screens by core\'s gate', () => {
  const boot = (required: unknown = true) => buildServer({ probes: [], keys: [], db: spy(required).db });

  test('it answers 200 with core\'s answer, and no bearer is needed', async () => {
    for (const [stored, want] of [[true, true], [false, false]] as const) {
      const app = await boot(stored);
      const res = await app.inject({ method: 'GET', url: URL });
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.json(), { requiredForPublishers: want });
      await app.close();
    }
  });

  test('it asks core, and core asks the switch every guard asks (nafath_required, 0498)', async () => {
    const { db, seen } = spy(true);
    const app = await buildServer({ probes: [], keys: [], db });
    await app.inject({ method: 'GET', url: URL });
    assert.equal(seen.length, 1);
    assert.match(seen[0], /\bnafath_required\(\)/);
    await app.close();
  });

  test('it is cacheable for five minutes', async () => {
    const app = await boot();
    const res = await app.inject({ method: 'GET', url: URL });
    assert.match(res.headers['cache-control'] as string, /public, max-age=300/);
    await app.close();
  });

  test('WITHOUT A DATABASE IT IS 503 not_configured, NOT A FABRICATED false', async () => {
    const app = await buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: URL });
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json(), { error: { code: 'not_configured' } });
    await app.close();
  });

  test('a parameter is refused rather than ignored', async () => {
    const app = await boot();
    const res = await app.inject({ method: 'GET', url: `${URL}?for=me` });
    assert.equal(res.statusCode, 400);
    await app.close();
  });

  test('the schema names and requires every field the mapper builds', async () => {
    const answer = await nafathGate(spy(true).db);
    for (const k of Object.keys(answer)) {
      assert.ok(k in NAFATH_GATE_SCHEMA.properties, `the serialiser will drop ${k}`);
      assert.ok((NAFATH_GATE_SCHEMA.required as readonly string[]).includes(k),
        `${k} is optional, so a dropped value reaches the app as absent, which it reads as off`);
    }
  });
});
