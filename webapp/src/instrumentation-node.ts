// منصة مقاولون — the website refuses to start rather than serve from the wrong connection.
//
// When public pages read Postgres, this opens and checks the connection before
// the server takes a request: the app role, the session's limits, a URL at all.
// A refusal EXITS the process. It has to: measured on Next 16, a throw from
// `register()` does not stop the server — it logs "Failed to prepare server", keeps
// listening, and answers every request 500, which a container supervisor and a
// health check both read as a running site.
//
// In `firestore` mode, which is what production runs today, this does nothing and
// opens no connection.
import { StartupRefused } from '../../backend/core/src/connection.ts';
import { publicReadsFrom, refuseBuildMismatch } from './lib/postgres/mode';
import { publicReader } from './lib/postgres/reader';
import { printableRefusal } from './lib/postgres/startup';

try {
  refuseBuildMismatch(process.env);
  if (publicReadsFrom(process.env) === 'postgres') await publicReader(process.env);
} catch (err) {
  if (err instanceof StartupRefused) {
    console.error(printableRefusal(err, process.env));
  } else {
    // Not a refusal: a bug in this check. Its class only — a raw error here has not
    // been through the boundary that keeps a connection string out of the log.
    console.error(`refusing to start: the database check failed unexpectedly (${err instanceof Error ? err.name : typeof err})`);
  }
  process.exit(1);
}
