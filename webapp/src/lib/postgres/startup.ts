// منصة مقاولون — a startup refusal, as the website prints it.
//
// WHERE IT LANDS DECIDES WHAT IT SAYS. The API prints the full reason, because its
// stderr stays on its own host, read only by people who can read DATABASE_URL
// anyway. The website's destination is NOT established — it may run where logs are
// shipped to a drain, whose readers need not be anyone who can read the
// environment — so by default it prints the STRICT form. (`mokawlon-e6`, whose
// point was that the policy follows the audience, not the other way round.)
//
// Strict means: an `unreachable` refusal prints its reason CLASS only — `28P01`,
// `ECONNREFUSED`, `ENOTFOUND` — never its message, which can name the host
// (`connect ECONNREFUSED 10.0.3.14:5432`) or the hostname
// (`getaddrinfo ENOTFOUND db.internal`). The class is read from the rejection, not
// from the message, because `pg`'s DatabaseError puts no SQLSTATE in its message
// (`mokawlon-2f`). The `config`, `role` and `limits` refusals name a variable, a
// role and a setting, never a host, and print whole.
//
// MOKAWLON_STARTUP_DETAIL=1 opts into the full reason, for a deployment whose logs
// are known to stay on the host. Opt-in, not opt-out: the default is the one that is
// safe for the audience nobody measured, and forgetting to set a flag must not be
// what publishes a hostname.
import type { IdleFailure, StartupRefused } from '../../../../backend/core/src/connection.ts';

export function printableRefusal(err: StartupRefused, env: Record<string, string | undefined>): string {
  if (err.kind !== 'unreachable' || env.MOKAWLON_STARTUP_DETAIL === '1') {
    return `refusing to start: ${err.message}`;
  }
  return `refusing to start: the database could not be reached (${err.reasonClass ?? 'no reason class'}). `
    + 'The full reason is withheld because this log may leave the host; '
    + 'set MOKAWLON_STARTUP_DETAIL=1 where it does not.';
}

/**
 * A connection lost while idle — a database restart, a failover, a terminated
 * backend — as the website prints it. The same audience rule as a refusal: the
 * reason's class by default, the full scrubbed reason only when
 * MOKAWLON_STARTUP_DETAIL=1 says this log stays on the host. The server keeps
 * running; the pool opens a new connection for the next query.
 */
export function printableIdleFailure(failure: IdleFailure, env: Record<string, string | undefined>): string {
  if (env.MOKAWLON_STARTUP_DETAIL === '1') {
    return `database connection lost while idle: ${failure.reason}`;
  }
  return `database connection lost while idle (${failure.reasonClass ?? 'no reason class'}). `
    + 'The full reason is withheld because this log may leave the host.';
}
