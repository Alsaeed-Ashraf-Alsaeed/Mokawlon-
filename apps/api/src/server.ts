// منصة مقاولون — the Fastify instance, built from its dependencies.
//
// `buildServer` takes what it needs rather than reaching for it, so a test can
// hand it a probe list and a key set without a database, a network or an
// environment variable. `main.ts` is the only place that reads the world.
import Fastify, { type FastifyInstance } from 'fastify';
import { healthReport, reportFailure, type HealthSink, type Probe } from './health.ts';
import { jwkSet, KeyInvalidError, type SigningKey } from './jwks.ts';
import {
  listContractors, CONTRACTOR_PAGE_SCHEMA, MAX_LIMIT, DEFAULT_LIMIT, SORTS,
  type Queryer, type Sort,
} from './contractors.ts';

export interface ServerDeps {
  probes: readonly Probe[];
  keys: readonly SigningKey[];
  /** Where probe failures are recorded. The response never carries them. */
  health?: HealthSink;
  /** The database. Absent in the unit suite, which drives the routes without one. */
  db?: Queryer;
}

export function buildServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify({
    logger: false,
    // AN UNKNOWN FIELD IS A 400, NOT A SILENT STRIP. ajv's `removeAdditional`
    // defaults on under Fastify, so `additionalProperties: false` DELETES the
    // key and answers 200 — measured, and I first wrote the test to expect a
    // 400, saw the 200, and corrected the test. The configuration was the thing
    // that was wrong.
    //
    // Why it matters more than a tidy error: a dropped filter WIDENS. A typo'd
    // `?city=` returns every city and the page renders it as though that were
    // the answer, so the client receives strictly more than it asked for with
    // no signal. Anything that SCOPES has this shape — `?mine=1`,
    // `?status=approved`, a future `?account_id=` — and a permission filter is
    // only the extreme end of it.
    //
    // It applies to request BODIES too, which is the half that does not bite a
    // GET-only service today: a write that answers 200 having ignored a
    // misspelled field is indistinguishable from one that did what was asked.
    // Set here, once, before there are any writes to discover it on.
    //
    // It does NOT cost type coercion — `?limit=5` still arrives as the number 5
    // — which was the reason to hesitate. (`mokawlon-2f`, measured both
    // directions with controls.)
    ajv: { customOptions: { removeAdditional: false } },
  });

  // Unauthenticated by design — a load balancer holds no token — so everything
  // it returns is public, and it returns no identifiers.
  app.get('/health', async (_req, reply) => {
    const report = await healthReport(deps.probes, deps.health ?? {});
    // `unconfigured` is 503 and not 200: a process that cannot say what it
    // checked has not passed a health check, it has failed to take one.
    const code = report.status === 'ok' ? 200 : 503;
    return reply.code(code).send(report);
  });

  app.get('/api/v1/.well-known/jwks.json', async (_req, reply) => {
    if (deps.keys.length === 0) {
      // No cache header. A cached empty key set outlives the deploy that fixes
      // the configuration, and every verifier holding it refuses every token.
      return reply.code(503).send({ error: { code: 'not_configured' } });
    }
    let set;
    try {
      set = await jwkSet(deps.keys);
    } catch (err) {
      // A key that will not parse is a misconfiguration, not a fault, and it
      // gets the same treatment as an absent one: refuse, say which kind, and
      // do NOT cache — a broken key set poisons every verifier that holds it
      // for as long as the header says.
      if (!(err instanceof KeyInvalidError)) throw err;
      reportFailure(deps.health, 'jwks', err.message);
      return reply.code(503).send({ error: { code: 'key_invalid' } });
    }
    return reply
      .header('cache-control', 'public, max-age=3600')
      .send(set);
  });

  // ---------------------------------------------------------------- C1
  //
  // The querystring is validated by schema rather than parsed by hand, so a
  // malformed `limit` is a 400 from the framework instead of a `NaN` reaching
  // SQL. `coerceTypes` is on by default, which is what turns `?city=3` into a
  // number — the reason the handler can treat these as typed at all.
  app.get('/api/v1/contractors', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: {
          trade: { type: 'integer', minimum: 1 },
          city: { type: 'integer', minimum: 1 },
          verified: { type: 'boolean' },
          minRating: { type: 'number', minimum: 1, maximum: 5 },
          sort: { type: 'string', enum: [...SORTS] },
          limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT },
          cursor: { type: 'string', maxLength: 200 },
        },
      },
      // The 503 is declared as well as the 200. Without it Fastify types
      // `reply.code()` to the only status the schema names, and — more to the
      // point — an undeclared status is serialised by no schema at all, which
      // is the one place this route could return an unfiltered object.
      response: {
        200: CONTRACTOR_PAGE_SCHEMA,
        503: {
          type: 'object',
          properties: { error: { type: 'object', properties: { code: { type: 'string' } },
                                 required: ['code'] } },
          required: ['error'],
        },
      },
    },
  }, async (req, reply) => {
    // Refuses rather than pretending, like the other two: a directory served
    // from no database is an empty directory, which reads as "no contractors".
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const q = req.query as {
      trade?: number; city?: number; verified?: boolean; minRating?: number;
      sort?: Sort; limit?: number; cursor?: string;
    };
    return listContractors(deps.db, q);
  });

  return app;
}
