// منصة مقاولون — the connection the website's public pages read Postgres through.
//
// The same discipline as the API's, from the same code: `openConnection` in
// `backend/core` refuses any role but the app role, a session with no statement or
// idle-transaction limit or with JIT on (batch J), and an absent URL — and lets
// nothing raw out. One
// definition for both callers, because two copies of a safety check drift.
//
// Opened and checked ONCE per server process, at startup, by
// `src/instrumentation-node.ts` — which exits on a refusal, because a throw alone
// does not stop Next (measured: the process stays up answering 500). A page that
// asks for the reader later gets the connection that was already checked: the memo
// is the process's, not this module's (`opened()` below).
//
// No `server-only` marker: this module imports `pg`, which cannot be bundled for a
// browser, so a client import fails the build loudly on its own.
import pg from 'pg';
import type { Queryer } from '../../../../backend/core/src/contractors.ts';
import type { TxPool } from '../../../../backend/core/src/actor.ts';
import { openConnection, type Connection } from '../../../../backend/core/src/connection.ts';
import { publicReadsFrom } from './mode';
import { printableIdleFailure } from './startup';
import { signInFrom } from '../auth/signInMode';

/**
 * Where the process keeps its one connection. Not a module variable: Next compiles the
 * startup hook, the server components and the proxy as separate layers, each with its own
 * instance of this module, and a module-level memo opened a pool per layer — three in one
 * process, measured (mokawlon-d5, W-1a round 1, Z3). A registry symbol on globalThis is the
 * same slot for every instance in the process.
 */
const CONNECTION = Symbol.for('mokawlon.website.connection');

/**
 * ONE connection for both callers below and every layer, so the pages read, and the
 * signed-in pages run their transactions, through the pool the startup check opened and
 * asserted, and not a second one it never saw.
 */
function opened(env: Record<string, string | undefined>): Promise<Connection> {
  const shared = globalThis as { [CONNECTION]?: Promise<Connection> };
  // A connection lost while idle is heard by core's listener and printed here by the
  // same audience rule as a refusal; without that listener the process would end.
  return (shared[CONNECTION] ??= openConnection(env.DATABASE_URL, (url) => new pg.Pool({ connectionString: url }),
    (failure) => console.error(printableIdleFailure(failure, env))));
}

/**
 * The reader for public pages in `postgres` mode. Calling it while public pages
 * read Firestore is a programming error, not a fallback: a page that silently read
 * the other database would be a cutover nobody could see.
 */
export function publicReader(env: Record<string, string | undefined> = process.env): Promise<Queryer> {
  if (publicReadsFrom(env) !== 'postgres') {
    throw new Error('publicReader() was called while public pages read Firestore — check publicReadsFrom() first');
  }
  return opened(env).then((c) => c.db);
}

/**
 * The transactions a signed-in page runs as its visitor (`withActor`), when visitors sign
 * in on the new backend. The same pool as the reader's, lending one connection per
 * transaction; the same refusal for the wrong mode, for the same reason.
 */
export async function signedInPool(env: Record<string, string | undefined> = process.env): Promise<TxPool> {
  if (signInFrom(env) !== 'api') {
    throw new Error('signedInPool() was called while visitors sign in through Firebase — check signInFrom() first');
  }
  const c = await opened(env);
  if (!c.tx) throw new Error('the website\'s pool cannot lend a connection for a transaction');
  return c.tx;
}
