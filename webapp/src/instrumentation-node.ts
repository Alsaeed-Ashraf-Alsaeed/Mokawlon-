// منصة مقاولون — the website refuses to start rather than serve from the wrong connection.
//
// When public pages read Postgres, this opens and checks the connection before
// the server takes a request: the app role, the session's limits, a URL at all.
// A refusal EXITS the process. It has to: measured on Next 16, a throw from
// `register()` does not stop the server — it logs "Failed to prepare server", keeps
// listening, and answers every request 500, which a container supervisor and a
// health check both read as a running site.
//
// When visitors sign in on the new backend (`MOKAWLON_SIGN_IN=api`), it also checks that
// the same pool (the process's one: `lib/postgres/reader.ts`) can lend a transaction and
// that the public key their tokens are checked with is there and parses.
//
// In every mode it refuses a start in another sign-in mode from the one the build inlined
// (the browser's half of the sign-in is decided at build; `refuseSignInBuildMismatch`).
//
// In `firestore` mode with Firebase sign-in, which is what production runs today, this
// opens no connection.
import { StartupRefused } from '../../backend/core/src/connection.ts';
import { publicReadsFrom, refuseBuildMismatch } from './lib/postgres/mode';
import { publicReader, signedInPool } from './lib/postgres/reader';
import { printableRefusal } from './lib/postgres/startup';
import { refuseSignInBuildMismatch, signInFrom } from './lib/auth/signInMode';
import { verifierFrom } from './lib/auth/accessToken';

try {
  refuseBuildMismatch(process.env);
  // The literal `process.env.MOKAWLON_BUILT_FOR_SIGN_IN` is the build's value, inlined by next.config;
  // only that spelling is replaced, so it is passed as written, never read from `env` inside.
  refuseSignInBuildMismatch(process.env.MOKAWLON_BUILT_FOR_SIGN_IN, process.env);
  if (publicReadsFrom(process.env) === 'postgres') await publicReader(process.env);
  // Sign-in on the new backend: a value that is neither mode, `api` without public reads on
  // Postgres, a pool that cannot lend a transaction, or no usable public key each refuse
  // here, before a request, rather than at the first signed-in render.
  if (signInFrom(process.env) === 'api') {
    await signedInPool(process.env);
    await verifierFrom(process.env);
  }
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
