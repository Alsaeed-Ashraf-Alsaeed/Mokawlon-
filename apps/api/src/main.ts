// منصة مقاولون — the entrypoint, and the only file that reads the world.
import pg from 'pg';
import { buildServer } from './server.ts';
import { databaseProbe } from './health.ts';
import { keysFromEnv } from './jwks.ts';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const app = buildServer({
  probes: [databaseProbe((sql) => pool.query(sql))],
  keys: keysFromEnv(process.env),
});

const port = Number(process.env.PORT ?? 3001);
await app.listen({ port, host: '127.0.0.1' });
