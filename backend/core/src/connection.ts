// منصة مقاولون — what every caller of these reads asserts about its connection first.
//
// Not a read. It is here because the reads have two callers — the API process and
// the website's server code — and both must refuse the same connections for the
// same reasons. Two copies of a safety check drift; one cannot. The migration plan
// puts this discipline in core for the same reason.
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
// The API's entrypoint runs on its own host and prints the full reason. The
// website cannot establish where its logs go, so its startup hook prints the
// STRICT form by default — an unreachable refusal's class, never its message —
// and the full reason only when MOKAWLON_STARTUP_DETAIL=1 says the log stays on
// the host (`webapp/src/lib/postgres/startup.ts`). (`mokawlon-e6`.)
import type { TxClient, TxPool } from './actor.ts';
import type { Queryer } from './contractors.ts';

/** The only role either caller serves reads as. */
export const APP_ROLE = 'mokawlon_app';

/**
 * A start that must not happen. Its message is safe to print.
 *
 * DELIBERATELY NO `cause`. `KeyInvalidError` does
 * carry one, and that is not a precedent for this class: its only consumer, the
 * JWKS route, reads `.message` and nothing else. This one's consumers print the
 * error — the API's entrypoint, and the website's startup hook — and a cause here
 * would be `pg`'s error object, printed whole by whoever logs it. The API's
 * `deps.test.ts` asserts the absence; it is the only thing that does.
 */
export class StartupRefused extends Error {
  /**
   * Which refusal this is. Only `unreachable`, and a `limits` refusal with
   * `namesDatabase`, can carry the database's locator in its message — `role` and
   * `limits` otherwise name a role and a setting, `config` names a variable — so a
   * printer whose logs may leave the host branches on this, and on `namesDatabase`.
   */
  readonly kind: RefusalKind;
  /**
   * A `limits` refusal whose remedy cannot be run without the database's name: a
   * setting stored for the role IN ONE DATABASE, undone only by naming it (the review
   * of N1, F4). The one other refusal that carries a locator, so a printer that
   * withholds `unreachable`'s message withholds this one's too.
   */
  readonly namesDatabase: boolean;
  /**
   * The rejection's own `code`, scrubbed — `28P01`, `ECONNREFUSED`, `ENOTFOUND`.
   * What went wrong without where. Read from the REJECTION, not the message: `pg`'s
   * DatabaseError puts no SQLSTATE in its message. A scalar string, never an object,
   * so it cannot become the `cause` this class deliberately does not have.
   */
  readonly reasonClass: string | undefined;
  constructor(message: string, kind: RefusalKind, reasonClass?: string, namesDatabase = false) {
    super(message);
    this.name = 'StartupRefused';
    this.kind = kind;
    this.reasonClass = reasonClass;
    this.namesDatabase = namesDatabase;
  }
}

export type RefusalKind = 'config' | 'role' | 'limits' | 'unreachable';

