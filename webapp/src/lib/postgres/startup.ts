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
// role and a setting, never a host, and print whole — but for one `limits` refusal,
// a setting stored for the role in one database, whose remedy cannot be run without
// the database's name (`namesDatabase`, the review of N1, F4): withheld like an
// unreachable one.
//
// MOKAWLON_STARTUP_DETAIL=1 opts into the full reason, for a deployment whose logs
// are known to stay on the host. Opt-in, not opt-out: the default is the one that is
// safe for the audience nobody measured, and forgetting to set a flag must not be
// what publishes a hostname.
import type { IdleFailure, StartupRefused } from '../../../../backend/core/src/connection.ts';

/**
 * THE ONE AUDIENCE DECISION, which every line that can carry the database's
 * locator goes through. The full line only when MOKAWLON_STARTUP_DETAIL is exactly
 * '1'; otherwise the lead and the reason's class — and a missing class says so,
 * never falling back to the reason it exists to withhold.
 *
 * One function because there were two copies, and the second — the idle-failure
 * printer — was pinned by none of the first one's tests: `mokawlon-2f` changed it to
 * accept any value of the flag, and to fall back to the reason, and the suite stayed
 * green. Two copies of a safety check drift.
 */
export function forAudience(
  env: Record<string, string | undefined>,
  line: { detail: string; lead: string; reasonClass: string | undefined },
): string {
  if (env.MOKAWLON_STARTUP_DETAIL === '1') return line.detail;
  return `${line.lead} (${line.reasonClass ?? 'no reason class'}). `
    + 'The full reason is withheld because this log may leave the host; '
    + 'set MOKAWLON_STARTUP_DETAIL=1 where it does not.';
}

export function printableRefusal(err: StartupRefused, env: Record<string, string | undefined>): string {
  // An unreachable refusal can name the host, and a limits refusal for a role-in-database setting names the
  // database; the others print whole.
  if (err.namesDatabase) {
    // What is wrong, without where: the message's own head ("standard_conforming_strings is 'off'") names none.
    const head = err.message.slice(0, Math.max(0, err.message.indexOf(' — '))) || 'a setting';
    return forAudience(env, {
      detail: `refusing to start: ${err.message}`,
      lead: `refusing to start: ${head}, set on the role in one database`,
      reasonClass: 'its remedy names the database',
    });
  }
  if (err.kind !== 'unreachable') return `refusing to start: ${err.message}`;
  return forAudience(env, {
    detail: `refusing to start: ${err.message}`,
    lead: 'refusing to start: the database could not be reached',
    reasonClass: err.reasonClass,
  });
}

/**
 * A connection lost while idle — a database restart, a failover, a terminated
 * backend — as the website prints it, through the same audience decision as a
 * refusal. The server keeps running; the pool opens a new connection for the next
 * query.
 */
export function printableIdleFailure(failure: IdleFailure, env: Record<string, string | undefined>): string {
  return forAudience(env, {
    detail: `database connection lost while idle: ${failure.reason}`,
    lead: 'database connection lost while idle',
    reasonClass: failure.reasonClass,
  });
}
