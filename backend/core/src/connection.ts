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
 * handed, and wrong at a boundary whose output is printed: three of four shapes
 * `mokawlon-e6` put through `openConnection` printed the password.
 *
 * THE VALUES ARE SCRUBBED BEFORE THEY ARE DESCRIBED. The first fix scrubbed the
 * describer's OUTPUT, and `mokawlon-2f` measured it leaking: JSON escapes a quote,
 * a backslash and a newline, so an escaped password matched none of the forms the
 * scrub knew — a scrub applied after a serializer must know every encoding the
 * serializer applies, and that one knew none. So every string the describer could
 * read is cleaned first; then the text is cleaned again, in every encoding, as a
 * second layer rather than the only one.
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
  const secrets = secretForms(url, password);
  return scrubText(describeRejection(scrubValue(err, secrets, 0, new WeakSet())), secrets);
}

const SCRUBBED = '***';
const DEEPEST = 8;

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

/** Whether a sequence of elements spells a secret: as text, as character codes, or as UTF-8 bytes. */
function spellsSecret(elements: readonly unknown[], secrets: readonly string[]): boolean {
  let asText = '';
  let asCodes = '';
  const bytes: number[] = [];
  for (const e of elements) {
    if (typeof e === 'string') { asText += e; asCodes += e; continue; }
    if (typeof e === 'number' && Number.isInteger(e) && e >= 0 && e <= 0x10ffff) {
      asCodes += String.fromCodePoint(e);
      if (e <= 0xff) bytes.push(e);
      continue;
    }
    // A break in the run, so two halves either side of it cannot join into a secret.
    asText += ' '; asCodes += ' ';
  }
  const candidates = [asText, asCodes];
  if (bytes.length === elements.length) {
    try { candidates.push(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes))); } catch { /* not UTF-8 */ }
  }
  return candidates.some((c) => c !== '' && scrubText(c, secrets) !== c);
}

/**
 * A copy of `value` in which every string the describer could read is scrubbed.
 *
 * TOTAL, like the describer it feeds: any read that throws — a Proxy trap, a
 * throwing getter — makes the whole value a constant, which says less rather than
 * failing. Cycles and depth are bounded. An Error is rebuilt with only what the
 * describer reads of one: its message, its name, and an AggregateError's
 * `.errors`. A plain object is rebuilt from its own keys, so a `toJSON` it
 * carried cannot run on the copy.
 *
 * A SECRET NEED NOT BE ONE STRING. Both scrub layers match contiguous text, and a
 * password carried as a Buffer, a String object or an array of characters is
 * printed element by element — it never forms a run, and passed both.
 * (`mokawlon-2f`.) So any array or index-keyed object whose elements SPELL a
 * secret — joined as text, as character codes, or decoded as UTF-8 bytes — is
 * withheld whole; a String object is one of those, since its own keys are its
 * characters. Only one that actually spells it: an array of error codes or port
 * numbers passes through. And raw bytes are opaque outright, because some
 * encodings spell nothing element by element — UTF-16 puts a zero byte between
 * every character — and a refusal never needs a byte array's contents.
 */
function scrubValue(value: unknown, secrets: readonly string[], depth: number, seen: WeakSet<object>): unknown {
  try {
    if (typeof value === 'string') return scrubText(value, secrets);
    if (typeof value === 'function') return undefined;
    if (value === null || typeof value !== 'object') return value;
    if (seen.has(value) || depth >= DEEPEST) return SCRUBBED;
    seen.add(value);
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return SCRUBBED;
    const keys = Object.keys(value);
    const sequence = Array.isArray(value) ? value
      : keys.length > 0 && keys.every((k) => /^\d+$/.test(k))
        ? keys.map(Number).sort((a, b) => a - b).map((k) => (value as Record<number, unknown>)[k])
        : null;
    if (sequence && spellsSecret(sequence, secrets)) return SCRUBBED;
    if (value instanceof Error) {
      const message = scrubText(String(value.message ?? ''), secrets);
      const inner = (value as { errors?: unknown }).errors;
      const copy = Array.isArray(inner)
        ? new AggregateError(inner.map((e) => scrubValue(e, secrets, depth + 1, seen)), message)
        : new Error(message);
      copy.name = scrubText(String(value.name), secrets);
      return copy;
    }
    if (Array.isArray(value)) return value.map((v) => scrubValue(v, secrets, depth + 1, seen));
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      copy[scrubText(key, secrets)] = scrubValue((value as Record<string, unknown>)[key], secrets, depth + 1, seen);
    }
    return copy;
  } catch {
    return SCRUBBED;
  }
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
