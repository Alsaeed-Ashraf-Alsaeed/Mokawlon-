// منصة مقاولون — one transaction, carrying who is asking.
//
// Every read so far ran as the pool's default identity: `app.role` coalesces to 'anon' and
// no account is set, which is right for a public page. A WRITE needs to say who is writing,
// and the database decides everything from that: row security reads `app_account_id()`,
// every definer re-derives the actor from it, and `session_start` signs in the account it
// names. So the identity is set INSIDE a transaction, with `set_config(…, true)`, which
// Postgres discards at COMMIT or ROLLBACK — a pooled connection cannot carry one caller's
// identity into the next caller's request (the plan, §4 "Roles and request context").
//
// ## Why it is a function that takes the work, and not BEGIN and COMMIT for the caller
//
// A caller holding a client could forget the ROLLBACK on one path, or release a client
// still inside a transaction — the next request would then run inside it, as whoever the
// last caller was. Taking the work as a function makes the only path through it one that
// ends the transaction and releases the client, whatever the work does.
//
// ## Why identity can change inside it
//
// Sign-in is one transaction that starts with nobody and ends with somebody: A2 checks a
// code as `anon`, learns the account (`otp_account`), and must then bind and start the
// session AS that account (`otp_bind_account`, `session_start` read `app_account_id()`).
// Splitting it into two transactions would commit a verification that nothing signed in
// with. So `tx.as(actor)` re-sets the identity, still transaction-local.
//
// ## A signed-in transaction starts by proving its sign-in is still live
//
// A token proves who signed in, not who is still signed in. The own-row policies read the
// identity and nothing else, so before this a token outlived its sign-in: after
// sign-out-everywhere, or a suspension, it wrote to its own rows for its remaining
// minutes (mokawlon-47, batch 12). So `withActor`, for `user` and `moderator`, requires
// the SESSION and runs `app_session_assert()` (0221) before the work: its sign-in exists,
// is the account's own, is not revoked or expired, and the account is neither deleted nor
// suspended. Every route inherits it by passing through here, and none can forget it.
//
// ## Changing identity is sign-in's alone
//
// `as` is how sign-in becomes somebody before the session it will be checked by exists,
// so it skips the check above — which made it an identity door: `as({ user, <a suspended
// account> })` then wrote that account's rows (mokawlon-47, batch 12, built). So it is
// not on the handle `withActor` gives: a route's `Tx` cannot name it, in the types or at
// run time. Only `withSignIn` hands out a `SignInTx`, it starts as nobody, and only
// core's sign-in code (`auth.ts`, A2 and A3) calls it.

import type { Queryer } from './contractors.ts';

/** A checked-out connection, as `pg` hands one out. */
export interface TxClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  /** `true` or an error destroys the connection instead of returning it to the pool. */
  release(destroy?: boolean | Error): void;
}

/** What `withActor` needs of a pool — so core never imports `pg`. */
export interface TxPool {
  connect(): Promise<TxClient>;
}

/** The roles a request may carry. `system` and `etl` are the database's own and are not here. */
export type ActorRole = 'anon' | 'user' | 'moderator';

export interface Actor {
  role: ActorRole;
  /** Required for `user` and `moderator`; refused for `anon`. */
  accountId?: string | null;
  /**
   * The session the request is authenticated by. Required for `user` and `moderator` in
   * `withActor`, whose sign-in it checks is live; optional only in `tx.as`.
   */
  sessionId?: string | null;
}

/** The transaction's handle: queries, as the identity it was opened with. */
export type Tx = Queryer;

/** Sign-in's handle: the same, plus a change of who is asking (see the header). */
export interface SignInTx extends Queryer {
  as(actor: Actor): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The database's refusal of a sign-in that has ended (0221 `app_session_assert`), or of a
 * session that is not the caller's (0020's sign-out doors): 42501 `session_invalid`. The
 * API answers it 401 `session_revoked`, in one place.
 */
