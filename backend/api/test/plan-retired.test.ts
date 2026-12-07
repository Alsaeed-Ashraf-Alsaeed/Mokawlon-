// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The payment plan's doors are gone from the API (pwD4, the payment-plan removal's step 3; the owner, 27 Nov 2026, first-hand:
// «the payemnt plan remove it , but keep the notifcations as they are»). No database: what is held here is what the server
// REGISTERS, and that holds with or without one.
//
//   the census   no route the server registers has a `plan` segment, read from the definer (`onRoute`), not from a list;
//                its CONTROL: the predicate finds each of the ten old addresses planted, and passes the live ones beside them
//   the ten      each old (method, address) answers the API's own 404, `{error:{code:'not_found'}}`, unsigned. While the plan
//                was registered the same asks answered otherwise (503 with no database, 401 with one, 400 for a body the
//                schema refused: REVIEW-D nit 5), so the 404 is what tells the two apart. Its CONTROL: a live route under the
//                same project address, by the same method, does NOT answer not_found on this same server
//   the upload   U1 refuses `stage_evidence` by its schema (400 `validation_failed`, before any guard), and its CONTROL: each
//                kind still taken is not refused by the schema (with no database it is the guard's 503)
//   the files    `api/src/plan-routes.ts` and `core/src/plan.ts` do not exist, and no CODE in `api/src` or `core/src` names
//                `stage_evidence` (a comment may tell the history)
//
// The database keeps the plan's tables and rows (owner, 17 Sep: delete = mark only); its doors go in D5.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RouteOptions } from 'fastify';
import { buildServer } from '../src/server.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const BACKEND = resolve(HERE, '../..');
const PROJECT = '01a0c1d2-0000-7000-8000-00000000d401';
const STAGE = '01a0c1d2-0000-7000-8000-00000000d402';

/** The ten routes `plan-routes.ts` registered, as it registered them (its file at 4dea28675). */
const RETIRED: ReadonlyArray<readonly [string, string]> = [
  ['GET', '/api/v1/requests/:id/plan'],
  ['PUT', '/api/v1/requests/:id/plan'],
  ['DELETE', '/api/v1/requests/:id/plan'],
  ['POST', '/api/v1/requests/:id/plan/accept'],
  ['POST', '/api/v1/requests/:id/plan/stages/:stageId/move'],
  ['PUT', '/api/v1/requests/:id/plan/stages/:stageId/photos'],
  ['GET', '/api/v1/requests/:id/plan/stages/:stageId/photos/:ordinal'],
  ['POST', '/api/v1/requests/:id/plan/closing'],
  ['DELETE', '/api/v1/requests/:id/plan/closing'],
  ['POST', '/api/v1/requests/:id/plan/closing/answer'],
];
/** One live route under the same project address per method: the 404 below must be the plan's absence, not the method's. */
const LIVE: Record<string, string> = {
  GET: '/api/v1/requests/:id/applications/me',
  PUT: '/api/v1/requests/:id/applications/me',
  POST: '/api/v1/requests/:id/cancel',
  DELETE: '/api/v1/requests/:id',
};

const fill = (url: string) => url.replace(':id', PROJECT).replace(':stageId', STAGE).replace(':ordinal', '1');
/** Whether an address has a `plan` segment: `/plan` followed by `/` or the end. `/plans`, `/planned` are other words. */
const hasPlanSegment = (url: string) => /\/plan(\/|$)/.test(url);

const BODIES: Record<string, unknown> = {
  PUT: { stages: [] }, POST: { answer: false },
};