/** Refuses unless the connection is the app role. */
export async function assertAppRole(db: Queryer): Promise<void> {
  const { rows } = await db.query('SELECT current_user AS who');
  const who = rows[0]?.who;
  if (who !== APP_ROLE) {
    throw new StartupRefused(
      `connected as '${String(who)}', not '${APP_ROLE}' — refusing to serve. Row-level `
      + `security applies as the connecting role, so any other role publishes what it hides.`, 'role');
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
 *
 * AND JIT OFF (rev, batch B), set on the role beside them for the same reason
 * and checked here for the same reason: a role created any other way arrives
 * without it, and nothing fails — the directory's trade page just takes 835 ms
 * instead of 9, compiling code for a plan whose estimate crossed
 * `jit_above_cost`. Not the client's connection options: production's
 * pgbouncer ignores `options` (backend/infra/pgbouncer).
 *
 * REFUSED, NOT WARNED, on purpose (a stand-in reviewer's F9 and N3, batch J).
 * Nothing else would surface a missing role setting: a warning scrolls past and
 * the process serves with JIT on. And `statement_timeout` does not bound a JIT
 * compile — the timeout is checked between steps, so the cancel lands when the
 * compile ends (measured 28 Sep: a 150 ms limit cancelled a cold compile of C1's
 * plan, inlining and optimisation on, after 674–740 ms). The planned deploy
 * (`deploy.yml`, see backend/db/README.md, "Forward-only, expand/contract")
 * smoke-tests the API after the new containers start and rolls back on failure, so
 * there a refusal is a short outage and then a rollback — and the website, which
 * refuses the same way at start, is not in that smoke test as planned. It is NOT
 * built: `backend/tools/deploy-ksa.sh`, the one deploy script today, removes the
 * running container before starting the new one and has no gate, so today a
 * refusal is an outage of its box. Either way it is the better failure: loud at
 * start, instead of every request paying a compile.
 *
 * THE APP LOGIN CAN REWRITE ITS OWN ROLE DEFAULTS (F8, measured): Postgres lets
 * any role `ALTER ROLE <itself> SET` a setting it may SET, and no grant removes
 * that — so `DATABASE_URL`'s own credentials could turn a timeout or JIT back for
 * every future session. This check sees such a change at the next start, not
 * before; "only a superuser can change these" is not true of this role.
 *
 * AND STANDARD STRINGS ON (`refuseNonstandardStrings`, below), read in the same
 * statement: the server's default, which nothing in the repository sets, and
 * which a database, a role or a server file can turn off.
 *
 * AND THE PRINTER OF A CURSOR'S KEY (`refuseKeyPrinting`, below): DateStyle's output
 * ISO and TimeZone UTC, read in the same statement too.
 */
export async function assertSessionBounds(db: Queryer): Promise<void> {
  const { rows } = await db.query(
    `SELECT current_setting('statement_timeout') AS statement_timeout,
            current_setting('idle_in_transaction_session_timeout') AS idle_in_transaction_session_timeout,
            current_setting('jit') AS jit,
            current_setting('standard_conforming_strings') AS standard_conforming_strings,
            (SELECT source FROM pg_settings WHERE name = 'jit') AS jit_source,
            (SELECT source FROM pg_settings WHERE name = 'standard_conforming_strings') AS standard_conforming_strings_source,
            current_setting('DateStyle') AS datestyle,
            current_setting('TimeZone') AS timezone,
            (SELECT source FROM pg_settings WHERE name = 'DateStyle') AS datestyle_source,
            (SELECT source FROM pg_settings WHERE name = 'TimeZone') AS timezone_source,
            current_database() AS database`);
  const row = rows[0] ?? {};
  const unbounded = BOUNDED_SETTINGS.filter((name) => {
    const v = row[name];
    return !(typeof v === 'string' && Number.parseFloat(v) > 0);
  });
  if (unbounded.length > 0) {
    throw new StartupRefused(
      `${unbounded.map((n) => `${n} is '${String(row[n])}'`).join(' and ')} — refusing to serve `
      + `with no limit. Both are set on the role in backend/db/sql/bootstrap.sql, which a role `
      + `created any other way does not carry.`, 'limits');
  }
  if (row.jit !== 'off') {
    throw new StartupRefused(
      `jit is '${String(row.jit)}' — refusing to serve with JIT on, which compiles code on every request `
      + `whose plan crosses jit_above_cost. It is set on the role in backend/db/sql/bootstrap.sql, `
      + `which a role created any other way — or a box built before that line — does not carry. `
      + remedyFor('jit', 'off', { role: APP_ROLE, source: row.jit_source, database: row.database }), 'limits',
      undefined, namesTheDatabase(row.jit_source));
  }
  refuseNonstandardStrings(row.standard_conforming_strings, {
    role: APP_ROLE, source: row.standard_conforming_strings_source, database: row.database,
  });
  refuseKeyPrinting('DateStyle', row.datestyle, { role: APP_ROLE, source: row.datestyle_source, database: row.database });
  refuseKeyPrinting('TimeZone', row.timezone, { role: APP_ROLE, source: row.timezone_source, database: row.database });
}

/** The zones whose `timestamptz::text` ends in `+00` at every instant: UTC, by its two names. */
const UTC_ZONES = ['UTC', 'Etc/UTC'];

/**
 * Refuses a session that prints an instant in any form but the one `decodeCursor` takes back (rev11, F1's set, F-b).
 *
 * Every paged route mints its cursor's key in the query, as `<col>::text`, and a `timestamptz`'s text follows the
 * session's DateStyle and TimeZone. Before F1's set five orders read an instant's shape first (W-14e's four decodes)
 * and the rest handed the key to `::timestamptz` (the requests board's two after `Date.parse`), which reads its own
 * session's output whatever the style;
 * now seventeen do — every order but the four price orders and the directory's rating, the four owner lists of
 * MINE-CURSOR among them — and `isInstantKey` takes one
 * form: ISO's (`2026-11-01 09:15:22.418+00`). Measured by rev11 on one database and one set of rows:
 * under DateStyle SQL, Postgres or German the goods and property boards' newest order, the requests board and the
 * ideas gallery refused their OWN second-page cursor, and the site, which restarts at page one on a refused cursor,
 * would append page one again on every «عرض المزيد». Under Asia/Riyadh an instant before 1947 prints its local mean
 * time's offset with seconds (`+03:06:52`), which the pattern refuses too.
 *
 * `backend/infra/postgres/mokawlon.conf` sets both (`timezone = 'UTC'`, `datestyle = 'iso, mdy'`), and nothing tied
 * the check to those two lines: a database, the role — which the app's own login can `ALTER` for itself (F8, above)
 * — or the connection's options outrank the file. So, as JIT and standard strings: refused at start, with the remedy
 * for wherever the setting came from. DateStyle's second half, the order a date is READ in, prints nothing, and is
 * not asked.
 */
export function refuseKeyPrinting(name: 'DateStyle' | 'TimeZone', value: unknown, at: SettingAt): void {
  const ok = name === 'DateStyle'
    ? typeof value === 'string' && /^ISO\s*,/i.test(value)
    : typeof value === 'string' && UTC_ZONES.includes(value);
  if (ok) return;
  throw new StartupRefused(
    `${name} is '${String(value)}' — refusing to ${at.act ?? 'serve'} unless ${name === 'DateStyle' ? 'its output is ISO' : 'it is UTC'}. `
    + `A paged route mints its cursor's key as the query prints it (\`<col>::text\`), which follows the session's `
    + `DateStyle and TimeZone, and takes back only an instant printed in ISO's form in UTC: under any other a board `
    + `refuses its own second page. ` + remedyFor(name, name === 'DateStyle' ? "'ISO, MDY'" : "'UTC'", at), 'limits',
    undefined, namesTheDatabase(at.source));
}

/** Where a session's setting is refused from: the login, and pg_settings.source and the database when they were read. */
export interface SettingAt {
  role: string;
  source?: unknown;
  database?: unknown;
  /** What is refused: the API, the website and the worker serve (the default), the loader loads, the migrator migrates. */
  act?: 'serve' | 'load' | 'migrate';
}

/** Whether the remedy for a setting from [source] names the database — only a setting stored for the role in one. */
export function namesTheDatabase(source: unknown): boolean {
  return source === 'database user';
}

/**
 * The remedy for a setting a session holds wrongly, by where the session took it from (pg_settings.source) — the
 * review of N1, F1, measured: one remedy, the role's, printed whatever the cause, was refused again word for word when
 * the setting came from the role in this database or from the connection itself.
 *
 * A session takes a setting from, strongest first: what it SETs itself; its own connection's options (DATABASE_URL's
 * `options`, PGOPTIONS: 'client'); the role in this database ('database user'); the role ('user'); the database; the
 * server's file and its command line. So the role's own setting undoes any of the last three, the role in this
 * database's undoes those and the role's, and nothing stored on the server undoes the first two. A source not read —
 * a session that did not answer it — is given the role's, the remedy every earlier refusal printed.
 */
export function remedyFor(name: string, want: string, at: SettingAt): string {
  if (at.source === 'client') {
    return `It comes from this connection's own options (pg_settings.source 'client'), which outrank every role and `
      + `database setting, so no ALTER undoes it: remove ${name} from DATABASE_URL's options and from PGOPTIONS, `
      + `and ${(at.act ?? 'serve') === 'serve' ? 'start' : 'run it'} again.`;
  }
  if (at.source === 'session' || at.source === 'interactive' || at.source === 'test') {
    return `It was set on this session after it connected (pg_settings.source '${String(at.source)}'), which outranks `
      + `every stored setting: find what runs SET ${name} on the connection, and remove it.`;
  }
  // THE DATABASE IS NAMED ONLY WHERE THE STATEMENT CANNOT BE RUN WITHOUT IT (the review of N1, F4): a role-in-database
  // setting. Its refusal says so (`namesDatabase`), and the website's strict printer withholds it as it withholds an
  // unreachable one. And psql is given NO database (N1e, the reviewer's note on N1's weak point): `ALTER ROLE` is
  // cluster-wide, run from whichever database the superuser lands in, so the line is right on a box whose database has
  // another name, and names none. pgbouncer's RECONNECT names its pool, which is the deployment's literal.
  const statement = namesTheDatabase(at.source)
    ? `ALTER ROLE ${at.role} IN DATABASE ${String(at.database ?? 'mokawlon')} SET ${name} = ${want};`
    : `ALTER ROLE ${at.role} SET ${name} = ${want};`;
  return `The remedy, run as the database superuser (sudo -u postgres psql):\n`
    + `  ${statement}\n`
    + `A role setting reaches a session when it STARTS: behind pgbouncer, then run RECONNECT mokawlon `
    + `on its admin console (as mokawlon_owner) or restart pgbouncer — its server connections keep the `
    + `settings they logged in with, so restarting this process alone is refused again.`;
}

/**
 * Refuses a session in which a backslash inside '…' is an escape (the review of W-7c, N1).
 *
 * The schema is written for `standard_conforming_strings = on`, the server's default. A sql
 * function's body is parsed when it is called, under the CALLER's settings, and with the setting
 * off its U&'…' constants are refused (ar_digits, ar_fold, first_name_of, parse_loose_price,
 * spec_count) and the plain '\d', '\s+' and '\.' of its patterns become 'd', 's+' and '.'
 * (complaint_register, parse_loose_price; plan_stage_move too, until 0544 dropped it): one refuses, the other answers wrong
 * and says nothing. And a value spliced between quotes with its quotes doubled can end the string
 * early with a backslash and run a second statement (measured by the reviewer, through the
 * worker's literal()). Off is never right for this schema, so anything but 'on' is refused, as JIT
 * anything but 'off' is.
 *
 * The API and the website call it through `assertSessionBounds`; the worker through
 * `assertStandardStrings`, with its own login named in the remedy.
 */
export function refuseNonstandardStrings(value: unknown, at: SettingAt): void {
  if (value === 'on') return;
  throw new StartupRefused(
    `standard_conforming_strings is '${String(value)}' — refusing to ${at.act ?? 'serve'} unless it is 'on'. The schema's `
    + `functions are parsed under the caller's settings: with it off their U&'…' constants are refused, `
    + `the '\\d' and '\\s' of their patterns stop meaning a digit and a space, and a value spliced between `
    + `quotes can end its string. ` + remedyFor('standard_conforming_strings', 'on', at), 'limits',
    undefined, namesTheDatabase(at.source));
}

/** The worker's half of `refuseNonstandardStrings`: its login carries no limits to read beside it. */
export async function assertStandardStrings(db: Queryer, role: string): Promise<void> {
  const { rows } = await db.query(
    `SELECT current_setting('standard_conforming_strings') AS standard_conforming_strings,
            (SELECT source FROM pg_settings WHERE name = 'standard_conforming_strings') AS source,
            current_database() AS database`);
  const row = rows[0] ?? {};
  refuseNonstandardStrings(row.standard_conforming_strings, { role, source: row.source, database: row.database });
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
 * AN ALLOWLIST, NOT A DENYLIST, and the history is why. `describeRejection` is a
 * TOTALITY function: any rejection becomes text, and a value that is not an Error
 * becomes every property it has, as JSON — right for the health probe, which
 * must say something about whatever it is handed, and wrong at a boundary whose
 * output is printed. `mokawlon-e6` measured three of four shapes printing the
 * password. Three rounds of fixes then each recognised the shapes the last round
 * had measured leaking — JSON-escaped, percent-encoded in lower case, a Buffer, a
 * String object, an array of characters — and `mokawlon-2f` measured three more
 * each time: an array-like with a `length` key, a chunked array, characters
 * interleaved with nulls. Recognising reshaped secrets has no last move; the space
 * of representations is unbounded and choosing a new one costs nothing.
 *
 * So nothing structured survives. A refusal is given only what a refusal needs:
 * an Error's message (or its inner errors' messages, or its name), a string, and
 * a handful of known scalar fields a connection failure carries. Every other
 * object, array and value is dropped. There is no structure left to reshape a
 * secret into, and no recogniser left to extend.
 *
 * What remains is free TEXT, and the text is scrubbed of the URL and its password
 * in every form a string encoding produces: raw, JSON-escaped, percent-encoded in
 * either hex case, and decoded.
 *
 * THE STATED LIMIT: a password transformed INSIDE text the allowlist admits — an
 * Error's message, or an allowed scalar field — is not detected. Reversed, or
 * base64, it survives, because no scrub over free text can undo an arbitrary
 * transformation of it. That is text the driver itself wrote, and no real driver
 * writes one. The boundary bounds STRUCTURE, not what a message says — and the
 * field list is what keeps a transformed password in any OTHER field out, so
 * widening it to "every key, for debuggability" reopens the class this closes.
 * (`mokawlon-2f`, who measured both.)
 *
 * A URL that does not parse cannot be told apart from its secret, so the reason
 * is withheld rather than guessed at: a redaction boundary says LESS when unsure.
 * The describer itself is untouched — the probe still needs it whole.
 */
export function reasonWithoutSecrets(err: unknown, url: string): string {
  let password: string;
  try {
    password = new URL(url).password;
  } catch {
    return 'the reason is withheld, because DATABASE_URL does not parse as a URL and its secret cannot be told apart from the rest of it';
  }
  return scrubText(reasonOf(err), secretForms(url, password));
}

const SCRUBBED = '***';

/** A reason class: a SQLSTATE, a system error code, or a Node error code — nothing else. */
const CODE_SHAPE = /^(?:[0-9A-Z]{5}|E[A-Z0-9]{2,}|ERR_[A-Z0-9_]+)$/;

/**
 * The rejection's `code` — its own, or its first inner error's — as a scrubbed
 * scalar, or undefined. Total: a read that throws yields undefined. A code that
 * turns out to hold the secret is withheld whole rather than half-scrubbed, since
 * a printer may show this where it shows nothing else.
 */
export function reasonClassOf(err: unknown, url: string): string | undefined {
  try {
    const own = err !== null && typeof err === 'object' ? scalar((err as { code?: unknown }).code) : undefined;
    let code = own;
    if (code === undefined && err instanceof Error) {
      const inner = (err as { errors?: unknown }).errors;
      if (Array.isArray(inner)) {
        for (const one of inner) {
          const c = one !== null && typeof one === 'object' ? scalar((one as { code?: unknown }).code) : undefined;
          if (c !== undefined) { code = c; break; }
        }
      }
    }
    if (code === undefined) return undefined;
    // THE SHAPE FIRST. A class exists so a printer can say what went wrong without
    // where, so a `code` is admitted only if it looks like one: a five-character
    // SQLSTATE (`28P01`), a system code (`ECONNREFUSED`), or a Node code
    // (`ERR_SOCKET_CLOSED`). Free text naming a host, or a base64 or reversed
    // password, is not a class and is not published. (`mokawlon-2f`, who measured
    // all three admitted by the scrub alone.) The scrub still runs after: a
    // password that happens to be shaped like a code passes the shape.
    if (!CODE_SHAPE.test(code)) return undefined;
    let password = '';
    try { password = new URL(url).password; } catch { return SCRUBBED; }
    return scrubText(code, secretForms(url, password)) === code ? code : SCRUBBED;
  } catch {
    return undefined;
  }
}

/**
 * Scalar fields a connection failure carries, and the only fields of a plain object that survive.
 *
 * NOT THE INSTRUMENT FOR HIDING THE LOCATOR. Deleting `address` here to keep a
 * refusal from naming the database's host does not achieve it: `pg` puts the host and
 * port in the MESSAGE (`connect ECONNREFUSED 10.0.3.14:5432`), which is admitted
 * whole, and `address` only matters for a rejection with no message at all. A
 * caller whose audience must not see the locator needs a policy at the PRINTER —
 * print `code`, the reason's class (`ECONNREFUSED`, `ENOTFOUND`, `28P01`), which
 * says what went wrong without saying where — not a shorter list here. Not built
 * yet: the website's log destination is not known, and a policy for an unmeasured
 * audience is a guess. (`mokawlon-e6`.)
 *
 * Two measured facts for whoever builds that printer. It must read `.code` from
 * the REJECTION, through `scalar()`, and not from this reason: an Error's reason is
 * its message, and `pg`'s own `DatabaseError` does not put its SQLSTATE in the
 * message — a failed password (`28P01`) reads "password authentication failed for
 * user …" with no code in it. And dropping the locator means dropping the message
 * for DNS failures too: `getaddrinfo ENOTFOUND db.internal` names the hostname.
 * (`mokawlon-2f`.)
 */
const KNOWN_FIELDS = ['code', 'errno', 'syscall', 'address', 'port'] as const;

/** Every form a secret can take in text: raw, percent-encoded in either case, decoded, and JSON-escaped. */
function secretForms(url: string, password: string): string[] {
  const forms = new Set<string>();
  const add = (s: string) => {
    if (!s) return;   // an empty secret would split the text at every character
    forms.add(s);
    forms.add(JSON.stringify(s).slice(1, -1));
  };
  add(url);
  add(password);
  add(password.replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase()));
  add(password.replace(/%[0-9a-f]{2}/gi, (m) => m.toLowerCase()));
  try { add(decodeURIComponent(password)); } catch { /* a malformed escape: the other forms stand */ }
  return [...forms].sort((a, b) => b.length - a.length);   // the URL before the password inside it
}

function scrubText(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) out = out.split(secret).join(SCRUBBED);
  return out;
}

/** A record's message (when asked for) and its known scalar fields, as text — '' when it has none. */
function fieldsText(record: Record<string, unknown>, withMessage: boolean): string {
  const message = withMessage ? scalar(record.message) : undefined;
  const details = KNOWN_FIELDS.flatMap((k) => {
    const v = scalar(record[k]);
    return v === undefined ? [] : [`${k} ${v}`];
  });
  return [message, details.length > 0 ? `(${details.join(', ')})` : undefined]
    .filter((part): part is string => part !== undefined && part !== '').join(' ');
}

/** A string, number or boolean as text; anything else is not a scalar and does not survive. */
function scalar(v: unknown): string | undefined {
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined;
}

/**
 * Only what a refusal needs, as text — before any scrubbing.
 *
 * TOTAL, like the describer it replaces here: a read that throws — a Proxy trap,
 * a throwing getter — yields a constant, which says less rather than failing.
 */
function reasonOf(err: unknown): string {
  try {
    if (typeof err === 'string') return err;
    if (err instanceof Error) {
      if (typeof err.message === 'string' && err.message !== '') return err.message;
      // An empty message with inner errors is `pg` refusing every address a
      // hostname resolved to: each one's message, both address families.
      // An error with no message still carries its known fields, and they are the
      // reason: the bare class name "AggregateError" is a word, not a diagnosis.
      // (`mokawlon-3a` — the harvest used to run only for plain objects.)
      const inner = (err as { errors?: unknown }).errors;
      const parts: string[] = [];
      if (Array.isArray(inner)) {
        for (const one of inner) {
          if (!(one instanceof Error)) continue;
          const m = typeof one.message === 'string' && one.message !== ''
            ? one.message : fieldsText(one as unknown as Record<string, unknown>, false);
          if (m !== '' && !parts.includes(m)) parts.push(m);
        }
      }
      if (parts.length > 0) return parts.join('; ');
      const own = fieldsText(err as unknown as Record<string, unknown>, false);
      return own !== '' ? own : scalar(err.name) ?? 'an error with no message';
    }
    if (err !== null && typeof err === 'object') {
      const text = fieldsText(err as Record<string, unknown>, true);
      return text !== '' ? text : 'a rejection carrying no readable reason';
    }
    return 'a rejection carrying no readable reason';
  } catch {
    return 'an unreadable rejection';
  }
}

/** What a caller's pool must do — so core never imports `pg`. */
export interface ClosablePool {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  end(): Promise<void>;
  /**
   * REQUIRED, not optional, so a pool cannot be handed over without the listener
   * `openConnection` attaches. `pg` emits an idle client's failure on the pool, and
   * with no listener Node treats it as unhandled: the process exits and prints the
   * raw error. (`mokawlon-2f`, who measured it.)
   */
  on(event: 'error', listener: (err: unknown) => void): unknown;
  /**
   * A connection of its own, for a transaction (`actor.ts`). Optional so a read-only
   * caller's pool need not have one; a caller that writes finds `Connection.tx` absent
   * without it, rather than a transaction run on whatever connection `query` picks.
   */
  connect?(): Promise<TxClient>;
}

/** A connection lost while idle, as a caller may report it — through the same boundary as a refusal. */
export interface IdleFailure {
  /** Scrubbed like a refusal's reason: the URL and its password removed, only admitted fields kept. */
  reason: string;
  /** Scrubbed and shape-checked like a refusal's class: `57P01`, `ECONNRESET`. */
  reasonClass: string | undefined;
}

export interface Connection {
  db: Queryer;
  /** For `withActor`: present when the pool can lend a connection for a transaction. */
  tx?: TxPool;
  /** Ends the pool behind `db`. */
  close(): Promise<void>;
}

/**
 * Why a DATABASE_URL cannot be used as given — or undefined when it names a
 * postgres protocol, a host, a user and a database. Anything `pg` would otherwise
 * fill in from the environment or its defaults is a reason. The port is not: a
 * named host on the default port is a database somebody chose.
 *
 * It reads the AUTHORITY. `pg` also honours `?host=` and `?user=` in the query,
 * and they override what the authority named — `...@db.internal/x?host=%2Ftmp`
 * connects to a socket in /tmp. That is admitted: it is a value somebody wrote,
 * not a default, and the role and limits checks still run on whatever answers.
 * What is refused is an EMPTY authority, including the socket form that relies on
 * `?host=` alone — every deployment here names its host there. (`mokawlon-2f`,
 * who resolved each admitted shape through pg's own ConnectionParameters with
 * PGHOST, PGUSER and PGDATABASE set to sentinels: none reached a default.)
 * Fixed phrases only — never a part of the value.
 */
function urlProblem(url: string): string | undefined {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return 'does not parse as a URL'; }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') return 'is not a postgres:// URL';
  if (parsed.hostname === '') return 'names no host, so pg would fall back to PGHOST and then localhost';
  if (parsed.username === '') return 'names no user, so pg would fall back to PGUSER and then the OS user';
  if (parsed.pathname === '' || parsed.pathname === '/') {
    return 'names no database, so pg would fall back to PGDATABASE and then the user name';
  }
  return undefined;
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
  onIdleFailure?: (failure: IdleFailure) => void,
): Promise<Connection> {
  // NO SILENT FALLBACK. `pg` given no connection string reads PGHOST, PGUSER and
  // friends, then defaults to localhost as the OS user — a database nobody chose.
  // Absent is refused before a pool exists, and so is a PRESENT url that leaves
  // any of host, user or database to those defaults: refusing only the absent case
  // let 'htp:/broken', which parses as a URL, reach pg and try 127.0.0.1:5432
  // (`mokawlon-3a`, measured). Both are CONFIG refusals — the fix is editing a
  // variable, not checking a network — and neither prints the value, which may
  // hold a password.
  if (!url) throw new StartupRefused('DATABASE_URL is not set — refusing to start with no database', 'config');
  const incomplete = urlProblem(url);
  if (incomplete !== undefined) {
    throw new StartupRefused(
      `DATABASE_URL ${incomplete} — refusing to start. (The value is not printed: it may hold a password.)`, 'config');
  }
  let pool: ClosablePool | undefined;
  try {
    const open = makePool(url);
    pool = open;
    // BEFORE anything else can fail, and whether or not the caller reports it. A
    // backend terminated while its client sits idle — a restart, a failover, an
    // admin kill — is emitted here; unheard, it ends the process with the raw
    // `pg` error printed outside this boundary. Heard, the pool discards the client
    // and the next query opens a new one. The report goes through the same scrub
    // and shape rules as a refusal, and a reporter that throws is contained.
    // NEVER PRINT THIS `err` WHOLE: `pg-pool` hangs the client on it as `err.client`.
    // An ordinary print — `console.error(err)` — carries the client's host, user and
    // database: the locator the website's strict form withholds. The password too,
    // under `showHidden`; `pg` defines it non-enumerable so an ordinary print skips
    // it. The allowlist never reads `client`, which is why the report is built from
    // the error and the error itself never leaves. (`mokawlon-2f`, who measured the
    // three print depths against a client built as `pg-pool` builds them.)
    const url_ = url;
    open.on('error', (err) => {
      try {
        onIdleFailure?.({ reason: reasonWithoutSecrets(err, url_), reasonClass: reasonClassOf(err, url_) });
      } catch { /* a reporter's own failure must not become the unhandled error this listener prevents */ }
    });
    const db: Queryer = {
      query: async (sql, params = []) => ({ rows: (await open.query(sql, [...params])).rows }),
    };
    await assertConnection(db);
    const lend = open.connect?.bind(open);
    return { db, close: () => open.end(), ...(lend ? { tx: { connect: () => lend() } } : {}) };
  } catch (err) {
    await pool?.end().catch(() => {});
    if (err instanceof StartupRefused) throw err;
    throw new StartupRefused(`the database could not be reached: ${reasonWithoutSecrets(err, url)}`,
      'unreachable', reasonClassOf(err, url));
  }
}