export function isSessionEnded(err: unknown): boolean {
  try {
    const e = err as { code?: unknown; message?: unknown } | null;
    return e?.code === '42501' && typeof e.message === 'string' && e.message.startsWith('session_invalid');
  } catch {
    return false;
  }
}

/** A caller error, raised before anything reaches the database. */
export class ActorInvalid extends Error {}

function check(actor: Actor): void {
  if (!['anon', 'user', 'moderator'].includes(actor.role)) {
    throw new ActorInvalid(`'${String(actor.role)}' is not a role a request may carry`);
  }
  const account = actor.accountId ?? null;
  if (actor.role === 'anon') {
    // An anonymous request with an account named would be read by row security as that
    // account: the one combination that must never reach the database.
    if (account !== null || (actor.sessionId ?? null) !== null) {
      throw new ActorInvalid('an anonymous request names no account and no session');
    }
    return;
  }
  if (account === null || !UUID.test(account)) {
    throw new ActorInvalid(`a ${actor.role} request names the account it acts as, by id`);
  }
  if ((actor.sessionId ?? null) !== null && !UUID.test(String(actor.sessionId))) {
    throw new ActorInvalid('a session is named by id');
  }
}

async function apply(client: TxClient, actor: Actor): Promise<void> {
  check(actor);
  // EVERY SETTING, EVERY TIME — the ones this actor has none of are set EMPTY, not left
  // alone. `tx.as` changes identity inside one transaction, and a setting left from the
  // previous actor would outlive the change: an anonymous step after a signed-in one would
  // still read as the account. `app_account_id()` reads '' as no account.
  await client.query(
    `SELECT set_config('app.role', $1, true),
            set_config('app.account_id', $2, true),
            set_config('app.session_id', $3, true)`,
    [actor.role, actor.accountId ?? '', actor.sessionId ?? '']);
}

/**
 * Runs `work` in one transaction as `actor`, and ends it: COMMIT when the work returns,
 * ROLLBACK when it throws — the work's error is rethrown, never swallowed. The client goes
 * back to the pool only when the transaction is known to be over; a failed ROLLBACK
 * destroys it instead, so no request can inherit a transaction still open.
 */
export async function withActor<T>(pool: TxPool, actor: Actor, work: (tx: Tx) => Promise<T>): Promise<T> {
  // The work gets queries only: no `as`, so nothing a route runs can change who it is.
  return run(pool, actor, (client) => work({ query: queryOf(client) }));
}

/**
 * Sign-in's transaction: opened as NOBODY, and handed `as`, so it can become the account
 * it signs in (A2, A3). The only way to get a `SignInTx`. Whoever `as` names is not
 * checked for a live session, because the session is made inside — so this is for
 * core's sign-in code, which takes the identity from the database's own answer
 * (`otp_account`, `account_register`), never from a request.
 */
export async function withSignIn<T>(pool: TxPool, work: (tx: SignInTx) => Promise<T>): Promise<T> {
  return run(pool, { role: 'anon' }, (client) => work({ query: queryOf(client), as: (next) => apply(client, next) }));
}

const queryOf = (client: TxClient): Queryer['query'] =>
  async (sql, params = []) => ({ rows: (await client.query(sql, [...params])).rows });

async function run<T>(pool: TxPool, actor: Actor, work: (client: TxClient) => Promise<T>): Promise<T> {
  check(actor);
  const signedIn = actor.role !== 'anon';
  if (signedIn && (actor.sessionId ?? null) === null) {
    throw new ActorInvalid(`a ${actor.role} request names the session it is signed in by`);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
  } catch (err) {
    // A connection that cannot begin is in no state to hand to the next request.
    client.release(err instanceof Error ? err : true);
    throw err;
  }
  let destroy: boolean | Error = false;
  try {
    await apply(client, actor);
    if (signedIn) await client.query('SELECT app_session_assert()');
    const out = await work(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollback) {
      destroy = rollback instanceof Error ? rollback : true;
    }
    throw err;
  } finally {
    client.release(destroy);
  }
}