describe('the payment plan is gone from the API, and its rows stay in the database', () => {
  test('no route the server registers has a plan segment; the predicate finds each old address planted and passes the live ones', async () => {
    const routes: RouteOptions[] = [];
    const app = buildServer({ probes: [], keys: [], onRoute: (r) => { routes.push(r); } });
    try {
      await app.ready();
      const urls = routes.map((r) => r.url);
      // FLOOR, because an empty census passes everything.
      assert.ok(urls.length > 150, `only ${urls.length} routes were registered: the census is not reading the server`);
      for (const live of Object.values(LIVE)) assert.ok(urls.includes(live), `${live} is not registered: the census is wrong`);
      assert.deepEqual(urls.filter(hasPlanSegment), [], 'a payment-plan route is registered again');
      // CONTROL: the predicate is not blind.
      for (const [, url] of RETIRED) assert.equal(hasPlanSegment(url), true, `${url} is not seen as a plan address`);
      for (const other of ['/api/v1/plans', '/api/v1/requests/:id/planned', '/api/v1/places', ...Object.values(LIVE)]) {
        assert.equal(hasPlanSegment(other), false, `${other} is not a plan address`);
      }
    } finally { await app.close(); }
  });

  test('each of the ten old addresses answers the API\'s own 404, unsigned; a live route by the same method beside it does not', async () => {
    const app = buildServer({ probes: [], keys: [] });
    try {
      for (const [method, url] of RETIRED) {
        const res = await app.inject({ method: method as 'GET', url: fill(url), payload: BODIES[method] as object | undefined });
        assert.deepEqual([res.statusCode, res.json()], [404, { error: { code: 'not_found' } }], `${method} ${url}`);
      }
      for (const [method, url] of Object.entries(LIVE)) {
        const res = await app.inject({ method: method as 'GET', url: fill(url), payload: BODIES[method] as object | undefined });
        assert.notEqual(res.json()?.error?.code, 'not_found', `CONTROL ${method} ${url} answered not_found: the server is not answering its routes`);
        assert.notEqual(res.statusCode, 404, `CONTROL ${method} ${url}`);
      }
    } finally { await app.close(); }
  });

  test('U1 refuses the milestone evidence by its schema; each kind still taken passes the schema', async () => {
    const app = buildServer({ probes: [], keys: [] });
    try {
      const sign = (kind: string) => app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind, contentType: 'image/webp', bytes: 64 } });
      const refused = await sign('stage_evidence');
      assert.deepEqual([refused.statusCode, refused.json().error?.code], [400, 'validation_failed']);
      for (const kind of ['public_image', 'verification_doc', 'chat_image']) {
        const res = await sign(kind);
        assert.notEqual(res.statusCode, 400, `CONTROL ${kind} was refused by the schema: ${res.body}`);
        assert.notEqual(res.json()?.error?.code, 'validation_failed', `CONTROL ${kind}`);
      }
    } finally { await app.close(); }
  });

  test('the routes file and the core module are gone, and no code in api/src or core/src names the evidence kind', () => {
    assert.equal(existsSync(join(BACKEND, 'api/src/plan-routes.ts')), false, 'api/src/plan-routes.ts is back');
    assert.equal(existsSync(join(BACKEND, 'core/src/plan.ts')), false, 'core/src/plan.ts is back');
    // CONTROL: the paths are read where the files lived.
    assert.equal(existsSync(join(BACKEND, 'api/src/request-routes.ts')), true);
    assert.equal(existsSync(join(BACKEND, 'core/src/request-write.ts')), true);

    /** The lines of `src` that are code: a `//` line or a ` * ` line of a block comment is prose. */
    const codeLines = (src: string) => src.split('\n').filter((l) => {
      const t = l.trimStart();
      return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
    });
    const names = (src: string) => codeLines(src).some((l) => l.includes('stage_evidence'));
    // CONTROL: in code it is found, in a comment it is not.
    assert.equal(names("  kind: { type: 'string', enum: ['public_image', 'stage_evidence'] },"), true);
    assert.equal(names("export type UploadKind = 'chat_image' | 'stage_evidence';"), true);
    assert.equal(names('// the plan took a `stage_evidence` upload'), false);
    assert.equal(names('   * a `stage_evidence` object'), false);

    let read = 0;
    for (const root of ['api/src', 'core/src']) {
      for (const f of (readdirSync(join(BACKEND, root), { recursive: true }) as string[]).filter((n) => n.endsWith('.ts'))) {
        read++;
        assert.equal(names(readFileSync(join(BACKEND, root, f), 'utf8')), false, `${root}/${f} names stage_evidence in code`);
      }
    }
    assert.ok(read > 60, `only ${read} files were read`);
  });

  test('D5: finishing a project answers no plan reason, and its switch has no default that answers for an outcome', () => {
    // 0544 took request_complete's two plan refusals; the route and core lose their answers with them (pathwalk D5b).
    const codeLines = (src: string) => src.split('\n').filter((l) => {
      const t = l.trimStart();
      return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
    });
    const planReasons = (src: string) => codeLines(src).filter((l) => /\b(request_)?plan_(unpaid|unaccepted)\b/.test(l));
    // CONTROL: in code it is found, in a comment it is not.
    assert.equal(planReasons("      case 'plan_unpaid': return fail(reply, 409, 'conflict', { reason: 'plan_unpaid' });").length, 1);
    assert.equal(planReasons("      case 'request_plan_unaccepted': return { outcome: 'plan_unaccepted' };").length, 1);
    assert.equal(planReasons('  // the plan\'s two (`plan_unpaid`, `plan_unaccepted`) went with it').length, 0);
    const route = readFileSync(join(BACKEND, 'api/src/request-routes.ts'), 'utf8');
    const core = readFileSync(join(BACKEND, 'core/src/request-write.ts'), 'utf8');
    assert.deepEqual(planReasons(route), [], 'request-routes.ts answers a plan reason');
    assert.deepEqual(planReasons(core), [], 'request-write.ts maps a plan refusal');

    const at = route.indexOf("'/api/v1/requests/:id/complete'");
    assert.ok(at > 0, 'the finish route was not found');
    const block = route.slice(at, route.indexOf('app.post(', at));
    const sw = block.slice(block.indexOf('switch (out.outcome)'));
    // CONTROL: the parse is the finish route's switch, with its four outcomes.
    assert.deepEqual([...sw.matchAll(/case '([a-z_]+)':/g)].map((m) => m[1]), ['completed', 'unknown', 'not_in_progress', 'close_by_both']);
    assert.match(sw, /default: \{\s*const never: never = out;/, 'the default answers for an outcome instead of proving there is none left');
  });
});
