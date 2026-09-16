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
// Its rules, each one a finding:
//
// 1. THE ROLE IS ASSERTED BEFORE ANYTHING LISTENS, and a wrong one is a refusal,
//    not a warning. RLS applies as the connecting role, and `mokawlon_owner` is
//    exempt — its URL is the first one `dev-up.sh` prints — so "wired to a
//    database" and "publishes every row RLS would hide" are one variable apart,
//    with `/health` green either way. (`mokawlon-e6`.)
// 2. A REFUSAL MAY NAME THE INFRASTRUCTURE, NEVER THE CREDENTIALS. The role
//    refusal names the connecting user; an unreachable database passes `pg`'s
//    reason through, and measured on the real path that can name the HOSTNAME,
//    the HOST AND PORT, or the DATABASE — every part of the URL but the password.
//    That is kept on purpose, and the reason is the AUDIENCE, not whether a host
//    is a secret: a startup refusal goes to stderr, read by whoever controls the
//    process, who can already read `DATABASE_URL` itself. Redacting the locator
//    protects against no one in that set and costs the operator the diagnosis.
//    **It assumes the log stays on the host.** Ship stderr to an aggregator, an
//    error tracker, CI output or a support ticket and the readers stop being a
//    subset of the people who can read the environment — then a production
//    hostname here is a disclosure, and this decision has to be made again.
//    (`mokawlon-e6`.)
// 3. THE HEALTH PROBE READS THE SAME HANDLE THE ROUTES READ. The old probe closed
//    over the pool; the routes read `deps.db`. A check wired to its own dependency
//    is an exact check of something else — it could not fail for the reason that
//    mattered, and would have stayed blind after this fix had it kept its own
//    path. (`mokawlon-e6`.)
// 4. THE SESSION MUST CARRY ITS LIMITS. The statement and idle-transaction
//    timeouts live on the role, have no fallback, and are invisible to every
//    suite when missing. See `assertSessionBounds`. (`mokawlon-2f`.)
// 5. NOTHING RAW LEAVES THIS FUNCTION. Everything that runs before the return is
//    inside the converter below, so any failure leaves as a `StartupRefused` —
//    whose message is safe to print — and the pool is ended. The first version
//    built the key set and the probe OUTSIDE it; neither can throw today, which
//    made the property true by circumstance. The plausible next change, checking
//    the PEM at startup instead of per request, would have thrown past the
//    converter and printed whole. (`mokawlon-e6`.)
import pg from 'pg';
import type { Queryer } from '../../core/src/contractors.ts';
import type { ServerDeps } from './server.ts';
import { databaseProbe, describeRejection, type HealthSink } from './health.ts';
import { keysFromEnv } from './jwks.ts';

/** The only role the API serves reads as. */
export const APP_ROLE = 'mokawlon_app';

/**
 * A start that must not happen. Its message is safe to print.
 *
 * DELIBERATELY NO `cause`. `jwks.ts`'s `KeyInvalidError` does carry one, and that
 * is not a precedent for this class: its only consumer, the JWKS route, reads
 * `.message` and nothing else. This one's consumers print the error, and the next
 * caller — the website's server code — is not written yet. A cause here would be
 * `pg`'s error object, printed whole by whoever logs it. `deps.test.ts` asserts the
 * absence; it is the only thing that does.
 */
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

/** The session limits the app role must carry. Not their values — that a limit exists. */
export const BOUNDED_SETTINGS = ['statement_timeout', 'idle_in_transaction_session_timeout'] as const;

/**
 * Refuses a session with no statement limit or no idle-in-transaction limit.
 *
 * Both are set on the role in `backend/db/sql/bootstrap.sql` — not in a
 * migration, so a role created any other way (a restore, a provisioning script)
 * arrives without them. Neither has a fallback: `app.role` survives the loss of
 * that same catalogue row because `app_role()` coalesces to 'anon'; these do
 * not. And no suite would notice, because tests are fast and an unlimited
 * timeout never fires in one. (`mokawlon-2f`.)
 *
 * 15s and 30s are tuning, so they are not pinned here — only that a limit
 * exists. `0` is Postgres for "no limit"; a value that does not parse is not a
 * limit either.
 */
export async function assertSessionBounds(db: Queryer): Promise<void> {
  const { rows } = await db.query(
    `SELECT current_setting('statement_timeout') AS statement_timeout,
            current_setting('idle_in_transaction_session_timeout') AS idle_in_transaction_session_timeout`);
  const row = rows[0] ?? {};
  const unbounded = BOUNDED_SETTINGS.filter((name) => {
    const v = row[name];
    return !(typeof v === 'string' && Number.parseFloat(v) > 0);
  });
  if (unbounded.length > 0) {
    throw new StartupRefused(
      `${unbounded.map((n) => `${n} is '${String(row[n])}'`).join(' and ')} — refusing to serve `
      + `with no limit. Both are set on the role in backend/db/sql/bootstrap.sql, which a role `
      + `created any other way does not carry.`);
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

  // Which step a raw failure came from, so the refusal still says what failed.
  let step = 'the signing keys could not be read';
  let pool: pg.Pool | undefined;
  try {
    const keys = keysFromEnv(env);

    step = 'the database could not be reached';
    const open = new pg.Pool({ connectionString: url });
    pool = open;
    const db: Queryer = {
      query: async (sql, params = []) => ({ rows: (await open.query(sql, params as unknown[])).rows }),
    };
    // The role FIRST: the owner carries no limits at all, so checking bounds
    // first would refuse it for the lesser reason and hide the greater one.
    await assertAppRole(db);
    await assertSessionBounds(db);

    return {
      deps: { db, probes: [databaseProbe((sql) => db.query(sql))], keys, health },
      close: () => open.end(),
    };
  } catch (err) {
    await pool?.end().catch(() => {});
    if (err instanceof StartupRefused) throw err;
    throw new StartupRefused(`${step}: ${describeRejection(err)}`);
  }
}
