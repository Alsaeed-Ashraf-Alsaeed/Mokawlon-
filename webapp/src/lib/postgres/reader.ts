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
// asks for the reader later gets the connection that was already checked.
//
// No `server-only` marker: this module imports `pg`, which cannot be bundled for a
// browser, so a client import fails the build loudly on its own.
import pg from 'pg';
import type { Queryer } from '../../../../backend/core/src/contractors.ts';
import { openConnection } from '../../../../backend/core/src/connection.ts';
import { publicReadsFrom } from './mode';
import { printableIdleFailure } from './startup';

let reader: Promise<Queryer> | undefined;

/**
 * The reader for public pages in `postgres` mode. Calling it while public pages
 * read Firestore is a programming error, not a fallback: a page that silently read
 * the other database would be a cutover nobody could see.
 */
export function publicReader(env: Record<string, string | undefined> = process.env): Promise<Queryer> {
  if (publicReadsFrom(env) !== 'postgres') {
    throw new Error('publicReader() was called while public pages read Firestore — check publicReadsFrom() first');
  }
  // A connection lost while idle is heard by core's listener and printed here by the
  // same audience rule as a refusal; without that listener the process would end.
  reader ??= openConnection(env.DATABASE_URL, (url) => new pg.Pool({ connectionString: url }),
    (failure) => console.error(printableIdleFailure(failure, env)))
    .then((connection) => connection.db);
  return reader;
}
