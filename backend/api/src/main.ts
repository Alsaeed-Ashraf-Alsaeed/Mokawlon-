// منصة مقاولون — the entrypoint, and the only file that reads the world.
//
// Composition only. Every decision it used to make is in `deps.ts`, where a test
// builds exactly this — because the one decision that lived here unverified was
// the database, and the process served none of its data routes as a result.
import { buildServer } from './server.ts';
import { depsFromEnv, type Built } from './deps.ts';
import { StartupRefused } from '../../core/src/connection.ts';

// A refusal rejects here, before `listen`, so a process that would serve as the
// wrong role — or with no database — never accepts a connection. Its message
// names the role it found and never the connection string.
//
// A REFUSAL IS PRINTED AS ONE, not as a crash. Left uncaught it arrives with a
// code frame and a stack, which reads in a log as a bug to be fixed rather than
// a start that was deliberately declined. Anything else is a bug, and keeps its
// stack.
let built: Built;
try {
  built = await depsFromEnv(process.env, {
    // THE SINK, without which the redaction is only half a design. `/health`
    // keeps the failure text out of a body that anyone can read, on the argument
    // that an operator has the log — and for one commit this file passed no sink,
    // so the operator did not: the reason existed for the length of one `catch`
    // and went nowhere. `ECONNREFUSED`, an auth failure and a timeout are three
    // different pages at three in the morning. (`mokawlon-2f`.)
    //
    // `console.error` rather than Fastify's logger, which stays off: this file is
    // where the world is read, and wiring it here keeps that decision intact.
    onFailure: (probe, detail) => console.error('probe failed', { probe, detail }),
  },
  // Where the DEVELOPMENT code sender writes (`OTP_SENDER=log`, refused in production by
  // auth-config.ts): the console, so a developer can sign in on their own machine. The same console
  // carries the Appsenders sender's refusal reasons (`appsender.ts`), which hold no code.
  (line) => console.error(line));
} catch (err) {
  if (!(err instanceof StartupRefused)) throw err;
  console.error(`refusing to start: ${err.message}`);
  process.exit(1);
}
const app = buildServer(built.deps);

const port = Number(process.env.PORT ?? 3001);
// Loopback unless told otherwise. A container needs HOST=0.0.0.0 (its own loopback is unreachable from the
// published port); the staging compose sets it and publishes the port on the host's 127.0.0.1 only.
await app.listen({ port, host: process.env.HOST || '127.0.0.1' });
