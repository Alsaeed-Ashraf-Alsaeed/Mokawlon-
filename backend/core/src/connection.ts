// منصة مقاولون — what every caller of these reads asserts about its connection first.
//
// Not a read. It is here because the reads have two callers — the API process,
// and the website's server code — and both must refuse the same connections for
// the same reasons. Two copies of a safety check drift; one cannot. The migration
// plan puts this discipline in core for the same reason.
//
// Takes a Queryer, never a URL, so nothing here can print a connection string
// however it is edited. (`mokawlon-e6`.)
import type { Queryer } from './contractors.ts';

/** The only role either caller serves reads as. */
export const APP_ROLE = 'mokawlon_app';

/**
 * A start that must not happen. Its message is safe to print.
 *
 * DELIBERATELY NO `cause`. `backend/api/src/jwks.ts`'s `KeyInvalidError` does
 * carry one, and that is not a precedent for this class: its only consumer, the
 * JWKS route, reads `.message` and nothing else. This one's consumers print the
 * error — the API's entrypoint, and the website's startup hook — and a cause here
 * would be `pg`'s error object, printed whole by whoever logs it. The API's
 * `deps.test.ts` asserts the absence; it is the only thing that does.
 */
export class StartupRefused extends Error {
  constructor(message: string) { super(message); this.name = 'StartupRefused'; }
}

/** Refuses unless the connection is the app role. */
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

/**
 * Both checks, in the order that matters: the role FIRST. The owner carries no
 * limits at all, so checking bounds first would refuse it for the lesser reason
 * and hide the greater one.
 */
export async function assertConnection(db: Queryer): Promise<void> {
  await assertAppRole(db);
  await assertSessionBounds(db);
}
