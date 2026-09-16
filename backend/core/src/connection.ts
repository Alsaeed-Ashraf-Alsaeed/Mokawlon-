// منصة مقاولون — what every caller of these reads asserts about its connection first.
//
// Not a read. It is here because the reads have two callers — the API process
// now, and the website's server code once batch 4 lands it — and both must refuse
// the same connections for the same reasons. Two copies of a safety check drift; one cannot. The migration
// plan puts this discipline in core for the same reason.
//
// The CHECKS take a Queryer, never a URL, so they cannot print a connection
// string however they are edited. `openConnection` does take the URL — it has to,
// to open the pool — and every reason it prints goes through
// `reasonWithoutSecrets`, which removes the URL and its password whatever shape
// the failure took. What can remain is the database's host, port or name.
// (`mokawlon-e6`, who measured the earlier version of this sentence false: it
// was true of `pg`'s own errors and of nothing else a factory can throw.)
//
// WHY THE HOST, PORT AND NAME MAY STAY, AND WHERE THAT STOPS BEING TRUE. The
// argument is AUDIENCE: whoever reads a startup refusal can already read
// DATABASE_URL itself, so naming its locator tells them nothing new. It holds for
// a process's stderr on its own host, and for a hosting dashboard whose members
// can read the environment too. It BREAKS for a log drain — logs shipped to an
// external service, with its own readers, retention and breach surface, which
// need not be anyone who can read the environment. So a caller whose logs may be
// drained must establish that before printing a refusal, and print less if so.
// The API's entrypoint runs on its own host. The website's startup hook is the
// first caller for which that has to be checked rather than assumed.
// (`mokawlon-e6`.)
import type { Queryer } from './contractors.ts';
import { describeRejection } from './errors.ts';

/** The only role either caller serves reads as. */
export const APP_ROLE = 'mokawlon_app';

/**
 * A start that must not happen. Its message is safe to print.
 *
 * DELIBERATELY NO `cause`. `KeyInvalidError` does
 * carry one, and that is not a precedent for this class: its only consumer, the
 * JWKS route, reads `.message` and nothing else. This one's consumers print the
 * error — the API's entrypoint now, and the website's startup hook once batch 4
 * lands it — and a cause here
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

/**
 * A failure's reason, with the connection string's secret taken out of it.
 *
 * `describeRejection` is a TOTALITY function — any rejection becomes text, and a
 * value that is not an Error becomes every property it has, as JSON. That is
 * right for the health probe, which must say something about whatever it is
 * handed, and wrong for a refusal that gets printed: three of four shapes
 * `mokawlon-e6` put through `openConnection` printed the password. So the scrub
 * is here, at the one boundary that holds the URL, and not in the shared
 * describer, which the probe still needs whole.
 *
 * It removes the whole URL and the password in both forms — as the URL carries
 * it (percent-encoded) and as a parsed config carries it (decoded). A URL that
 * does not parse cannot be told apart from its secret, so the reason is
 * withheld rather than guessed at: a redaction boundary says LESS when unsure.
 */
export function reasonWithoutSecrets(err: unknown, url: string): string {
  let password: string;
  try {
    password = new URL(url).password;
  } catch {
    return 'the reason is withheld, because DATABASE_URL does not parse as a URL and its secret cannot be told apart from the rest of it';
  }
  const secrets = new Set<string>([url]);
  if (password) {
    secrets.add(password);
    try { secrets.add(decodeURIComponent(password)); } catch { /* a malformed escape: the raw form is enough */ }
  }
  let text = describeRejection(err);
  // Longest first, so the URL goes before the password inside it.
  for (const secret of [...secrets].sort((a, b) => b.length - a.length)) {
    if (secret) text = text.split(secret).join('***');
  }
  return text;
}

/** The two things a caller's pool must do — so core never imports `pg`. */
export interface ClosablePool {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  end(): Promise<void>;
}

export interface Connection {
  db: Queryer;
  /** Ends the pool behind `db`. */
  close(): Promise<void>;
}

/**
 * Opens a connection and asserts it — or refuses, and nothing raw gets out.
 *
 * `makePool` is the caller's, typically `(url) => new pg.Pool({ connectionString: url })`.
 * Every failure leaves as a `StartupRefused`, whose message names at most the
 * database's host, port or name and never its password, and the pool is ended.
 * Both callers print what this throws, which is why the conversion is written
 * once. (`mokawlon-e6`: a property held because nothing else happens to throw is
 * not held.)
 */
export async function openConnection(
  url: string | undefined, makePool: (url: string) => ClosablePool,
): Promise<Connection> {
  // NO SILENT FALLBACK. `pg` given no connection string reads PGHOST, PGUSER and
  // friends, then defaults to a local socket as the OS user — a database nobody
  // chose. Absent is refused before a pool exists.
  if (!url) throw new StartupRefused('DATABASE_URL is not set — refusing to start with no database');
  let pool: ClosablePool | undefined;
  try {
    const open = makePool(url);
    pool = open;
    const db: Queryer = {
      query: async (sql, params = []) => ({ rows: (await open.query(sql, [...params])).rows }),
    };
    await assertConnection(db);
    return { db, close: () => open.end() };
  } catch (err) {
    await pool?.end().catch(() => {});
    if (err instanceof StartupRefused) throw err;
    throw new StartupRefused(`the database could not be reached: ${reasonWithoutSecrets(err, url)}`);
  }
}
