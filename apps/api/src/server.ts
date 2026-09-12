// منصة مقاولون — the Fastify instance, built from its dependencies.
//
// `buildServer` takes what it needs rather than reaching for it, so a test can
// hand it a probe list and a key set without a database, a network or an
// environment variable. `main.ts` is the only place that reads the world.
import Fastify, { type FastifyInstance } from 'fastify';
import { healthReport, reportFailure, type HealthSink, type Probe } from './health.ts';
import { jwkSet, KeyInvalidError, type SigningKey } from './jwks.ts';

export interface ServerDeps {
  probes: readonly Probe[];
  keys: readonly SigningKey[];
  /** Where probe failures are recorded. The response never carries them. */
  health?: HealthSink;
}

export function buildServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify({ logger: false });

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

  return app;
}
