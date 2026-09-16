// منصة مقاولون — what the server is handed, built from the environment it is given.
//
// THIS FILE EXISTS BECAUSE `main.ts` WIRED THE SERVER WITH NO DATABASE. It built a
// pool, gave it to the health probe, and never gave it to `buildServer` — so every
// data route answered 503 while `/health` answered `{"status":"ok"}`, measured on
// the running process. Every test built its own server with its own connection,
// so 23 routes were green in the suite and none was served. The README beside
// this package had already named the shape: anything wired only in `main.ts` is
// unverified by construction. So the wiring is here, where a test can build
// exactly what the entrypoint builds.
//
// Three rules, each a finding:
//
// 1. THE ROLE IS ASSERTED BEFORE ANYTHING LISTENS, and a wrong one is a refusal,
//    not a warning. RLS applies as the connecting role, and `mokawlon_owner` is
//    exempt — its URL is the first one `dev-up.sh` prints — so "wired to a
//    database" and "publishes every row RLS would hide" are one variable apart,
//    with `/health` green either way. (`mokawlon-e6`.)
// 2. THE REFUSAL NAMES THE ROLE AND NEVER THE CONNECTION STRING. An error message
//    ends up in a log, a terminal and a screenshot. Measured: `pg`'s own messages
//    carry no password for a wrong password, a refused port or a malformed URL —
//    but they do echo the DATABASE NAME when it does not exist, which is part of
//    the URL. Not a credential; noted so nobody widens this on the assumption
//    that pg's text is URL-free. (`mokawlon-e6`.)
// 3. THE HEALTH PROBE READS THE SAME HANDLE THE ROUTES READ. The old probe closed
//    over the pool; the routes read `deps.db`. A check wired to its own dependency
//    is an exact check of something else — it could not fail for the reason that
//    mattered, and would have stayed blind after this fix had it kept its own
//    path. (`mokawlon-e6`.)
import pg from 'pg';
import type { Queryer } from '../../core/src/contractors.ts';
import type { ServerDeps } from './server.ts';
import { databaseProbe, describeRejection, type HealthSink } from './health.ts';
import { keysFromEnv } from './jwks.ts';

/** The only role the API serves reads as. */
export const APP_ROLE = 'mokawlon_app';

/** A start that must not happen. Its message is safe to print: it never carries a URL. */
export class StartupRefused extends Error {
  constructor(message: string) { super(message); this.name = 'StartupRefused'; }
}

/** Refuses unless the connection is the app role. Takes no URL, so it cannot print one. */
export async function assertAppRole(db: Queryer): Promise<void> {
  const { rows } = await db.query('SELECT current_user AS who');
  const who = rows[0]?.who;
  if (who !== APP_ROLE) {
    throw new StartupRefused(
      `connected as '${String(who)}', not '${APP_ROLE}' — refusing to serve. Row-level `
      + `security applies as the connecting role, so any other role publishes what it hides.`);
  }
}

export interface Built {
  deps: ServerDeps;
  /** Ends the pool the routes and the probe share. */
  close(): Promise<void>;
}

/**
 * Everything `buildServer` needs, from an environment.
 *
 * Takes `env` rather than reading `process.env`, so `main.ts` stays the only file
 * that reads the world and a test builds exactly what the entrypoint builds.
 */
export async function depsFromEnv(
  env: Record<string, string | undefined>, health?: HealthSink,
): Promise<Built> {
  const url = env.DATABASE_URL;
  // NO SILENT FALLBACK. `pg` given no connection string reads PGHOST, PGUSER and
  // friends, then defaults to a local socket as the OS user — a database nobody
  // chose. Absent is refused here, before a pool exists.
  if (!url) throw new StartupRefused('DATABASE_URL is not set — refusing to start a server with no database');

  const pool = new pg.Pool({ connectionString: url });
  const db: Queryer = {
    query: async (sql, params = []) => ({ rows: (await pool.query(sql, params as unknown[])).rows }),
  };
  try {
    await assertAppRole(db);
  } catch (err) {
    await pool.end().catch(() => {});
    if (err instanceof StartupRefused) throw err;
    // No `cause`: printed, it would carry pg's error object whole.
    throw new StartupRefused(`the database could not be reached: ${describeRejection(err)}`);
  }
  return {
    deps: {
      db,
      probes: [databaseProbe((sql) => db.query(sql))],
      keys: keysFromEnv(env),
      health,
    },
    close: () => pool.end(),
  };
}
