// منصة مقاولون — the entrypoint, and the only file that reads the world.
import pg from 'pg';
import { buildServer } from './server.ts';
import { databaseProbe } from './health.ts';
import { keysFromEnv } from './jwks.ts';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const app = buildServer({
  probes: [databaseProbe((sql) => pool.query(sql))],
  keys: keysFromEnv(process.env),
  // THE SINK, without which the redaction is only half a design. `/health`
  // keeps the failure text out of a body that anyone can read, on the argument
  // that an operator has the log — and for one commit this file passed no sink,
  // so the operator did not: the reason existed for the length of one `catch`
  // and went nowhere. `ECONNREFUSED`, an auth failure and a timeout are three
  // different pages at three in the morning. (`mokawlon-2f`.)
  //
  // `console.error` rather than Fastify's logger, which stays off: this file is
  // where the world is read, and wiring it here keeps that decision intact.
  health: { onFailure: (probe, detail) => console.error('probe failed', { probe, detail }) },
});

const port = Number(process.env.PORT ?? 3001);
await app.listen({ port, host: '127.0.0.1' });
